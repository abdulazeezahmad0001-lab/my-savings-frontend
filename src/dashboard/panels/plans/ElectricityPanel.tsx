import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Electricity — React panel (same design language as the other panels)

   Features: DISCO logos, prepaid / postpaid, meter lookup (customer name +
   address), +234 phone for the token SMS, beneficiaries (save meters),
   hamburger menu (language + history), history → details → receipt (share PNG /
   download PDF) with the TOKEN and units, copy-token button, hide balance,
   offline banner, confirm + processing + result.

   Needs:  npm i html2canvas jspdf
   Logos:  /public/images/electricity/{ikeja,eko,abuja,ibadan,enugu,phed,kano,kaduna,jos,benin,yola,aba}.png

   MOCKS — replace before launch: `lookupMeter` (real meter verification),
   and the token / units made in `doBuy` (the real token comes back from your
   electricity provider's API after payment). DATA LAYER: localStorage for now.
   ════════════════════════════════════════════════════════════════════════ */

type DId = 'ikeja' | 'eko' | 'abuja' | 'ibadan' | 'enugu' | 'phed' | 'kano' | 'kaduna' | 'jos' | 'benin' | 'yola' | 'aba'
type MType = 'prepaid' | 'postpaid'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Cust { disco: DId; meter: string; mtype: MType; name: string; address: string }
interface Bene { id: number; name: string; meter: string; disco: DId; mtype: MType }
interface Hist { id: number; disco: DId; meter: string; mtype: MType; amount: number; phone: string; units?: number; token?: string; customer?: string; name?: string; at: string }
interface Store { wallet: number; benes: Bene[]; history: Hist[]; benSeq: number; histSeq: number }
interface Tx { id: string; disco: DId; meter: string; mtype: MType; amount: number; phone: string; units?: number; token?: string; customer?: string; name?: string; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; hero?: { big: string; sub: string; disco?: DId }; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; amt?: string; badge?: string; token?: string; rows: [string, string][]; hist?: boolean; bits: Bit[] }

const MIN = 500
const MAX = 500_000
const DEMO_WALLET = 50000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_electricity_v1'
const QUICK = [1000, 2000, 3000, 5000, 10000]
const MIN_LEN = 10
const MAX_LEN = 13
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** distribution companies — `short` is the chip label, `bg` the fallback badge colour */
const DISCOS: { id: DId; name: string; short: string; bg: string }[] = [
  { id: 'ikeja', name: 'Ikeja Electric', short: 'Ikeja', bg: '#d62828' },
  { id: 'eko', name: 'Eko Electricity (EKEDC)', short: 'Eko', bg: '#1d6fb8' },
  { id: 'abuja', name: 'Abuja Electricity (AEDC)', short: 'Abuja', bg: '#0b8f4d' },
  { id: 'ibadan', name: 'Ibadan Electricity (IBEDC)', short: 'Ibadan', bg: '#7b3fb0' },
  { id: 'enugu', name: 'Enugu Electricity (EEDC)', short: 'Enugu', bg: '#c2570c' },
  { id: 'phed', name: 'Port Harcourt Electricity (PHED)', short: 'P. Harcourt', bg: '#0e7c86' },
  { id: 'kano', name: 'Kano Electricity (KEDCO)', short: 'Kano', bg: '#a4262c' },
  { id: 'kaduna', name: 'Kaduna Electric (KAEDCO)', short: 'Kaduna', bg: '#3d5a80' },
  { id: 'jos', name: 'Jos Electricity (JED)', short: 'Jos', bg: '#6a8d1f' },
  { id: 'benin', name: 'Benin Electricity (BEDC)', short: 'Benin', bg: '#b8860b' },
  { id: 'yola', name: 'Yola Electricity (YEDC)', short: 'Yola', bg: '#8a2b6b' },
  { id: 'aba', name: 'Aba Power (APLE)', short: 'Aba', bg: '#2f4f4f' },
]
const DMAP = Object.fromEntries(DISCOS.map(d => [d.id, d])) as Record<DId, (typeof DISCOS)[number]>
/** ← your DISCO images go here */
const logoSrc = (id: DId) => `/images/electricity/${id}.png`

/* ─────────────────────────── copy (EN complete; add yo / ig / ha keys as you translate — missing keys fall back to English) */
const EN: Record<string, string> = {
  menu: 'Menu', close: 'Close', retry: 'Retry', done: 'Done', successful: 'Successful', failed: 'Not successful', remove: 'Yes, remove',
  netT: 'No connection', netM: 'Your network connection failed. Check your internet and try again.', netBack: 'You are back online.',
  procT: 'Processing…', procM: 'Please wait a moment. Do not close this page.',
  setLang: 'Language', history: 'History', histTitle: 'Electricity history', noHist: 'No purchases yet. Your tokens will show here.', viewHist: 'View history',
  eWallet: 'Electricity', mainWallet: 'Main wallet', spentMonth: 'Spent this month', benes: 'Beneficiaries', benesShort: 'Beneficiaries',
  hideBal: 'Hide balance', showBal: 'Show balance', lastBuy: 'Last payment', recent: 'Recent payments', noRecent: 'Nothing yet',
  buyTitle: 'Pay electricity bill', buySub: 'Choose your company, check the meter, then enter an amount.',
  discoQ: 'Electricity company', typeQ: 'Meter type', meterQ: 'Meter number', phoneQ: 'Phone number', amountQ: 'Amount', benePick: 'Choose a beneficiary', addNew: 'Add new',
  prepaid: 'Prepaid', postpaid: 'Postpaid', meterPh: 'Enter meter number', meterHelp: 'Enter 10 to 13 digits. {n} so far.',
  verify: 'Check meter', verifying: 'Checking…', verified: 'Meter verified', m_notfound: 'We could not find this meter. Check the number and the company, then try again.', m_verify: 'Check the meter number before you pay.',
  phonePh: '801 234 5678', phoneHelp: 'Your token is also sent to this number by SMS. Type it without the first 0.',
  saveBene: 'Save as beneficiary', saveBeneSub: 'Pay for this meter faster next time.', beneName: 'Beneficiary name', beneNamePh: 'e.g. Home, Shop',
  cDisco: 'Company', cType: 'Meter type', cMeter: 'Meter number', cPhone: 'Phone number', cAmount: 'Amount', cUnits: 'Units', custName: 'Customer', custAddr: 'Address', balAfter: 'Wallet after payment', youPay: 'You pay',
  lowWallet: 'Your Main wallet is below this amount. Fund it first so the payment can go through.',
  go: 'Pay now', how: 'The amount is taken from your Main wallet. For prepaid meters your token appears here and is sent by SMS. It cannot be reversed once paid.',
  confirmBuy: 'Confirm payment', confirm: 'Confirm', cancelBtn: 'Cancel', buyYes: 'Yes, pay', sentTo: 'for meter {m}',
  rcOk: 'Payment successful', rcSub: 'Your electricity payment went through.', rcSubTok: 'Enter this token on your meter to load your units.', rcTime: 'Date & time', rcRef: 'Reference', rcBal: 'Main wallet balance', rcName: 'Beneficiary',
  token: 'Token', yourToken: 'Your token', copyToken: 'Copy token', tokenCopied: 'Token copied.', tokenFail: 'Could not copy. Select the token and copy it.',
  benesTitle: 'Beneficiaries', noBenes: 'No beneficiaries yet. Save the meters you pay for often.', addBene: 'Add beneficiary', saveBeneBtn: 'Save beneficiary', cancel: 'Cancel',
  useBene: 'Use', removeBene: 'Remove', removeTitle: 'Remove beneficiary?', removeNote: 'This only removes the saved meter. Your past payments stay in History.',
  txTitle: 'Transaction details', txType: 'Transaction type', txType_v: 'Electricity payment', txId: 'Transaction ID', txTime: 'Date & time', orderAmount: 'Amount', paymentAmount: 'Total paid',
  support: 'Customer support', supportSub: 'Questions about this transaction?', supportSoon: 'Support opens from the dashboard menu.', viewReceipt: 'View receipt', receiptTitle: 'Transaction receipt',
  share: 'Share', download: 'Download', shareSaved: 'Receipt image saved. Attach it in WhatsApp or any app to share.', shareFail: 'Could not prepare the receipt. Try again.', pdfFail: 'Could not create the PDF. Check your connection and try again.',
  m_invalid_meter: 'Enter a meter number of 10 to 13 digits.', m_invalid_phone: 'Enter the full 10-digit phone number after +234.', m_invalid_amount: 'Enter an amount from ₦500 to ₦500,000.', m_insufficient: 'Your Main wallet balance is too low for this payment.',
  m_error: 'Something went wrong. Please try again.', m_bene_saved: 'Beneficiary saved.', m_bene_removed: 'Beneficiary removed.', m_bene_name: 'Enter a name for this beneficiary.', m_bene_dup: 'This meter is already saved.',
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

const cleanMeter = (v: string) => v.replace(/\D/g, '').slice(0, MAX_LEN)
const fmtToken = (tk: string) => tk.replace(/(\d{4})(?=\d)/g, '$1-')
const fmtPhone = (d: string) => `+234 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`.trim()
const fmtUnits = (u: number) => `${u.toLocaleString('en-NG', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kWh`
const typeName = (m: MType) => (m === 'prepaid' ? EN.prepaid : EN.postpaid)

/** keeps only digits, drops a pasted 234 / leading 0, caps at 10 digits */
function cleanPhone(v: string) {
  let d = v.replace(/\D/g, '')
  if (d.startsWith('234') && d.length > 10) d = d.slice(3)
  if (d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 10)
}

/** MOCK meter lookup — replace with the real meter verification endpoint. */
const MOCK_NAMES = ['ADEBAYO O.', 'CHIOMA N.', 'IBRAHIM S.', 'FUNMI A.', 'EMEKA U.', 'AMINA Y.', 'TUNDE B.', 'NGOZI E.']
const MOCK_ADDR = ['12 Allen Avenue, Ikeja', '5 Unity Road, Wuse', '41 Ring Road, Ibadan', '8 Market Street, Enugu', '23 Ahmadu Bello Way, Kano', '3 Church Close, Benin']
function lookupMeter(disco: DId, mtype: MType, meter: string): Promise<Cust | null> {
  return new Promise(res => window.setTimeout(() => {
    if (/^(\d)\1+$/.test(meter)) return res(null) // e.g. 00000000000 → "not found"
    const sum = meter.split('').reduce((s, d) => s + Number(d), 0)
    res({ disco, meter, mtype, name: MOCK_NAMES[sum % MOCK_NAMES.length], address: MOCK_ADDR[sum % MOCK_ADDR.length] })
  }, 800))
}

/** MOCK token — the real 20-digit token must come from your electricity provider after payment. */
function mockToken() {
  const a = new Uint32Array(5)
  crypto.getRandomValues(a)
  return Array.from(a, n => String(n % 10000).padStart(4, '0')).join('')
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

function DiscoLogo({ d, size = 40 }: { d: DId; size?: number }) {
  const [bad, setBad] = useState(false)
  const m = DMAP[d]
  if (bad) return <span className="ep-logo fb" style={{ width: size, height: size, background: m.bg, color: '#fff', fontSize: Math.round(size * 0.34) }}>{m.short.slice(0, 2).toUpperCase()}</span>
  return <img className="ep-logo" src={logoSrc(d)} alt={m.name} width={size} height={size} crossOrigin="anonymous" onError={() => setBad(true)} />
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
    <div className="ep-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ep-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="ep-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ep-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`ep-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

function DiscoPicker({ value, onChange, compact = false }: { value: DId; onChange: (d: DId) => void; compact?: boolean }) {
  return (
    <div className={`ep-nets${compact ? ' sm' : ''}`} role="radiogroup" aria-label="Electricity company">
      {DISCOS.map(d => (
        <button type="button" role="radio" aria-checked={value === d.id} key={d.id} title={d.name} className={`ep-nchip${value === d.id ? ' on' : ''}`} onClick={() => onChange(d.id)}>
          <DiscoLogo d={d.id} size={compact ? 28 : 38} />
          <span>{d.short}</span>
        </button>
      ))}
    </div>
  )
}

function TypeTabs({ value, onChange, t }: { value: MType; onChange: (m: MType) => void; t: (k: string) => string }) {
  return (
    <div className="ep-tabs" role="tablist">
      {(['prepaid', 'postpaid'] as MType[]).map(m => <button type="button" role="tab" aria-selected={value === m} key={m} className={`ep-tab${value === m ? ' on' : ''}`} onClick={() => onChange(m)}>{t(m)}</button>)}
    </div>
  )
}

/** Meter number input; shows the "Check meter" step only when onVerify is passed */
function MeterField({ digits, onDigits, cust, verifying, vErr, onVerify, t }: {
  digits: string; onDigits: (d: string) => void; cust?: Cust | null; verifying?: boolean; vErr?: string; onVerify?: () => void; t: (k: string) => string
}) {
  const ok = digits.length >= MIN_LEN
  return (
    <>
      <div className={`ep-phone${vErr ? ' bad' : ''}${cust ? ' good' : ''}`}>
        <span className="ep-cc"><Ic size={16}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></Ic>Meter</span>
        <input type="text" inputMode="numeric" autoComplete="off" placeholder={t('meterPh')} value={digits} onChange={e => onDigits(cleanMeter(e.target.value))} aria-label={t('meterQ')} />
      </div>
      {!ok && <p className="ep-help">{t('meterHelp').replace('{n}', String(digits.length))}</p>}
      {onVerify && ok && !cust && (
        <button type="button" className="ep-vbtn" onClick={onVerify} disabled={verifying}>{verifying ? t('verifying') : t('verify')}</button>
      )}
      {vErr && <div className="ep-warn" role="alert"><span className="ep-warn-i">⚠️</span><div><b>{t('meterQ')}</b>{vErr}</div></div>}
      {cust && (
        <div className="ep-cust" role="status">
          <DiscoLogo d={cust.disco} size={34} />
          <div><small>{t('verified')}</small><strong>{cust.name}</strong><small className="addr">{cust.address}</small></div>
          <span className="ep-pill ok">{t(cust.mtype)}</span>
        </div>
      )}
    </>
  )
}

function TokenBox({ token, onCopy, t }: { token: string; onCopy: () => void; t: (k: string) => string }) {
  return (
    <div className="ep-token">
      <small>{t('yourToken')}</small>
      <code>{fmtToken(token)}</code>
      <button type="button" onClick={onCopy}>{t('copyToken')}</button>
    </div>
  )
}

/* ═══════════════════════════ component */
export default function ElectricityPanel({ onSupport }: { onSupport?: () => void }) {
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

  /* pay form */
  const [disco, setDisco] = useState<DId>('ikeja')
  const [mtype, setMtype] = useState<MType>('prepaid')
  const [meter, setMeter] = useState('')
  const [cust, setCust] = useState<Cust | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [vErr, setVErr] = useState('')
  const [phone, setPhone] = useState('')
  const [amount, setAmount] = useState('')
  const [saveBene, setSaveBene] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [err, setErr] = useState('')

  /* beneficiary form */
  const [addOpen, setAddOpen] = useState(false)
  const [bName, setBName] = useState('')
  const [bDisco, setBDisco] = useState<DId>('ikeja')
  const [bType, setBType] = useState<MType>('prepaid')
  const [bMeter, setBMeter] = useState('')
  const [bErr, setBErr] = useState('')

  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? EN[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => { setCust(null); setVErr('') }, [disco, mtype]) // a verified meter is only valid for its company + type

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

  const a = round2(parseFloat(amount) || 0)
  const verified = !!cust && cust.meter === meter && cust.disco === disco && cust.mtype === mtype
  const alreadySaved = store.benes.some(b => b.meter === meter && b.disco === disco)
  const activeBene = store.benes.find(b => b.meter === meter && b.disco === disco && b.mtype === mtype)

  /* ───────── api layer (swap for real endpoints) */
  const finish = (r: Omit<ResultState, 'bits'> & { party?: boolean }) => {
    const { party, ...rest } = r
    setResult({ ...rest, bits: party ? makeBits() : [] })
  }
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, title: t('failed'), msg: t('m_' + code), rows: [] })

  const doVerify = async () => {
    if (!guard()) return
    setVerifying(true); setVErr(''); setErr('')
    const found = await lookupMeter(disco, mtype, meter)
    setVerifying(false)
    if (found) setCust(found); else setVErr(t('m_notfound'))
  }

  const copyToken = async (tk: string) => {
    try { await navigator.clipboard.writeText(tk); toast(t('tokenCopied')) } catch { toast(t('tokenFail')) }
  }

  const doBuy = (d: DId, mt: MType, m: string, amt: number, ph: string, customer: string, nameToSave: string) => {
    try {
      const s = clone(storeRef.current), now = new Date()
      if (s.wallet < amt) return fail('insufficient')
      s.wallet = round2(s.wallet - amt)
      s.histSeq += 1
      const known = s.benes.find(b => b.meter === m && b.disco === d)
      const name = known?.name || nameToSave || undefined
      const token = mt === 'prepaid' ? mockToken() : undefined
      const units = mt === 'prepaid' ? round2(amt / 1.075 / 68) : undefined // MOCK rate
      s.history.unshift({ id: s.histSeq, disco: d, meter: m, mtype: mt, amount: amt, phone: ph, units, token, customer, name, at: now.toISOString() })
      if (s.history.length > 200) s.history.length = 200
      if (nameToSave && !known) { s.benSeq += 1; s.benes.unshift({ id: s.benSeq, name: nameToSave, meter: m, disco: d, mtype: mt }) }
      setStore(s)
      setAmount(''); setMeter(''); setCust(null); setPhone(''); setSaveBene(false); setSaveName('')
      const rows: [string, string][] = [
        [t('cDisco'), DMAP[d].name], [t('cType'), t(mt)], [t('cMeter'), m], [t('custName'), customer],
        ...(units ? [[t('cUnits'), fmtUnits(units)] as [string, string]] : []),
        ...(name ? [[t('rcName'), name] as [string, string]] : []),
        [t('rcTime'), now.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })],
        [t('rcRef'), `TAS-ELE-${yymmdd(now)}-${pad(s.histSeq, 5)}`], [t('rcBal'), fmt(s.wallet)],
      ]
      finish({ ok: true, title: t('rcOk'), msg: token ? t('rcSubTok') : t('rcSub'), amt: fmt(amt), badge: `✓ ${DMAP[d].short} · ${t(mt)}`, token, hist: true, party: true, rows })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onBuy = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    if (meter.length < MIN_LEN) return setErr(t('m_invalid_meter'))
    if (!verified || !cust) return setErr(t('m_verify'))
    if (phone.length !== 10) return setErr(t('m_invalid_phone'))
    if (a < MIN || a > MAX) return setErr(t('m_invalid_amount'))
    if (store.wallet < a) return setErr(t('m_insufficient'))
    const nm = saveBene && !alreadySaved ? saveName.trim() : ''
    if (saveBene && !alreadySaved && !nm) return setErr(t('m_bene_name'))
    setErr('')
    askConfirm({
      title: t('confirmBuy'), okKey: 'buyYes', note: t('how'),
      hero: { big: fmt(a), sub: `${DMAP[disco].short} ${t('sentTo').replace('{m}', meter)}`, disco },
      rows: [[t('cDisco'), DMAP[disco].name], [t('cType'), t(mtype)], [t('cMeter'), meter], [t('custName'), cust.name], [t('cPhone'), fmtPhone(phone)], ...(activeBene ? [[t('rcName'), activeBene.name] as [string, string]] : []), [t('youPay'), fmt(a), 'big'], [t('balAfter'), fmt(store.wallet - a)]],
      onOk: () => runBusy(() => doBuy(disco, mtype, meter, a, phone, cust.name, nm)),
    })
  }

  const pickBene = (b: Bene) => { setDisco(b.disco); setMtype(b.mtype); setMeter(b.meter); setCust(null); setVErr(''); setErr(''); setModal(null) }

  const openAdd = () => { setBName(''); setBDisco(disco); setBType(mtype); setBMeter(''); setBErr(''); setAddOpen(true) }
  const onAddBene = (e: FormEvent) => {
    e.preventDefault()
    if (!bName.trim()) return setBErr(t('m_bene_name'))
    if (bMeter.length < MIN_LEN) return setBErr(t('m_invalid_meter'))
    if (store.benes.some(b => b.meter === bMeter && b.disco === bDisco)) return setBErr(t('m_bene_dup'))
    const s = clone(storeRef.current)
    s.benSeq += 1
    s.benes.unshift({ id: s.benSeq, name: bName.trim(), meter: bMeter, disco: bDisco, mtype: bType })
    setStore(s); setAddOpen(false); setBErr(''); toast(t('m_bene_saved'))
  }
  const onRemoveBene = (b: Bene) => {
    askConfirm({
      title: t('removeTitle'), danger: true, okKey: 'remove', note: t('removeNote'),
      rows: [[t('rcName'), b.name], [t('cMeter'), b.meter], [t('cDisco'), DMAP[b.disco].short]],
      onOk: () => { const s = clone(storeRef.current); s.benes = s.benes.filter(x => x.id !== b.id); setStore(s); toast(t('m_bene_removed')); setModal('benes') },
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-ELE-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, disco: h.disco, meter: h.meter, mtype: h.mtype, amount: h.amount, phone: h.phone, units: h.units, token: h.token, customer: h.customer, name: h.name, date: stamp(h.at) })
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
      onclone: doc => { const el = doc.querySelector('.ep-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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
    <div className="ep">
      <style>{CSS}</style>

      {/* hero */}
      <section className="ep-hero">
        <div className="ep-deco" />
        <div className="ep-top"><span className="ep-tag">{t('eWallet')}</span></div>
        <div className="ep-lbl">
          <span>{t('mainWallet')}</span>
          <button type="button" className="ep-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="ep-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="ep-stats">
          <div className="ep-stat"><small>{t('spentMonth')}</small><strong>{mask(spentMonth)}</strong></div>
          <div className="ep-stat"><small>{t('benes')}</small><strong>{store.benes.length}</strong></div>
        </div>
        {last && (
          <div className="ep-next">
            <span className="ep-pulse" />
            <small>{t('lastBuy')}</small>
            <strong>{DMAP[last.disco].short} · {mask(last.amount)}</strong>
          </div>
        )}
      </section>

      {/* recent payments */}
      <section className="ep-recent">
        <div className="ep-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="ep-none">{t('noRecent')}</div> : (
          <div className="ep-strip">
            {store.history.slice(0, 9).map(h => (
              <button type="button" key={h.id} className="ep-it" onClick={() => openTx(h)}>
                <div className="ep-it-t"><DiscoLogo d={h.disco} size={22} /><span>{DMAP[h.disco].short}</span></div>
                <div className="ep-it-a">{mask(h.amount)}</div>
                <div className="ep-it-d">{h.units ? fmtUnits(h.units) : t(h.mtype)}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* pay form */}
      <section className="ep-card">
        <form onSubmit={onBuy} autoComplete="off">
          <h3 className="ep-h3">⚡ <span>{t('buyTitle')}</span></h3>
          <p className="ep-sub">{t('buySub')}</p>

          <div className="ep-q first">{t('discoQ')}</div>
          <DiscoPicker value={disco} onChange={d => { setDisco(d); setErr('') }} />
          <p className="ep-help" style={{ marginTop: 8 }}>{DMAP[disco].name}</p>

          <div className="ep-q">{t('typeQ')}</div>
          <TypeTabs value={mtype} onChange={m => { setMtype(m); setErr('') }} t={t} />

          <div className="ep-q">{t('meterQ')}</div>
          {store.benes.length > 0 && (
            <div className="ep-bstrip" aria-label={t('benePick')}>
              {store.benes.slice(0, 12).map(b => (
                <button type="button" key={b.id} className={`ep-bchip${activeBene?.id === b.id ? ' on' : ''}`} onClick={() => pickBene(b)}>
                  <DiscoLogo d={b.disco} size={22} /><span>{b.name}</span>
                </button>
              ))}
              <button type="button" className="ep-bchip add" onClick={() => { setModal('benes'); openAdd() }}>+ {t('addNew')}</button>
            </div>
          )}
          <MeterField digits={meter} onDigits={d => { setMeter(d); setCust(null); setVErr(''); setErr('') }} cust={verified ? cust : null} verifying={verifying} vErr={vErr} onVerify={doVerify} t={t} />

          {verified && !alreadySaved && (
            <div className="ep-save">
              <label className="ep-switch">
                <input type="checkbox" checked={saveBene} onChange={e => setSaveBene(e.target.checked)} />
                <i /><div>{t('saveBene')}<small>{t('saveBeneSub')}</small></div>
              </label>
              {saveBene && <input className="ep-field" style={{ marginTop: 10 }} placeholder={t('beneNamePh')} aria-label={t('beneName')} value={saveName} maxLength={30} onChange={e => { setSaveName(e.target.value); setErr('') }} />}
            </div>
          )}

          <div className="ep-q">{t('phoneQ')}</div>
          <div className="ep-phone">
            <span className="ep-cc"><i className="ep-flag" />+234</span>
            <input type="tel" inputMode="numeric" autoComplete="off" placeholder={t('phonePh')} value={phone} onChange={e => { setPhone(cleanPhone(e.target.value)); setErr('') }} aria-label={t('phoneQ')} />
          </div>
          <p className="ep-help">{t('phoneHelp')}</p>

          <div className="ep-q">{t('amountQ')}</div>
          <div className="ep-money"><b>₦</b><input className="ep-field" type="number" inputMode="numeric" min={MIN} max={MAX} step={1} required placeholder="2000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="ep-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>

          <div className="ep-sum" aria-live="polite">
            <div className="ep-sum-row"><span>{t('cDisco')}</span><strong className="ep-inl"><DiscoLogo d={disco} size={20} />{DMAP[disco].short}</strong></div>
            <div className="ep-sum-row"><span>{t('cType')}</span><strong>{t(mtype)}</strong></div>
            <div className="ep-sum-row"><span>{t('cMeter')}</span><strong>{meter || '—'}</strong></div>
            <div className="ep-sum-row"><span>{t('cAmount')}</span><strong>{fmt(a)}</strong></div>
            <div className="ep-sum-row"><span>{t('balAfter')}</span><strong>{mask(Math.max(store.wallet - a, 0))}</strong></div>
            <div className="ep-sum-row big"><span>{t('youPay')}</span><strong>{fmt(a)}</strong></div>
          </div>
          {a > 0 && store.wallet < a && <div className="ep-hint">{t('lowWallet')}</div>}
          {err && <div className="ep-err" role="alert">{err}</div>}
          <button className="ep-go" type="submit">{t('go')}</button>
          <p className="ep-note">{t('how')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ep-m">
          <div className="ep-dd ep-dd-pin" ref={menuRef}>
            <button type="button" className={`ep-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`ep-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="ep-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="ep-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`ep-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="ep-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="ep-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="ep-fab" onClick={() => setModal('benes')} aria-haspopup="dialog" aria-label={t('benesTitle')}>
            <i><Ic size={16} sw={2.1}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9" /></Ic></i><span>{t('benesShort')}</span>
            {store.benes.length > 0 && <em>{store.benes.length}</em>}
          </button>

          {/* beneficiaries */}
          <Modal open={modal === 'benes'} onClose={() => { setModal(null); setAddOpen(false) }} title={t('benesTitle')} closeLabel={t('close')}>
            <div className="ep-dbody" style={{ paddingTop: 14 }}>
              {!addOpen ? (
                <button type="button" className="ep-addbtn" onClick={openAdd}><Ic size={16} sw={2.4}><path d="M12 5v14M5 12h14" /></Ic>{t('addBene')}</button>
              ) : (
                <form onSubmit={onAddBene} className="ep-addform" autoComplete="off">
                  <input className="ep-field" placeholder={t('beneNamePh')} aria-label={t('beneName')} maxLength={30} value={bName} onChange={e => { setBName(e.target.value); setBErr('') }} />
                  <div className="ep-q">{t('discoQ')}</div>
                  <DiscoPicker compact value={bDisco} onChange={d => { setBDisco(d); setBErr('') }} />
                  <div className="ep-q">{t('typeQ')}</div>
                  <TypeTabs value={bType} onChange={setBType} t={t} />
                  <div className="ep-q">{t('meterQ')}</div>
                  <MeterField digits={bMeter} onDigits={d => { setBMeter(d); setBErr('') }} t={t} />
                  {bErr && <div className="ep-err" role="alert">{bErr}</div>}
                  <div className="ep-cbtns">
                    <button type="button" className="no" onClick={() => setAddOpen(false)}>{t('cancel')}</button>
                    <button type="submit" className="yes">{t('saveBeneBtn')}</button>
                  </div>
                </form>
              )}

              {store.benes.length === 0 ? (!addOpen && <div className="ep-empty">{t('noBenes')}</div>) : (
                <div className="ep-blist">
                  {store.benes.map(b => (
                    <article key={b.id} className="ep-bene">
                      <DiscoLogo d={b.disco} size={42} />
                      <div className="ep-bene-main"><div className="ep-bene-name">{b.name}</div><div className="ep-bene-sub">{b.meter} · {DMAP[b.disco].short} · {t(b.mtype)}</div></div>
                      <button type="button" className="ep-use" onClick={() => pickBene(b)}>{t('useBene')}</button>
                      <button type="button" className="ep-del" onClick={() => onRemoveBene(b)} aria-label={`${t('removeBene')} ${b.name}`}><Ic size={15}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" /></Ic></button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="ep-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="ep-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => (
                <button type="button" key={h.id} className="ep-h" onClick={() => openTx(h)}>
                  <DiscoLogo d={h.disco} size={38} />
                  <div className="ep-h-main"><div className="ep-h-t">{DMAP[h.disco].short} · {t(h.mtype)}</div><div className="ep-h-s">{(h.name ?? h.customer ?? h.meter) + ' · '}{niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                  <div className="ep-h-amt">-{mask(h.amount)}</div>
                  <svg className="ep-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              ))}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ep-dbody" style={{ padding: 16 }}>
                <div className="ep-dcard">
                  <div className="ep-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="ep-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ep-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                {tx.token && <TokenBox token={tx.token} onCopy={() => copyToken(tx.token as string)} t={t} />}
                <div className="ep-dcard" style={{ background: '#fff', border: '1px solid var(--line)', marginTop: 12 }}>
                  <div className="ep-drow"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="ep-drow"><span>{t('cDisco')}</span><strong className="ep-inl"><DiscoLogo d={tx.disco} size={20} />{DMAP[tx.disco].short}</strong></div>
                  <div className="ep-drow"><span>{t('cType')}</span><strong>{t(tx.mtype)}</strong></div>
                  <div className="ep-drow"><span>{t('cMeter')}</span><strong>{tx.meter}</strong></div>
                  {tx.customer && <div className="ep-drow"><span>{t('custName')}</span><strong>{tx.customer}</strong></div>}
                  {tx.units && <div className="ep-drow"><span>{t('cUnits')}</span><strong>{fmtUnits(tx.units)}</strong></div>}
                  {tx.name && <div className="ep-drow"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="ep-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ep-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="ep-support" onClick={() => (onSupport ? onSupport() : toast(t('supportSoon')))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="ep-go ep-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ep-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="ep-receipt" ref={receiptRef}>
                  <div className="ep-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="ep-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="ep-r-big">{fmt(tx.amount)}</div>
                  <div className="ep-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="ep-r-row"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="ep-r-row"><span>{t('cDisco')}</span><strong>{DMAP[tx.disco].name}</strong></div>
                  <div className="ep-r-row"><span>{t('cType')}</span><strong>{t(tx.mtype)}</strong></div>
                  <div className="ep-r-row"><span>{t('cMeter')}</span><strong>{tx.meter}</strong></div>
                  {tx.customer && <div className="ep-r-row"><span>{t('custName')}</span><strong>{tx.customer}</strong></div>}
                  {tx.token && <div className="ep-r-row"><span>{t('token')}</span><strong style={{ fontFamily: 'ui-monospace,Menlo,monospace', letterSpacing: '.04em' }}>{fmtToken(tx.token)}</strong></div>}
                  {tx.units && <div className="ep-r-row"><span>{t('cUnits')}</span><strong>{fmtUnits(tx.units)}</strong></div>}
                  {tx.name && <div className="ep-r-row"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="ep-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ep-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ep-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="ep-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="ep-dbody">
                {confirm.hero && <div className="ep-chero"><div className="ep-cico">{confirm.hero.disco ? <DiscoLogo d={confirm.hero.disco} size={60} /> : '⚡'}</div><div className="ep-cbig">{confirm.hero.big}</div><div className="ep-csub">{confirm.hero.sub}</div></div>}
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="ep-cnote">{confirm.note}</p>}
                <div className="ep-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="ep-res">
            <div className="ep-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="ep-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="ep-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`ep-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ep-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.amt && <div className="ep-rcamt">{result.amt}</div>}
                {result.badge && <span className="ep-rcbadge">{result.badge}</span>}
                {result.token && <div style={{ width: '100%' }}><TokenBox token={result.token} onCopy={() => copyToken(result.token as string)} t={t} /></div>}
                {result.rows.length > 0 && <div className="ep-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="ep-rbtns">
                  <button type="button" className="ep-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="ep-ghost" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {conn && (
            <div className={`ep-net${conn === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="ep-net-i">{conn === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with ep- */
const CSS = `
.ep,.ep-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ep{max-width:760px;margin:0 auto;padding-bottom:100px}
.ep *,.ep-m *{box-sizing:border-box}
.ep h3,.ep h4,.ep-m h3{margin:0}
.ep button,.ep-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ep button:focus-visible,.ep-m button:focus-visible,.ep-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.ep-dd{position:relative}
.ep-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ep-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ep-burger i,.ep-burger i:before,.ep-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ep-burger i{position:relative}
.ep-burger i:before,.ep-burger i:after{content:"";position:absolute;left:0}
.ep-burger i:before{top:-6px}.ep-burger i:after{top:6px}
.ep-burger.on{background:var(--yl);border-color:var(--yb)}
.ep-burger.on i{background:transparent}
.ep-burger.on i:before{top:0;transform:rotate(45deg)}
.ep-burger.on i:after{top:0;transform:rotate(-45deg)}
.ep-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ep-hpanel.open{opacity:1;visibility:visible;transform:none}
.ep-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.ep-hitem:hover{background:var(--p)}
.ep-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ep-hic.y{background:#fff3cf;color:#8a6200}
.ep-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.ep-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.ep-menu.open{display:grid}
.ep-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.ep-menu button:hover{background:var(--p);color:var(--g)}
.ep-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.ep-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ep-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ep-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ep-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ep-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ep-hero>*:not(.ep-deco){position:relative;z-index:1}
.ep-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ep-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ep-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.ep-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.ep-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.ep-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.ep-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.ep-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ep-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-stat:first-child strong{color:#ffe08a}
.ep-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.ep-next small{color:#ffffffc9;font-size:11px}
.ep-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.ep-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:eppulse 2s ease-out infinite}
@keyframes eppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.ep-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.ep-h3{display:flex;align-items:center;gap:9px;margin:0 0 6px;font:800 15px var(--fh);letter-spacing:-.02em}
.ep-sub{margin:0 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}

.ep-recent{margin-top:16px}
.ep-rt{margin:0 4px 9px}
.ep-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.ep-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.ep-strip::-webkit-scrollbar{display:none}
.ep-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.ep-it-t{display:flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-it-d{margin-top:3px;color:var(--muted);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.ep-logo{display:block;flex:none;object-fit:contain;border-radius:50%;background:#fff}
.ep-logo.fb{display:grid;place-items:center;font:800 11px var(--fh);letter-spacing:-.02em}
.ep-inl{display:inline-flex;align-items:center;gap:7px}

.ep-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.ep-q.first{margin-top:0}
.ep-nets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.ep-nchip{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 9px;border:1px solid var(--line);border-radius:15px;background:#fff;color:#55635a;font-size:10.5px;font-weight:800;cursor:pointer;transition:.15s}
.ep-nchip .ep-logo{box-shadow:0 0 0 1px #0000000f}
.ep-nchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ep-nets.sm .ep-nchip{flex-direction:row;justify-content:center;gap:6px;padding:7px 4px}

 .ep-tabs{display:flex;gap:6px;padding:4px;border-radius:14px;background:#f0f5f1}
.ep-tab{flex:1;min-height:38px;border:0;border-radius:11px;background:transparent;color:#55635a;font:800 12px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.ep-tab.on{background:#fff;color:var(--g);box-shadow:0 2px 8px -3px #12301f55}
.ep-plans{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.ep-plan{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:13px 14px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:left;cursor:pointer;transition:.15s}
.ep-plan strong{font:800 18px var(--fh);letter-spacing:-.03em}
.ep-plan span{color:var(--muted);font-size:11px;font-weight:600}
.ep-plan em{margin-top:6px;font:800 13px var(--fh);font-style:normal;color:#7a5600}
.ep-plan.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.ep-nets{grid-template-columns:repeat(3,1fr)}
.ep-pkgs{display:grid;gap:8px}
.ep-pkg{display:flex;align-items:center;gap:12px;padding:13px 14px;border:1px solid var(--line);border-radius:15px;background:#fff;text-align:left;cursor:pointer;transition:.15s;color:inherit}
.ep-pkg div{flex:1;min-width:0}
.ep-pkg strong{display:block;font:800 14px var(--fh);letter-spacing:-.02em}
.ep-pkg small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:600}
.ep-pkg em{font:800 14px var(--fh);font-style:normal;color:#7a5600}
.ep-dot{flex:none;width:18px;height:18px;border-radius:50%;border:2px solid #cbd5cd;background:#fff;transition:.15s}
.ep-pkg.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.ep-pkg.on .ep-dot{border-color:var(--g);background:radial-gradient(circle,var(--g) 45%,#fff 50%)}
.ep-vbtn{width:100%;min-height:46px;margin-top:10px;border:0;border-radius:13px;background:var(--g);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ep-vbtn:disabled{opacity:.7;cursor:progress}
.ep-cust{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#e8f5ed;border:1px solid #cfe8d8}
.ep-cust div{flex:1;min-width:0}
.ep-cust small{display:block;color:#167449;font-size:10.5px;font-weight:700}
.ep-cust strong{display:block;margin-top:2px;font:800 14px var(--fh);letter-spacing:-.02em}
.ep-pill{flex:none;padding:3px 10px;border-radius:99px;font-size:10px;font-weight:800}
.ep-pill.ok{background:#fff;color:#167449}
.ep-pill.due{background:#fff4d9;color:#9b6800}

.ep-nets{grid-template-columns:repeat(4,1fr);gap:7px}
.ep-nchip{padding:9px 2px 8px;gap:5px}
.ep-nchip span{font-size:10px;text-align:center;line-height:1.2}
.ep-nets.sm .ep-nchip{flex-direction:column;padding:7px 2px}
.ep-cust small.addr{color:var(--muted);font-weight:500;margin-top:2px}
.ep-token{margin-top:14px;padding:14px;border-radius:16px;background:var(--yl);border:1px dashed #e0c872;text-align:center}
.ep-token small{display:block;color:#7a5600;font-size:11px;font-weight:800}
.ep-token code{display:block;margin:8px 0 12px;font:800 19px/1.35 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.05em;color:#6b5200;word-break:break-all}
.ep-token button{min-height:38px;padding:0 18px;border:0;border-radius:11px;background:var(--g);color:#fff;font:800 12px 'DM Sans',sans-serif;cursor:pointer}

.ep-bstrip{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px}
.ep-bstrip::-webkit-scrollbar{display:none}
.ep-bchip{flex:none;display:inline-flex;align-items:center;gap:7px;min-height:38px;max-width:160px;padding:0 13px 0 7px;border:1px solid var(--line);border-radius:99px;background:#fff;color:#4f5d54;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ep-bchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ep-bchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ep-bchip.add{padding:0 14px;border-style:dashed;border-color:#e0c872;background:var(--yl);color:#7a5600;font-weight:800}

.ep-phone{display:flex;align-items:stretch;border:1px solid #dbe6de;border-radius:14px;background:#fff;overflow:hidden;transition:border-color .15s,box-shadow .15s}
.ep-phone:focus-within{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ep-phone.bad{border-color:#e4a39b;background:#fffafa}
.ep-phone.bad:focus-within{outline-color:#f1c4be;border-color:#b42318}
.ep-phone.good{border-color:#8fcaa6}
.ep-cc{display:inline-flex;align-items:center;gap:8px;padding:0 12px 0 14px;background:var(--p);border-right:1px solid #d6e8dc;color:var(--g);font:800 14px var(--fh);letter-spacing:-.01em;white-space:nowrap}
.ep-flag{width:20px;height:14px;border-radius:3px;background:linear-gradient(90deg,#008751 33.3%,#fff 33.3% 66.6%,#008751 66.6%);box-shadow:0 0 0 1px #0000001a}
.ep-phone input{flex:1;min-width:0;min-height:48px;padding:0 14px;border:0;outline:0;background:transparent;color:var(--ink);font:700 16px 'DM Sans',sans-serif;letter-spacing:.03em}
.ep-help{margin:8px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.ep-okmsg{display:flex;align-items:center;gap:7px;margin-top:9px;color:#167449;font-size:11.5px;font-weight:700}
.ep-warn{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#fdecea;border:1px solid #f6d0cb;color:#66756b;font-size:11.5px;line-height:1.5;animation:epshake .35s}
.ep-warn div{flex:1;min-width:0}
.ep-warn b{display:block;color:#b42318;font-size:12.5px}
.ep-warn-i{flex:none;font-size:20px}
.ep-warn button{flex:none;min-height:36px;padding:0 12px;border:0;border-radius:10px;background:#b42318;color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
@keyframes epshake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}

.ep-save{margin-top:14px;padding:12px 14px;border-radius:14px;background:#f6f9f6;border:1px solid #e3ece6}
.ep-switch{display:flex;align-items:center;gap:12px;cursor:pointer}
.ep-switch input{position:absolute;opacity:0;pointer-events:none}
.ep-switch i{position:relative;flex:none;width:42px;height:24px;border-radius:99px;background:#cfd9d2;transition:background .2s}
.ep-switch i:after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}
.ep-switch input:checked+i{background:var(--g)}
.ep-switch input:checked+i:after{transform:translateX(18px)}
.ep-switch input:focus-visible+i{outline:3px solid #a8d8ba;outline-offset:2px}
.ep-switch div{font-size:12.5px;font-weight:700}
.ep-switch small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:500}

.ep-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.ep-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ep-money{position:relative}
.ep-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.ep-money .ep-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.ep-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ep-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ep-quick button:hover,.ep-quick button.on{background:#ffefba;border-style:solid}
.ep-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.ep-sum-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.ep-sum-row+.ep-sum-row{border-top:1px dashed #e0e9e2}
.ep-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.ep-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.ep-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ep-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.ep-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.ep-go:hover{transform:translateY(-1px)}
.ep-go.ep-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.ep-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ep-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.ep-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.ep-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.ep-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.ep-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.ep-addbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border:1px dashed #e0c872;border-radius:14px;background:var(--yl);color:#7a5600;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ep-addbtn:hover{background:#ffefba}
.ep-addform{padding:14px;border:1px solid var(--line);border-radius:18px;background:#fbfdfb}
.ep-addform .ep-q:first-of-type{margin-top:14px}
.ep-blist{margin-top:14px}
.ep-bene{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.ep-bene+.ep-bene{margin-top:10px}
.ep-bene-main{min-width:0;flex:1}
.ep-bene-name{font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-bene-sub{margin-top:3px;color:var(--muted);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-use{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.ep-del{flex:none;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:9px;background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd;cursor:pointer}
.ep-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.ep-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ep-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:eppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes eppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ep-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ep-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ep-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.ep-dbody{overflow-y:auto;padding:6px 18px 20px}
.ep-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.ep-h:hover{background:#f8faf8}
.ep-h:last-child{border-bottom:0}
.ep-h-main{min-width:0;flex:1}
.ep-h-t{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ep-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.ep-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.ep-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.ep-crow:last-child{border-bottom:0}
.ep-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.ep-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.ep-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ep-cbtns{display:flex;gap:10px;margin-top:18px}
.ep-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.ep-cbtns .no{background:#f0f3f0;color:#4f5d54}
.ep-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ep-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ep-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.ep-cico{width:68px;height:68px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.ep-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.ep-csub{margin-top:5px;color:var(--muted);font-size:12px}

.ep-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.ep-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.ep-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.ep-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:epbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.ep-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.ep-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:eppulse2 1.6s .5s ease-out 2}
.ep-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes eppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.ep-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:epdraw .45s .25s ease forwards}
@keyframes epdraw{to{stroke-dashoffset:0}}
@keyframes epbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.ep-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.ep-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.ep-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.ep-rbtns{width:100%}
.ep-res .ep-go{margin-top:18px}
.ep-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.ep-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:epconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes epconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.ep-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:epspin .9s linear infinite}
@keyframes epspin{to{transform:rotate(360deg)}}

.ep-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:epnet .3s ease}
.ep-net.ok{border-color:#cfe8d8}
.ep-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.ep-net.ok .ep-net-i{background:#e8f5ed}
.ep-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.ep-net b{display:block;color:#b42318;font-size:12.5px}
.ep-net.ok b{color:#126b3f}
.ep-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes epnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.ep-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.ep-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.ep-drow{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.ep-drow span:first-child{color:#8b968f}
.ep-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.ep-drow.total strong{color:var(--g);font-size:14.5px}
.ep-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.ep-support:hover{background:#f8faf8}
.ep-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.ep-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.ep-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.ep-support>svg{color:#cbd5cd}

.ep-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.ep-receipt:before,.ep-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.ep-receipt:before{left:-6px;background-position:right 0}
.ep-receipt:after{right:-6px}
.ep-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.ep-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.ep-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.ep-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.ep-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.ep-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.ep-r-row:last-child{border-bottom:0}
.ep-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.ep-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.ep-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.ep-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.ep-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .ep-modal{padding:16px}
  .ep-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .ep-res{max-width:none}
  .ep-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .ep-card{padding:15px;border-radius:20px}
  .ep-hero{padding:16px 15px 17px;border-radius:20px}
  .ep-it{flex-basis:calc((100% - 10px)/2)}
  .ep-fab span{display:none}
  .ep-fab{width:56px;padding:0;justify-content:center}
  .ep-warn{flex-wrap:wrap}
  .ep-warn button{width:100%}
}
@media(max-width:380px){
  .ep-big{font-size:27px}
  .ep-nchip{font-size:9.5px}
}
@media(prefers-reduced-motion:reduce){.ep *,.ep-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.ep-conf{display:none}}
`
