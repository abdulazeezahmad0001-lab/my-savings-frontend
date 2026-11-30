import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Buy Data — React panel (same design language as AirtimePanel / SmallSmallPanel)

   Features: network logos, fixed +234 prefix, wrong-network detection,
   data plans by validity (daily / weekly / monthly), beneficiaries,
   hamburger menu (language + history), history → details → receipt
   (share PNG / download PDF), hide balance, offline banner.

   Needs:  npm i html2canvas jspdf
   Logos:  /public/images/networks/{mtn,airtel,glo,9mobile}.png

   PLANS: the sizes and prices in `BASE` / `PRICES` are SAMPLE values.
   Replace them with the real plan list + prices from your data provider's API.
   DATA LAYER: persists to localStorage for now — swap `doBuy` for a real call.
   ════════════════════════════════════════════════════════════════════════ */

type Net = 'MTN' | 'Airtel' | 'Glo' | '9mobile'
type Lang = 'en' | 'yo' | 'ig' | 'ha'
type Cat = 'daily' | 'weekly' | 'monthly'

interface Bene { id: number; name: string; phone: string; network: Net }          // phone = 10 digits after +234
interface Plan { id: string; size: string; validity: string; cat: Cat; price: number }
interface Hist { id: number; network: Net; phone: string; plan: string; amount: number; name?: string; at: string }
interface Store { wallet: number; benes: Bene[]; history: Hist[]; benSeq: number; histSeq: number }
interface Tx { id: string; network: Net; phone: string; plan: string; name?: string; amount: number; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; hero?: { big: string; sub: string; net?: Net }; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; amt?: string; badge?: string; rows: [string, string][]; hist?: boolean; bits: Bit[] }

const DEMO_WALLET = 25000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_data_v1'
const NETS: Net[] = ['MTN', 'Airtel', 'Glo', '9mobile']
const CATS: Cat[] = ['daily', 'weekly', 'monthly']

/** SAMPLE plans — replace with your provider's real list. Prices line up with BASE by index. */
const BASE: [string, string, Cat][] = [
  ['500MB', '1 day', 'daily'], ['1GB', '1 day', 'daily'], ['2GB', '2 days', 'daily'],
  ['1GB', '7 days', 'weekly'], ['3.5GB', '7 days', 'weekly'], ['6GB', '7 days', 'weekly'],
  ['2GB', '30 days', 'monthly'], ['5GB', '30 days', 'monthly'], ['10GB', '30 days', 'monthly'], ['20GB', '30 days', 'monthly'],
]
const PRICES: Record<Net, number[]> = {
  MTN: [100, 350, 500, 600, 1500, 2500, 1500, 2500, 4500, 7500],
  Airtel: [100, 350, 500, 600, 1500, 2500, 1500, 2500, 4500, 7500],
  Glo: [100, 300, 450, 500, 1400, 2300, 1400, 2400, 4200, 7000],
  '9mobile': [100, 350, 500, 600, 1500, 2500, 1500, 2500, 4500, 7500],
}
const PLANS: Record<Net, Plan[]> = Object.fromEntries(NETS.map(n => [n, BASE.map(([size, validity, cat], i) => ({ id: `${n}-${i}`, size, validity, cat, price: PRICES[n][i] }))])) as Record<Net, Plan[]>
const planLabel = (p: Plan) => `${p.size} · ${p.validity}`
const fmt0 = (n: number) => '₦' + n.toLocaleString('en-NG')
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** ← your network images go here */
const LOGOS: Record<Net, string> = {
  MTN: '/images/networks/mtn.png',
  Airtel: '/images/networks/airtel.png',
  Glo: '/images/networks/glo.png',
  '9mobile': '/images/networks/9mobile.png',
}
/** fallback badge (shown if an image is missing) */
const BRAND: Record<Net, { bg: string; fg: string; short: string }> = {
  MTN: { bg: '#ffcc00', fg: '#111', short: 'MTN' },
  Airtel: { bg: '#e4002b', fg: '#fff', short: 'Air' },
  Glo: { bg: '#00a650', fg: '#fff', short: 'Glo' },
  '9mobile': { bg: '#0a6b3a', fg: '#fff', short: '9m' },
}

/** Nigerian number prefixes (written with the leading 0). Longer prefixes are checked by startsWith. */
const PREFIXES: Record<Net, string[]> = {
  MTN: ['0803', '0806', '0703', '0706', '0813', '0816', '0810', '0814', '0903', '0906', '0913', '0916', '07025', '07026', '0704'],
  Airtel: ['0802', '0808', '0708', '0812', '0701', '0902', '0901', '0904', '0907', '0912'],
  Glo: ['0805', '0807', '0705', '0815', '0811', '0905', '0915'],
  '9mobile': ['0809', '0818', '0817', '0909', '0908'],
}

