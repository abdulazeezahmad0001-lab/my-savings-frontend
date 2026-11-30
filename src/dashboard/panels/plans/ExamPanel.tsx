import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · School & Exam — React panel (same design language as the other panels)

   Buy JAMB, WAEC, NECO and NABTEB PINs / tokens. Features: exam-body logos,
   product list with prices, quantity (result checkers), JAMB profile code,
   +234 phone for delivery, beneficiaries (save candidates), hamburger menu
   (language + history), history → details → receipt (share PNG / download PDF)
   with the PIN(s) + copy buttons, hide balance, offline banner, confirm +
   processing + result.

   Needs:  npm i html2canvas jspdf
   Logos:  /public/images/exams/{jamb,waec,neco,nabteb}.png

   SAMPLE DATA / MOCKS — replace before launch:
   • PRODUCTS (names, prices, which need a profile code) → your provider's real catalogue
   • `mockPins` → the real PIN / serial returned by your provider after payment
   DATA LAYER: localStorage for now; swap `doBuy` for a real call.
   ════════════════════════════════════════════════════════════════════════ */

type Body = 'JAMB' | 'WAEC' | 'NECO' | 'NABTEB'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Product { id: string; body: Body; name: string; price: number; multi: boolean; profile: boolean; serial: boolean }
interface Pin { serial?: string; pin: string }
interface Bene { id: number; name: string; phone: string; body: Body; profile?: string }
interface Hist { id: number; body: Body; product: string; qty: number; amount: number; phone: string; profile?: string; pins: Pin[]; name?: string; at: string }
interface Store { wallet: number; benes: Bene[]; history: Hist[]; benSeq: number; histSeq: number }
interface Tx { id: string; body: Body; product: string; qty: number; amount: number; phone: string; profile?: string; pins: Pin[]; name?: string; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; hero?: { big: string; sub: string; body?: Body }; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; amt?: string; badge?: string; pins?: Pin[]; rows: [string, string][]; hist?: boolean; bits: Bit[] }

const DEMO_WALLET = 30000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_exam_v1'
const BODIES: Body[] = ['JAMB', 'WAEC', 'NECO', 'NABTEB']
const BODY_NAME: Record<Body, string> = { JAMB: 'Joint Admissions and Matriculation Board', WAEC: 'West African Examinations Council', NECO: 'National Examinations Council', NABTEB: 'National Business & Technical Examinations Board' }
const QTYS = [1, 2, 3, 4, 5]
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** ← your exam-body images go here */
const LOGOS: Record<Body, string> = { JAMB: '/images/exams/jamb.png', WAEC: '/images/exams/waec.png', NECO: '/images/exams/neco.png', NABTEB: '/images/exams/nabteb.png' }
const BRAND: Record<Body, { bg: string; short: string }> = { JAMB: { bg: '#0b6b3a', short: 'JA' }, WAEC: { bg: '#1b3f8f', short: 'WA' }, NECO: { bg: '#c0392b', short: 'NE' }, NABTEB: { bg: '#7a4b12', short: 'NB' } }

/** SAMPLE catalogue — replace names / prices / flags with your provider's real list */
const PRODUCTS: Product[] = [
  { id: 'jamb-utme', body: 'JAMB', name: 'UTME PIN', price: 6200, multi: false, profile: true, serial: false },
  { id: 'jamb-de', body: 'JAMB', name: 'Direct Entry (DE) PIN', price: 6200, multi: false, profile: true, serial: false },
  { id: 'waec-result', body: 'WAEC', name: 'Result Checker PIN', price: 3500, multi: true, profile: false, serial: true },
  { id: 'waec-gce', body: 'WAEC', name: 'GCE Registration PIN', price: 18000, multi: false, profile: false, serial: true },
  { id: 'neco-result', body: 'NECO', name: 'Result Checker Token', price: 1200, multi: true, profile: false, serial: false },
  { id: 'neco-gce', body: 'NECO', name: 'GCE Registration Token', price: 18500, multi: false, profile: false, serial: false },
  { id: 'nabteb-result', body: 'NABTEB', name: 'Result Checker PIN', price: 1500, multi: true, profile: false, serial: true },
]

