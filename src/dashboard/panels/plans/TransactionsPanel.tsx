import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ENDPOINTS, apiFetch } from '../../../api'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Transactions — React panel
   Port of transactions.php: everything the member has done, newest first.
   • hero: number of matching transactions + Saved / Withdrawn / Net saved
   • filters: search (plan, amount, type, status, reference), From / To dates,
     Account (shown when there is more than one), type chips with live counts
     (All / Saved / Withdrawn / Activity)
   • list grouped by day (Today / Yesterday / full date), 25 per page with a
     "← Newer · Page x of y · Older →" pager
   • tap a row → Transaction details → View Receipt (Share PNG / Download PDF)
   • Export CSV of the current filters (same columns as the PHP export, with
     the spreadsheet formula-injection guard)
   Read-only: it never changes data.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily for receipts)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA: tries a full list from your API (ENDPOINTS.transactions / .history /
   .statement) and otherwise falls back to the transactions already inside the
   dashboard summary. If your endpoint has a different name or shape, adjust
   `loadAll()` — it is the only place that touches the network.
   ════════════════════════════════════════════════════════════════════════ */

type Kind = 'in' | 'out' | 'info'
type KindFilter = 'all' | Kind

interface Item { key: string; ts: Date; kind: Kind; ico: string; label: string; title: string; source: string; amount: number | null; status: string; ref: string }

const PER_PAGE = 25
const CHIPS: [KindFilter, string][] = [['all', 'All'], ['in', 'Saved'], ['out', 'Withdrawn'], ['info', 'Activity']]
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** same event vocabulary as the PHP page (tx_norm) */
const KNOWN: Record<string, [Kind, string, string]> = {
  deposit: ['in', 'Saved', '💰'], withdrawal: ['out', 'Withdrawn', '💸'], created: ['info', 'Plan created', '📝'],
  paused: ['info', 'Plan paused', '⏸️'], resumed: ['info', 'Plan resumed', '▶️'], cancelled: ['info', 'Plan cancelled', '⚠️'],
  completed: ['info', 'Plan completed', '🎉'], missed: ['info', 'Auto-save missed (low balance)', '⏰'],
  auto_on: ['info', 'Auto-save turned on', '⚡'], auto_off: ['info', 'Auto-save turned off', '✋'],
  transfer_out: ['out', 'Money sent', '📤'], transfer_in: ['in', 'Money received', '📥'],
  auto: ['in', 'Auto-save', '🔁'], in: ['in', 'Money in', '⬆️'], out: ['out', 'Money out', '⬇️'],
}

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const timeTxt = (d: Date) => d.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
const fullStamp = (d: Date) => `${d.toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${timeTxt(d)}`
const dayLabel = (d: string, today: string, yest: string) =>
  d === today ? 'Today' : d === yest ? 'Yesterday' : parseYmd(d).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const hash8 = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(16).padStart(8, '0').toUpperCase() }
const isDone = (s: string) => ['', 'completed', 'success', 'successful', 'paid', 'done'].includes(s.trim().toLowerCase())

/** accept whatever the API / dashboard summary gives us and turn it into one shape (tx_norm) */
function normalise(list: unknown[]): Item[] {
  const out: Item[] = []
  list.forEach((raw, i) => {
    const x = raw as Record<string, unknown>
    const dateRaw = String(x.date ?? x.created_at ?? x.createdAt ?? x.timestamp ?? '')
    const ts = new Date(dateRaw.includes('T') ? dateRaw : dateRaw.replace(' ', 'T'))
    if (!dateRaw || isNaN(+ts)) return
    const rawType = String(x.type ?? x.direction ?? x.kind ?? '').toLowerCase().trim()
    let amt = Number(String(x.amount ?? 0).replace(/,/g, '')) || 0
    let kind: Kind, label: string, ico: string
    const k = KNOWN[rawType]
    if (k) [kind, label, ico] = k
    else {
      label = rawType ? ucfirst(rawType.replace(/[_-]/g, ' ')) : 'Transaction'
      if (rawType && /(withdraw|debit|payout|payment|purchase|transfer|cash.?out|charge)/.test(rawType)) kind = 'out'
      else if (rawType && /(deposit|credit|fund|saving|saved|top.?up|refund|bonus|received|cash.?in)/.test(rawType)) kind = 'in'
      else if (!rawType) kind = amt < 0 ? 'out' : 'in'
      else kind = 'info'
      ico = kind === 'in' ? '⬆️' : kind === 'out' ? '⬇️' : '🧾'
    }
    if (amt < 0) { amt = Math.abs(amt); if (kind === 'in') kind = 'out' }
    const desc = String(x.title ?? x.description ?? x.narration ?? x.plan_name ?? (k && !['in', 'out'].includes(rawType) ? '' : x.label) ?? '').trim()
    const title = desc || label
    const source = String(x.source ?? x.account ?? 'Wallet').trim() || 'Wallet'
    const status = String(x.status ?? '').trim()
    const ref = String(x.reference ?? x.ref ?? x.id ?? '').trim()
    out.push({ key: `${ref}|${ts.getTime()}|${i}`, ts, kind, ico, label, title, source, amount: kind === 'info' && amt === 0 ? null : amt, status, ref })
  })
  return out.sort((a, b) => +b.ts - +a.ts)
}

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 16, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}
const KindIc = ({ kind, size = 18 }: { kind: Kind; size?: number }) =>
  kind === 'in' ? <Ic size={size} sw={2.3}><path d="M17 7 7 17M7 8v9h9" /></Ic>
    : kind === 'out' ? <Ic size={size} sw={2.3}><path d="M7 17 17 7M8 7h9v9" /></Ic>
      : <Ic size={size} sw={2}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Ic>

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="tx-modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="tx-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="tx-dhead"><h3>{title}</h3><button type="button" className="tx-x" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  )
}