/* ─────────────────────────── copy (EN complete; add yo / ig / ha keys as you translate — missing keys fall back to English) */
const EN: Record<string, string> = {
  menu: 'Menu', close: 'Close', retry: 'Retry', done: 'Done', successful: 'Successful', failed: 'Not successful', remove: 'Yes, remove',
  netT: 'No connection', netM: 'Your network connection failed. Check your internet and try again.', netBack: 'You are back online.',
  procT: 'Processing…', procM: 'Please wait a moment. Do not close this page.',
  setLang: 'Language', history: 'History', histTitle: 'Data history', noHist: 'No purchases yet. Your data bundles will show here.', viewHist: 'View history',
  airtimeWallet: 'Data', mainWallet: 'Main wallet', spentMonth: 'Spent this month', benes: 'Beneficiaries', benesShort: 'Beneficiaries',
  hideBal: 'Hide balance', showBal: 'Show balance', lastBuy: 'Last purchase',
  recent: 'Recent purchases', noRecent: 'Nothing yet',
  buyTitle: 'Buy data', buySub: 'Pick a network, enter the number and choose a plan. Data arrives in seconds.',
  netQ: 'Network', phoneQ: 'Phone number', amountQ: 'Choose a plan', benePick: 'Choose a beneficiary', addNew: 'Add new',
  phonePh: '801 234 5678', phoneHelp: 'Type the number without the first 0. +234 is added for you.',
  okNet: 'Looks like a valid {n} number', wrongNetT: 'Wrong network', wrongNet: 'This is a {d} number, but {n} is selected.', switchTo: 'Switch to {d}',
  unknownPrefix: 'This number does not match any Nigerian network. Check it and try again.',
  saveBene: 'Save as beneficiary', saveBeneSub: 'Buy for this number faster next time.', beneName: 'Beneficiary name', beneNamePh: 'e.g. Mum, Tunde',
  cNet: 'Network', cPhone: 'Phone number', cAmount: 'Price', balAfter: 'Wallet after purchase', youPay: 'You pay',
  lowWallet: 'Your Main wallet is below this price. Fund it first so the purchase can go through.',
  go: 'Buy data', how: 'Data is taken from your Main wallet and sent to the number straight away. It cannot be reversed once sent.',
  confirmBuy: 'Confirm purchase', confirm: 'Confirm', cancelBtn: 'Cancel', buyYes: 'Yes, buy', sentTo: '{p} will receive this data',
  rcOk: 'Data sent', rcSub: 'The data bundle has been delivered.', rcTime: 'Date & time', rcRef: 'Reference', rcBal: 'Main wallet balance', rcName: 'Beneficiary',
  benesTitle: 'Beneficiaries', noBenes: 'No beneficiaries yet. Add the numbers you top up often.', addBene: 'Add beneficiary', saveBeneBtn: 'Save beneficiary', cancel: 'Cancel',
  pickBene: 'Use', removeBene: 'Remove', removeTitle: 'Remove beneficiary?', removeNote: 'This only removes the saved number. Your past purchases stay in History.',
  txTitle: 'Transaction details', txType: 'Transaction type', txType_v: 'Data purchase', txId: 'Transaction ID', txTime: 'Date & time', orderAmount: 'Amount', paymentAmount: 'Total paid',
  support: 'Customer support', supportSub: 'Questions about this transaction?', supportSoon: 'Support opens from the dashboard menu.', viewReceipt: 'View receipt', receiptTitle: 'Transaction receipt',
  share: 'Share', download: 'Download', shareSaved: 'Receipt image saved. Attach it in WhatsApp or any app to share.', shareFail: 'Could not prepare the receipt. Try again.', pdfFail: 'Could not create the PDF. Check your connection and try again.',
  planQ: 'Choose a plan', cPlan: 'Data plan', m_pick_plan: 'Choose a data plan to continue.', f_daily: 'Daily', f_weekly: 'Weekly', f_monthly: 'Monthly',
  m_invalid_phone: 'Enter the full 10-digit number after +234.', m_invalid_amount: 'Enter an amount from ₦50 to ₦50,000.', m_insufficient: 'Your Main wallet balance is too low for this purchase.',
  m_error: 'Something went wrong. Please try again.', m_bene_saved: 'Beneficiary saved.', m_bene_removed: 'Beneficiary removed.', m_bene_name: 'Enter a name for this beneficiary.', m_bene_dup: 'This number is already saved.',
}
const DICT: Record<Lang, Record<string, string>> = { en: EN, yo: {}, ig: {}, ha: {} }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/** "+234 801 234 5678" from the 10 digits after +234 */
const fmtPhone = (d: string) => `+234 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`.trim()

/** keeps only digits, drops a pasted 234 / leading 0, caps at 10 digits */
function cleanDigits(v: string) {
  let d = v.replace(/\D/g, '')
  if (d.startsWith('234') && d.length > 10) d = d.slice(3)
  if (d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 10)
}

function detectNet(d: string): Net | null {
  const local = '0' + d
  for (const n of NETS) for (const p of PREFIXES[n]) if (local.startsWith(p)) return n
  return null
}

type Check = { state: 'empty' | 'typing' | 'ok' | 'mismatch' | 'unknown'; detected: Net | null }
function checkPhone(net: Net, d: string): Check {
  if (d.length < 3) return { state: 'empty', detected: null }
  const detected = detectNet(d)
  if (detected && detected !== net) return { state: 'mismatch', detected }
  if (!detected && d.length >= 4) return { state: 'unknown', detected: null }
  return { state: detected === net && d.length === 10 ? 'ok' : 'typing', detected }
}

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