/* ─────────────────────────── copy (EN complete; add yo / ig / ha keys as you translate — missing keys fall back to English) */
const EN: Record<string, string> = {
  menu: 'Menu', close: 'Close', retry: 'Retry', done: 'Done', successful: 'Successful', failed: 'Not successful', remove: 'Yes, remove',
  netT: 'No connection', netM: 'Your network connection failed. Check your internet and try again.', netBack: 'You are back online.',
  procT: 'Processing…', procM: 'Please wait a moment. Do not close this page.',
  setLang: 'Language', history: 'History', histTitle: 'School & exam history', noHist: 'No purchases yet. Your PINs will show here.', viewHist: 'View history',
  xWallet: 'School & Exam', mainWallet: 'Main wallet', spentMonth: 'Spent this month', benes: 'Candidates', benesShort: 'Candidates',
  hideBal: 'Hide balance', showBal: 'Show balance', lastBuy: 'Last purchase', recent: 'Recent purchases', noRecent: 'Nothing yet',
  buyTitle: 'Buy exam PIN', buySub: 'Choose the exam body and product. Your PIN is shown right after payment.',
  bodyQ: 'Exam body', prodQ: 'Product', qtyQ: 'How many?', profileQ: 'JAMB profile code', phoneQ: 'Phone number', benePick: 'Choose a candidate', addNew: 'Add new',
  profilePh: 'Enter profile code', profileHelp: 'The profile code JAMB sent to the candidate\'s phone. 8 to 12 letters or numbers.',
  phonePh: '801 234 5678', phoneHelp: 'The PIN is also sent to this number by SMS. Type it without the first 0.',
  saveBene: 'Save as candidate', saveBeneSub: 'Buy for this candidate faster next time.', beneName: 'Candidate name', beneNamePh: 'e.g. Tolu, Chidi',
  cBody: 'Exam body', cProd: 'Product', cQty: 'Quantity', cProfile: 'Profile code', cPhone: 'Phone number', cPrice: 'Price each', balAfter: 'Wallet after payment', youPay: 'You pay',
  lowWallet: 'Your Main wallet is below this amount. Fund it first so the purchase can go through.',
  go: 'Buy PIN', how: 'The amount is taken from your Main wallet. Keep your PIN private: anyone with it can use it. A PIN cannot be refunded once it is issued.',
  confirmBuy: 'Confirm purchase', confirm: 'Confirm', cancelBtn: 'Cancel', buyYes: 'Yes, buy', sentTo: 'for {p}',
  rcOk: 'Purchase successful', rcSub: 'Your PIN is ready. Copy it and keep it safe.', rcTime: 'Date & time', rcRef: 'Reference', rcBal: 'Main wallet balance', rcName: 'Candidate',
  yourPins: 'Your PIN(s)', pinN: 'PIN {n}', serial: 'Serial number', pin: 'PIN', token: 'Token', copy: 'Copy', copyAll: 'Copy all', copied: 'Copied.', copyFail: 'Could not copy. Select the text and copy it.',
  benesTitle: 'Candidates', noBenes: 'No candidates yet. Save the people you buy PINs for.', addBene: 'Add candidate', saveBeneBtn: 'Save candidate', cancel: 'Cancel',
  useBene: 'Use', removeBene: 'Remove', removeTitle: 'Remove candidate?', removeNote: 'This only removes the saved candidate. Your past purchases stay in History.',
  txTitle: 'Transaction details', txType: 'Transaction type', txType_v: 'Exam PIN purchase', txId: 'Transaction ID', txTime: 'Date & time', orderAmount: 'Amount', paymentAmount: 'Total paid',
  support: 'Customer support', supportSub: 'Questions about this transaction?', supportSoon: 'Support opens from the dashboard menu.', viewReceipt: 'View receipt', receiptTitle: 'Transaction receipt',
  share: 'Share', download: 'Download', shareSaved: 'Receipt image saved. Attach it in WhatsApp or any app to share.', shareFail: 'Could not prepare the receipt. Try again.', pdfFail: 'Could not create the PDF. Check your connection and try again.',
  m_pick_prod: 'Choose a product to continue.', m_invalid_profile: 'Enter the JAMB profile code (8 to 12 letters or numbers).', m_invalid_phone: 'Enter the full 10-digit phone number after +234.', m_insufficient: 'Your Main wallet balance is too low for this purchase.',
  m_error: 'Something went wrong. Please try again.', m_bene_saved: 'Candidate saved.', m_bene_removed: 'Candidate removed.', m_bene_name: 'Enter a name for this candidate.', m_bene_dup: 'This phone number is already saved for this exam body.',
}
const DICT: Record<Lang, Record<string, string>> = { en: EN, yo: {}, ig: {}, ha: {} }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmt0 = (n: number) => '₦' + n.toLocaleString('en-NG')
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const fmtPhone = (d: string) => `+234 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`.trim()
const fmtPin = (p: string) => p.replace(/(.{4})(?=.)/g, '$1-')
const cleanProfile = (v: string) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12)
const validProfile = (v: string) => /^[A-Z0-9]{8,12}$/.test(v)
const prodOf = (id: string) => PRODUCTS.find(p => p.id === id)
const pinLines = (ps: Pin[]) => ps.map((p, i) => [ps.length > 1 ? `PIN ${i + 1}` : '', p.serial ? `Serial: ${p.serial}` : '', `PIN: ${p.pin}`].filter(Boolean).join('\n')).join('\n\n')

/** keeps only digits, drops a pasted 234 / leading 0, caps at 10 digits */
function cleanPhone(v: string) {
  let d = v.replace(/\D/g, '')
  if (d.startsWith('234') && d.length > 10) d = d.slice(3)
  if (d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 10)
}

/** MOCK PINs — the real serial / PIN must come from your provider after payment. */
function rand(n: number, alpha: boolean) {
  const chars = alpha ? 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' : '0123456789'
  const a = new Uint32Array(n)
  crypto.getRandomValues(a)
  return Array.from(a, x => chars[x % chars.length]).join('')
}
const mockPins = (p: Product, qty: number): Pin[] => Array.from({ length: qty }, () => ({ serial: p.serial ? rand(10, false) : undefined, pin: rand(12, p.body === 'NECO') }))

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, benes: [], history: [], benSeq: 0, histSeq: 0 }
}

function makeBits(): Bit[] {
  if (reduce) return []
  const cols = ['#07552f', '#f4c542', '#0b6840', '#ffe08a', '#e0a800', '#ffffff']
  return Array.from({ length: 44 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 140
    return { x: Math.cos(a) * dist, y: Math.sin(a) * dist * 0.85 + 50, r: Math.random() * 720 - 360, bg: cols[i % cols.length], delay: Math.random() * 0.15, round: i % 3 === 0 }
  })
}

function useCountUp(target: number, off: boolean) {
  const [v, setV] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    if (off || reduce) { setV(target); prev.current = target; return }
    const from = prev.current, t0 = performance.now(), dur = 750
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      setV(from + (target - from) * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(step); else prev.current = target
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, off])
  return v
}

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 16, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}

function BodyLogo({ b, size = 40 }: { b: Body; size?: number }) {
  const [bad, setBad] = useState(false)
  const m = BRAND[b]
  if (bad) return <span className="xp-logo fb" style={{ width: size, height: size, background: m.bg, color: '#fff', fontSize: Math.round(size * 0.34) }}>{m.short}</span>
  return <img className="xp-logo" src={LOGOS[b]} alt={b} width={size} height={size} crossOrigin="anonymous" onError={() => setBad(true)} />
}

