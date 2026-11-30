import { useCallback, useEffect, useMemo, useState } from 'react'
import { ENDPOINTS, apiFetch } from '../../../api'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · E-Statement — React panel (bank-style)
   Redesign of e-statement.php. Pick a period (this month, last month,
   3 months, 6 months, year to date, or custom dates) and get an account
   statement laid out like a bank statement:
     • header with logo, statement number, period and date generated
     • account holder block
     • summary: opening balance, total credits, total debits, closing balance
     • chronological transaction table with Debit / Credit / running Balance
     • totals row, "end of statement", and a page footer with page numbers
   "Download PDF" builds a real A4 PDF (vector text, repeating headers on every
   page, "Page x of y") with jsPDF — no screenshots, so it stays sharp and a
   long statement paginates properly. "Share" sends the same PDF through the
   phone's share sheet (falls back to a download).

   Needs:  npm i jspdf                    (loaded lazily when you tap Download)
   Logo:   /public/images/logo.jpg        (used on the statement; text mark if missing)

   DATA: the panel first tries a full transaction list from your API (it looks
   for ENDPOINTS.transactions / .history / .statement) and otherwise falls back
   to the transactions already inside the dashboard summary. If your endpoint
   has a different name or shape, adjust `loadAll()` below — that is the only
   place that touches the network.
   ════════════════════════════════════════════════════════════════════════ */

type Kind = 'in' | 'out'
type PeriodKey = 'this_month' | 'last_month' | '3m' | '6m' | 'ytd' | 'custom'

interface Norm { key: string; ts: Date; label: string; ref: string; kind: Kind; amount: number; counted: boolean; status: string }
interface Row { ts: Date; desc: string; sub: string; ref: string; debit: number | null; credit: number | null; balance: number; counted: boolean }
interface Statement {
  id: string; from: Date; to: Date; generated: Date
  opening: number; closing: number; credits: number; debits: number; nCredits: number; nDebits: number
  rows: Row[]; truncated: boolean; estimated: boolean
}
interface Holder { name: string; email: string; memberId: string }

const CAP = 800 // same cap as the PHP page (ES_CAP): newest 800 transactions in a period
const PERIODS: [PeriodKey, string][] = [['this_month', 'This month'], ['last_month', 'Last month'], ['3m', '3 months'], ['6m', '6 months'], ['ytd', 'Year to date'], ['custom', 'Custom']]
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const num = (n: number) => Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const naira = (n: number) => '₦' + num(n)
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
const fmtDay = (d: Date) => `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`
const fmtTime = (d: Date) => `${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'am' : 'pm'}`
const fmtStamp = (d: Date) => `${fmtDay(d)} · ${fmtTime(d)}`

/** a short, stable, human-friendly statement number: TAS-ES-XXXXXXXXXX */
function statementId(seed: string) {
  let h1 = 0x811c9dc5, h2 = 0x1b873593
  for (let i = 0; i < seed.length; i++) {
    h1 = Math.imul(h1 ^ seed.charCodeAt(i), 16777619) >>> 0
    h2 = Math.imul(h2 + seed.charCodeAt(i), 2246822519) >>> 0
  }
  return 'TAS-ES-' + (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 10).toUpperCase()
}

function periodRange(p: PeriodKey, cFrom: string, cTo: string, now: Date): [Date, Date] {
  const today = startOfDay(now)
  const y = now.getFullYear(), m = now.getMonth()
  switch (p) {
    case 'this_month': return [new Date(y, m, 1), today]
    case 'last_month': return [new Date(y, m - 1, 1), new Date(y, m, 0)]
    case '3m': return [new Date(y, m - 3, now.getDate()), today]
    case '6m': return [new Date(y, m - 6, now.getDate()), today]
    case 'ytd': return [new Date(y, 0, 1), today]
    default: {
      let a = cFrom ? parseYmd(cFrom) : new Date(y, m, 1), b = cTo ? parseYmd(cTo) : today
      if (isNaN(+a)) a = new Date(y, m, 1)
      if (isNaN(+b)) b = today
      if (a > b) [a, b] = [b, a]
      return [a, b > today ? today : b]
    }
  }
}