/* ═══════════════════════════ component */
export default function TransactionsPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { summary, toast, openPanel } = useDashboard()

  const [all, setAll] = useState<Item[]>(() => normalise(summary.transactions as unknown as unknown[]))
  const [source, setSource] = useState<'full' | 'recent'>('recent')
  const [loading, setLoading] = useState(true)

  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [src, setSrc] = useState('all')
  const [kind, setKind] = useState<KindFilter>('all')
  const [page, setPage] = useState(1)

  const [menu, setMenu] = useState(false)
  const [sel, setSel] = useState<Item | null>(null)
  const [modal, setModal] = useState<null | 'details' | 'receipt'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  /* the only network call: try to get the complete history, otherwise keep what the dashboard already has */
  const loadAll = useCallback(async () => {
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

  /* menu: close on outside click */
  useEffect(() => {
    if (!menu) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menu])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('tx-fonts')) return
    const l = document.createElement('link')
    l.id = 'tx-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(l)
  }, [])

  const now = useMemo(() => new Date(), [])
  const todayStr = ymd(now), yestStr = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))

  const sources = useMemo(() => Array.from(new Set(all.map(i => i.source))).sort(), [all])

  /* filters, in the same order as the PHP: date + account + search first, THEN the type chip (so chip counts stay meaningful) */
  const base = useMemo(() => {
    let lo = from, hi = to
    if (lo && hi && lo > hi) [lo, hi] = [hi, lo]
    const needle = q.trim().toLowerCase().slice(0, 60)
    return all.filter(i => {
      const d = ymd(i.ts)
      if (lo && d < lo) return false
      if (hi && d > hi) return false
      if (src !== 'all' && i.source !== src) return false
      if (needle) {
        const hay = `${i.title} ${i.label} ${i.source} ${i.status} ${i.ref} ${i.amount != null ? `${i.amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} ${i.amount}` : ''}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [all, from, to, src, q])

  const cnt = useMemo(() => {
    const c = { all: base.length, in: 0, out: 0, info: 0 }
    let sumIn = 0, sumOut = 0
    for (const i of base) { c[i.kind]++; if (i.kind === 'in') sumIn += i.amount ?? 0; if (i.kind === 'out') sumOut += i.amount ?? 0 }
    return { ...c, sumIn, sumOut }
  }, [base])

  const items = useMemo(() => (kind === 'all' ? base : base.filter(i => i.kind === kind)), [base, kind])
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE))
  const cur = Math.min(page, pages)
  const slice = items.slice((cur - 1) * PER_PAGE, cur * PER_PAGE)
  const groups = useMemo(() => {
    const g: [string, Item[]][] = []
    for (const i of slice) {
      const d = ymd(i.ts)
      const last = g[g.length - 1]
      if (last && last[0] === d) last[1].push(i); else g.push([d, [i]])
    }
    return g
  }, [slice])
  const filtersOn = !!(q.trim() || from || to || src !== 'all' || kind !== 'all')

  const reset = () => { setQ(''); setFrom(''); setTo(''); setSrc('all'); setKind('all'); setPage(1) }
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1) }

  const signed = (i: Item) => (i.amount == null ? '—' : `${i.kind === 'in' ? '+' : i.kind === 'out' ? '−' : ''}${fmt(i.amount)}`)
  const refOf = (i: Item) => i.ref || `TRX-${hash8(`${i.ts.toISOString()}${i.title}${i.amount ?? 0}`)}`
  const statusOf = (i: Item) => i.status || 'Completed'

  const open = (i: Item) => { setSel(i); setModal('details') }

  /* ───────── CSV export (current filters, same columns as the PHP export) */
  const exportCsv = () => {
    const safe = (v: string) => (v !== '' && '=+-@\t\r'.includes(v[0]) ? `'${v}` : v)
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [['Date', 'Time', 'Source', 'Type', 'Description', 'Amount (NGN)', 'Direction', 'Status', 'Reference']]
    for (const i of items) {
      lines.push([
        ymd(i.ts), `${pad(i.ts.getHours())}:${pad(i.ts.getMinutes())}`, safe(i.source), safe(i.label), safe(i.title),
        i.amount == null ? '' : i.amount.toFixed(2), i.kind === 'in' ? 'Saved' : i.kind === 'out' ? 'Withdrawn' : 'Activity', safe(i.status), safe(i.ref),
      ])
    }
    const csv = '\uFEFF' + lines.map(r => r.map(cell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = `transactions-${todayStr}.csv`; document.body.appendChild(a); a.click(); a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    toast(`Exported ${items.length} transaction${items.length === 1 ? '' : 's'}.`)
  }

  /* ───────── receipt export */
  const receiptName = (ext: string) => `TAKE_A_STEP_Receipt_${(sel ? refOf(sel) : 'transaction').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`
  const receiptCanvas = async () => {
    if (!receiptRef.current) throw new Error('Receipt not found')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, {
      scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
      onclone: doc => { const el = doc.querySelector('.tx-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
    })
  }
  const saveBlob = (blob: Blob, n: string) => {
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = n; document.body.appendChild(a); a.click(); a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  const shareReceipt = async () => {
    if (!sel) return
    setExporting('share')
    try {
      const canvas = await receiptCanvas()
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png', 1))
      if (!blob) throw new Error('No image')
      const file = new File([blob], receiptName('png'), { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'TAKE A STEP Transaction Receipt', text: 'Transaction receipt from TAKE A STEP.', files: [file] })
      else { saveBlob(blob, receiptName('png')); toast('Receipt image saved. Attach it in WhatsApp or your preferred app to share.') }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast('Unable to prepare the receipt for sharing. Please try again.', true)
    } finally { setExporting(null) }
  }
  const downloadReceipt = async () => {
    if (!sel) return
    setExporting('pdf')
    try {
      const canvas = await receiptCanvas()
      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5', compress: true })
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), m = 10
      const ratio = canvas.width / canvas.height
      let w = pw - m * 2, h = w / ratio
      if (h > ph - m * 2) { h = ph - m * 2; w = h * ratio }
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pw - w) / 2, m, w, h, undefined, 'FAST')
      pdf.save(receiptName('pdf'))
    } catch { toast('Could not create the PDF receipt. Please try again.', true) } finally { setExporting(null) }
  }

  const supportGo = () => (onSupport ? onSupport() : openPanel('support'))

  /* ═════════ render */
  return (
    <div className="tx">
      <style>{CSS}</style>

      {/* hero */}
      <section className="tx-hero">
        <div className="tx-deco" />
        <div className="tx-top"><span className="tx-tag">{filtersOn ? 'Matching filters' : 'All activity'}</span></div>
        <div className="tx-big">{cnt.all.toLocaleString('en-NG')}<span className="tx-unit"> transaction{cnt.all === 1 ? '' : 's'}</span></div>
        <div className="tx-stats three">
          <div className="tx-stat"><small>Saved</small><strong>{fmt(cnt.sumIn)}</strong></div>
          <div className="tx-stat"><small>Withdrawn</small><strong>{fmt(cnt.sumOut)}</strong></div>
          <div className="tx-stat"><small>Net saved</small><strong>{fmt(cnt.sumIn - cnt.sumOut)}</strong></div>
        </div>
      </section>

      {source === 'recent' && !loading && <div className="tx-warn" role="note">Showing the most recent transactions available here. Older history may not appear.</div>}

      {/* filter + search */}
      <section className="tx-card">
        <div className="tx-card-h"><i /> Filter &amp; search</div>
        <div className="tx-search">
          <Ic size={18}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Ic>
          <input className="tx-field" type="search" maxLength={60} placeholder="Search plan, amount or type" value={q} onChange={e => change(setQ)(e.target.value)} />
        </div>
        <div className="tx-row">
          <div><label>From<input className="tx-field" type="date" value={from} max={todayStr} onChange={e => change(setFrom)(e.target.value)} /></label></div>
          <div><label>To<input className="tx-field" type="date" value={to} max={todayStr} onChange={e => change(setTo)(e.target.value)} /></label></div>
        </div>
        {sources.length > 1 && (
          <div className="tx-row one"><div><label>Account
            <select className="tx-field" value={src} onChange={e => change(setSrc)(e.target.value)}>
              <option value="all">All accounts</option>
              {sources.map(s => <option key={s} value={s}>{s}</option>)}
            </select></label></div></div>
        )}
        <div className="tx-btns">
          {filtersOn && <button type="button" className="tx-btn sec" onClick={reset}>Reset filters</button>}
          <button type="button" className="tx-btn" onClick={exportCsv} disabled={items.length === 0}>Export CSV</button>
        </div>
        <nav className="tx-chips" aria-label="Filter by type">
          {CHIPS.map(([k, lab]) => (
            <button key={k} type="button" className={`tx-fchip${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => { setKind(k); setPage(1) }}>
              {k !== 'all' && <KindIc kind={k} size={14} />} {lab} <b>{cnt[k].toLocaleString('en-NG')}</b>
            </button>
          ))}
        </nav>
      </section>

      {/* list */}
      <section className="tx-list" aria-label="Transactions" aria-busy={loading}>
        {loading ? (
          <div className="tx-empty"><b>Loading your transactions…</b></div>
        ) : all.length === 0 ? (
          <div className="tx-empty"><div className="tx-empty-ico"><KindIc kind="info" size={26} /></div><b>No transactions yet</b>When you save, withdraw or change a plan, it will show up here.</div>
        ) : slice.length === 0 ? (
          <div className="tx-empty"><div className="tx-empty-ico"><KindIc kind="info" size={26} /></div><b>{filtersOn ? 'Nothing matches your filters' : 'No transactions yet'}</b>{filtersOn ? 'Try a different date range or clear the search.' : 'When you save, withdraw or change a plan, it will show up here.'}</div>
        ) : (
          <>
            {groups.map(([d, list]) => (
              <div key={d}>
                <div className="tx-day">{dayLabel(d, todayStr, yestStr)}</div>
                {list.map(i => (
                  <button type="button" key={i.key} className={`tx-li ${i.kind}`} onClick={() => open(i)}>
                    <span className="tx-ico"><KindIc kind={i.kind} /></span>
                    <span className="tx-main">
                      <span className="tx-t">{i.title}</span>
                      <span className="tx-s"><span className="tx-pill">{i.source}</span><span className="dot" />{timeTxt(i.ts)}</span>
                    </span>
                    <span className="tx-amt-wrap">
                      <span className={`tx-amt ${i.kind}`}>{signed(i)}</span>
                      <span className="tx-amt-sub">{i.label}</span>
                    </span>
                    <svg className="tx-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                ))}
              </div>
            ))}
            <div className="tx-pager">
              <button type="button" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>← Newer</button>
              <em>Page {cur} of {pages}</em>
              <button type="button" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>Older →</button>
            </div>
          </>
        )}
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="tx-m">
          <div className="tx-dd tx-dd-pin" ref={menuRef}>
            <button type="button" className={`tx-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(m => !m)}><i /></button>
            <div className={`tx-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="tx-hitem" role="menuitem" onClick={() => { setMenu(false); exportCsv() }} disabled={items.length === 0}>
                <span className="tx-hic"><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic></span><span>Export CSV</span>
              </button>
              <button type="button" className="tx-hitem" role="menuitem" onClick={() => { setMenu(false); supportGo() }}>
                <span className="tx-hic y"><Ic><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></Ic></span><span>Support</span>
              </button>
            </div>
          </div>

          {/* details */}
          <Modal open={modal === 'details' && !!sel} onClose={() => setModal(null)} title="Transaction details">
            {sel && (
              <div className="tx-dbody" style={{ padding: 16 }}>
                <div className={`tx-ico-lg ${sel.kind}`}>{sel.ico}</div>
                <div className="tx-status-wrap"><span className={`tx-status${isDone(statusOf(sel)) ? '' : ' warn'}`}>{isDone(statusOf(sel)) ? 'Successful' : statusOf(sel)}</span></div>
                <div className={`tx-bigamt ${sel.kind}`}>{signed(sel)}</div>
                <div className="tx-badge-wrap"><span className={`tx-badge ${sel.kind}`}>{sel.kind === 'in' ? 'Saved' : sel.kind === 'out' ? 'Withdrawn' : 'Activity'}</span></div>
                <div className="tx-dcard">
                  <div className="tx-drow"><span>Description</span><strong>{sel.title}</strong></div>
                  <div className="tx-drow"><span>Type</span><strong>{sel.label}</strong></div>
                  <div className="tx-drow"><span>Account</span><strong>{sel.source}</strong></div>
                  <div className="tx-drow"><span>Date</span><strong>{fullStamp(sel.ts)}</strong></div>
                  <div className="tx-drow"><span>Reference</span><strong>{refOf(sel)}</strong></div>
                  <div className="tx-drow"><span>Status</span><strong>{statusOf(sel)}</strong></div>
                </div>
                <button type="button" className="tx-support" onClick={() => { setModal(null); supportGo() }}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>Customer Support<small>Any questions about this transaction?</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="tx-go" onClick={() => setModal('receipt')}>View Receipt</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!sel} onClose={() => setModal('details')} title="Transaction Receipt">
            {sel && (
              <div className="tx-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="tx-receipt" ref={receiptRef}>
                  <div className="tx-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="tx-r-logo">TAKE A STEP</div>
                  </div>
                  <div className="tx-r-big">{signed(sel)}</div>
                  <div className="tx-r-sub">{fullStamp(sel.ts)}</div>
                  <div className="tx-r-row"><span>Type</span><strong>{sel.label}</strong></div>
                  <div className="tx-r-row"><span>Amount</span><strong>{sel.amount == null ? '—' : fmt(sel.amount)}</strong></div>
                  <div className="tx-r-row"><span>Account</span><strong>{sel.source}</strong></div>
                  <div className="tx-r-row"><span>Reference</span><strong>{refOf(sel)}</strong></div>
                  <div className="tx-r-row"><span>Date</span><strong>{fullStamp(sel.ts)}</strong></div>
                  <div className="tx-r-row"><span>Status</span><strong>{statusOf(sel)}</strong></div>
                </div>
                <div className="tx-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>Share</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>Download</span></button>
                </div>
              </div>
            )}
          </Modal>
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with tx- */
const CSS = `
.tx,.tx-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.tx{max-width:760px;margin:0 auto;padding-bottom:100px}
.tx *,.tx-m *{box-sizing:border-box}
.tx h3,.tx h4,.tx-m h3{margin:0}
.tx button,.tx-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.tx button:focus-visible,.tx-m button:focus-visible,.tx-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.tx-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.tx-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.tx-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.tx-dd{position:relative}
.tx-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.tx-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.tx-burger i,.tx-burger i:before,.tx-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.tx-burger i{position:relative}
.tx-burger i:before,.tx-burger i:after{content:"";position:absolute;left:0}
.tx-burger i:before{top:-6px}.tx-burger i:after{top:6px}
.tx-burger.on{background:var(--yl);border-color:var(--yb)}
.tx-burger.on i{background:transparent}
.tx-burger.on i:before{top:0;transform:rotate(45deg)}
.tx-burger.on i:after{top:0;transform:rotate(-45deg)}
.tx-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.tx-hpanel.open{opacity:1;visibility:visible;transform:none}
.tx-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.tx-hitem:hover{background:var(--p)}
.tx-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.tx-hic.y{background:#fff3cf;color:#8a6200}
.tx-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.tx-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.tx-menu.open{display:grid}
.tx-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.tx-menu button:hover{background:var(--p);color:var(--g)}
.tx-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.tx-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.tx-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.tx-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.tx-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.tx-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.tx-hero>*:not(.tx-deco){position:relative;z-index:1}
.tx-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.tx-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.tx-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.tx-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.tx-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.tx-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.tx-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.tx-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.tx-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-stat:first-child strong{color:#ffe08a}
.tx-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.tx-next small{color:#ffffffc9;font-size:11px}
.tx-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.tx-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:txpulse 2s ease-out infinite}
@keyframes txpulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.tx-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.tx-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.tx-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.tx-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.tx-anytime:before{content:"💡";flex:none}
.tx-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.tx-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.tx-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.tx-w-main:hover{transform:translateY(-1px)}
.tx-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.tx-w-sec:hover{background:#e0f0e6}

.tx-recent{margin-top:16px}
.tx-rt{margin:0 4px 9px}
.tx-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.tx-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.tx-strip::-webkit-scrollbar{display:none}
.tx-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.tx-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-it.in .tx-it-a{color:#167449}
.tx-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.tx-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.tx-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.tx-h3+.tx-sub+.tx-q{margin-top:0}
.tx-chips{display:flex;flex-wrap:wrap;gap:8px}
.tx-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.tx-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.tx-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.tx-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.tx-money{position:relative}
.tx-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.tx-money .tx-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.tx-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.tx-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.tx-quick button:hover,.tx-quick button.on{background:#ffefba;border-style:solid}
.tx-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.tx-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.tx-sum-row+.tx-sum-row{border-top:1px dashed #e0e9e2}
.tx-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.tx-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.tx-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.tx-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.tx-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.tx-go:hover{transform:translateY(-1px)}
.tx-go.tx-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.tx-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.tx-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.tx-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.tx-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.tx-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.tx-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.tx-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.tx-plan.paused{border-left-color:#d5ddd8;background:#fff}
.tx-plan.completed{border-left-color:#7fa3de}
.tx-plan+.tx-plan{margin-top:10px}
.tx-plan-top{display:flex;align-items:center;gap:10px}
.tx-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.tx-plan-main{min-width:0;flex:1}
.tx-plan-name{font-size:13px;font-weight:800}
.tx-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.tx-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.tx-due{font-size:10px;font-weight:700;color:var(--g)}
.tx-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.tx-st.paused{background:#fff4d9;color:#9b6800}
.tx-st.completed{background:#eaf0fb;color:#2a55a0}
.tx-st.cancelled{background:#fdecea;color:#b42318}
.tx-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.tx-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.tx-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.tx-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-pst.gold{background:var(--yl);border-color:var(--yb)}
.tx-pst.gold strong{color:#7a5600}
.tx-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.tx-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.tx-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.tx-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.tx-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.tx-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.tx-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:txpop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes txpop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.tx-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.tx-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.tx-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.tx-dbody{overflow-y:auto;padding:6px 18px 20px}
.tx-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.tx-h:hover{background:#f8faf8}
.tx-h:last-child{border-bottom:0}
.tx-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.tx-h.in .tx-h-ico{background:#e8f5ed}
.tx-h-main{min-width:0;flex:1}
.tx-h-t{font-size:12.5px;font-weight:700}
.tx-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.tx-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.tx-h.in .tx-h-amt{color:#167449}
.tx-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.tx-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.tx-crow:last-child{border-bottom:0}
.tx-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.tx-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.tx-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.tx-cbtns{display:flex;gap:10px;margin-top:18px}
.tx-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.tx-cbtns .no{background:#f0f3f0;color:#4f5d54}
.tx-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.tx-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.tx-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.tx-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.tx-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.tx-csub{margin-top:5px;color:var(--muted);font-size:12px}

.tx-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.tx-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.tx-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.tx-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:txbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.tx-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.tx-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:txpulse2 1.6s .5s ease-out 2}
.tx-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes txpulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.tx-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:txdraw .45s .25s ease forwards}
@keyframes txdraw{to{stroke-dashoffset:0}}
@keyframes txbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.tx-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.tx-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.tx-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.tx-rbtns{width:100%}
.tx-res .tx-go{margin-top:18px}
.tx-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.tx-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:txconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes txconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.tx-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:txspin .9s linear infinite}
@keyframes txspin{to{transform:rotate(360deg)}}

.tx-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:txnet .3s ease}
.tx-net.ok{border-color:#cfe8d8}
.tx-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.tx-net.ok .tx-net-i{background:#e8f5ed}
.tx-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.tx-net b{display:block;color:#b42318;font-size:12.5px}
.tx-net.ok b{color:#126b3f}
.tx-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes txnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.tx-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.tx-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.tx-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.tx-stat-card.green{background:var(--p);border-color:#d6e8dc}
.tx-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.tx-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.tx-stat-card.gold strong{color:#7a5600}
.tx-stat-card.green strong{color:var(--g)}
.tx-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.tx-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.tx-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.tx-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.tx-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.tx-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.tx-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.tx-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.tx-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.tx-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.tx-chart-bar.current .tx-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.tx-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.tx-chart-bar.current .tx-chart-lbl{color:var(--g);font-weight:800}
.tx-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.tx-chart-bar:hover .tx-chart-tip,.tx-chart-bar.sel .tx-chart-tip{opacity:1}

.tx-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.tx-faq:last-child{border-bottom:0}
.tx-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.tx-faq summary::-webkit-details-marker{display:none}
.tx-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.tx-faq[open] summary:after{content:"−"}
.tx-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.tx-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.tx-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.tx-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.tx-drow span:first-child{color:#8b968f}
.tx-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.tx-drow.total strong{color:var(--g);font-size:14.5px}
.tx-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.tx-support:hover{background:#f8faf8}
.tx-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.tx-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.tx-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.tx-support>svg{color:#cbd5cd}

.tx-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.tx-receipt:before,.tx-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.tx-receipt:before{left:-6px;background-position:right 0}
.tx-receipt:after{right:-6px}
.tx-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.tx-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.tx-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.tx-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.tx-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.tx-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.tx-r-row:last-child{border-bottom:0}
.tx-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.tx-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.tx-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.tx-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.tx-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .tx-modal{padding:16px}
  .tx-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .tx-res{max-width:none}
  .tx-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .tx-card{padding:15px;border-radius:20px}
  .tx-hero{padding:16px 15px 17px;border-radius:20px}
  .tx-wbtns{grid-template-columns:1fr 1fr}
  .tx-w-main{grid-column:1/-1}
  .tx-it{flex-basis:calc((100% - 10px)/2)}
  .tx-fab span{display:none}
  .tx-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .tx-pstats{grid-template-columns:1fr 1fr}
  .tx-pstats .tx-pst:last-child{grid-column:1/-1}
  .tx-big{font-size:27px}
  .tx-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.tx *,.tx-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.tx-conf{display:none}}

/* ---- Transactions specifics (from transactions.php) ---- */
.tx-card-h{display:flex;align-items:center;gap:8px;margin:0 0 12px;font:800 13px 'Plus Jakarta Sans','DM Sans',sans-serif}
.tx-card-h i{width:4px;height:14px;border-radius:4px;background:linear-gradient(180deg,var(--y),var(--yd))}
.tx-search{position:relative}
.tx-search svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#8a978f;pointer-events:none}
.tx-search .tx-field{padding-left:42px}
.tx-row{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.tx-row label{display:block;margin-bottom:6px;color:var(--muted);font-size:10.5px;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
.tx-btns{display:flex;gap:8px;margin-top:14px}
.tx-btn{flex:1;min-height:46px;border:0;border-radius:14px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13px 'DM Sans',sans-serif;cursor:pointer;text-align:center;text-decoration:none;display:inline-grid;place-items:center}
.tx-btn.sec{background:#f0f3f0;color:#4f5d54}
.tx-list{margin-top:14px;padding:6px 10px 14px;border:1px solid var(--line);border-radius:20px;background:var(--card);box-shadow:0 8px 24px -20px #12301f55}
.tx-day{display:flex;align-items:center;gap:10px;margin:16px 6px 8px;color:var(--muted);font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}
.tx-day:before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:var(--y)}
.tx-day:first-child{margin-top:8px}
.tx-ico{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:14px;background:#f0f3f0}
.tx-ico svg{width:20px;height:20px}
.tx-it.in .tx-ico{background:#e6f6ec;color:#167449}
.tx-it.out .tx-ico{background:#fff6df;color:#a86b00}
.tx-it.info .tx-ico{background:#eef1f5;color:#4a5d72}
.tx-main{min-width:0;flex:1}
.tx-t{display:block;font-size:13px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-s{display:flex;align-items:center;gap:6px;margin-top:4px;color:var(--muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-s .dot{width:3px;height:3px;border-radius:50%;background:#c5cec8;flex:none}
.tx-pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:99px;background:#f0f3f0;font-size:9.5px;font-weight:800;color:#66756b}
.tx-amt-wrap{flex:none;text-align:right}
.tx-amt{display:block;font:800 13.5px 'Plus Jakarta Sans','DM Sans',sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--muted)}
.tx-amt.in{color:#167449}.tx-amt.out{color:#a86b00}
.tx-amt-sub{display:block;margin-top:3px;font-size:10px;color:#a0aaa4;font-weight:600}
.tx-arr{flex:none;color:#d0d8d2;margin-left:2px}
.tx-empty-ico{width:64px;height:64px;margin:0 auto 14px;display:grid;place-items:center;border-radius:20px;background:var(--p);color:var(--g)}
.tx-pager{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding:8px 4px}
.tx-pager a,.tx-pager span.dis{min-width:100px;padding:12px 14px;border-radius:14px;text-align:center;font:800 12px 'DM Sans',sans-serif;text-decoration:none}
.tx-pager a{background:var(--g);color:#fff}
.tx-pager span.dis{background:#f0f3f0;color:#b2bcb5}
.tx-pager em{font-style:normal;color:var(--muted);font-size:11.5px;font-weight:700}
.tx-dlg{width:min(100%,420px);max-height:min(86vh,720px);overflow:auto;background:#fff;border-radius:22px;box-shadow:0 28px 80px #00190d40;animation:txpop .26s cubic-bezier(.2,.8,.2,1)}
.tx-dh{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid #f0f3f0;background:linear-gradient(120deg,#f6fbf7,#fff)}
.tx-dh h3{margin:0;font:800 15px 'Plus Jakarta Sans','DM Sans',sans-serif}
.tx-body{padding:18px}
.tx-status{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;background:#e8f5ed;color:#167449;font-size:11.5px;font-weight:800}
.tx-status.out{background:#fff6df;color:#a86b00}
.tx-status.info{background:#eef1f5;color:#4a5d72}
.tx-status-wrap{text-align:center}
.tx-badge{display:block;text-align:center;margin-bottom:16px;color:var(--muted);font-size:12px;font-weight:600}
.tx-panel{border:1px solid var(--line);border-radius:16px;padding:4px 14px;background:#fafcfb}
.tx-d{display:flex;justify-content:space-between;gap:14px;padding:12px 0;border-bottom:1px solid #eef2ef;font-size:12.5px;color:#66756b}
.tx-d:last-child{border-bottom:0}
.tx-d strong{color:var(--ink);text-align:right;word-break:break-word;font-weight:700}
.tx-ico-lg{width:56px;height:56px;margin:0 auto 10px;display:grid;place-items:center;border-radius:18px;background:#e8f5ed;color:#167449}
.tx-ico-lg.out{background:#fff6df;color:#a86b00}
.tx-ico-lg.info{background:#eef1f5;color:#4a5d72}
.tx-ico-lg svg{width:26px;height:26px}
.tx-li{display:flex;align-items:center;gap:12px;width:100%;padding:12px 10px;margin-bottom:2px;border:0;border-radius:16px;background:transparent;text-align:left;font:inherit;color:inherit;cursor:pointer}
.tx-li:hover{background:#f6faf7}
.tx-li.in .tx-ico{background:#e6f6ec;color:#167449}
.tx-li.out .tx-ico{background:#fff6df;color:#a86b00}
.tx-li.info .tx-ico{background:#eef1f5;color:#4a5d72}
.tx-empty{padding:40px 16px;text-align:center;color:var(--muted);font-size:12.5px;line-height:1.7}
.tx-empty b{display:block;margin-bottom:6px;color:var(--ink);font-size:15px;font-weight:800}
.tx-unit{font:600 13px 'DM Sans',sans-serif;opacity:.8}
.tx-stats.three{grid-template-columns:repeat(3,1fr)}
.tx-stats.three .tx-stat strong{font-size:12.5px}
.tx-warn{padding:10px 12px;border-radius:12px;background:#fff7e0;border:1px solid #f0dc9a;color:#7a5a00;font-size:12px;line-height:1.5;margin:0 0 10px}
.tx-fchip{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 13px;border-radius:99px;border:1px solid var(--line);background:#fff;color:#33463b;font-weight:700;font-size:12.5px;white-space:nowrap;cursor:pointer}
.tx-fchip b{padding:1px 7px;border-radius:99px;background:#eef3ef;font-size:11px}
.tx-fchip.on{background:var(--g);border-color:var(--g);color:#fff}
.tx-fchip.on b{background:rgba(255,255,255,.22);color:#fff}
.tx-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin-top:12px;padding:2px}
.tx-chips::-webkit-scrollbar{display:none}
.tx-row label,.tx-search+.tx-row label{display:grid;gap:5px;font-size:11px;font-weight:700;color:var(--muted)}
.tx-row.one{grid-template-columns:1fr}
.tx-btn{cursor:pointer}
.tx-btn:disabled{opacity:.5;cursor:not-allowed}
.tx-pager button{border:0;background:none;font:800 12.5px 'DM Sans',sans-serif;color:var(--g);cursor:pointer;padding:8px 4px}
.tx-pager button:disabled{color:#a5b1a9;cursor:not-allowed}
.tx-it{width:100%;border:0;background:#fff;text-align:left;font:inherit;cursor:pointer}
.tx-chev{color:#a5b1a9;flex:none}
.tx-ico-lg{width:64px;height:64px;margin:4px auto 10px;display:grid;place-items:center;border-radius:50%;font-size:28px;background:#eef3ef}
.tx-ico-lg.in{background:#e8f5ed}.tx-ico-lg.out{background:#fdecea}
.tx-status.warn{background:#fff4d9;color:#9b6800}
.tx-bigamt{text-align:center;font:800 28px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin:6px 0}
.tx-bigamt.in{color:#167449}.tx-bigamt.out{color:#b02018}
.tx-badge-wrap{text-align:center;margin-bottom:14px}
.tx-badge{display:inline-block;padding:4px 12px;border-radius:99px;font-size:11px;font-weight:800;background:#eef3ef;color:#33463b}
.tx-badge.in{background:#e8f5ed;color:#167449}.tx-badge.out{background:#fdecea;color:#b02018}
@media(max-width:380px){.tx-stats.three{grid-template-columns:1fr}}
`