function Modal({ open, onClose, title, className = '', closeLabel, children }: { open: boolean; onClose?: () => void; title?: string; className?: string; closeLabel?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose() }
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="xp-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`xp-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="xp-dhead"><h3>{title}</h3>{onClose && <button type="button" className="xp-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`xp-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

function BodyPicker({ value, onChange, compact = false }: { value: Body; onChange: (b: Body) => void; compact?: boolean }) {
  return (
    <div className={`xp-nets${compact ? ' sm' : ''}`} role="radiogroup" aria-label="Exam body">
      {BODIES.map(b => (
        <button type="button" role="radio" aria-checked={value === b} key={b} title={BODY_NAME[b]} className={`xp-nchip${value === b ? ' on' : ''}`} onClick={() => onChange(b)}>
          <BodyLogo b={b} size={compact ? 28 : 40} />
          <span>{b}</span>
        </button>
      ))}
    </div>
  )
}

function PhoneBox({ value, onChange, t }: { value: string; onChange: (d: string) => void; t: (k: string) => string }) {
  return (
    <>
      <div className="xp-phone">
        <span className="xp-cc"><i className="xp-flag" />+234</span>
        <input type="tel" inputMode="numeric" autoComplete="off" placeholder={t('phonePh')} value={value} onChange={e => onChange(cleanPhone(e.target.value))} aria-label={t('phoneQ')} />
      </div>
      <p className="xp-help">{t('phoneHelp')}</p>
    </>
  )
}

function ProfileBox({ value, onChange, t }: { value: string; onChange: (v: string) => void; t: (k: string) => string }) {
  return (
    <>
      <div className={`xp-phone${value && !validProfile(value) ? ' bad' : ''}${validProfile(value) ? ' good' : ''}`}>
        <span className="xp-cc"><Ic size={16}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></Ic>ID</span>
        <input type="text" autoComplete="off" autoCapitalize="characters" placeholder={t('profilePh')} value={value} onChange={e => onChange(cleanProfile(e.target.value))} aria-label={t('profileQ')} />
      </div>
      <p className="xp-help">{t('profileHelp')}</p>
    </>
  )
}

function PinList({ pins, onCopy, t, tokenLabel }: { pins: Pin[]; onCopy: (text: string) => void; t: (k: string) => string; tokenLabel?: boolean }) {
  return (
    <div className="xp-pins">
      {pins.map((p, i) => (
        <div className="xp-pin" key={i}>
          <div className="xp-pin-h"><span>{pins.length > 1 ? t('pinN').replace('{n}', String(i + 1)) : t('yourPins')}</span><button type="button" onClick={() => onCopy(pinLines([p]))}>{t('copy')}</button></div>
          {p.serial && <><small>{t('serial')}</small><code>{p.serial}</code></>}
          <small style={{ marginTop: p.serial ? 8 : 0 }}>{tokenLabel ? t('token') : t('pin')}</small><code>{fmtPin(p.pin)}</code>
        </div>
      ))}
      {pins.length > 1 && <button type="button" className="xp-copyall" onClick={() => onCopy(pinLines(pins))}>{t('copyAll')}</button>}
    </div>
  )
}

/* ═══════════════════════════ component */
export default function ExamPanel({ onSupport }: { onSupport?: () => void }) {
  const { toast } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'benes' | 'history' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [conn, setConn] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  /* buy form */
  const [body, setBody] = useState<Body>('JAMB')
  const [prodId, setProdId] = useState<string | null>(null)
  const [qty, setQty] = useState(1)
  const [profile, setProfile] = useState('')
  const [phone, setPhone] = useState('')
  const [saveBene, setSaveBene] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [err, setErr] = useState('')

  /* candidate form */
  const [addOpen, setAddOpen] = useState(false)
  const [bName, setBName] = useState('')
  const [bBody, setBBody] = useState<Body>('JAMB')
  const [bProfile, setBProfile] = useState('')
  const [bPhone, setBPhone] = useState('')
  const [bErr, setBErr] = useState('')

  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? EN[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => { setProdId(null); setQty(1) }, [body]) // products differ per exam body

  /* fonts (same pair as the other panels) */
  useEffect(() => {
    if (document.getElementById('ss-fonts')) return
    const l = document.createElement('link')
    l.id = 'ss-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(l)
  }, [])

  /* connectivity */
  useEffect(() => {
    let timer = 0
    const off = () => setConn('off')
    const on = () => { setConn(n => (n === 'off' ? 'ok' : n)); window.clearTimeout(timer); timer = window.setTimeout(() => setConn(null), 2600) }
    window.addEventListener('offline', off); window.addEventListener('online', on)
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); window.clearTimeout(timer) }
  }, [])
  const guard = () => { if (typeof navigator !== 'undefined' && navigator.onLine === false) { setConn('off'); return false } return true }

  /* menu: close on outside click */
  useEffect(() => {
    if (!menu) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) { setMenu(false); setLangOpen(false) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menu])

  /* derived */
  const shown = useCountUp(store.wallet, hide)
  const spentMonth = useMemo(() => {
    const now = new Date()
    return round2(store.history.filter(h => { const d = new Date(h.at); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() }).reduce((s, h) => s + h.amount, 0))
  }, [store.history])
  const last = store.history[0]

  const prods = PRODUCTS.filter(p => p.body === body)
  const prod = prods.find(p => p.id === prodId) ?? null
  const q = prod?.multi ? qty : 1
  const total = prod ? prod.price * q : 0
  const alreadySaved = store.benes.some(b => b.phone === phone && b.body === body)
  const activeBene = store.benes.find(b => b.phone === phone && b.body === body)

  /* ───────── api layer (swap for real endpoints) */
  const finish = (r: Omit<ResultState, 'bits'> & { party?: boolean }) => {
    const { party, ...rest } = r
    setResult({ ...rest, bits: party ? makeBits() : [] })
  }
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, title: t('failed'), msg: t('m_' + code), rows: [] })

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast(t('copied')) } catch { toast(t('copyFail')) }
  }

  const doBuy = (p: Product, n: number, ph: string, prof: string, nameToSave: string) => {
    try {
      const s = clone(storeRef.current), now = new Date()
      const amt = p.price * n
      if (s.wallet < amt) return fail('insufficient')
      s.wallet = round2(s.wallet - amt)
      s.histSeq += 1
      const known = s.benes.find(b => b.phone === ph && b.body === p.body)
      const name = known?.name || nameToSave || undefined
      const pins = mockPins(p, n)
      s.history.unshift({ id: s.histSeq, body: p.body, product: p.name, qty: n, amount: amt, phone: ph, profile: p.profile ? prof : undefined, pins, name, at: now.toISOString() })
      if (s.history.length > 200) s.history.length = 200
      if (nameToSave && !known) { s.benSeq += 1; s.benes.unshift({ id: s.benSeq, name: nameToSave, phone: ph, body: p.body, profile: p.profile ? prof : undefined }) }
      setStore(s)
      setProdId(null); setQty(1); setProfile(''); setPhone(''); setSaveBene(false); setSaveName('')
      const rows: [string, string][] = [
        [t('cBody'), p.body], [t('cProd'), p.name], ...(n > 1 ? [[t('cQty'), String(n)] as [string, string]] : []),
        ...(p.profile ? [[t('cProfile'), prof] as [string, string]] : []), [t('cPhone'), fmtPhone(ph)],
        ...(name ? [[t('rcName'), name] as [string, string]] : []),
        [t('rcTime'), now.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })],
        [t('rcRef'), `TAS-EXM-${yymmdd(now)}-${pad(s.histSeq, 5)}`], [t('rcBal'), fmt(s.wallet)],
      ]
      finish({ ok: true, title: t('rcOk'), msg: t('rcSub'), amt: fmt(amt), badge: `✓ ${p.body} · ${p.name}`, pins, hist: true, party: true, rows })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onBuy = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    if (!prod) return setErr(t('m_pick_prod'))
    if (prod.profile && !validProfile(profile)) return setErr(t('m_invalid_profile'))
    if (phone.length !== 10) return setErr(t('m_invalid_phone'))
    if (store.wallet < total) return setErr(t('m_insufficient'))
    const nm = saveBene && !alreadySaved ? saveName.trim() : ''
    if (saveBene && !alreadySaved && !nm) return setErr(t('m_bene_name'))
    setErr('')
    askConfirm({
      title: t('confirmBuy'), okKey: 'buyYes', note: t('how'),
      hero: { big: fmt(total), sub: `${prod.name} ${t('sentTo').replace('{p}', fmtPhone(phone))}`, body },
      rows: [[t('cBody'), body], [t('cProd'), prod.name], ...(q > 1 ? [[t('cQty'), String(q)] as [string, string]] : []), ...(prod.profile ? [[t('cProfile'), profile] as [string, string]] : []), [t('cPhone'), fmtPhone(phone)], ...(activeBene ? [[t('rcName'), activeBene.name] as [string, string]] : []), [t('youPay'), fmt(total), 'big'], [t('balAfter'), fmt(store.wallet - total)]],
      onOk: () => runBusy(() => doBuy(prod, q, phone, profile, nm)),
    })
  }

  const pickBene = (b: Bene) => { setBody(b.body); setPhone(b.phone); setProfile(b.profile ?? ''); setErr(''); setModal(null) }

  const openAdd = () => { setBName(''); setBBody(body); setBProfile(''); setBPhone(''); setBErr(''); setAddOpen(true) }
  const onAddBene = (e: FormEvent) => {
    e.preventDefault()
    if (!bName.trim()) return setBErr(t('m_bene_name'))
    if (bBody === 'JAMB' && !validProfile(bProfile)) return setBErr(t('m_invalid_profile'))
    if (bPhone.length !== 10) return setBErr(t('m_invalid_phone'))
    if (store.benes.some(b => b.phone === bPhone && b.body === bBody)) return setBErr(t('m_bene_dup'))
    const s = clone(storeRef.current)
    s.benSeq += 1
    s.benes.unshift({ id: s.benSeq, name: bName.trim(), phone: bPhone, body: bBody, profile: bBody === 'JAMB' ? bProfile : undefined })
    setStore(s); setAddOpen(false); setBErr(''); toast(t('m_bene_saved'))
  }
  const onRemoveBene = (b: Bene) => {
    askConfirm({
      title: t('removeTitle'), danger: true, okKey: 'remove', note: t('removeNote'),
      rows: [[t('rcName'), b.name], [t('cPhone'), fmtPhone(b.phone)], [t('cBody'), b.body]],
      onOk: () => { const s = clone(storeRef.current); s.benes = s.benes.filter(x => x.id !== b.id); setStore(s); toast(t('m_bene_removed')); setModal('benes') },
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-EXM-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, body: h.body, product: h.product, qty: h.qty, amount: h.amount, phone: h.phone, profile: h.profile, pins: h.pins, name: h.name, date: stamp(h.at) })
    setModal('tx')
  }

  const chooseLang = (l: Lang) => { setLang(l); write('tas_lang', l); setLangOpen(false); setMenu(false) }
  const toggleHide = () => { const n = !hide; setHide(n); write('fp_hide', n ? '1' : '0') }

  /* ───────── receipt export */
  const receiptName = (ext: string) => `TAKE_A_STEP_Receipt_${(tx?.id ?? 'transaction').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`
  const receiptCanvas = async () => {
    if (!receiptRef.current) throw new Error('Receipt not found')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, {
      scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
      onclone: doc => { const el = doc.querySelector('.xp-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
    })
  }
  const saveBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob), el = document.createElement('a')
    el.href = url; el.download = name; document.body.appendChild(el); el.click(); el.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  const shareReceipt = async () => {
    if (!tx) return
    setExporting('share')
    try {
      const canvas = await receiptCanvas()
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png', 1))
      if (!blob) throw new Error('No image')
      const file = new File([blob], receiptName('png'), { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'TAKE A STEP Transaction Receipt', text: 'Transaction receipt from TAKE A STEP.', files: [file] })
      else { saveBlob(blob, receiptName('png')); toast(t('shareSaved')) }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast(t('shareFail'))
    } finally { setExporting(null) }
  }
  const downloadReceipt = async () => {
    if (!tx) return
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
    } catch { toast(t('pdfFail')) } finally { setExporting(null) }
  }

  /* ═════════ render */
  return (
    <div className="xp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="xp-hero">
        <div className="xp-deco" />
        <div className="xp-top"><span className="xp-tag">{t('xWallet')}</span></div>
        <div className="xp-lbl">
          <span>{t('mainWallet')}</span>
          <button type="button" className="xp-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="xp-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="xp-stats">
          <div className="xp-stat"><small>{t('spentMonth')}</small><strong>{mask(spentMonth)}</strong></div>
          <div className="xp-stat"><small>{t('benes')}</small><strong>{store.benes.length}</strong></div>
        </div>
        {last && (
          <div className="xp-next">
            <span className="xp-pulse" />
            <small>{t('lastBuy')}</small>
            <strong>{last.body} · {mask(last.amount)}</strong>
          </div>
        )}
      </section>

      {/* recent purchases */}
      <section className="xp-recent">
        <div className="xp-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="xp-none">{t('noRecent')}</div> : (
          <div className="xp-strip">
            {store.history.slice(0, 9).map(h => (
              <button type="button" key={h.id} className="xp-it" onClick={() => openTx(h)}>
                <div className="xp-it-t"><BodyLogo b={h.body} size={22} /><span>{h.body}</span></div>
                <div className="xp-it-a">{mask(h.amount)}</div>
                <div className="xp-it-d">{h.product}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* buy form */}
      <section className="xp-card">
        <form onSubmit={onBuy} autoComplete="off">
          <h3 className="xp-h3">🎓 <span>{t('buyTitle')}</span></h3>
          <p className="xp-sub">{t('buySub')}</p>

          <div className="xp-q first">{t('bodyQ')}</div>
          <BodyPicker value={body} onChange={b => { setBody(b); setErr('') }} />
          <p className="xp-help" style={{ marginTop: 8 }}>{BODY_NAME[body]}</p>

          <div className="xp-q">{t('prodQ')}</div>
          <div className="xp-pkgs" role="radiogroup" aria-label={t('prodQ')}>
            {prods.map(p => (
              <button type="button" role="radio" aria-checked={prodId === p.id} key={p.id} className={`xp-pkg${prodId === p.id ? ' on' : ''}`} onClick={() => { setProdId(p.id); setErr('') }}>
                <i className="xp-dot" /><div><strong>{p.name}</strong></div><em>{fmt0(p.price)}</em>
              </button>
            ))}
          </div>

          {prod?.multi && (
            <>
              <div className="xp-q">{t('qtyQ')}</div>
              <div className="xp-quick" role="radiogroup">
                {QTYS.map(n => <button type="button" role="radio" aria-checked={qty === n} key={n} className={qty === n ? 'on' : ''} onClick={() => setQty(n)}>{n}</button>)}
              </div>
            </>
          )}

          {prod?.profile && (
            <>
              <div className="xp-q">{t('profileQ')}</div>
              <ProfileBox value={profile} onChange={v => { setProfile(v); setErr('') }} t={t} />
            </>
          )}

          <div className="xp-q">{t('phoneQ')}</div>
          {store.benes.length > 0 && (
            <div className="xp-bstrip" aria-label={t('benePick')}>
              {store.benes.slice(0, 12).map(b => (
                <button type="button" key={b.id} className={`xp-bchip${activeBene?.id === b.id ? ' on' : ''}`} onClick={() => pickBene(b)}>
                  <BodyLogo b={b.body} size={22} /><span>{b.name}</span>
                </button>
              ))}
              <button type="button" className="xp-bchip add" onClick={() => { setModal('benes'); openAdd() }}>+ {t('addNew')}</button>
            </div>
          )}
          <PhoneBox value={phone} onChange={d => { setPhone(d); setErr('') }} t={t} />

          {phone.length === 10 && !alreadySaved && (
            <div className="xp-save">
              <label className="xp-switch">
                <input type="checkbox" checked={saveBene} onChange={e => setSaveBene(e.target.checked)} />
                <i /><div>{t('saveBene')}<small>{t('saveBeneSub')}</small></div>
              </label>
              {saveBene && <input className="xp-field" style={{ marginTop: 10 }} placeholder={t('beneNamePh')} aria-label={t('beneName')} value={saveName} maxLength={30} onChange={e => { setSaveName(e.target.value); setErr('') }} />}
            </div>
          )}

          <div className="xp-sum" aria-live="polite">
            <div className="xp-sum-row"><span>{t('cBody')}</span><strong className="xp-inl"><BodyLogo b={body} size={20} />{body}</strong></div>
            <div className="xp-sum-row"><span>{t('cProd')}</span><strong>{prod ? prod.name : '—'}</strong></div>
            <div className="xp-sum-row"><span>{t('cQty')}</span><strong>{q}</strong></div>
            <div className="xp-sum-row"><span>{t('cPhone')}</span><strong>{phone ? fmtPhone(phone) : '—'}</strong></div>
            <div className="xp-sum-row"><span>{t('balAfter')}</span><strong>{mask(Math.max(store.wallet - total, 0))}</strong></div>
            <div className="xp-sum-row big"><span>{t('youPay')}</span><strong>{fmt(total)}</strong></div>
          </div>
          {total > 0 && store.wallet < total && <div className="xp-hint">{t('lowWallet')}</div>}
          {err && <div className="xp-err" role="alert">{err}</div>}
          <button className="xp-go" type="submit">{t('go')}</button>
          <p className="xp-note">{t('how')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="xp-m">
          <div className="xp-dd xp-dd-pin" ref={menuRef}>
            <button type="button" className={`xp-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`xp-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="xp-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="xp-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`xp-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="xp-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="xp-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="xp-fab" onClick={() => setModal('benes')} aria-haspopup="dialog" aria-label={t('benesTitle')}>
            <i><Ic size={16} sw={2.1}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9" /></Ic></i><span>{t('benesShort')}</span>
            {store.benes.length > 0 && <em>{store.benes.length}</em>}
          </button>

          {/* candidates */}
          <Modal open={modal === 'benes'} onClose={() => { setModal(null); setAddOpen(false) }} title={t('benesTitle')} closeLabel={t('close')}>
            <div className="xp-dbody" style={{ paddingTop: 14 }}>
              {!addOpen ? (
                <button type="button" className="xp-addbtn" onClick={openAdd}><Ic size={16} sw={2.4}><path d="M12 5v14M5 12h14" /></Ic>{t('addBene')}</button>
              ) : (
                <form onSubmit={onAddBene} className="xp-addform" autoComplete="off">
                  <input className="xp-field" placeholder={t('beneNamePh')} aria-label={t('beneName')} maxLength={30} value={bName} onChange={e => { setBName(e.target.value); setBErr('') }} />
                  <div className="xp-q">{t('bodyQ')}</div>
                  <BodyPicker compact value={bBody} onChange={b => { setBBody(b); setBErr('') }} />
                  {bBody === 'JAMB' && <><div className="xp-q">{t('profileQ')}</div><ProfileBox value={bProfile} onChange={v => { setBProfile(v); setBErr('') }} t={t} /></>}
                  <div className="xp-q">{t('phoneQ')}</div>
                  <PhoneBox value={bPhone} onChange={d => { setBPhone(d); setBErr('') }} t={t} />
                  {bErr && <div className="xp-err" role="alert">{bErr}</div>}
                  <div className="xp-cbtns">
                    <button type="button" className="no" onClick={() => setAddOpen(false)}>{t('cancel')}</button>
                    <button type="submit" className="yes">{t('saveBeneBtn')}</button>
                  </div>
                </form>
              )}

              {store.benes.length === 0 ? (!addOpen && <div className="xp-empty">{t('noBenes')}</div>) : (
                <div className="xp-blist">
                  {store.benes.map(b => (
                    <article key={b.id} className="xp-bene">
                      <BodyLogo b={b.body} size={42} />
                      <div className="xp-bene-main"><div className="xp-bene-name">{b.name}</div><div className="xp-bene-sub">{fmtPhone(b.phone)} · {b.body}</div></div>
                      <button type="button" className="xp-use" onClick={() => pickBene(b)}>{t('useBene')}</button>
                      <button type="button" className="xp-del" onClick={() => onRemoveBene(b)} aria-label={`${t('removeBene')} ${b.name}`}><Ic size={15}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" /></Ic></button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="xp-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="xp-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => (
                <button type="button" key={h.id} className="xp-h" onClick={() => openTx(h)}>
                  <BodyLogo b={h.body} size={38} />
                  <div className="xp-h-main"><div className="xp-h-t">{h.body} · {h.product}{h.qty > 1 ? ` ×${h.qty}` : ''}</div><div className="xp-h-s">{(h.name ?? fmtPhone(h.phone)) + ' · '}{niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                  <div className="xp-h-amt">-{mask(h.amount)}</div>
                  <svg className="xp-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              ))}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="xp-dbody" style={{ padding: 16 }}>
                <div className="xp-dcard">
                  <div className="xp-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="xp-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="xp-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <PinList pins={tx.pins} onCopy={copyText} t={t} tokenLabel={tx.body === 'NECO'} />
                <div className="xp-dcard" style={{ background: '#fff', border: '1px solid var(--line)', marginTop: 12 }}>
                  <div className="xp-drow"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="xp-drow"><span>{t('cBody')}</span><strong className="xp-inl"><BodyLogo b={tx.body} size={20} />{tx.body}</strong></div>
                  <div className="xp-drow"><span>{t('cProd')}</span><strong>{tx.product}</strong></div>
                  {tx.qty > 1 && <div className="xp-drow"><span>{t('cQty')}</span><strong>{tx.qty}</strong></div>}
                  {tx.profile && <div className="xp-drow"><span>{t('cProfile')}</span><strong>{tx.profile}</strong></div>}
                  <div className="xp-drow"><span>{t('cPhone')}</span><strong>{fmtPhone(tx.phone)}</strong></div>
                  {tx.name && <div className="xp-drow"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="xp-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="xp-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="xp-support" onClick={() => (onSupport ? onSupport() : toast(t('supportSoon')))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="xp-go xp-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="xp-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="xp-receipt" ref={receiptRef}>
                  <div className="xp-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="xp-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="xp-r-big">{fmt(tx.amount)}</div>
                  <div className="xp-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="xp-r-row"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="xp-r-row"><span>{t('cBody')}</span><strong>{tx.body}</strong></div>
                  <div className="xp-r-row"><span>{t('cProd')}</span><strong>{tx.product}</strong></div>
                  {tx.qty > 1 && <div className="xp-r-row"><span>{t('cQty')}</span><strong>{tx.qty}</strong></div>}
                  {tx.profile && <div className="xp-r-row"><span>{t('cProfile')}</span><strong>{tx.profile}</strong></div>}
                  {tx.pins.map((p, i) => (
                    <div key={i}>
                      {p.serial && <div className="xp-r-row"><span>{t('serial')}{tx.pins.length > 1 ? ` ${i + 1}` : ''}</span><strong className="xp-mono">{p.serial}</strong></div>}
                      <div className="xp-r-row"><span>{(tx.body === 'NECO' ? t('token') : t('pin')) + (tx.pins.length > 1 ? ` ${i + 1}` : '')}</span><strong className="xp-mono">{fmtPin(p.pin)}</strong></div>
                    </div>
                  ))}
                  {tx.name && <div className="xp-r-row"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="xp-r-row"><span>{t('cPhone')}</span><strong>{fmtPhone(tx.phone)}</strong></div>
                  <div className="xp-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="xp-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="xp-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="xp-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="xp-dbody">
                {confirm.hero && <div className="xp-chero"><div className="xp-cico">{confirm.hero.body ? <BodyLogo b={confirm.hero.body} size={60} /> : '🎓'}</div><div className="xp-cbig">{confirm.hero.big}</div><div className="xp-csub">{confirm.hero.sub}</div></div>}
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="xp-cnote">{confirm.note}</p>}
                <div className="xp-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="xp-res">
            <div className="xp-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="xp-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="xp-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`xp-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="xp-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.amt && <div className="xp-rcamt">{result.amt}</div>}
                {result.badge && <span className="xp-rcbadge">{result.badge}</span>}
                {result.pins && <PinList pins={result.pins} onCopy={copyText} t={t} tokenLabel={result.badge?.includes('NECO')} />}
                {result.rows.length > 0 && <div className="xp-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="xp-rbtns">
                  <button type="button" className="xp-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="xp-ghost" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {conn && (
            <div className={`xp-net${conn === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="xp-net-i">{conn === 'ok' ? '✅' : '📡'}</span>
              <div><b>{conn === 'ok' ? t('netBack') : t('netT')}</b>{conn === 'off' && <span>{t('netM')}</span>}</div>
              {conn === 'off' && <button type="button" onClick={() => { if (navigator.onLine) { setConn('ok'); window.setTimeout(() => setConn(null), 2200) } }}>{t('retry')}</button>}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with xp- */
const CSS = `
.xp,.xp-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.xp{max-width:760px;margin:0 auto;padding-bottom:100px}
.xp *,.xp-m *{box-sizing:border-box}
.xp h3,.xp h4,.xp-m h3{margin:0}
.xp button,.xp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.xp button:focus-visible,.xp-m button:focus-visible,.xp-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.xp-dd{position:relative}
.xp-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.xp-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.xp-burger i,.xp-burger i:before,.xp-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.xp-burger i{position:relative}
.xp-burger i:before,.xp-burger i:after{content:"";position:absolute;left:0}
.xp-burger i:before{top:-6px}.xp-burger i:after{top:6px}
.xp-burger.on{background:var(--yl);border-color:var(--yb)}
.xp-burger.on i{background:transparent}
.xp-burger.on i:before{top:0;transform:rotate(45deg)}
.xp-burger.on i:after{top:0;transform:rotate(-45deg)}
.xp-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.xp-hpanel.open{opacity:1;visibility:visible;transform:none}
.xp-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.xp-hitem:hover{background:var(--p)}
.xp-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.xp-hic.y{background:#fff3cf;color:#8a6200}
.xp-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.xp-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.xp-menu.open{display:grid}
.xp-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.xp-menu button:hover{background:var(--p);color:var(--g)}
.xp-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.xp-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.xp-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.xp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.xp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.xp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.xp-hero>*:not(.xp-deco){position:relative;z-index:1}
.xp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.xp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.xp-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.xp-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.xp-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.xp-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.xp-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.xp-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.xp-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-stat:first-child strong{color:#ffe08a}
.xp-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.xp-next small{color:#ffffffc9;font-size:11px}
.xp-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.xp-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:xppulse 2s ease-out infinite}
@keyframes xppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.xp-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.xp-h3{display:flex;align-items:center;gap:9px;margin:0 0 6px;font:800 15px var(--fh);letter-spacing:-.02em}
.xp-sub{margin:0 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}

.xp-recent{margin-top:16px}
.xp-rt{margin:0 4px 9px}
.xp-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.xp-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.xp-strip::-webkit-scrollbar{display:none}
.xp-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.xp-it-t{display:flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-it-d{margin-top:3px;color:var(--muted);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.xp-logo{display:block;flex:none;object-fit:contain;border-radius:50%;background:#fff}
.xp-logo.fb{display:grid;place-items:center;font:800 11px var(--fh);letter-spacing:-.02em}
.xp-inl{display:inline-flex;align-items:center;gap:7px}

.xp-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.xp-q.first{margin-top:0}
.xp-nets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.xp-nchip{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 9px;border:1px solid var(--line);border-radius:15px;background:#fff;color:#55635a;font-size:10.5px;font-weight:800;cursor:pointer;transition:.15s}
.xp-nchip .xp-logo{box-shadow:0 0 0 1px #0000000f}
.xp-nchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.xp-nets.sm .xp-nchip{flex-direction:row;justify-content:center;gap:6px;padding:7px 4px}

 .xp-tabs{display:flex;gap:6px;padding:4px;border-radius:14px;background:#f0f5f1}
.xp-tab{flex:1;min-height:38px;border:0;border-radius:11px;background:transparent;color:#55635a;font:800 12px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.xp-tab.on{background:#fff;color:var(--g);box-shadow:0 2px 8px -3px #12301f55}
.xp-plans{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.xp-plan{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:13px 14px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:left;cursor:pointer;transition:.15s}
.xp-plan strong{font:800 18px var(--fh);letter-spacing:-.03em}
.xp-plan span{color:var(--muted);font-size:11px;font-weight:600}
.xp-plan em{margin-top:6px;font:800 13px var(--fh);font-style:normal;color:#7a5600}
.xp-plan.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.xp-nets{grid-template-columns:repeat(3,1fr)}
.xp-pkgs{display:grid;gap:8px}
.xp-pkg{display:flex;align-items:center;gap:12px;padding:13px 14px;border:1px solid var(--line);border-radius:15px;background:#fff;text-align:left;cursor:pointer;transition:.15s;color:inherit}
.xp-pkg div{flex:1;min-width:0}
.xp-pkg strong{display:block;font:800 14px var(--fh);letter-spacing:-.02em}
.xp-pkg small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:600}
.xp-pkg em{font:800 14px var(--fh);font-style:normal;color:#7a5600}
.xp-dot{flex:none;width:18px;height:18px;border-radius:50%;border:2px solid #cbd5cd;background:#fff;transition:.15s}
.xp-pkg.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.xp-pkg.on .xp-dot{border-color:var(--g);background:radial-gradient(circle,var(--g) 45%,#fff 50%)}
.xp-vbtn{width:100%;min-height:46px;margin-top:10px;border:0;border-radius:13px;background:var(--g);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.xp-vbtn:disabled{opacity:.7;cursor:progress}
.xp-cust{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#e8f5ed;border:1px solid #cfe8d8}
.xp-cust div{flex:1;min-width:0}
.xp-cust small{display:block;color:#167449;font-size:10.5px;font-weight:700}
.xp-cust strong{display:block;margin-top:2px;font:800 14px var(--fh);letter-spacing:-.02em}
.xp-pill{flex:none;padding:3px 10px;border-radius:99px;font-size:10px;font-weight:800}
.xp-pill.ok{background:#fff;color:#167449}
.xp-pill.due{background:#fff4d9;color:#9b6800}

.xp-nets{grid-template-columns:repeat(4,1fr);gap:7px}
.xp-nchip{padding:9px 2px 8px;gap:5px}
.xp-nchip span{font-size:10px;text-align:center;line-height:1.2}
.xp-nets.sm .xp-nchip{flex-direction:column;padding:7px 2px}
.xp-cust small.addr{color:var(--muted);font-weight:500;margin-top:2px}
.xp-token{margin-top:14px;padding:14px;border-radius:16px;background:var(--yl);border:1px dashed #e0c872;text-align:center}
.xp-token small{display:block;color:#7a5600;font-size:11px;font-weight:800}
.xp-token code{display:block;margin:8px 0 12px;font:800 19px/1.35 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.05em;color:#6b5200;word-break:break-all}
.xp-token button{min-height:38px;padding:0 18px;border:0;border-radius:11px;background:var(--g);color:#fff;font:800 12px 'DM Sans',sans-serif;cursor:pointer}

.xp-nets{grid-template-columns:repeat(4,1fr);gap:8px}
.xp-nchip{padding:10px 2px 9px;gap:6px}
.xp-nchip span{font-size:10.5px}
.xp-nets.sm .xp-nchip{flex-direction:column;padding:7px 2px}
.xp-pins{width:100%;margin-top:14px;display:grid;gap:10px}
.xp-pin{padding:12px 14px;border-radius:16px;background:var(--yl);border:1px dashed #e0c872;text-align:left}
.xp-pin-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;color:#6b5200;font-size:11.5px;font-weight:800}
.xp-pin-h button,.xp-copyall{min-height:32px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.xp-pin small{display:block;color:#7a5600;font-size:10.5px;font-weight:800}
.xp-pin code{display:block;margin-top:3px;font:800 16px/1.35 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.05em;color:#6b5200;word-break:break-all}
.xp-copyall{min-height:40px;width:100%;border-radius:12px;font-size:12px}
.xp-mono{font-family:ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em}

.xp-bstrip{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px}
.xp-bstrip::-webkit-scrollbar{display:none}
.xp-bchip{flex:none;display:inline-flex;align-items:center;gap:7px;min-height:38px;max-width:160px;padding:0 13px 0 7px;border:1px solid var(--line);border-radius:99px;background:#fff;color:#4f5d54;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer}
.xp-bchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xp-bchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.xp-bchip.add{padding:0 14px;border-style:dashed;border-color:#e0c872;background:var(--yl);color:#7a5600;font-weight:800}

.xp-phone{display:flex;align-items:stretch;border:1px solid #dbe6de;border-radius:14px;background:#fff;overflow:hidden;transition:border-color .15s,box-shadow .15s}
.xp-phone:focus-within{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.xp-phone.bad{border-color:#e4a39b;background:#fffafa}
.xp-phone.bad:focus-within{outline-color:#f1c4be;border-color:#b42318}
.xp-phone.good{border-color:#8fcaa6}
.xp-cc{display:inline-flex;align-items:center;gap:8px;padding:0 12px 0 14px;background:var(--p);border-right:1px solid #d6e8dc;color:var(--g);font:800 14px var(--fh);letter-spacing:-.01em;white-space:nowrap}
.xp-flag{width:20px;height:14px;border-radius:3px;background:linear-gradient(90deg,#008751 33.3%,#fff 33.3% 66.6%,#008751 66.6%);box-shadow:0 0 0 1px #0000001a}
.xp-phone input{flex:1;min-width:0;min-height:48px;padding:0 14px;border:0;outline:0;background:transparent;color:var(--ink);font:700 16px 'DM Sans',sans-serif;letter-spacing:.03em}
.xp-help{margin:8px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.xp-okmsg{display:flex;align-items:center;gap:7px;margin-top:9px;color:#167449;font-size:11.5px;font-weight:700}
.xp-warn{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#fdecea;border:1px solid #f6d0cb;color:#66756b;font-size:11.5px;line-height:1.5;animation:xpshake .35s}
.xp-warn div{flex:1;min-width:0}
.xp-warn b{display:block;color:#b42318;font-size:12.5px}
.xp-warn-i{flex:none;font-size:20px}
.xp-warn button{flex:none;min-height:36px;padding:0 12px;border:0;border-radius:10px;background:#b42318;color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
@keyframes xpshake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}

.xp-save{margin-top:14px;padding:12px 14px;border-radius:14px;background:#f6f9f6;border:1px solid #e3ece6}
.xp-switch{display:flex;align-items:center;gap:12px;cursor:pointer}
.xp-switch input{position:absolute;opacity:0;pointer-events:none}
.xp-switch i{position:relative;flex:none;width:42px;height:24px;border-radius:99px;background:#cfd9d2;transition:background .2s}
.xp-switch i:after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}
.xp-switch input:checked+i{background:var(--g)}
.xp-switch input:checked+i:after{transform:translateX(18px)}
.xp-switch input:focus-visible+i{outline:3px solid #a8d8ba;outline-offset:2px}
.xp-switch div{font-size:12.5px;font-weight:700}
.xp-switch small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:500}

.xp-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.xp-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.xp-money{position:relative}
.xp-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.xp-money .xp-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.xp-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.xp-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.xp-quick button:hover,.xp-quick button.on{background:#ffefba;border-style:solid}
.xp-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.xp-sum-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.xp-sum-row+.xp-sum-row{border-top:1px dashed #e0e9e2}
.xp-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.xp-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.xp-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.xp-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.xp-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.xp-go:hover{transform:translateY(-1px)}
.xp-go.xp-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.xp-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.xp-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.xp-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.xp-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.xp-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.xp-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.xp-addbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border:1px dashed #e0c872;border-radius:14px;background:var(--yl);color:#7a5600;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.xp-addbtn:hover{background:#ffefba}
.xp-addform{padding:14px;border:1px solid var(--line);border-radius:18px;background:#fbfdfb}
.xp-addform .xp-q:first-of-type{margin-top:14px}
.xp-blist{margin-top:14px}
.xp-bene{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.xp-bene+.xp-bene{margin-top:10px}
.xp-bene-main{min-width:0;flex:1}
.xp-bene-name{font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-bene-sub{margin-top:3px;color:var(--muted);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-use{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.xp-del{flex:none;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:9px;background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd;cursor:pointer}
.xp-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.xp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.xp-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:xppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes xppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.xp-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.xp-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.xp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.xp-dbody{overflow-y:auto;padding:6px 18px 20px}
.xp-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.xp-h:hover{background:#f8faf8}
.xp-h:last-child{border-bottom:0}
.xp-h-main{min-width:0;flex:1}
.xp-h-t{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xp-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.xp-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.xp-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.xp-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.xp-crow:last-child{border-bottom:0}
.xp-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.xp-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.xp-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.xp-cbtns{display:flex;gap:10px;margin-top:18px}
.xp-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.xp-cbtns .no{background:#f0f3f0;color:#4f5d54}
.xp-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.xp-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.xp-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.xp-cico{width:68px;height:68px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.xp-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.xp-csub{margin-top:5px;color:var(--muted);font-size:12px}

.xp-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.xp-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.xp-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.xp-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:xpbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.xp-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.xp-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:xppulse2 1.6s .5s ease-out 2}
.xp-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes xppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.xp-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:xpdraw .45s .25s ease forwards}
@keyframes xpdraw{to{stroke-dashoffset:0}}
@keyframes xpbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.xp-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.xp-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.xp-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.xp-rbtns{width:100%}
.xp-res .xp-go{margin-top:18px}
.xp-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.xp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:xpconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes xpconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.xp-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:xpspin .9s linear infinite}
@keyframes xpspin{to{transform:rotate(360deg)}}

.xp-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:xpnet .3s ease}
.xp-net.ok{border-color:#cfe8d8}
.xp-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.xp-net.ok .xp-net-i{background:#e8f5ed}
.xp-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.xp-net b{display:block;color:#b42318;font-size:12.5px}
.xp-net.ok b{color:#126b3f}
.xp-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes xpnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.xp-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.xp-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.xp-drow{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.xp-drow span:first-child{color:#8b968f}
.xp-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.xp-drow.total strong{color:var(--g);font-size:14.5px}
.xp-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.xp-support:hover{background:#f8faf8}
.xp-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.xp-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.xp-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.xp-support>svg{color:#cbd5cd}

.xp-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.xp-receipt:before,.xp-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.xp-receipt:before{left:-6px;background-position:right 0}
.xp-receipt:after{right:-6px}
.xp-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.xp-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.xp-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.xp-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.xp-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.xp-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.xp-r-row:last-child{border-bottom:0}
.xp-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.xp-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.xp-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.xp-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.xp-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .xp-modal{padding:16px}
  .xp-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .xp-res{max-width:none}
  .xp-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .xp-card{padding:15px;border-radius:20px}
  .xp-hero{padding:16px 15px 17px;border-radius:20px}
  .xp-it{flex-basis:calc((100% - 10px)/2)}
  .xp-fab span{display:none}
  .xp-fab{width:56px;padding:0;justify-content:center}
  .xp-warn{flex-wrap:wrap}
  .xp-warn button{width:100%}
}
@media(max-width:380px){
  .xp-big{font-size:27px}
  .xp-nchip{font-size:9.5px}
}
@media(prefers-reduced-motion:reduce){.xp *,.xp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.xp-conf{display:none}}
`