/** accept whatever the API / dashboard summary gives us and turn it into one shape */
function normalise(list: unknown[]): Norm[] {
  const out: Norm[] = []
  list.forEach((raw, i) => {
    const x = raw as Record<string, unknown>
    const dateRaw = String(x.date ?? x.created_at ?? x.createdAt ?? x.timestamp ?? '')
    const ts = new Date(dateRaw.includes('T') ? dateRaw : dateRaw.replace(' ', 'T'))
    if (!dateRaw || isNaN(+ts)) return
    const typ = String(x.type ?? x.direction ?? x.kind ?? '').toLowerCase()
    let amount = Number(String(x.amount ?? 0).replace(/,/g, '')) || 0
    let kind: Kind = /^(out|debit|withdraw|withdrawal|transfer_out|sent)/.test(typ) ? 'out' : 'in'
    if (amount < 0) { amount = Math.abs(amount); kind = 'out' }
    const status = String(x.status ?? 'completed').toLowerCase()
    const counted = ['completed', 'success', 'successful', 'paid', 'done', ''].includes(status)
    const label = String(x.label ?? x.title ?? x.description ?? x.narration ?? x.plan_name ?? 'Transaction').trim() || 'Transaction'
    const ref = String(x.reference ?? x.ref ?? x.id ?? '').trim()
    out.push({ key: `${ref}|${ts.getTime()}|${i}`, ts, label, ref, kind, amount, counted, status })
  })
  return out
}

const signed = (t: Norm) => (!t.counted ? 0 : t.kind === 'in' ? t.amount : -t.amount)

/** Bank-style numbers. Closing balance is worked back from the current wallet balance, so every figure ties up. */
function buildStatement(all: Norm[], from: Date, to: Date, balanceNow: number, holder: Holder, now: Date, estimated: boolean): Statement {
  const lo = +startOfDay(from), hi = +endOfDay(to)
  const after = all.filter(t => +t.ts > hi)
  let inPeriod = all.filter(t => +t.ts >= lo && +t.ts <= hi).sort((a, b) => +b.ts - +a.ts)
  const truncated = inPeriod.length > CAP
  if (truncated) inPeriod = inPeriod.slice(0, CAP)
  inPeriod.sort((a, b) => +a.ts - +b.ts) // banks list oldest → newest so the running balance reads downwards
  const closing = round2(balanceNow - after.reduce((s, t) => s + signed(t), 0))
  const opening = round2(closing - inPeriod.reduce((s, t) => s + signed(t), 0))
  let bal = opening, credits = 0, debits = 0, nCredits = 0, nDebits = 0
  const rows: Row[] = inPeriod.map(t => {
    const s = signed(t)
    bal = round2(bal + s)
    if (t.counted) { if (t.kind === 'in') { credits += t.amount; nCredits++ } else { debits += t.amount; nDebits++ } }
    const pending = !t.counted
    return {
      ts: t.ts, desc: t.label, sub: pending ? (t.status.charAt(0).toUpperCase() + t.status.slice(1)) : '', ref: t.ref,
      debit: t.kind === 'out' ? t.amount : null, credit: t.kind === 'in' ? t.amount : null, balance: bal, counted: t.counted,
    }
  })
  return {
    id: statementId(`${holder.memberId}|${holder.name}|${ymd(from)}|${ymd(to)}|${ymd(now)}`),
    from, to, generated: now, opening, closing, credits: round2(credits), debits: round2(debits), nCredits, nDebits, rows, truncated, estimated,
  }
}

/* ─────────────────────────── PDF (A4, vector text, repeating headers, page x of y) */
/** jsPDF's built-in fonts only cover Latin-1 — keep names readable and swap ₦ for NGN */
const pdfSafe = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/₦/g, 'NGN ').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?')

async function loadLogo(): Promise<{ data: string; fmt: 'JPEG' | 'PNG' } | null> {
  try {
    const res = await fetch('/images/logo.jpg')
    if (!res.ok) return null
    const blob = await res.blob()
    if (!/^image\/(jpeg|png)$/.test(blob.type)) return null
    const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('read')); r.readAsDataURL(blob) })
    return { data, fmt: blob.type === 'image/png' ? 'PNG' : 'JPEG' }
  } catch { return null }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// PDF-BUILDER-START
