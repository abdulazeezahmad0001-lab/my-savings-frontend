import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Buy Airtime — React panel (same design language as SmallSmallPanel)

   Features: network logos, fixed +234 prefix, wrong-network detection,
   beneficiaries (add / use / remove / save-on-purchase), hamburger menu
   (language + history), history → transaction details → receipt (share PNG /
   download PDF), hide balance, offline banner, confirm + processing + result.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)

   NETWORK LOGOS — put your images here (png / svg / webp all fine):
     /public/images/networks/mtn.png
     /public/images/networks/airtel.png
     /public/images/networks/glo.png
     /public/images/networks/9mobile.png
   Change the paths in `LOGOS` below if you save them elsewhere.
   Until the images exist, a coloured badge with the network initials shows.

   DATA LAYER: everything persists to localStorage so the panel works today.
   Replace the body of `doBuy` (and `loadStore`) with real fetch calls later.
   ════════════════════════════════════════════════════════════════════════ */

type Net = 'MTN' | 'Airtel' | 'Glo' | '9mobile'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Bene { id: number; name: string; phone: string; network: Net }          // phone = 10 digits after +234
interface Hist { id: number; network: Net; phone: string; amount: number; name?: string; at: string }
interface Store { wallet: number; benes: Bene[]; history: Hist[]; benSeq: number; histSeq: number }
interface Tx { id: string; network: Net; phone: string; name?: string; amount: number; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; hero?: { big: string; sub: string; net?: Net }; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; amt?: string; badge?: string; rows: [string, string][]; hist?: boolean; bits: Bit[] }