function NetLogo({ n, size = 40 }: { n: Net; size?: number }) {
  const [bad, setBad] = useState(false)
  const b = BRAND[n]
  if (bad) return <span className="dp-logo fb" style={{ width: size, height: size, background: b.bg, color: b.fg, fontSize: Math.round(size * 0.34) }}>{b.short}</span>
  return <img className="dp-logo" src={LOGOS[n]} alt={n} width={size} height={size} crossOrigin="anonymous" onError={() => setBad(true)} />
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
    <div className="dp-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`dp-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="dp-dhead"><h3>{title}</h3>{onClose && <button type="button" className="dp-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`dp-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/** Network picker (with logos) */
function NetPicker({ value, onChange, compact = false }: { value: Net; onChange: (n: Net) => void; compact?: boolean }) {
  return (
    <div className={`dp-nets${compact ? ' sm' : ''}`} role="radiogroup" aria-label="Network">
      {NETS.map(n => (
        <button type="button" role="radio" aria-checked={value === n} key={n} className={`dp-nchip${value === n ? ' on' : ''}`} onClick={() => onChange(n)}>
          <NetLogo n={n} size={compact ? 30 : 40} />
          <span>{n}</span>
        </button>
      ))}
    </div>
  )
}

/** +234 phone input with live wrong-network detection */
function PhoneField({ net, digits, onDigits, onNet, t }: { net: Net; digits: string; onDigits: (d: string) => void; onNet: (n: Net) => void; t: (k: string) => string }) {
  const chk = checkPhone(net, digits)
  const bad = chk.state === 'mismatch' || chk.state === 'unknown'
  return (
    <>
      <div className={`dp-phone${bad ? ' bad' : ''}${chk.state === 'ok' ? ' good' : ''}`}>
        <span className="dp-cc"><i className="dp-flag" />+234</span>
        <input type="tel" inputMode="numeric" autoComplete="off" placeholder={t('phonePh')} value={digits} onChange={e => onDigits(cleanDigits(e.target.value))} aria-invalid={bad} aria-label={t('phoneQ')} />
      </div>
      {chk.state === 'mismatch' && chk.detected && (
        <div className="dp-warn" role="alert">
          <NetLogo n={chk.detected} size={34} />
          <div><b>{t('wrongNetT')}</b>{t('wrongNet').replace('{d}', chk.detected).replace('{n}', net)}</div>
          <button type="button" onClick={() => onNet(chk.detected as Net)}>{t('switchTo').replace('{d}', chk.detected)}</button>
        </div>
      )}
      {chk.state === 'unknown' && <div className="dp-warn" role="alert"><span className="dp-warn-i">⚠️</span><div><b>{t('wrongNetT')}</b>{t('unknownPrefix')}</div></div>}
      {chk.detected === net && chk.state !== 'empty' && <div className="dp-okmsg"><NetLogo n={net} size={20} />{t('okNet').replace('{n}', net)}</div>}
      {chk.state === 'empty' && <p className="dp-help">{t('phoneHelp')}</p>}
    </>
  )
}

/* ═══════════════════════════ component */
export default function DataPanel({ onSupport }: { onSupport?: () => void }) {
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
  const [network, setNetwork] = useState<Net>('MTN')
  const [digits, setDigits] = useState('')
  const [planId, setPlanId] = useState<string | null>(null)
  const [cat, setCat] = useState<Cat>('daily')
  const [saveBene, setSaveBene] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [err, setErr] = useState('')

  /* beneficiary form */
  const [addOpen, setAddOpen] = useState(false)
  const [bName, setBName] = useState('')
  const [bNet, setBNet] = useState<Net>('MTN')
  const [bDigits, setBDigits] = useState('')
  const [bErr, setBErr] = useState('')

  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? EN[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => { setPlanId(null) }, [network]) // plans differ per network

  /* fonts (same pair as Small Small) */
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

  const plans = PLANS[network]
  const plan = plans.find(p => p.id === planId) ?? null
  const a = plan?.price ?? 0
  const chk = checkPhone(network, digits)
  const alreadySaved = store.benes.some(b => b.phone === digits)
  const activeBene = store.benes.find(b => b.phone === digits && b.network === network)

  /* ───────── api layer (swap for real endpoints) */
  const finish = (r: Omit<ResultState, 'bits'> & { party?: boolean }) => {
    const { party, ...rest } = r
    setResult({ ...rest, bits: party ? makeBits() : [] })
  }
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, title: t('failed'), msg: t('m_' + code), rows: [] })

  const doBuy = (net: Net, d: string, pl: Plan, nameToSave: string) => {
    try {
      const amt = pl.price
      const s = clone(storeRef.current), now = new Date()
      if (s.wallet < amt) return fail('insufficient')
      s.wallet = round2(s.wallet - amt)
      s.histSeq += 1
      const known = s.benes.find(b => b.phone === d)
      const name = known?.name || nameToSave || undefined
      s.history.unshift({ id: s.histSeq, network: net, phone: d, plan: planLabel(pl), amount: amt, name, at: now.toISOString() })
      if (s.history.length > 200) s.history.length = 200
      if (nameToSave && !known) { s.benSeq += 1; s.benes.unshift({ id: s.benSeq, name: nameToSave, phone: d, network: net }) }
      setStore(s)
      setPlanId(null); setDigits(''); setSaveBene(false); setSaveName('')
      const rows: [string, string][] = [
        [t('cNet'), net], [t('cPlan'), planLabel(pl)], [t('cPhone'), fmtPhone(d)],
        ...(name ? [[t('rcName'), name] as [string, string]] : []),
        [t('rcTime'), now.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })],
        [t('rcRef'), `TAS-DAT-${yymmdd(now)}-${pad(s.histSeq, 5)}`], [t('rcBal'), fmt(s.wallet)],
      ]
      finish({ ok: true, title: t('rcOk'), msg: t('rcSub'), amt: fmt(amt), badge: `✓ ${pl.size} · ${fmtPhone(d)}`, hist: true, party: true, rows })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const wrongNetMsg = (c: Check) => t('wrongNet').replace('{d}', c.detected ?? '').replace('{n}', network)

  const onBuy = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    if (digits.length !== 10) return setErr(t('m_invalid_phone'))
    if (chk.state === 'mismatch') return setErr(wrongNetMsg(chk))
    if (chk.state === 'unknown') return setErr(t('unknownPrefix'))
    if (!plan) return setErr(t('m_pick_plan'))
    if (store.wallet < a) return setErr(t('m_insufficient'))
    const nm = saveBene && !alreadySaved ? saveName.trim() : ''
    if (saveBene && !alreadySaved && !nm) return setErr(t('m_bene_name'))
    setErr('')
    askConfirm({
      title: t("confirmBuy"), okKey: 'buyYes', note: t('how'),
      hero: { big: plan ? plan.size : '', sub: t('sentTo').replace('{p}', fmtPhone(digits)), net: network },
      rows: [[t('cNet'), network], [t('cPlan'), plan ? planLabel(plan) : '—'], [t('cPhone'), fmtPhone(digits)], ...(activeBene ? [[t('rcName'), activeBene.name] as [string, string]] : []), [t('youPay'), fmt(a), 'big'], [t('balAfter'), fmt(store.wallet - a)]],
      onOk: () => runBusy(() => doBuy(network, digits, plan as Plan, nm)),
    })
  }

  const pickBene = (b: Bene) => { setNetwork(b.network); setDigits(b.phone); setErr(''); setModal(null) }

  const openAdd = () => { setBName(''); setBNet(network); setBDigits(''); setBErr(''); setAddOpen(true) }
  const onAddBene = (e: FormEvent) => {
    e.preventDefault()
    const c = checkPhone(bNet, bDigits)
    if (!bName.trim()) return setBErr(t('m_bene_name'))
    if (bDigits.length !== 10) return setBErr(t('m_invalid_phone'))
    if (c.state === 'mismatch') return setBErr(t('wrongNet').replace('{d}', c.detected ?? '').replace('{n}', bNet))
    if (c.state === 'unknown') return setBErr(t('unknownPrefix'))
    if (store.benes.some(b => b.phone === bDigits)) return setBErr(t('m_bene_dup'))
    const s = clone(storeRef.current)
    s.benSeq += 1
    s.benes.unshift({ id: s.benSeq, name: bName.trim(), phone: bDigits, network: bNet })
    setStore(s); setAddOpen(false); setBErr(''); toast(t('m_bene_saved'))
  }
  const onRemoveBene = (b: Bene) => {
    askConfirm({
      title: t('removeTitle'), danger: true, okKey: 'remove', note: t('removeNote'),
      rows: [[t('rcName'), b.name], [t('cPhone'), fmtPhone(b.phone)], [t('cNet'), b.network]],
      onOk: () => { const s = clone(storeRef.current); s.benes = s.benes.filter(x => x.id !== b.id); setStore(s); toast(t('m_bene_removed')); setModal('benes') },
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-DAT-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, network: h.network, phone: h.phone, plan: h.plan, name: h.name, amount: h.amount, date: stamp(h.at) })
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
      onclone: doc => { const el = doc.querySelector('.dp-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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
    <div className="dp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="dp-hero">
        <div className="dp-deco" />
        <div className="dp-top"><span className="dp-tag">{t('airtimeWallet')}</span></div>
        <div className="dp-lbl">
          <span>{t('mainWallet')}</span>
          <button type="button" className="dp-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="dp-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="dp-stats">
          <div className="dp-stat"><small>{t('spentMonth')}</small><strong>{mask(spentMonth)}</strong></div>
          <div className="dp-stat"><small>{t('benes')}</small><strong>{store.benes.length}</strong></div>
        </div>
        {last && (
          <div className="dp-next">
            <span className="dp-pulse" />
            <small>{t('lastBuy')}</small>
            <strong>{last.network} · {mask(last.amount)}</strong>
          </div>
        )}
      </section>

      {/* recent purchases */}
      <section className="dp-recent">
        <div className="dp-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="dp-none">{t('noRecent')}</div> : (
          <div className="dp-strip">
            {store.history.slice(0, 9).map(h => (
              <button type="button" key={h.id} className="dp-it" onClick={() => openTx(h)}>
                <div className="dp-it-t"><NetLogo n={h.network} size={22} /><span>{h.network}</span></div>
                <div className="dp-it-a">{mask(h.amount)}</div>
                <div className="dp-it-d">{h.plan}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* buy airtime */}
      <section className="dp-card">
        <form onSubmit={onBuy} autoComplete="off">
          <h3 className="dp-h3">📶 <span>{t('buyTitle')}</span></h3>
          <p className="dp-sub">{t('buySub')}</p>

          <div className="dp-q first">{t('netQ')}</div>
          <NetPicker value={network} onChange={n => { setNetwork(n); setErr('') }} />

          <div className="dp-q">{t('phoneQ')}</div>
          {store.benes.length > 0 && (
            <div className="dp-bstrip" aria-label={t('benePick')}>
              {store.benes.slice(0, 12).map(b => (
                <button type="button" key={b.id} className={`dp-bchip${activeBene?.id === b.id ? ' on' : ''}`} onClick={() => pickBene(b)}>
                  <NetLogo n={b.network} size={22} /><span>{b.name}</span>
                </button>
              ))}
              <button type="button" className="dp-bchip add" onClick={() => { setModal('benes'); openAdd() }}>+ {t('addNew')}</button>
            </div>
          )}
          <PhoneField net={network} digits={digits} onDigits={d => { setDigits(d); setErr('') }} onNet={n => { setNetwork(n); setErr('') }} t={t} />

          {digits.length === 10 && !alreadySaved && chk.state === 'ok' && (
            <div className="dp-save">
              <label className="dp-switch">
                <input type="checkbox" checked={saveBene} onChange={e => setSaveBene(e.target.checked)} />
                <i /><div>{t('saveBene')}<small>{t('saveBeneSub')}</small></div>
              </label>
              {saveBene && <input className="dp-field" style={{ marginTop: 10 }} placeholder={t('beneNamePh')} aria-label={t('beneName')} value={saveName} maxLength={30} onChange={e => { setSaveName(e.target.value); setErr('') }} />}
            </div>
          )}

          <div className="dp-q">{t('planQ')}</div>
          <div className="dp-tabs" role="tablist">
            {CATS.map(c => <button type="button" role="tab" aria-selected={cat === c} key={c} className={`dp-tab${cat === c ? ' on' : ''}`} onClick={() => setCat(c)}>{t('f_' + c)}</button>)}
          </div>
          <div className="dp-plans" role="radiogroup" aria-label={t('planQ')}>
            {plans.filter(p => p.cat === cat).map(p => (
              <button type="button" role="radio" aria-checked={planId === p.id} key={p.id} className={`dp-plan${planId === p.id ? ' on' : ''}`} onClick={() => { setPlanId(p.id); setErr('') }}>
                <strong>{p.size}</strong><span>{p.validity}</span><em>{fmt0(p.price)}</em>
              </button>
            ))}
          </div>

          <div className="dp-sum" aria-live="polite">
            <div className="dp-sum-row"><span>{t('cNet')}</span><strong className="dp-inl"><NetLogo n={network} size={20} />{network}</strong></div>
            <div className="dp-sum-row"><span>{t('cPhone')}</span><strong>{digits ? fmtPhone(digits) : '—'}</strong></div>
            <div className="dp-sum-row"><span>{t('cPlan')}</span><strong>{plan ? planLabel(plan) : '—'}</strong></div>
            <div className="dp-sum-row"><span>{t('balAfter')}</span><strong>{mask(Math.max(store.wallet - a, 0))}</strong></div>
            <div className="dp-sum-row big"><span>{t('youPay')}</span><strong>{fmt(a)}</strong></div>
          </div>
          {a > 0 && store.wallet < a && <div className="dp-hint">{t('lowWallet')}</div>}
          {err && <div className="dp-err" role="alert">{err}</div>}
          <button className="dp-go" type="submit">{t('go')}</button>
          <p className="dp-note">{t('how')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="dp-m">
          <div className="dp-dd dp-dd-pin" ref={menuRef}>
            <button type="button" className={`dp-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`dp-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="dp-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="dp-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`dp-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="dp-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="dp-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="dp-fab" onClick={() => setModal('benes')} aria-haspopup="dialog" aria-label={t('benesTitle')}>
            <i><Ic size={16} sw={2.1}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9" /></Ic></i><span>{t('benesShort')}</span>
            {store.benes.length > 0 && <em>{store.benes.length}</em>}
          </button>

          {/* beneficiaries */}
          <Modal open={modal === 'benes'} onClose={() => { setModal(null); setAddOpen(false) }} title={t('benesTitle')} closeLabel={t('close')}>
            <div className="dp-dbody" style={{ paddingTop: 14 }}>
              {!addOpen ? (
                <button type="button" className="dp-addbtn" onClick={openAdd}><Ic size={16} sw={2.4}><path d="M12 5v14M5 12h14" /></Ic>{t('addBene')}</button>
              ) : (
                <form onSubmit={onAddBene} className="dp-addform" autoComplete="off">
                  <input className="dp-field" placeholder={t('beneNamePh')} aria-label={t('beneName')} maxLength={30} value={bName} onChange={e => { setBName(e.target.value); setBErr('') }} />
                  <div className="dp-q">{t('netQ')}</div>
                  <NetPicker compact value={bNet} onChange={n => { setBNet(n); setBErr('') }} />
                  <div className="dp-q">{t('phoneQ')}</div>
                  <PhoneField net={bNet} digits={bDigits} onDigits={d => { setBDigits(d); setBErr('') }} onNet={n => { setBNet(n); setBErr('') }} t={t} />
                  {bErr && <div className="dp-err" role="alert">{bErr}</div>}
                  <div className="dp-cbtns">
                    <button type="button" className="no" onClick={() => setAddOpen(false)}>{t('cancel')}</button>
                    <button type="submit" className="yes">{t('saveBeneBtn')}</button>
                  </div>
                </form>
              )}

              {store.benes.length === 0 ? (!addOpen && <div className="dp-empty">{t('noBenes')}</div>) : (
                <div className="dp-blist">
                  {store.benes.map(b => (
                    <article key={b.id} className="dp-bene">
                      <NetLogo n={b.network} size={42} />
                      <div className="dp-bene-main"><div className="dp-bene-name">{b.name}</div><div className="dp-bene-sub">{fmtPhone(b.phone)} · {b.network}</div></div>
                      <button type="button" className="dp-use" onClick={() => pickBene(b)}>{t('pickBene')}</button>
                      <button type="button" className="dp-del" onClick={() => onRemoveBene(b)} aria-label={`${t('removeBene')} ${b.name}`}><Ic size={15}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" /></Ic></button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="dp-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="dp-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => (
                <button type="button" key={h.id} className="dp-h" onClick={() => openTx(h)}>
                  <NetLogo n={h.network} size={38} />
                  <div className="dp-h-main"><div className="dp-h-t">{h.network} · {h.plan}</div><div className="dp-h-s">{(h.name ?? fmtPhone(h.phone)) + ' · '}{niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                  <div className="dp-h-amt">-{mask(h.amount)}</div>
                  <svg className="dp-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              ))}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="dp-dbody" style={{ padding: 16 }}>
                <div className="dp-dcard">
                  <div className="dp-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="dp-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="dp-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="dp-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="dp-drow"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="dp-drow"><span>{t('cNet')}</span><strong className="dp-inl"><NetLogo n={tx.network} size={20} />{tx.network}</strong></div>
                  <div className="dp-drow"><span>{t('cPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="dp-drow"><span>{t('cPhone')}</span><strong>{fmtPhone(tx.phone)}</strong></div>
                  {tx.name && <div className="dp-drow"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="dp-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="dp-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="dp-support" onClick={() => (onSupport ? onSupport() : toast(t('supportSoon')))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="dp-go dp-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="dp-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="dp-receipt" ref={receiptRef}>
                  <div className="dp-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="dp-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="dp-r-big">{fmt(tx.amount)}</div>
                  <div className="dp-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="dp-r-row"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="dp-r-row"><span>{t('cNet')}</span><strong>{tx.network}</strong></div>
                  <div className="dp-r-row"><span>{t('cPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="dp-r-row"><span>{t('cPhone')}</span><strong>{fmtPhone(tx.phone)}</strong></div>
                  {tx.name && <div className="dp-r-row"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="dp-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="dp-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="dp-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="dp-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="dp-dbody">
                {confirm.hero && <div className="dp-chero"><div className="dp-cico">{confirm.hero.net ? <NetLogo n={confirm.hero.net} size={60} /> : '📱'}</div><div className="dp-cbig">{confirm.hero.big}</div><div className="dp-csub">{confirm.hero.sub}</div></div>}
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="dp-cnote">{confirm.note}</p>}
                <div className="dp-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="dp-res">
            <div className="dp-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="dp-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="dp-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`dp-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="dp-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.amt && <div className="dp-rcamt">{result.amt}</div>}
                {result.badge && <span className="dp-rcbadge">{result.badge}</span>}
                {result.rows.length > 0 && <div className="dp-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="dp-rbtns">
                  <button type="button" className="dp-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="dp-ghost" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {conn && (
            <div className={`dp-net${conn === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="dp-net-i">{conn === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with dp- */
const CSS = `
.dp,.dp-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.dp{max-width:760px;margin:0 auto;padding-bottom:100px}
.dp *,.dp-m *{box-sizing:border-box}
.dp h3,.dp h4,.dp-m h3{margin:0}
.dp button,.dp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.dp button:focus-visible,.dp-m button:focus-visible,.dp-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.dp-dd{position:relative}
.dp-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.dp-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.dp-burger i,.dp-burger i:before,.dp-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.dp-burger i{position:relative}
.dp-burger i:before,.dp-burger i:after{content:"";position:absolute;left:0}
.dp-burger i:before{top:-6px}.dp-burger i:after{top:6px}
.dp-burger.on{background:var(--yl);border-color:var(--yb)}
.dp-burger.on i{background:transparent}
.dp-burger.on i:before{top:0;transform:rotate(45deg)}
.dp-burger.on i:after{top:0;transform:rotate(-45deg)}
.dp-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.dp-hpanel.open{opacity:1;visibility:visible;transform:none}
.dp-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.dp-hitem:hover{background:var(--p)}
.dp-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.dp-hic.y{background:#fff3cf;color:#8a6200}
.dp-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.dp-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.dp-menu.open{display:grid}
.dp-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.dp-menu button:hover{background:var(--p);color:var(--g)}
.dp-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.dp-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.dp-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.dp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.dp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.dp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.dp-hero>*:not(.dp-deco){position:relative;z-index:1}
.dp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.dp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.dp-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.dp-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.dp-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.dp-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.dp-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.dp-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.dp-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-stat:first-child strong{color:#ffe08a}
.dp-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.dp-next small{color:#ffffffc9;font-size:11px}
.dp-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.dp-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:dppulse 2s ease-out infinite}
@keyframes dppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.dp-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.dp-h3{display:flex;align-items:center;gap:9px;margin:0 0 6px;font:800 15px var(--fh);letter-spacing:-.02em}
.dp-sub{margin:0 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}

.dp-recent{margin-top:16px}
.dp-rt{margin:0 4px 9px}
.dp-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.dp-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.dp-strip::-webkit-scrollbar{display:none}
.dp-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.dp-it-t{display:flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-it-d{margin-top:3px;color:var(--muted);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.dp-logo{display:block;flex:none;object-fit:contain;border-radius:50%;background:#fff}
.dp-logo.fb{display:grid;place-items:center;font:800 11px var(--fh);letter-spacing:-.02em}
.dp-inl{display:inline-flex;align-items:center;gap:7px}

.dp-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.dp-q.first{margin-top:0}
.dp-nets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.dp-nchip{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 9px;border:1px solid var(--line);border-radius:15px;background:#fff;color:#55635a;font-size:10.5px;font-weight:800;cursor:pointer;transition:.15s}
.dp-nchip .dp-logo{box-shadow:0 0 0 1px #0000000f}
.dp-nchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.dp-nets.sm .dp-nchip{flex-direction:row;justify-content:center;gap:6px;padding:7px 4px}

 .dp-tabs{display:flex;gap:6px;padding:4px;border-radius:14px;background:#f0f5f1}
.dp-tab{flex:1;min-height:38px;border:0;border-radius:11px;background:transparent;color:#55635a;font:800 12px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.dp-tab.on{background:#fff;color:var(--g);box-shadow:0 2px 8px -3px #12301f55}
.dp-plans{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.dp-plan{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:13px 14px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:left;cursor:pointer;transition:.15s}
.dp-plan strong{font:800 18px var(--fh);letter-spacing:-.03em}
.dp-plan span{color:var(--muted);font-size:11px;font-weight:600}
.dp-plan em{margin-top:6px;font:800 13px var(--fh);font-style:normal;color:#7a5600}
.dp-plan.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.dp-bstrip{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px}
.dp-bstrip::-webkit-scrollbar{display:none}
.dp-bchip{flex:none;display:inline-flex;align-items:center;gap:7px;min-height:38px;max-width:160px;padding:0 13px 0 7px;border:1px solid var(--line);border-radius:99px;background:#fff;color:#4f5d54;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer}
.dp-bchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-bchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.dp-bchip.add{padding:0 14px;border-style:dashed;border-color:#e0c872;background:var(--yl);color:#7a5600;font-weight:800}

.dp-phone{display:flex;align-items:stretch;border:1px solid #dbe6de;border-radius:14px;background:#fff;overflow:hidden;transition:border-color .15s,box-shadow .15s}
.dp-phone:focus-within{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.dp-phone.bad{border-color:#e4a39b;background:#fffafa}
.dp-phone.bad:focus-within{outline-color:#f1c4be;border-color:#b42318}
.dp-phone.good{border-color:#8fcaa6}
.dp-cc{display:inline-flex;align-items:center;gap:8px;padding:0 12px 0 14px;background:var(--p);border-right:1px solid #d6e8dc;color:var(--g);font:800 14px var(--fh);letter-spacing:-.01em;white-space:nowrap}
.dp-flag{width:20px;height:14px;border-radius:3px;background:linear-gradient(90deg,#008751 33.3%,#fff 33.3% 66.6%,#008751 66.6%);box-shadow:0 0 0 1px #0000001a}
.dp-phone input{flex:1;min-width:0;min-height:48px;padding:0 14px;border:0;outline:0;background:transparent;color:var(--ink);font:700 16px 'DM Sans',sans-serif;letter-spacing:.03em}
.dp-help{margin:8px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.dp-okmsg{display:flex;align-items:center;gap:7px;margin-top:9px;color:#167449;font-size:11.5px;font-weight:700}
.dp-warn{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#fdecea;border:1px solid #f6d0cb;color:#66756b;font-size:11.5px;line-height:1.5;animation:dpshake .35s}
.dp-warn div{flex:1;min-width:0}
.dp-warn b{display:block;color:#b42318;font-size:12.5px}
.dp-warn-i{flex:none;font-size:20px}
.dp-warn button{flex:none;min-height:36px;padding:0 12px;border:0;border-radius:10px;background:#b42318;color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
@keyframes dpshake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}

.dp-save{margin-top:14px;padding:12px 14px;border-radius:14px;background:#f6f9f6;border:1px solid #e3ece6}
.dp-switch{display:flex;align-items:center;gap:12px;cursor:pointer}
.dp-switch input{position:absolute;opacity:0;pointer-events:none}
.dp-switch i{position:relative;flex:none;width:42px;height:24px;border-radius:99px;background:#cfd9d2;transition:background .2s}
.dp-switch i:after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}
.dp-switch input:checked+i{background:var(--g)}
.dp-switch input:checked+i:after{transform:translateX(18px)}
.dp-switch input:focus-visible+i{outline:3px solid #a8d8ba;outline-offset:2px}
.dp-switch div{font-size:12.5px;font-weight:700}
.dp-switch small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:500}

.dp-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.dp-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.dp-money{position:relative}
.dp-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.dp-money .dp-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.dp-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.dp-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.dp-quick button:hover,.dp-quick button.on{background:#ffefba;border-style:solid}
.dp-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.dp-sum-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.dp-sum-row+.dp-sum-row{border-top:1px dashed #e0e9e2}
.dp-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.dp-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.dp-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.dp-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.dp-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.dp-go:hover{transform:translateY(-1px)}
.dp-go.dp-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.dp-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.dp-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.dp-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.dp-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.dp-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.dp-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.dp-addbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border:1px dashed #e0c872;border-radius:14px;background:var(--yl);color:#7a5600;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.dp-addbtn:hover{background:#ffefba}
.dp-addform{padding:14px;border:1px solid var(--line);border-radius:18px;background:#fbfdfb}
.dp-addform .dp-q:first-of-type{margin-top:14px}
.dp-blist{margin-top:14px}
.dp-bene{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.dp-bene+.dp-bene{margin-top:10px}
.dp-bene-main{min-width:0;flex:1}
.dp-bene-name{font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-bene-sub{margin-top:3px;color:var(--muted);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-use{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.dp-del{flex:none;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:9px;background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd;cursor:pointer}
.dp-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.dp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.dp-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:dppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes dppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.dp-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.dp-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.dp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.dp-dbody{overflow-y:auto;padding:6px 18px 20px}
.dp-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.dp-h:hover{background:#f8faf8}
.dp-h:last-child{border-bottom:0}
.dp-h-main{min-width:0;flex:1}
.dp-h-t{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.dp-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.dp-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.dp-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.dp-crow:last-child{border-bottom:0}
.dp-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.dp-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.dp-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.dp-cbtns{display:flex;gap:10px;margin-top:18px}
.dp-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.dp-cbtns .no{background:#f0f3f0;color:#4f5d54}
.dp-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.dp-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.dp-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.dp-cico{width:68px;height:68px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.dp-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.dp-csub{margin-top:5px;color:var(--muted);font-size:12px}

.dp-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.dp-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.dp-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.dp-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:dpbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.dp-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.dp-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:dppulse2 1.6s .5s ease-out 2}
.dp-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes dppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.dp-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:dpdraw .45s .25s ease forwards}
@keyframes dpdraw{to{stroke-dashoffset:0}}
@keyframes dpbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.dp-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.dp-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.dp-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.dp-rbtns{width:100%}
.dp-res .dp-go{margin-top:18px}
.dp-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.dp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:dpconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes dpconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.dp-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:dpspin .9s linear infinite}
@keyframes dpspin{to{transform:rotate(360deg)}}

.dp-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:dpnet .3s ease}
.dp-net.ok{border-color:#cfe8d8}
.dp-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.dp-net.ok .dp-net-i{background:#e8f5ed}
.dp-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.dp-net b{display:block;color:#b42318;font-size:12.5px}
.dp-net.ok b{color:#126b3f}
.dp-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes dpnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.dp-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.dp-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.dp-drow{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.dp-drow span:first-child{color:#8b968f}
.dp-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.dp-drow.total strong{color:var(--g);font-size:14.5px}
.dp-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.dp-support:hover{background:#f8faf8}
.dp-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.dp-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.dp-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.dp-support>svg{color:#cbd5cd}

.dp-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.dp-receipt:before,.dp-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.dp-receipt:before{left:-6px;background-position:right 0}
.dp-receipt:after{right:-6px}
.dp-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.dp-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.dp-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.dp-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.dp-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.dp-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.dp-r-row:last-child{border-bottom:0}
.dp-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.dp-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.dp-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.dp-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.dp-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .dp-modal{padding:16px}
  .dp-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .dp-res{max-width:none}
  .dp-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .dp-card{padding:15px;border-radius:20px}
  .dp-hero{padding:16px 15px 17px;border-radius:20px}
  .dp-it{flex-basis:calc((100% - 10px)/2)}
  .dp-fab span{display:none}
  .dp-fab{width:56px;padding:0;justify-content:center}
  .dp-warn{flex-wrap:wrap}
  .dp-warn button{width:100%}
}
@media(max-width:380px){
  .dp-big{font-size:27px}
  .dp-nchip{font-size:9.5px}
}
@media(prefers-reduced-motion:reduce){.dp *,.dp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.dp-conf{display:none}}
`