function drawStatementPdf(doc: any, st: Statement, holder: Holder, logo: { data: string; fmt: 'JPEG' | 'PNG' } | null) {
  const W = 210, H = 297, M = 14, FOOT = 20
  const GREEN: [number, number, number] = [7, 85, 47], GOLD: [number, number, number] = [244, 197, 66]
  const INK: [number, number, number] = [18, 38, 28], MUTED: [number, number, number] = [102, 117, 107]
  const LINE: [number, number, number] = [214, 224, 218], ZEBRA: [number, number, number] = [245, 249, 246]
  const RED: [number, number, number] = [176, 32, 24], OK: [number, number, number] = [22, 116, 73]
  const period = `${fmtDay(st.from)} - ${fmtDay(st.to)}`
  const T = (s: string) => pdfSafe(String(s))
  const fill = (c: [number, number, number]) => doc.setFillColor(c[0], c[1], c[2])
  const stroke = (c: [number, number, number]) => doc.setDrawColor(c[0], c[1], c[2])
  const color = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2])
  const font = (size: number, bold = false) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size) }

  /* columns (sum = 182 = page width − margins) */
  const X = { date: M, desc: M + 25, ref: M + 25 + 60, debit: M + 25 + 60 + 31, credit: M + 25 + 60 + 31 + 22, bal: M + 25 + 60 + 31 + 44 }
  const R = { debit: X.credit - 2, credit: X.bal - 2, bal: W - M - 2 }
  const descW = 60 - 3, refW = 31 - 3

  let y = 0
  const band = (first: boolean) => {
    const h = first ? 34 : 15
    fill(GREEN); doc.rect(0, 0, W, h, 'F')
    fill(GOLD); doc.rect(0, h, W, 1.2, 'F')
    if (first) {
      let tx = M
      if (logo) { try { doc.addImage(logo.data, logo.fmt, M, 7, 20, 20); tx = M + 24 } catch { tx = M } }
      color([255, 255, 255]); font(17, true); doc.text('TAKE A STEP', tx, 16)
      font(8); doc.text('Student & Low-Income Earner Savings', tx, 22)
      font(14, true); doc.text('ACCOUNT STATEMENT', W - M, 16, { align: 'right' })
      font(8); doc.text(T(st.id), W - M, 22, { align: 'right' })
    } else {
      color([255, 255, 255]); font(10, true); doc.text('TAKE A STEP  |  Account Statement', M, 9.5)
      font(8); doc.text(T(`${st.id}   ${period}`), W - M, 9.5, { align: 'right' })
    }
    return h + 1.2
  }

  const tableHead = () => {
    fill(GREEN); doc.rect(M, y, W - M * 2, 8, 'F')
    color([255, 255, 255]); font(8, true)
    doc.text('Date', X.date + 2, y + 5.3)
    doc.text('Description', X.desc + 1, y + 5.3)
    doc.text('Reference', X.ref + 1, y + 5.3)
    doc.text('Debit', R.debit, y + 5.3, { align: 'right' })
    doc.text('Credit', R.credit, y + 5.3, { align: 'right' })
    doc.text('Balance', R.bal, y + 5.3, { align: 'right' })
    y += 8
  }

  const newPage = () => { doc.addPage(); y = band(false) + 7; tableHead() }

  /* ── page 1 header + account details */
  y = band(true) + 9
  const half = (W - M * 2) / 2
  const label = (s: string, x: number, yy: number) => { color(MUTED); font(7, true); doc.text(s.toUpperCase(), x, yy) }
  const value = (s: string, x: number, yy: number, size = 10) => { color(INK); font(size, true); doc.text(T(s), x, yy) }
  label('Account holder', M, y); value(holder.name || 'Member', M, y + 5.5, 11)
  label('Account', M, y + 13); value('Main wallet  -  NGN', M, y + 18.5)
  if (holder.email) { label('Email', M, y + 26); value(holder.email, M, y + 31.5, 9) }
  label('Statement period', M + half + 6, y); value(period, M + half + 6, y + 5.5)
  label('Date generated', M + half + 6, y + 13); value(fmtStamp(st.generated), M + half + 6, y + 18.5)
  label('Member ID  /  Statement no.', M + half + 6, y + 26); value(`${holder.memberId ? '#' + holder.memberId + '   /   ' : ''}${st.id}`, M + half + 6, y + 31.5, 9)
  y += 38
  stroke(LINE); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 7

  /* ── summary boxes */
  const gap = 4, bw = (W - M * 2 - gap * 3) / 4
  const boxes: [string, string, [number, number, number]][] = [
    ['Opening balance', 'NGN ' + num(st.opening), INK],
    ['Total credits (money in)', 'NGN ' + num(st.credits), OK],
    ['Total debits (money out)', 'NGN ' + num(st.debits), RED],
    ['Closing balance', 'NGN ' + num(st.closing), INK],
  ]
  boxes.forEach(([l, v, c], i) => {
    const bx = M + i * (bw + gap)
    fill(i === 3 ? [236, 245, 239] : ZEBRA); stroke(LINE); doc.setLineWidth(0.3); doc.roundedRect(bx, y, bw, 19, 2, 2, 'FD')
    color(MUTED); font(6.8, true); doc.text(T(l), bx + 3, y + 6)
    color(c); font(i === 3 ? 10.5 : 9.5, true); doc.text(T(v), bx + 3, y + 14)
  })
  y += 24
  color(MUTED); font(7.5)
  doc.text(T(`${st.nCredits} credit${st.nCredits === 1 ? '' : 's'}  |  ${st.nDebits} debit${st.nDebits === 1 ? '' : 's'}  |  ${st.rows.length} entr${st.rows.length === 1 ? 'y' : 'ies'} in this period  |  All amounts in Nigerian Naira (NGN)`), M, y)
  y += 6

  /* ── transactions */
  tableHead()
  const need = (h: number) => { if (y + h > H - FOOT) newPage() }

  /* balance brought forward */
  need(8)
  fill(ZEBRA); doc.rect(M, y, W - M * 2, 7, 'F')
  color(INK); font(8, true); doc.text('Balance brought forward', X.date + 2, y + 4.8)
  doc.text(T(num(st.opening)), R.bal, y + 4.8, { align: 'right' })
  y += 7

  if (st.rows.length === 0) {
    need(14); color(MUTED); font(9); doc.text('No transactions in this period.', W / 2, y + 9, { align: 'center' }); y += 14
  }
  st.rows.forEach((r, i) => {
    const descLines: string[] = doc.splitTextToSize(T(r.desc), descW).slice(0, 3)
    const refLines: string[] = doc.splitTextToSize(T(r.ref || '-'), refW).slice(0, 2)
    const lines = Math.max(descLines.length + (r.sub ? 1 : 0), refLines.length, 2)
    const h = Math.max(9, lines * 3.7 + 3.2)
    need(h)
    if (i % 2 === 0) { fill(ZEBRA); doc.rect(M, y, W - M * 2, h, 'F') }
    color(INK); font(8, true); doc.text(fmtDay(r.ts), X.date + 2, y + 4.6)
    color(MUTED); font(6.8); doc.text(fmtTime(r.ts), X.date + 2, y + 8.2)
    color(INK); font(8); doc.text(descLines, X.desc + 1, y + 4.6)
    if (r.sub) { color(MUTED); font(6.8); doc.text(T(`(${r.sub} - not counted)`), X.desc + 1, y + 4.6 + descLines.length * 3.7) }
    color(MUTED); font(7); doc.text(refLines, X.ref + 1, y + 4.6)
    font(8)
    if (r.debit != null) { color(r.counted ? RED : MUTED); doc.text(T(num(r.debit)), R.debit, y + 4.6, { align: 'right' }) }
    if (r.credit != null) { color(r.counted ? OK : MUTED); doc.text(T(num(r.credit)), R.credit, y + 4.6, { align: 'right' }) }
    color(INK); font(8, true); doc.text(T(num(r.balance)), R.bal, y + 4.6, { align: 'right' })
    stroke(LINE); doc.setLineWidth(0.15); doc.line(M, y + h, W - M, y + h)
    y += h
  })

  /* ── totals + closing */
  need(30)
  fill(GREEN); doc.rect(M, y, W - M * 2, 8, 'F')
  color([255, 255, 255]); font(8.5, true); doc.text('Totals for the period', X.date + 2, y + 5.4)
  doc.text(T(num(st.debits)), R.debit, y + 5.4, { align: 'right' })
  doc.text(T(num(st.credits)), R.credit, y + 5.4, { align: 'right' })
  doc.text(T(num(st.closing)), R.bal, y + 5.4, { align: 'right' })
  y += 8
  fill(ZEBRA); doc.rect(M, y, W - M * 2, 7, 'F')
  color(INK); font(8, true); doc.text('Closing balance', X.date + 2, y + 4.8)
  doc.text(T('NGN ' + num(st.closing)), R.bal, y + 4.8, { align: 'right' })
  y += 14
  color(MUTED); font(8, true); doc.text('*** END OF STATEMENT ***', W / 2, y, { align: 'center' })
  y += 7
  font(7.2)
  const notes = [
    st.truncated ? `Only the newest ${CAP} entries for this period are shown.` : '',
    st.estimated ? 'Balances are worked out from the transactions available to this app and are indicative for older periods.' : '',
    'Pending or failed transactions are listed for information and are not included in the balances or totals.',
    'If you notice anything you do not recognise, please contact TAKE A STEP Support.',
  ].filter(Boolean)
  notes.forEach(n => { const ls: string[] = doc.splitTextToSize(T(n), W - M * 2); need(ls.length * 3.6 + 2); doc.text(ls, M, y); y += ls.length * 3.6 + 1.5 })

  /* ── footer on every page */
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    stroke(GOLD); doc.setLineWidth(0.6); doc.line(M, H - 15, W - M, H - 15)
    color(MUTED); font(7)
    doc.text('This is a computer-generated statement and does not require a signature.', M, H - 10.5)
    doc.text(T(`${st.id}  |  Generated ${fmtStamp(st.generated)}`), M, H - 6.8)
    font(8, true); color(INK); doc.text(`Page ${p} of ${total}`, W - M, H - 10.5, { align: 'right' })
  }
  return doc
}
// PDF-BUILDER-END
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ═══════════════════════════ component */
export default function EStatementPanel() {
  const { summary, toast } = useDashboard()

  const u = summary.user as unknown as { full_name?: string; email?: string; id?: number | string; member_id?: number | string }
  const holder: Holder = { name: u?.full_name || 'Member', email: u?.email || '', memberId: String(u?.id ?? u?.member_id ?? '') }

  const [period, setPeriod] = useState<PeriodKey>('this_month')
  const [cFrom, setCFrom] = useState('')
  const [cTo, setCTo] = useState('')
  const [all, setAll] = useState<Norm[]>(() => normalise(summary.transactions as unknown as unknown[]))
  const [source, setSource] = useState<'full' | 'recent'>('recent')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<null | 'pdf' | 'share'>(null)
  const now = useMemo(() => new Date(), [])

  /* the only network call: try to get the complete history, otherwise keep what the dashboard already has */
  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const ep = ENDPOINTS as unknown as Record<string, string | undefined>
      const url = ep.transactions ?? ep.history ?? ep.statement
      if (url) {
        const res = await apiFetch<unknown>(url)
        const r = res as Record<string, unknown> | unknown[]
        const list = Array.isArray(r) ? r : ((r.transactions ?? r.data ?? r.items ?? r.results) as unknown[] | undefined)
        if (Array.isArray(list) && list.length) {
          const n = normalise(list)
          if (n.length) { setAll(n); setSource('full'); return }
        }
      }
    } catch { /* fall back below */ }
    setAll(normalise(summary.transactions as unknown as unknown[]))
    setSource('recent')
  }, [summary.transactions])

  useEffect(() => { void loadAll().finally(() => setLoading(false)) }, [loadAll])

  const [from, to] = useMemo(() => periodRange(period, cFrom, cTo, now), [period, cFrom, cTo, now])
  const st = useMemo(() => buildStatement(all, from, to, summary.wallet.balance, holder, now, source === 'recent'), [all, from, to, summary.wallet.balance, holder.name, holder.email, holder.memberId, now, source]) // eslint-disable-line react-hooks/exhaustive-deps

  const makePdf = async () => {
    const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), loadLogo()])
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    doc.setProperties({ title: `TAKE A STEP Account Statement ${st.id}`, subject: `${fmtDay(st.from)} - ${fmtDay(st.to)}`, author: 'TAKE A STEP' })
    drawStatementPdf(doc, st, holder, logo)
    return doc
  }
  const fileName = `TAKE_A_STEP_Statement_${ymd(st.from)}_to_${ymd(st.to)}.pdf`

  const download = async () => {
    setBusy('pdf')
    try { (await makePdf()).save(fileName); toast('Statement downloaded.') }
    catch { toast('Could not create the PDF. Please try again.', true) }
    finally { setBusy(null) }
  }
  const share = async () => {
    setBusy('share')
    try {
      const doc = await makePdf()
      const blob = doc.output('blob') as Blob
      const file = new File([blob], fileName, { type: 'application/pdf' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'TAKE A STEP Account Statement', text: `Statement ${st.id}`, files: [file] })
      else { doc.save(fileName); toast('Statement downloaded. Attach it in your preferred app to share.') }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast('Could not prepare the statement for sharing.', true)
    } finally { setBusy(null) }
  }

  const todayStr = ymd(now)

  return (
    <div className="es">
      <style>{CSS}</style>

      {/* controls */}
      <section className="es-bar">
        <div className="es-periods" role="tablist" aria-label="Statement period">
          {PERIODS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={period === k} className={`es-chip${period === k ? ' on' : ''}`}
              onClick={() => { setPeriod(k); if (k === 'custom' && !cFrom) { setCFrom(ymd(from)); setCTo(ymd(to)) } }}>{l}</button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="es-custom">
            <label>From<input type="date" className="es-field" value={cFrom} max={todayStr} onChange={e => setCFrom(e.target.value)} /></label>
            <label>To<input type="date" className="es-field" value={cTo} max={todayStr} onChange={e => setCTo(e.target.value)} /></label>
          </div>
        )}
        <div className="es-actions">
          <button type="button" className="es-btn primary" onClick={download} disabled={!!busy || loading}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></svg>
            {busy === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}
          </button>
          <button type="button" className="es-btn" onClick={share} disabled={!!busy || loading}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></svg>
            {busy === 'share' ? 'Preparing…' : 'Share'}
          </button>
        </div>
      </section>

      {source === 'recent' && !loading && <div className="es-warn" role="note">Only your most recent transactions are available here, so balances for older periods are indicative. The PDF says the same.</div>}

      {/* the statement */}
      <div className="es-scroll" aria-busy={loading}>
        <article className="es-paper" aria-label="Account statement">
          <header className="es-head">
            <div className="es-brand">
              <span className="es-logo"><img src="/images/logo.jpg" alt="" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /></span>
              <div><strong>TAKE A STEP</strong><small>Student &amp; Low-Income Earner Savings</small></div>
            </div>
            <div className="es-doc"><b>ACCOUNT STATEMENT</b><span>{st.id}</span></div>
          </header>
          <div className="es-gold" />

          <div className="es-info">
            <div><small>Account holder</small><strong>{holder.name}</strong>{holder.email && <em>{holder.email}</em>}<small className="gap">Account</small><strong>Main wallet · NGN</strong></div>
            <div><small>Statement period</small><strong>{fmtDay(st.from)} – {fmtDay(st.to)}</strong><small className="gap">Date generated</small><strong>{fmtStamp(st.generated)}</strong>{holder.memberId && <><small className="gap">Member ID</small><strong>#{holder.memberId}</strong></>}</div>
          </div>

          <div className="es-sum">
            <div><small>Opening balance</small><strong>{naira(st.opening)}</strong></div>
            <div><small>Total credits</small><strong className="cr">{naira(st.credits)}</strong><em>{st.nCredits} in</em></div>
            <div><small>Total debits</small><strong className="dr">{naira(st.debits)}</strong><em>{st.nDebits} out</em></div>
            <div className="end"><small>Closing balance</small><strong>{naira(st.closing)}</strong></div>
          </div>

          <p className="es-hint">Swipe sideways to see every column →</p>
          <div className="es-tablewrap">
            <table className="es-table">
              <thead><tr><th>Date</th><th>Description</th><th>Reference</th><th className="n">Debit</th><th className="n">Credit</th><th className="n">Balance</th></tr></thead>
              <tbody>
                <tr className="bf"><td colSpan={5}>Balance brought forward</td><td className="n">{num(st.opening)}</td></tr>
                {loading && <tr><td colSpan={6} className="empty">Loading your transactions…</td></tr>}
                {!loading && st.rows.length === 0 && <tr><td colSpan={6} className="empty">No transactions in this period.</td></tr>}
                {!loading && st.rows.map((r, i) => (
                  <tr key={i} className={r.counted ? '' : 'pend'}>
                    <td><b>{fmtDay(r.ts)}</b><small>{fmtTime(r.ts)}</small></td>
                    <td>{r.desc}{r.sub && <small className="tag">{r.sub} · not counted</small>}</td>
                    <td className="ref">{r.ref || '—'}</td>
                    <td className="n dr">{r.debit != null ? num(r.debit) : ''}</td>
                    <td className="n cr">{r.credit != null ? num(r.credit) : ''}</td>
                    <td className="n bal">{num(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="tot"><td colSpan={3}>Totals for the period</td><td className="n">{num(st.debits)}</td><td className="n">{num(st.credits)}</td><td className="n">{num(st.closing)}</td></tr>
              </tfoot>
            </table>
          </div>

          <p className="es-end">*** End of statement ***</p>
          <footer className="es-foot">
            {st.truncated && <p>Only the newest {CAP} entries for this period are shown.</p>}
            <p>Pending or failed transactions are listed for information and are not included in the balances or totals.</p>
            <p>This is a computer-generated statement and does not require a signature. If you notice anything you do not recognise, please contact TAKE A STEP Support.</p>
          </footer>
        </article>
      </div>
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with es- */
const CSS = `
.es{--g:#07552f;--g2:#0b6840;--y:#f4c542;--ink:#12261c;--muted:#66756b;--line:#d6e0da;--bg:#f4f8f5;--red:#b02018;--ok:#167449;font-family:'DM Sans',system-ui,sans-serif;color:var(--ink);padding:14px 14px 28px;display:grid;gap:12px}
.es *{box-sizing:border-box}
.es button{font:inherit;cursor:pointer}
.es-bar{display:grid;gap:10px;padding:12px;border:1px solid var(--line);border-radius:18px;background:#fff}
.es-periods{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;padding:2px}
.es-periods::-webkit-scrollbar{display:none}
.es-chip{flex:none;height:34px;padding:0 14px;border-radius:99px;border:1px solid var(--line);background:#fff;color:#33463b;font-weight:700;font-size:12.5px;transition:.15s}
.es-chip.on{background:var(--g);border-color:var(--g);color:#fff}
.es-custom{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.es-custom label{display:grid;gap:5px;font-size:11px;font-weight:700;color:var(--muted)}
.es-field{width:100%;height:42px;padding:0 12px;border:1.5px solid var(--line);border-radius:12px;background:#fff;font:600 14px inherit;color:var(--ink)}
.es-field:focus{outline:none;border-color:var(--g)}
.es-actions{display:grid;grid-template-columns:1.4fr 1fr;gap:10px}
.es-btn{display:flex;align-items:center;justify-content:center;gap:8px;height:46px;border-radius:14px;border:1.5px solid var(--line);background:#fff;color:var(--g);font-weight:800;font-size:13.5px}
.es-btn.primary{background:linear-gradient(135deg,var(--g),var(--g2));border-color:var(--g);color:#fff;box-shadow:0 8px 18px -10px rgba(7,85,47,.8)}
.es-btn:disabled{opacity:.6;cursor:wait}
.es-warn{padding:10px 12px;border-radius:12px;background:#fff7e0;border:1px solid #f0dc9a;color:#7a5a00;font-size:12px;line-height:1.5}
.es-scroll{border-radius:16px;overflow:hidden}
.es-paper{background:#fff;border:1px solid var(--line);border-radius:6px;box-shadow:0 18px 40px -26px rgba(4,40,23,.55);overflow:hidden}
.es-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px;background:linear-gradient(135deg,#064328,#0b6840);color:#fff}
.es-brand{display:flex;align-items:center;gap:11px;min-width:0}
.es-logo{width:44px;height:44px;border-radius:10px;background:#fff;display:grid;place-items:center;overflow:hidden;flex:none}
.es-logo img{width:100%;height:100%;object-fit:cover}
.es-brand strong{display:block;font:800 17px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.01em}
.es-brand small{display:block;font-size:10.5px;opacity:.8;margin-top:2px}
.es-doc{text-align:right}
.es-doc b{display:block;font:800 13px 'Plus Jakarta Sans',sans-serif;letter-spacing:.06em}
.es-doc span{display:block;margin-top:3px;font-size:10.5px;opacity:.85;font-variant-numeric:tabular-nums}
.es-gold{height:4px;background:var(--y)}
.es-info{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:16px 18px;border-bottom:1px solid var(--line)}
.es-info small{display:block;font-size:9.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.es-info small.gap{margin-top:11px}
.es-info strong{display:block;margin-top:3px;font:800 13px 'Plus Jakarta Sans',sans-serif;overflow-wrap:anywhere}
.es-info em{display:block;margin-top:2px;font-style:normal;font-size:11.5px;color:var(--muted);overflow-wrap:anywhere}
.es-sum{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:14px 18px}
.es-sum>div{padding:10px 11px;border:1px solid var(--line);border-radius:10px;background:#f6f9f6;min-width:0}
.es-sum>div.end{background:#ecf5ef;border-color:#cfe4d6}
.es-sum small{display:block;font-size:9.5px;font-weight:800;color:var(--muted);letter-spacing:.03em}
.es-sum strong{display:block;margin-top:4px;font:800 13px 'Plus Jakarta Sans',sans-serif;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.es-sum em{display:block;margin-top:2px;font-style:normal;font-size:10px;color:var(--muted)}
.cr{color:var(--ok)}.dr{color:var(--red)}
.es-hint{display:none;margin:0;padding:0 18px 6px;font-size:10.5px;color:var(--muted)}
.es-tablewrap{overflow-x:auto;-webkit-overflow-scrolling:touch;padding:0 18px 4px}
.es-table{width:100%;min-width:640px;border-collapse:collapse;font-size:12px}
.es-table th{background:var(--g);color:#fff;font-size:10.5px;font-weight:800;letter-spacing:.04em;text-align:left;padding:9px 8px;white-space:nowrap}
.es-table th:first-child{border-radius:8px 0 0 0}.es-table th:last-child{border-radius:0 8px 0 0}
.es-table td{padding:9px 8px;border-bottom:1px solid #e6eee9;vertical-align:top}
.es-table tbody tr:nth-child(even){background:#f7faf8}
.es-table td b{display:block;font-weight:800;white-space:nowrap}
.es-table td small{display:block;margin-top:2px;font-size:10px;color:var(--muted)}
.es-table td small.tag{color:#9b6800;font-weight:700}
.es-table .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.es-table .bal{font-weight:800}
.es-table .ref{font-size:10.5px;color:var(--muted);word-break:break-all;max-width:120px}
.es-table tr.bf td{background:#ecf5ef;font-weight:800}
.es-table tr.pend td{opacity:.65}
.es-table td.empty{text-align:center;color:var(--muted);padding:24px 8px}
.es-table tfoot td{background:var(--g);color:#fff;font-weight:800;padding:10px 8px;border:0}
.es-table tfoot td:first-child{border-radius:0 0 0 8px}.es-table tfoot td:last-child{border-radius:0 0 8px 0}
.es-end{margin:16px 0 4px;text-align:center;font-size:10.5px;font-weight:800;letter-spacing:.14em;color:var(--muted)}
.es-foot{padding:6px 18px 18px;display:grid;gap:5px}
.es-foot p{margin:0;font-size:10.5px;line-height:1.55;color:var(--muted)}
@media(max-width:620px){
  .es{padding:12px 10px 24px}
  .es-sum{grid-template-columns:1fr 1fr}
  .es-info{grid-template-columns:1fr}
  .es-hint{display:block}
  .es-head{padding:14px}
  .es-tablewrap{padding:0 10px 4px}
}
@media(prefers-reduced-motion:reduce){.es-chip{transition:none}}
`