const MIN = 50
const MAX = 50_000
const DEMO_WALLET = 25000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_airtime_v1'
const QUICK = [100, 200, 500, 1000, 2000]
const NETS: Net[] = ['MTN', 'Airtel', 'Glo', '9mobile']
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
  setLang: 'Language', history: 'History', histTitle: 'Airtime history', noHist: 'No purchases yet. Your airtime will show here.', viewHist: 'View history',
  airtimeWallet: 'Airtime', mainWallet: 'Main wallet', spentMonth: 'Spent this month', benes: 'Beneficiaries', benesShort: 'Beneficiaries',
  hideBal: 'Hide balance', showBal: 'Show balance', lastBuy: 'Last purchase',
  recent: 'Recent purchases', noRecent: 'Nothing yet',
  buyTitle: 'Buy airtime', buySub: 'Pick a network, enter the number and amount. Airtime arrives in seconds.',
  netQ: 'Network', phoneQ: 'Phone number', amountQ: 'Amount', benePick: 'Choose a beneficiary', addNew: 'Add new',
  phonePh: '801 234 5678', phoneHelp: 'Type the number without the first 0. +234 is added for you.',
  okNet: 'Looks like a valid {n} number', wrongNetT: 'Wrong network', wrongNet: 'This is a {d} number, but {n} is selected.', switchTo: 'Switch to {d}',
  unknownPrefix: 'This number does not match any Nigerian network. Check it and try again.',
  saveBene: 'Save as beneficiary', saveBeneSub: 'Buy for this number faster next time.', beneName: 'Beneficiary name', beneNamePh: 'e.g. Mum, Tunde',
  cNet: 'Network', cPhone: 'Phone number', cAmount: 'Amount', balAfter: 'Wallet after purchase', youPay: 'You pay',
  lowWallet: 'Your Main wallet is below this amount. Fund it first so the purchase can go through.',
  go: 'Buy airtime', how: 'Airtime is taken from your Main wallet and sent to the number straight away. It cannot be reversed once sent.',
  confirmBuy: 'Confirm purchase', confirm: 'Confirm', cancelBtn: 'Cancel', buyYes: 'Yes, buy', sentTo: 'airtime for {p}',
  rcOk: 'Airtime sent', rcSub: 'The airtime has been delivered.', rcTime: 'Date & time', rcRef: 'Reference', rcBal: 'Main wallet balance', rcName: 'Beneficiary',
  benesTitle: 'Beneficiaries', noBenes: 'No beneficiaries yet. Add the numbers you top up often.', addBene: 'Add beneficiary', saveBeneBtn: 'Save beneficiary', cancel: 'Cancel',
  pickBene: 'Use', removeBene: 'Remove', removeTitle: 'Remove beneficiary?', removeNote: 'This only removes the saved number. Your past purchases stay in History.',
  txTitle: 'Transaction details', txType: 'Transaction type', txType_v: 'Airtime purchase', txId: 'Transaction ID', txTime: 'Date & time', orderAmount: 'Amount', paymentAmount: 'Total paid',
  support: 'Customer support', supportSub: 'Questions about this transaction?', supportSoon: 'Support opens from the dashboard menu.', viewReceipt: 'View receipt', receiptTitle: 'Transaction receipt',
  share: 'Share', download: 'Download', shareSaved: 'Receipt image saved. Attach it in WhatsApp or any app to share.', shareFail: 'Could not prepare the receipt. Try again.', pdfFail: 'Could not create the PDF. Check your connection and try again.',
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
  if (bad) return <span className="ap-logo fb" style={{ width: size, height: size, background: b.bg, color: b.fg, fontSize: Math.round(size * 0.34) }}>{b.short}</span>
  return <img className="ap-logo" src={LOGOS[n]} alt={n} width={size} height={size} crossOrigin="anonymous" onError={() => setBad(true)} />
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
    <div className="ap-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ap-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="ap-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ap-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`ap-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/** Network picker (with logos) */
function NetPicker({ value, onChange, compact = false }: { value: Net; onChange: (n: Net) => void; compact?: boolean }) {
  return (
    <div className={`ap-nets${compact ? ' sm' : ''}`} role="radiogroup" aria-label="Network">
      {NETS.map(n => (
        <button type="button" role="radio" aria-checked={value === n} key={n} className={`ap-nchip${value === n ? ' on' : ''}`} onClick={() => onChange(n)}>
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
      <div className={`ap-phone${bad ? ' bad' : ''}${chk.state === 'ok' ? ' good' : ''}`}>
        <span className="ap-cc"><i className="ap-flag" />+234</span>
        <input type="tel" inputMode="numeric" autoComplete="off" placeholder={t('phonePh')} value={digits} onChange={e => onDigits(cleanDigits(e.target.value))} aria-invalid={bad} aria-label={t('phoneQ')} />
      </div>
      {chk.state === 'mismatch' && chk.detected && (
        <div className="ap-warn" role="alert">
          <NetLogo n={chk.detected} size={34} />
          <div><b>{t('wrongNetT')}</b>{t('wrongNet').replace('{d}', chk.detected).replace('{n}', net)}</div>
          <button type="button" onClick={() => onNet(chk.detected as Net)}>{t('switchTo').replace('{d}', chk.detected)}</button>
        </div>
      )}
      {chk.state === 'unknown' && <div className="ap-warn" role="alert"><span className="ap-warn-i">⚠️</span><div><b>{t('wrongNetT')}</b>{t('unknownPrefix')}</div></div>}
      {chk.detected === net && chk.state !== 'empty' && <div className="ap-okmsg"><NetLogo n={net} size={20} />{t('okNet').replace('{n}', net)}</div>}
      {chk.state === 'empty' && <p className="ap-help">{t('phoneHelp')}</p>}
    </>
  )
}

/* ═══════════════════════════ component */
export default function AirtimePanel({ onSupport }: { onSupport?: () => void }) {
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
  const [amount, setAmount] = useState('')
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

  const a = round2(parseFloat(amount) || 0)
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

  const doBuy = (net: Net, d: string, amt: number, nameToSave: string) => {
    try {
      const s = clone(storeRef.current), now = new Date()
      if (s.wallet < amt) return fail('insufficient')
      s.wallet = round2(s.wallet - amt)
      s.histSeq += 1
      const known = s.benes.find(b => b.phone === d)
      const name = known?.name || nameToSave || undefined
      s.history.unshift({ id: s.histSeq, network: net, phone: d, amount: amt, name, at: now.toISOString() })
      if (s.history.length > 200) s.history.length = 200
      if (nameToSave && !known) { s.benSeq += 1; s.benes.unshift({ id: s.benSeq, name: nameToSave, phone: d, network: net }) }
      setStore(s)
      setAmount(''); setDigits(''); setSaveBene(false); setSaveName('')
      const rows: [string, string][] = [
        [t('cNet'), net], [t('cPhone'), fmtPhone(d)],
        ...(name ? [[t('rcName'), name] as [string, string]] : []),
        [t('rcTime'), now.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })],
        [t('rcRef'), `TAS-AIR-${yymmdd(now)}-${pad(s.histSeq, 5)}`], [t('rcBal'), fmt(s.wallet)],
      ]
      finish({ ok: true, title: t('rcOk'), msg: t('rcSub'), amt: fmt(amt), badge: `✓ ${net} · ${fmtPhone(d)}`, hist: true, party: true, rows })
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
    if (a < MIN || a > MAX) return setErr(t('m_invalid_amount'))
    if (store.wallet < a) return setErr(t('m_insufficient'))
    const nm = saveBene && !alreadySaved ? saveName.trim() : ''
    if (saveBene && !alreadySaved && !nm) return setErr(t('m_bene_name'))
    setErr('')
    askConfirm({
      title: t("confirmBuy"), okKey: 'buyYes', note: t('how'),
      hero: { big: fmt(a), sub: t('sentTo').replace('{p}', fmtPhone(digits)), net: network },
      rows: [[t('cNet'), network], [t('cPhone'), fmtPhone(digits)], ...(activeBene ? [[t('rcName'), activeBene.name] as [string, string]] : []), [t('youPay'), fmt(a), 'big'], [t('balAfter'), fmt(store.wallet - a)]],
      onOk: () => runBusy(() => doBuy(network, digits, a, nm)),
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
    setTx({ id: `TAS-AIR-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, network: h.network, phone: h.phone, name: h.name, amount: h.amount, date: stamp(h.at) })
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
      onclone: doc => { const el = doc.querySelector('.ap-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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
    <div className="ap">
      <style>{CSS}</style>

      {/* hero */}
      <section className="ap-hero">
        <div className="ap-deco" />
        <div className="ap-top"><span className="ap-tag">{t('airtimeWallet')}</span></div>
        <div className="ap-lbl">
          <span>{t('mainWallet')}</span>
          <button type="button" className="ap-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="ap-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="ap-stats">
          <div className="ap-stat"><small>{t('spentMonth')}</small><strong>{mask(spentMonth)}</strong></div>
          <div className="ap-stat"><small>{t('benes')}</small><strong>{store.benes.length}</strong></div>
        </div>
        {last && (
          <div className="ap-next">
            <span className="ap-pulse" />
            <small>{t('lastBuy')}</small>
            <strong>{last.network} · {mask(last.amount)}</strong>
          </div>
        )}
      </section>

      {/* recent purchases */}
      <section className="ap-recent">
        <div className="ap-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="ap-none">{t('noRecent')}</div> : (
          <div className="ap-strip">
            {store.history.slice(0, 9).map(h => (
              <button type="button" key={h.id} className="ap-it" onClick={() => openTx(h)}>
                <div className="ap-it-t"><NetLogo n={h.network} size={22} /><span>{h.network}</span></div>
                <div className="ap-it-a">{mask(h.amount)}</div>
                <div className="ap-it-d">{h.name ?? fmtPhone(h.phone)}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* buy airtime */}
      <section className="ap-card">
        <form onSubmit={onBuy} autoComplete="off">
          <h3 className="ap-h3">📱 <span>{t('buyTitle')}</span></h3>
          <p className="ap-sub">{t('buySub')}</p>

          <div className="ap-q first">{t('netQ')}</div>
          <NetPicker value={network} onChange={n => { setNetwork(n); setErr('') }} />

          <div className="ap-q">{t('phoneQ')}</div>
          {store.benes.length > 0 && (
            <div className="ap-bstrip" aria-label={t('benePick')}>
              {store.benes.slice(0, 12).map(b => (
                <button type="button" key={b.id} className={`ap-bchip${activeBene?.id === b.id ? ' on' : ''}`} onClick={() => pickBene(b)}>
                  <NetLogo n={b.network} size={22} /><span>{b.name}</span>
                </button>
              ))}
              <button type="button" className="ap-bchip add" onClick={() => { setModal('benes'); openAdd() }}>+ {t('addNew')}</button>
            </div>
          )}
          <PhoneField net={network} digits={digits} onDigits={d => { setDigits(d); setErr('') }} onNet={n => { setNetwork(n); setErr('') }} t={t} />

          {digits.length === 10 && !alreadySaved && chk.state === 'ok' && (
            <div className="ap-save">
              <label className="ap-switch">
                <input type="checkbox" checked={saveBene} onChange={e => setSaveBene(e.target.checked)} />
                <i /><div>{t('saveBene')}<small>{t('saveBeneSub')}</small></div>
              </label>
              {saveBene && <input className="ap-field" style={{ marginTop: 10 }} placeholder={t('beneNamePh')} aria-label={t('beneName')} value={saveName} maxLength={30} onChange={e => { setSaveName(e.target.value); setErr('') }} />}
            </div>
          )}

          <div className="ap-q">{t('amountQ')}</div>
          <div className="ap-money"><b>₦</b><input className="ap-field" type="number" inputMode="numeric" min={MIN} max={MAX} step={1} required placeholder="1000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="ap-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>

          <div className="ap-sum" aria-live="polite">
            <div className="ap-sum-row"><span>{t('cNet')}</span><strong className="ap-inl"><NetLogo n={network} size={20} />{network}</strong></div>
            <div className="ap-sum-row"><span>{t('cPhone')}</span><strong>{digits ? fmtPhone(digits) : '—'}</strong></div>
            <div className="ap-sum-row"><span>{t('cAmount')}</span><strong>{fmt(a)}</strong></div>
            <div className="ap-sum-row"><span>{t('balAfter')}</span><strong>{mask(Math.max(store.wallet - a, 0))}</strong></div>
            <div className="ap-sum-row big"><span>{t('youPay')}</span><strong>{fmt(a)}</strong></div>
          </div>
          {a > 0 && store.wallet < a && <div className="ap-hint">{t('lowWallet')}</div>}
          {err && <div className="ap-err" role="alert">{err}</div>}
          <button className="ap-go" type="submit">{t('go')}</button>
          <p className="ap-note">{t('how')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ap-m">
          <div className="ap-dd ap-dd-pin" ref={menuRef}>
            <button type="button" className={`ap-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`ap-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="ap-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="ap-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`ap-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="ap-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="ap-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="ap-fab" onClick={() => setModal('benes')} aria-haspopup="dialog" aria-label={t('benesTitle')}>
            <i><Ic size={16} sw={2.1}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9" /></Ic></i><span>{t('benesShort')}</span>
            {store.benes.length > 0 && <em>{store.benes.length}</em>}
          </button>

          {/* beneficiaries */}
          <Modal open={modal === 'benes'} onClose={() => { setModal(null); setAddOpen(false) }} title={t('benesTitle')} closeLabel={t('close')}>
            <div className="ap-dbody" style={{ paddingTop: 14 }}>
              {!addOpen ? (
                <button type="button" className="ap-addbtn" onClick={openAdd}><Ic size={16} sw={2.4}><path d="M12 5v14M5 12h14" /></Ic>{t('addBene')}</button>
              ) : (
                <form onSubmit={onAddBene} className="ap-addform" autoComplete="off">
                  <input className="ap-field" placeholder={t('beneNamePh')} aria-label={t('beneName')} maxLength={30} value={bName} onChange={e => { setBName(e.target.value); setBErr('') }} />
                  <div className="ap-q">{t('netQ')}</div>
                  <NetPicker compact value={bNet} onChange={n => { setBNet(n); setBErr('') }} />
                  <div className="ap-q">{t('phoneQ')}</div>
                  <PhoneField net={bNet} digits={bDigits} onDigits={d => { setBDigits(d); setBErr('') }} onNet={n => { setBNet(n); setBErr('') }} t={t} />
                  {bErr && <div className="ap-err" role="alert">{bErr}</div>}
                  <div className="ap-cbtns">
                    <button type="button" className="no" onClick={() => setAddOpen(false)}>{t('cancel')}</button>
                    <button type="submit" className="yes">{t('saveBeneBtn')}</button>
                  </div>
                </form>
              )}

              {store.benes.length === 0 ? (!addOpen && <div className="ap-empty">{t('noBenes')}</div>) : (
                <div className="ap-blist">
                  {store.benes.map(b => (
                    <article key={b.id} className="ap-bene">
                      <NetLogo n={b.network} size={42} />
                      <div className="ap-bene-main"><div className="ap-bene-name">{b.name}</div><div className="ap-bene-sub">{fmtPhone(b.phone)} · {b.network}</div></div>
                      <button type="button" className="ap-use" onClick={() => pickBene(b)}>{t('pickBene')}</button>
                      <button type="button" className="ap-del" onClick={() => onRemoveBene(b)} aria-label={`${t('removeBene')} ${b.name}`}><Ic size={15}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" /></Ic></button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="ap-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="ap-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => (
                <button type="button" key={h.id} className="ap-h" onClick={() => openTx(h)}>
                  <NetLogo n={h.network} size={38} />
                  <div className="ap-h-main"><div className="ap-h-t">{h.network} · {h.name ?? fmtPhone(h.phone)}</div><div className="ap-h-s">{h.name ? fmtPhone(h.phone) + ' · ' : ''}{niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                  <div className="ap-h-amt">-{mask(h.amount)}</div>
                  <svg className="ap-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              ))}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ap-dbody" style={{ padding: 16 }}>
                <div className="ap-dcard">
                  <div className="ap-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="ap-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ap-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="ap-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="ap-drow"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="ap-drow"><span>{t('cNet')}</span><strong className="ap-inl"><NetLogo n={tx.network} size={20} />{tx.network}</strong></div>
                  <div className="ap-drow"><span>{t('cPhone')}</span><strong>{fmtPhone(tx.phone)}</strong></div>
                  {tx.name && <div className="ap-drow"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="ap-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ap-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="ap-support" onClick={() => (onSupport ? onSupport() : toast(t('supportSoon')))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="ap-go ap-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ap-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="ap-receipt" ref={receiptRef}>
                  <div className="ap-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="ap-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="ap-r-big">{fmt(tx.amount)}</div>
                  <div className="ap-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="ap-r-row"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="ap-r-row"><span>{t('cNet')}</span><strong>{tx.network}</strong></div>
                  <div className="ap-r-row"><span>{t('cPhone')}</span><strong>{fmtPhone(tx.phone)}</strong></div>
                  {tx.name && <div className="ap-r-row"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="ap-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ap-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ap-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="ap-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="ap-dbody">
                {confirm.hero && <div className="ap-chero"><div className="ap-cico">{confirm.hero.net ? <NetLogo n={confirm.hero.net} size={60} /> : '📱'}</div><div className="ap-cbig">{confirm.hero.big}</div><div className="ap-csub">{confirm.hero.sub}</div></div>}
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="ap-cnote">{confirm.note}</p>}
                <div className="ap-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="ap-res">
            <div className="ap-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="ap-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="ap-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`ap-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ap-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.amt && <div className="ap-rcamt">{result.amt}</div>}
                {result.badge && <span className="ap-rcbadge">{result.badge}</span>}
                {result.rows.length > 0 && <div className="ap-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="ap-rbtns">
                  <button type="button" className="ap-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="ap-ghost" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {conn && (
            <div className={`ap-net${conn === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="ap-net-i">{conn === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with ap- */
const CSS = `
.ap,.ap-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ap{max-width:760px;margin:0 auto;padding-bottom:100px}
.ap *,.ap-m *{box-sizing:border-box}
.ap h3,.ap h4,.ap-m h3{margin:0}
.ap button,.ap-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ap button:focus-visible,.ap-m button:focus-visible,.ap-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.ap-dd{position:relative}
.ap-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ap-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ap-burger i,.ap-burger i:before,.ap-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ap-burger i{position:relative}
.ap-burger i:before,.ap-burger i:after{content:"";position:absolute;left:0}
.ap-burger i:before{top:-6px}.ap-burger i:after{top:6px}
.ap-burger.on{background:var(--yl);border-color:var(--yb)}
.ap-burger.on i{background:transparent}
.ap-burger.on i:before{top:0;transform:rotate(45deg)}
.ap-burger.on i:after{top:0;transform:rotate(-45deg)}
.ap-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ap-hpanel.open{opacity:1;visibility:visible;transform:none}
.ap-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.ap-hitem:hover{background:var(--p)}
.ap-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ap-hic.y{background:#fff3cf;color:#8a6200}
.ap-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.ap-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.ap-menu.open{display:grid}
.ap-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.ap-menu button:hover{background:var(--p);color:var(--g)}
.ap-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.ap-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ap-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ap-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ap-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ap-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ap-hero>*:not(.ap-deco){position:relative;z-index:1}
.ap-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ap-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ap-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.ap-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.ap-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.ap-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.ap-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.ap-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ap-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-stat:first-child strong{color:#ffe08a}
.ap-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.ap-next small{color:#ffffffc9;font-size:11px}
.ap-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.ap-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:appulse 2s ease-out infinite}
@keyframes appulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.ap-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.ap-h3{display:flex;align-items:center;gap:9px;margin:0 0 6px;font:800 15px var(--fh);letter-spacing:-.02em}
.ap-sub{margin:0 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}

.ap-recent{margin-top:16px}
.ap-rt{margin:0 4px 9px}
.ap-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.ap-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.ap-strip::-webkit-scrollbar{display:none}
.ap-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.ap-it-t{display:flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-it-d{margin-top:3px;color:var(--muted);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.ap-logo{display:block;flex:none;object-fit:contain;border-radius:50%;background:#fff}
.ap-logo.fb{display:grid;place-items:center;font:800 11px var(--fh);letter-spacing:-.02em}
.ap-inl{display:inline-flex;align-items:center;gap:7px}

.ap-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.ap-q.first{margin-top:0}
.ap-nets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.ap-nchip{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 9px;border:1px solid var(--line);border-radius:15px;background:#fff;color:#55635a;font-size:10.5px;font-weight:800;cursor:pointer;transition:.15s}
.ap-nchip .ap-logo{box-shadow:0 0 0 1px #0000000f}
.ap-nchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ap-nets.sm .ap-nchip{flex-direction:row;justify-content:center;gap:6px;padding:7px 4px}

.ap-bstrip{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px}
.ap-bstrip::-webkit-scrollbar{display:none}
.ap-bchip{flex:none;display:inline-flex;align-items:center;gap:7px;min-height:38px;max-width:160px;padding:0 13px 0 7px;border:1px solid var(--line);border-radius:99px;background:#fff;color:#4f5d54;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ap-bchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ap-bchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ap-bchip.add{padding:0 14px;border-style:dashed;border-color:#e0c872;background:var(--yl);color:#7a5600;font-weight:800}

.ap-phone{display:flex;align-items:stretch;border:1px solid #dbe6de;border-radius:14px;background:#fff;overflow:hidden;transition:border-color .15s,box-shadow .15s}
.ap-phone:focus-within{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ap-phone.bad{border-color:#e4a39b;background:#fffafa}
.ap-phone.bad:focus-within{outline-color:#f1c4be;border-color:#b42318}
.ap-phone.good{border-color:#8fcaa6}
.ap-cc{display:inline-flex;align-items:center;gap:8px;padding:0 12px 0 14px;background:var(--p);border-right:1px solid #d6e8dc;color:var(--g);font:800 14px var(--fh);letter-spacing:-.01em;white-space:nowrap}
.ap-flag{width:20px;height:14px;border-radius:3px;background:linear-gradient(90deg,#008751 33.3%,#fff 33.3% 66.6%,#008751 66.6%);box-shadow:0 0 0 1px #0000001a}
.ap-phone input{flex:1;min-width:0;min-height:48px;padding:0 14px;border:0;outline:0;background:transparent;color:var(--ink);font:700 16px 'DM Sans',sans-serif;letter-spacing:.03em}
.ap-help{margin:8px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.ap-okmsg{display:flex;align-items:center;gap:7px;margin-top:9px;color:#167449;font-size:11.5px;font-weight:700}
.ap-warn{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#fdecea;border:1px solid #f6d0cb;color:#66756b;font-size:11.5px;line-height:1.5;animation:apshake .35s}
.ap-warn div{flex:1;min-width:0}
.ap-warn b{display:block;color:#b42318;font-size:12.5px}
.ap-warn-i{flex:none;font-size:20px}
.ap-warn button{flex:none;min-height:36px;padding:0 12px;border:0;border-radius:10px;background:#b42318;color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
@keyframes apshake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}

.ap-save{margin-top:14px;padding:12px 14px;border-radius:14px;background:#f6f9f6;border:1px solid #e3ece6}
.ap-switch{display:flex;align-items:center;gap:12px;cursor:pointer}
.ap-switch input{position:absolute;opacity:0;pointer-events:none}
.ap-switch i{position:relative;flex:none;width:42px;height:24px;border-radius:99px;background:#cfd9d2;transition:background .2s}
.ap-switch i:after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}
.ap-switch input:checked+i{background:var(--g)}
.ap-switch input:checked+i:after{transform:translateX(18px)}
.ap-switch input:focus-visible+i{outline:3px solid #a8d8ba;outline-offset:2px}
.ap-switch div{font-size:12.5px;font-weight:700}
.ap-switch small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:500}

.ap-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.ap-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ap-money{position:relative}
.ap-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.ap-money .ap-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.ap-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ap-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ap-quick button:hover,.ap-quick button.on{background:#ffefba;border-style:solid}
.ap-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.ap-sum-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.ap-sum-row+.ap-sum-row{border-top:1px dashed #e0e9e2}
.ap-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.ap-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.ap-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ap-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.ap-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.ap-go:hover{transform:translateY(-1px)}
.ap-go.ap-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.ap-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ap-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.ap-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.ap-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.ap-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.ap-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.ap-addbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border:1px dashed #e0c872;border-radius:14px;background:var(--yl);color:#7a5600;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ap-addbtn:hover{background:#ffefba}
.ap-addform{padding:14px;border:1px solid var(--line);border-radius:18px;background:#fbfdfb}
.ap-addform .ap-q:first-of-type{margin-top:14px}
.ap-blist{margin-top:14px}
.ap-bene{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.ap-bene+.ap-bene{margin-top:10px}
.ap-bene-main{min-width:0;flex:1}
.ap-bene-name{font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-bene-sub{margin-top:3px;color:var(--muted);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-use{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.ap-del{flex:none;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:9px;background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd;cursor:pointer}
.ap-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.ap-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ap-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:appop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes appop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ap-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ap-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ap-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.ap-dbody{overflow-y:auto;padding:6px 18px 20px}
.ap-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.ap-h:hover{background:#f8faf8}
.ap-h:last-child{border-bottom:0}
.ap-h-main{min-width:0;flex:1}
.ap-h-t{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ap-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.ap-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.ap-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.ap-crow:last-child{border-bottom:0}
.ap-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.ap-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.ap-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ap-cbtns{display:flex;gap:10px;margin-top:18px}
.ap-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.ap-cbtns .no{background:#f0f3f0;color:#4f5d54}
.ap-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ap-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ap-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.ap-cico{width:68px;height:68px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.ap-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.ap-csub{margin-top:5px;color:var(--muted);font-size:12px}

.ap-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.ap-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.ap-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.ap-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:apbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.ap-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.ap-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:appulse2 1.6s .5s ease-out 2}
.ap-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes appulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.ap-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:apdraw .45s .25s ease forwards}
@keyframes apdraw{to{stroke-dashoffset:0}}
@keyframes apbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.ap-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.ap-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.ap-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.ap-rbtns{width:100%}
.ap-res .ap-go{margin-top:18px}
.ap-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.ap-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:apconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes apconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.ap-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:apspin .9s linear infinite}
@keyframes apspin{to{transform:rotate(360deg)}}

.ap-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:apnet .3s ease}
.ap-net.ok{border-color:#cfe8d8}
.ap-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.ap-net.ok .ap-net-i{background:#e8f5ed}
.ap-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.ap-net b{display:block;color:#b42318;font-size:12.5px}
.ap-net.ok b{color:#126b3f}
.ap-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes apnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.ap-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.ap-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.ap-drow{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.ap-drow span:first-child{color:#8b968f}
.ap-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.ap-drow.total strong{color:var(--g);font-size:14.5px}
.ap-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.ap-support:hover{background:#f8faf8}
.ap-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.ap-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.ap-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.ap-support>svg{color:#cbd5cd}

.ap-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.ap-receipt:before,.ap-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.ap-receipt:before{left:-6px;background-position:right 0}
.ap-receipt:after{right:-6px}
.ap-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.ap-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.ap-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.ap-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.ap-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.ap-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.ap-r-row:last-child{border-bottom:0}
.ap-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.ap-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.ap-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.ap-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.ap-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .ap-modal{padding:16px}
  .ap-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .ap-res{max-width:none}
  .ap-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .ap-card{padding:15px;border-radius:20px}
  .ap-hero{padding:16px 15px 17px;border-radius:20px}
  .ap-it{flex-basis:calc((100% - 10px)/2)}
  .ap-fab span{display:none}
  .ap-fab{width:56px;padding:0;justify-content:center}
  .ap-warn{flex-wrap:wrap}
  .ap-warn button{width:100%}
}
@media(max-width:380px){
  .ap-big{font-size:27px}
  .ap-nchip{font-size:9.5px}
}
@media(prefers-reduced-motion:reduce){.ap *,.ap-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.ap-conf{display:none}}
`
