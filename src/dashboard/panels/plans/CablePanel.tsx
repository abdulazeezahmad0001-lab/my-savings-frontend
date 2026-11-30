import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Cable TV — React panel (same design language as Airtime / Data / SmallSmall)

   Features: provider logos, smartcard / IUC number with customer lookup,
   packages (1–3 months), beneficiaries (save smartcards), hamburger menu
   (language + history), history → details → receipt (share PNG / download PDF),
   hide balance, offline banner, confirm + processing + result.

   Needs:  npm i html2canvas jspdf
   Logos:  /public/images/cable/{dstv,gotv,startimes}.png

   SAMPLE DATA: package names/prices in `PKGS` are examples — replace with your
   provider's real list. `lookupCustomer` is a MOCK — replace it with the real
   smartcard-verification API. DATA LAYER: localStorage for now; swap `doBuy`.
   ════════════════════════════════════════════════════════════════════════ */

type Prov = 'DStv' | 'GOtv' | 'StarTimes'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Pkg { id: string; name: string; price: number }
interface Cust { provider: Prov; card: string; name: string; status: string }
interface Bene { id: number; name: string; card: string; provider: Prov }
interface Hist { id: number; provider: Prov; card: string; pkg: string; amount: number; customer?: string; name?: string; at: string }
interface Store { wallet: number; benes: Bene[]; history: Hist[]; benSeq: number; histSeq: number }
interface Tx { id: string; provider: Prov; card: string; pkg: string; customer?: string; name?: string; amount: number; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; hero?: { big: string; sub: string; prov?: Prov }; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; amt?: string; badge?: string; rows: [string, string][]; hist?: boolean; bits: Bit[] }

const DEMO_WALLET = 60000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_cable_v1'
const PROVS: Prov[] = ['DStv', 'GOtv', 'StarTimes']
const MONTHS = [1, 2, 3]
const CARD_LEN: Record<Prov, number> = { DStv: 10, GOtv: 10, StarTimes: 11 }
const CARD_NAME: Record<Prov, string> = { DStv: 'Smartcard number', GOtv: 'IUC number', StarTimes: 'Smartcard number' }
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** ← your provider images go here */
const LOGOS: Record<Prov, string> = {
  DStv: '/images/cable/dstv.png',
  GOtv: '/images/cable/gotv.png',
  StarTimes: '/images/cable/startimes.png',
}
const BRAND: Record<Prov, { bg: string; fg: string; short: string }> = {
  DStv: { bg: '#0072ce', fg: '#fff', short: 'DS' },
  GOtv: { bg: '#6fb62c', fg: '#fff', short: 'GO' },
  StarTimes: { bg: '#f58220', fg: '#fff', short: 'ST' },
}

/** SAMPLE packages (monthly price) — replace with your provider's real list */
const PKGS: Record<Prov, Pkg[]> = {
  DStv: [['Padi', 4400], ['Yanga', 6000], ['Confam', 11000], ['Compact', 19000], ['Compact Plus', 30000], ['Premium', 44500]].map(([n, p]) => ({ id: `DStv-${n}`, name: n as string, price: p as number })),
  GOtv: [['Smallie', 1900], ['Jinja', 3900], ['Jolli', 5800], ['Max', 8500], ['Supa', 11400]].map(([n, p]) => ({ id: `GOtv-${n}`, name: n as string, price: p as number })),
  StarTimes: [['Nova', 1900], ['Basic', 3700], ['Smart', 4700], ['Classic', 6200], ['Super', 9800]].map(([n, p]) => ({ id: `StarTimes-${n}`, name: n as string, price: p as number })),
}

/* ─────────────────────────── copy (EN complete; add yo / ig / ha keys as you translate — missing keys fall back to English) */
const EN: Record<string, string> = {
  menu: 'Menu', close: 'Close', retry: 'Retry', done: 'Done', successful: 'Successful', failed: 'Not successful', remove: 'Yes, remove',
  netT: 'No connection', netM: 'Your network connection failed. Check your internet and try again.', netBack: 'You are back online.',
  procT: 'Processing…', procM: 'Please wait a moment. Do not close this page.',
  setLang: 'Language', history: 'History', histTitle: 'Cable TV history', noHist: 'No subscriptions yet. Your payments will show here.', viewHist: 'View history',
  tvWallet: 'Cable TV', mainWallet: 'Main wallet', spentMonth: 'Spent this month', benes: 'Beneficiaries', benesShort: 'Beneficiaries',
  hideBal: 'Hide balance', showBal: 'Show balance', lastBuy: 'Last payment', recent: 'Recent payments', noRecent: 'Nothing yet',
  buyTitle: 'Pay for cable TV', buySub: 'Choose your provider, check the card number, then pick a package.',
  provQ: 'Provider', cardQ: 'Card number', pkgQ: 'Package', monthsQ: 'How many months?', benePick: 'Choose a beneficiary', addNew: 'Add new',
  cardPh: 'Enter card number', digitsLeft: '{n} of {l} digits', verify: 'Check card', verifying: 'Checking…', verified: 'Card verified', custName: 'Customer', custStatus: 'Status',
  m_notfound: 'We could not find this card. Check the number and try again.', m_verify: 'Check the card number before you pay.',
  saveBene: 'Save as beneficiary', saveBeneSub: 'Pay for this card faster next time.', beneName: 'Beneficiary name', beneNamePh: 'e.g. Mum, Living room',
  cProv: 'Provider', cPkg: 'Package', cCard: 'Card number', cMonths: 'Duration', cPrice: 'Price per month', balAfter: 'Wallet after payment', youPay: 'You pay',
  month1: '1 month', monthN: '{n} months', perMonth: 'per month',
  lowWallet: 'Your Main wallet is below this amount. Fund it first so the payment can go through.',
  go: 'Pay now', how: 'The amount is taken from your Main wallet and your subscription is renewed straight away. It cannot be reversed once paid.',
  confirmBuy: 'Confirm payment', confirm: 'Confirm', cancelBtn: 'Cancel', buyYes: 'Yes, pay', sentTo: '{p} will be renewed',
  rcOk: 'Payment successful', rcSub: 'Your subscription has been renewed.', rcTime: 'Date & time', rcRef: 'Reference', rcBal: 'Main wallet balance', rcName: 'Beneficiary',
  benesTitle: 'Beneficiaries', noBenes: 'No beneficiaries yet. Save the cards you pay for often.', addBene: 'Add beneficiary', saveBeneBtn: 'Save beneficiary', cancel: 'Cancel',
  useBene: 'Use', removeBene: 'Remove', removeTitle: 'Remove beneficiary?', removeNote: 'This only removes the saved card. Your past payments stay in History.',
  txTitle: 'Transaction details', txType: 'Transaction type', txType_v: 'Cable TV subscription', txId: 'Transaction ID', txTime: 'Date & time', orderAmount: 'Amount', paymentAmount: 'Total paid',
  support: 'Customer support', supportSub: 'Questions about this transaction?', supportSoon: 'Support opens from the dashboard menu.', viewReceipt: 'View receipt', receiptTitle: 'Transaction receipt',
  share: 'Share', download: 'Download', shareSaved: 'Receipt image saved. Attach it in WhatsApp or any app to share.', shareFail: 'Could not prepare the receipt. Try again.', pdfFail: 'Could not create the PDF. Check your connection and try again.',
  m_invalid_card: 'Enter the full {l}-digit card number.', m_pick_pkg: 'Choose a package to continue.', m_insufficient: 'Your Main wallet balance is too low for this payment.',
  m_error: 'Something went wrong. Please try again.', m_bene_saved: 'Beneficiary saved.', m_bene_removed: 'Beneficiary removed.', m_bene_name: 'Enter a name for this beneficiary.', m_bene_dup: 'This card is already saved.',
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

const cleanCard = (v: string, p: Prov) => v.replace(/\D/g, '').slice(0, CARD_LEN[p])
const fmtCard = (c: string) => c.replace(/(\d{4})(?=\d)/g, '$1 ')
const monthsLabel = (n: number) => (n === 1 ? EN.month1 : EN.monthN.replace('{n}', String(n)))
const pkgLabel = (p: Pkg, m: number) => `${p.name} · ${monthsLabel(m)}`

/** MOCK customer lookup — replace with the real smartcard / IUC verification endpoint. */
const MOCK_NAMES = ['ADEBAYO O.', 'CHIOMA N.', 'IBRAHIM S.', 'FUNMI A.', 'EMEKA U.', 'AMINA Y.', 'TUNDE B.', 'NGOZI E.']
function lookupCustomer(p: Prov, card: string): Promise<Cust | null> {
  return new Promise(res => window.setTimeout(() => {
    if (/^(\d)\1+$/.test(card)) return res(null) // e.g. 0000000000 → "not found"
    const sum = card.split('').reduce((s, d) => s + Number(d), 0)
    res({ provider: p, card, name: MOCK_NAMES[sum % MOCK_NAMES.length], status: sum % 5 === 0 ? 'Due' : 'Active' })
  }, 800))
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

function ProvLogo({ p, size = 40 }: { p: Prov; size?: number }) {
  const [bad, setBad] = useState(false)
  const b = BRAND[p]
  if (bad) return <span className="cp-logo fb" style={{ width: size, height: size, background: b.bg, color: b.fg, fontSize: Math.round(size * 0.34) }}>{b.short}</span>
  return <img className="cp-logo" src={LOGOS[p]} alt={p} width={size} height={size} crossOrigin="anonymous" onError={() => setBad(true)} />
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
    <div className="cp-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`cp-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="cp-dhead"><h3>{title}</h3>{onClose && <button type="button" className="cp-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`cp-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

function ProvPicker({ value, onChange, compact = false }: { value: Prov; onChange: (p: Prov) => void; compact?: boolean }) {
  return (
    <div className={`cp-nets${compact ? ' sm' : ''}`} role="radiogroup" aria-label="Provider">
      {PROVS.map(p => (
        <button type="button" role="radio" aria-checked={value === p} key={p} className={`cp-nchip${value === p ? ' on' : ''}`} onClick={() => onChange(p)}>
          <ProvLogo p={p} size={compact ? 30 : 40} />
          <span>{p}</span>
        </button>
      ))}
    </div>
  )
}

/** Card number input; shows the "Check card" step only when onVerify is passed */
function CardField({ prov, digits, onDigits, cust, verifying, vErr, onVerify, t }: {
  prov: Prov; digits: string; onDigits: (d: string) => void; cust?: Cust | null; verifying?: boolean; vErr?: string; onVerify?: () => void; t: (k: string) => string
}) {
  const len = CARD_LEN[prov]
  const full = digits.length === len
  return (
    <>
      <div className={`cp-phone${vErr ? ' bad' : ''}${cust ? ' good' : ''}`}>
        <span className="cp-cc"><Ic size={16}><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4" /></Ic>{CARD_NAME[prov].split(' ')[0]}</span>
        <input type="text" inputMode="numeric" autoComplete="off" placeholder={t('cardPh')} value={digits} onChange={e => onDigits(cleanCard(e.target.value, prov))} aria-label={CARD_NAME[prov]} />
      </div>
      {!full && <p className="cp-help">{t('digitsLeft').replace('{n}', String(digits.length)).replace('{l}', String(len))}</p>}
      {onVerify && full && !cust && (
        <button type="button" className="cp-vbtn" onClick={onVerify} disabled={verifying}>{verifying ? t('verifying') : t('verify')}</button>
      )}
      {vErr && <div className="cp-warn" role="alert"><span className="cp-warn-i">⚠️</span><div><b>{CARD_NAME[prov]}</b>{vErr}</div></div>}
      {cust && (
        <div className="cp-cust" role="status">
          <ProvLogo p={cust.provider} size={34} />
          <div><small>{t('verified')}</small><strong>{cust.name}</strong></div>
          <span className={`cp-pill ${cust.status === 'Active' ? 'ok' : 'due'}`}>{cust.status}</span>
        </div>
      )}
    </>
  )
}

/* ═══════════════════════════ component */
export default function CablePanel({ onSupport }: { onSupport?: () => void }) {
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
  const [provider, setProvider] = useState<Prov>('DStv')
  const [digits, setDigits] = useState('')
  const [cust, setCust] = useState<Cust | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [vErr, setVErr] = useState('')
  const [pkgId, setPkgId] = useState<string | null>(null)
  const [months, setMonths] = useState(1)
  const [saveBene, setSaveBene] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [err, setErr] = useState('')

  /* beneficiary form */
  const [addOpen, setAddOpen] = useState(false)
  const [bName, setBName] = useState('')
  const [bProv, setBProv] = useState<Prov>('DStv')
  const [bDigits, setBDigits] = useState('')
  const [bErr, setBErr] = useState('')

  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? EN[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => { setPkgId(null); setCust(null); setVErr(''); setDigits(d => d.slice(0, CARD_LEN[provider])) }, [provider]) // packages + card format differ per provider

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

  const pkgs = PKGS[provider]
  const pkg = pkgs.find(p => p.id === pkgId) ?? null
  const total = pkg ? pkg.price * months : 0
  const verified = !!cust && cust.card === digits && cust.provider === provider
  const alreadySaved = store.benes.some(b => b.card === digits && b.provider === provider)
  const activeBene = store.benes.find(b => b.card === digits && b.provider === provider)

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
    const found = await lookupCustomer(provider, digits)
    setVerifying(false)
    if (found) setCust(found); else setVErr(t('m_notfound'))
  }

  const doBuy = (prov: Prov, card: string, pk: Pkg, m: number, customer: string, nameToSave: string) => {
    try {
      const s = clone(storeRef.current), now = new Date()
      const amt = pk.price * m
      if (s.wallet < amt) return fail('insufficient')
      s.wallet = round2(s.wallet - amt)
      s.histSeq += 1
      const known = s.benes.find(b => b.card === card && b.provider === prov)
      const name = known?.name || nameToSave || undefined
      const label = pkgLabel(pk, m)
      s.history.unshift({ id: s.histSeq, provider: prov, card, pkg: label, amount: amt, customer, name, at: now.toISOString() })
      if (s.history.length > 200) s.history.length = 200
      if (nameToSave && !known) { s.benSeq += 1; s.benes.unshift({ id: s.benSeq, name: nameToSave, card, provider: prov }) }
      setStore(s)
      setPkgId(null); setDigits(''); setCust(null); setMonths(1); setSaveBene(false); setSaveName('')
      const rows: [string, string][] = [
        [t('cProv'), prov], [t('cPkg'), label], [t('cCard'), fmtCard(card)], [t('custName'), customer],
        ...(name ? [[t('rcName'), name] as [string, string]] : []),
        [t('rcTime'), now.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })],
        [t('rcRef'), `TAS-TV-${yymmdd(now)}-${pad(s.histSeq, 5)}`], [t('rcBal'), fmt(s.wallet)],
      ]
      finish({ ok: true, title: t('rcOk'), msg: t('rcSub'), amt: fmt(amt), badge: `✓ ${prov} ${pk.name}`, hist: true, party: true, rows })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onBuy = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const len = CARD_LEN[provider]
    if (digits.length !== len) return setErr(t('m_invalid_card').replace('{l}', String(len)))
    if (!verified || !cust) return setErr(t('m_verify'))
    if (!pkg) return setErr(t('m_pick_pkg'))
    if (store.wallet < total) return setErr(t('m_insufficient'))
    const nm = saveBene && !alreadySaved ? saveName.trim() : ''
    if (saveBene && !alreadySaved && !nm) return setErr(t('m_bene_name'))
    setErr('')
    const label = pkgLabel(pkg, months)
    askConfirm({
      title: t('confirmBuy'), okKey: 'buyYes', note: t('how'),
      hero: { big: fmt(total), sub: t('sentTo').replace('{p}', `${provider} ${pkg.name}`), prov: provider },
      rows: [[t('cProv'), provider], [t('cPkg'), label], [t('cCard'), fmtCard(digits)], [t('custName'), cust.name], ...(activeBene ? [[t('rcName'), activeBene.name] as [string, string]] : []), [t('youPay'), fmt(total), 'big'], [t('balAfter'), fmt(store.wallet - total)]],
      onOk: () => runBusy(() => doBuy(provider, digits, pkg, months, cust.name, nm)),
    })
  }

  const pickBene = (b: Bene) => { setProvider(b.provider); setDigits(b.card); setCust(null); setVErr(''); setErr(''); setModal(null) }

  const openAdd = () => { setBName(''); setBProv(provider); setBDigits(''); setBErr(''); setAddOpen(true) }
  const onAddBene = (e: FormEvent) => {
    e.preventDefault()
    const len = CARD_LEN[bProv]
    if (!bName.trim()) return setBErr(t('m_bene_name'))
    if (bDigits.length !== len) return setBErr(t('m_invalid_card').replace('{l}', String(len)))
    if (store.benes.some(b => b.card === bDigits && b.provider === bProv)) return setBErr(t('m_bene_dup'))
    const s = clone(storeRef.current)
    s.benSeq += 1
    s.benes.unshift({ id: s.benSeq, name: bName.trim(), card: bDigits, provider: bProv })
    setStore(s); setAddOpen(false); setBErr(''); toast(t('m_bene_saved'))
  }
  const onRemoveBene = (b: Bene) => {
    askConfirm({
      title: t('removeTitle'), danger: true, okKey: 'remove', note: t('removeNote'),
      rows: [[t('rcName'), b.name], [t('cCard'), fmtCard(b.card)], [t('cProv'), b.provider]],
      onOk: () => { const s = clone(storeRef.current); s.benes = s.benes.filter(x => x.id !== b.id); setStore(s); toast(t('m_bene_removed')); setModal('benes') },
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-TV-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, provider: h.provider, card: h.card, pkg: h.pkg, customer: h.customer, name: h.name, amount: h.amount, date: stamp(h.at) })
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
      onclone: doc => { const el = doc.querySelector('.cp-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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
    <div className="cp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="cp-hero">
        <div className="cp-deco" />
        <div className="cp-top"><span className="cp-tag">{t('tvWallet')}</span></div>
        <div className="cp-lbl">
          <span>{t('mainWallet')}</span>
          <button type="button" className="cp-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="cp-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="cp-stats">
          <div className="cp-stat"><small>{t('spentMonth')}</small><strong>{mask(spentMonth)}</strong></div>
          <div className="cp-stat"><small>{t('benes')}</small><strong>{store.benes.length}</strong></div>
        </div>
        {last && (
          <div className="cp-next">
            <span className="cp-pulse" />
            <small>{t('lastBuy')}</small>
            <strong>{last.provider} · {mask(last.amount)}</strong>
          </div>
        )}
      </section>

      {/* recent payments */}
      <section className="cp-recent">
        <div className="cp-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="cp-none">{t('noRecent')}</div> : (
          <div className="cp-strip">
            {store.history.slice(0, 9).map(h => (
              <button type="button" key={h.id} className="cp-it" onClick={() => openTx(h)}>
                <div className="cp-it-t"><ProvLogo p={h.provider} size={22} /><span>{h.provider}</span></div>
                <div className="cp-it-a">{mask(h.amount)}</div>
                <div className="cp-it-d">{h.pkg}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* pay form */}
      <section className="cp-card">
        <form onSubmit={onBuy} autoComplete="off">
          <h3 className="cp-h3">📺 <span>{t('buyTitle')}</span></h3>
          <p className="cp-sub">{t('buySub')}</p>

          <div className="cp-q first">{t('provQ')}</div>
          <ProvPicker value={provider} onChange={p => { setProvider(p); setErr('') }} />

          <div className="cp-q">{CARD_NAME[provider]}</div>
          {store.benes.length > 0 && (
            <div className="cp-bstrip" aria-label={t('benePick')}>
              {store.benes.slice(0, 12).map(b => (
                <button type="button" key={b.id} className={`cp-bchip${activeBene?.id === b.id ? ' on' : ''}`} onClick={() => pickBene(b)}>
                  <ProvLogo p={b.provider} size={22} /><span>{b.name}</span>
                </button>
              ))}
              <button type="button" className="cp-bchip add" onClick={() => { setModal('benes'); openAdd() }}>+ {t('addNew')}</button>
            </div>
          )}
          <CardField prov={provider} digits={digits} onDigits={d => { setDigits(d); setCust(null); setVErr(''); setErr('') }} cust={verified ? cust : null} verifying={verifying} vErr={vErr} onVerify={doVerify} t={t} />

          {verified && !alreadySaved && (
            <div className="cp-save">
              <label className="cp-switch">
                <input type="checkbox" checked={saveBene} onChange={e => setSaveBene(e.target.checked)} />
                <i /><div>{t('saveBene')}<small>{t('saveBeneSub')}</small></div>
              </label>
              {saveBene && <input className="cp-field" style={{ marginTop: 10 }} placeholder={t('beneNamePh')} aria-label={t('beneName')} value={saveName} maxLength={30} onChange={e => { setSaveName(e.target.value); setErr('') }} />}
            </div>
          )}

          <div className="cp-q">{t('pkgQ')}</div>
          <div className="cp-pkgs" role="radiogroup" aria-label={t('pkgQ')}>
            {pkgs.map(p => (
              <button type="button" role="radio" aria-checked={pkgId === p.id} key={p.id} className={`cp-pkg${pkgId === p.id ? ' on' : ''}`} onClick={() => { setPkgId(p.id); setErr('') }}>
                <i className="cp-dot" /><div><strong>{p.name}</strong><small>{t('perMonth')}</small></div><em>{fmt0(p.price)}</em>
              </button>
            ))}
          </div>

          <div className="cp-q">{t('monthsQ')}</div>
          <div className="cp-quick" role="radiogroup">
            {MONTHS.map(m => <button type="button" role="radio" aria-checked={months === m} key={m} className={months === m ? 'on' : ''} onClick={() => setMonths(m)}>{monthsLabel(m)}</button>)}
          </div>

          <div className="cp-sum" aria-live="polite">
            <div className="cp-sum-row"><span>{t('cProv')}</span><strong className="cp-inl"><ProvLogo p={provider} size={20} />{provider}</strong></div>
            <div className="cp-sum-row"><span>{t('cPkg')}</span><strong>{pkg ? pkg.name : '—'}</strong></div>
            <div className="cp-sum-row"><span>{t('cCard')}</span><strong>{digits ? fmtCard(digits) : '—'}</strong></div>
            <div className="cp-sum-row"><span>{t('cMonths')}</span><strong>{monthsLabel(months)}</strong></div>
            <div className="cp-sum-row"><span>{t('balAfter')}</span><strong>{mask(Math.max(store.wallet - total, 0))}</strong></div>
            <div className="cp-sum-row big"><span>{t('youPay')}</span><strong>{fmt(total)}</strong></div>
          </div>
          {total > 0 && store.wallet < total && <div className="cp-hint">{t('lowWallet')}</div>}
          {err && <div className="cp-err" role="alert">{err}</div>}
          <button className="cp-go" type="submit">{t('go')}</button>
          <p className="cp-note">{t('how')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="cp-m">
          <div className="cp-dd cp-dd-pin" ref={menuRef}>
            <button type="button" className={`cp-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`cp-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="cp-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="cp-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`cp-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="cp-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="cp-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="cp-fab" onClick={() => setModal('benes')} aria-haspopup="dialog" aria-label={t('benesTitle')}>
            <i><Ic size={16} sw={2.1}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9" /></Ic></i><span>{t('benesShort')}</span>
            {store.benes.length > 0 && <em>{store.benes.length}</em>}
          </button>

          {/* beneficiaries */}
          <Modal open={modal === 'benes'} onClose={() => { setModal(null); setAddOpen(false) }} title={t('benesTitle')} closeLabel={t('close')}>
            <div className="cp-dbody" style={{ paddingTop: 14 }}>
              {!addOpen ? (
                <button type="button" className="cp-addbtn" onClick={openAdd}><Ic size={16} sw={2.4}><path d="M12 5v14M5 12h14" /></Ic>{t('addBene')}</button>
              ) : (
                <form onSubmit={onAddBene} className="cp-addform" autoComplete="off">
                  <input className="cp-field" placeholder={t('beneNamePh')} aria-label={t('beneName')} maxLength={30} value={bName} onChange={e => { setBName(e.target.value); setBErr('') }} />
                  <div className="cp-q">{t('provQ')}</div>
                  <ProvPicker compact value={bProv} onChange={p => { setBProv(p); setBDigits(d => d.slice(0, CARD_LEN[p])); setBErr('') }} />
                  <div className="cp-q">{CARD_NAME[bProv]}</div>
                  <CardField prov={bProv} digits={bDigits} onDigits={d => { setBDigits(d); setBErr('') }} t={t} />
                  {bErr && <div className="cp-err" role="alert">{bErr}</div>}
                  <div className="cp-cbtns">
                    <button type="button" className="no" onClick={() => setAddOpen(false)}>{t('cancel')}</button>
                    <button type="submit" className="yes">{t('saveBeneBtn')}</button>
                  </div>
                </form>
              )}

              {store.benes.length === 0 ? (!addOpen && <div className="cp-empty">{t('noBenes')}</div>) : (
                <div className="cp-blist">
                  {store.benes.map(b => (
                    <article key={b.id} className="cp-bene">
                      <ProvLogo p={b.provider} size={42} />
                      <div className="cp-bene-main"><div className="cp-bene-name">{b.name}</div><div className="cp-bene-sub">{fmtCard(b.card)} · {b.provider}</div></div>
                      <button type="button" className="cp-use" onClick={() => pickBene(b)}>{t('useBene')}</button>
                      <button type="button" className="cp-del" onClick={() => onRemoveBene(b)} aria-label={`${t('removeBene')} ${b.name}`}><Ic size={15}><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" /></Ic></button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="cp-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="cp-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => (
                <button type="button" key={h.id} className="cp-h" onClick={() => openTx(h)}>
                  <ProvLogo p={h.provider} size={38} />
                  <div className="cp-h-main"><div className="cp-h-t">{h.provider} · {h.pkg}</div><div className="cp-h-s">{(h.name ?? h.customer ?? fmtCard(h.card)) + ' · '}{niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                  <div className="cp-h-amt">-{mask(h.amount)}</div>
                  <svg className="cp-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              ))}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="cp-dbody" style={{ padding: 16 }}>
                <div className="cp-dcard">
                  <div className="cp-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="cp-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="cp-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="cp-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="cp-drow"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="cp-drow"><span>{t('cProv')}</span><strong className="cp-inl"><ProvLogo p={tx.provider} size={20} />{tx.provider}</strong></div>
                  <div className="cp-drow"><span>{t('cPkg')}</span><strong>{tx.pkg}</strong></div>
                  <div className="cp-drow"><span>{t('cCard')}</span><strong>{fmtCard(tx.card)}</strong></div>
                  {tx.customer && <div className="cp-drow"><span>{t('custName')}</span><strong>{tx.customer}</strong></div>}
                  {tx.name && <div className="cp-drow"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="cp-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="cp-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="cp-support" onClick={() => (onSupport ? onSupport() : toast(t('supportSoon')))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="cp-go cp-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="cp-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="cp-receipt" ref={receiptRef}>
                  <div className="cp-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="cp-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="cp-r-big">{fmt(tx.amount)}</div>
                  <div className="cp-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="cp-r-row"><span>{t('txType')}</span><strong>{t('txType_v')}</strong></div>
                  <div className="cp-r-row"><span>{t('cProv')}</span><strong>{tx.provider}</strong></div>
                  <div className="cp-r-row"><span>{t('cPkg')}</span><strong>{tx.pkg}</strong></div>
                  <div className="cp-r-row"><span>{t('cCard')}</span><strong>{fmtCard(tx.card)}</strong></div>
                  {tx.customer && <div className="cp-r-row"><span>{t('custName')}</span><strong>{tx.customer}</strong></div>}
                  {tx.name && <div className="cp-r-row"><span>{t('rcName')}</span><strong>{tx.name}</strong></div>}
                  <div className="cp-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="cp-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="cp-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="cp-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="cp-dbody">
                {confirm.hero && <div className="cp-chero"><div className="cp-cico">{confirm.hero.prov ? <ProvLogo p={confirm.hero.prov} size={60} /> : '📺'}</div><div className="cp-cbig">{confirm.hero.big}</div><div className="cp-csub">{confirm.hero.sub}</div></div>}
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="cp-cnote">{confirm.note}</p>}
                <div className="cp-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="cp-res">
            <div className="cp-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="cp-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="cp-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`cp-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="cp-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.amt && <div className="cp-rcamt">{result.amt}</div>}
                {result.badge && <span className="cp-rcbadge">{result.badge}</span>}
                {result.rows.length > 0 && <div className="cp-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="cp-rbtns">
                  <button type="button" className="cp-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="cp-ghost" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {conn && (
            <div className={`cp-net${conn === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="cp-net-i">{conn === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with cp- */
const CSS = `
.cp,.cp-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.cp{max-width:760px;margin:0 auto;padding-bottom:100px}
.cp *,.cp-m *{box-sizing:border-box}
.cp h3,.cp h4,.cp-m h3{margin:0}
.cp button,.cp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.cp button:focus-visible,.cp-m button:focus-visible,.cp-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.cp-dd{position:relative}
.cp-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.cp-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.cp-burger i,.cp-burger i:before,.cp-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.cp-burger i{position:relative}
.cp-burger i:before,.cp-burger i:after{content:"";position:absolute;left:0}
.cp-burger i:before{top:-6px}.cp-burger i:after{top:6px}
.cp-burger.on{background:var(--yl);border-color:var(--yb)}
.cp-burger.on i{background:transparent}
.cp-burger.on i:before{top:0;transform:rotate(45deg)}
.cp-burger.on i:after{top:0;transform:rotate(-45deg)}
.cp-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.cp-hpanel.open{opacity:1;visibility:visible;transform:none}
.cp-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.cp-hitem:hover{background:var(--p)}
.cp-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.cp-hic.y{background:#fff3cf;color:#8a6200}
.cp-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.cp-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.cp-menu.open{display:grid}
.cp-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.cp-menu button:hover{background:var(--p);color:var(--g)}
.cp-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.cp-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.cp-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.cp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.cp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.cp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.cp-hero>*:not(.cp-deco){position:relative;z-index:1}
.cp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.cp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.cp-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.cp-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.cp-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.cp-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.cp-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.cp-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.cp-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-stat:first-child strong{color:#ffe08a}
.cp-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.cp-next small{color:#ffffffc9;font-size:11px}
.cp-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.cp-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:cppulse 2s ease-out infinite}
@keyframes cppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.cp-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.cp-h3{display:flex;align-items:center;gap:9px;margin:0 0 6px;font:800 15px var(--fh);letter-spacing:-.02em}
.cp-sub{margin:0 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}

.cp-recent{margin-top:16px}
.cp-rt{margin:0 4px 9px}
.cp-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.cp-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.cp-strip::-webkit-scrollbar{display:none}
.cp-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.cp-it-t{display:flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-it-d{margin-top:3px;color:var(--muted);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.cp-logo{display:block;flex:none;object-fit:contain;border-radius:50%;background:#fff}
.cp-logo.fb{display:grid;place-items:center;font:800 11px var(--fh);letter-spacing:-.02em}
.cp-inl{display:inline-flex;align-items:center;gap:7px}

.cp-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.cp-q.first{margin-top:0}
.cp-nets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.cp-nchip{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 9px;border:1px solid var(--line);border-radius:15px;background:#fff;color:#55635a;font-size:10.5px;font-weight:800;cursor:pointer;transition:.15s}
.cp-nchip .cp-logo{box-shadow:0 0 0 1px #0000000f}
.cp-nchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.cp-nets.sm .cp-nchip{flex-direction:row;justify-content:center;gap:6px;padding:7px 4px}

 .cp-tabs{display:flex;gap:6px;padding:4px;border-radius:14px;background:#f0f5f1}
.cp-tab{flex:1;min-height:38px;border:0;border-radius:11px;background:transparent;color:#55635a;font:800 12px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.cp-tab.on{background:#fff;color:var(--g);box-shadow:0 2px 8px -3px #12301f55}
.cp-plans{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.cp-plan{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:13px 14px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:left;cursor:pointer;transition:.15s}
.cp-plan strong{font:800 18px var(--fh);letter-spacing:-.03em}
.cp-plan span{color:var(--muted);font-size:11px;font-weight:600}
.cp-plan em{margin-top:6px;font:800 13px var(--fh);font-style:normal;color:#7a5600}
.cp-plan.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.cp-nets{grid-template-columns:repeat(3,1fr)}
.cp-pkgs{display:grid;gap:8px}
.cp-pkg{display:flex;align-items:center;gap:12px;padding:13px 14px;border:1px solid var(--line);border-radius:15px;background:#fff;text-align:left;cursor:pointer;transition:.15s;color:inherit}
.cp-pkg div{flex:1;min-width:0}
.cp-pkg strong{display:block;font:800 14px var(--fh);letter-spacing:-.02em}
.cp-pkg small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:600}
.cp-pkg em{font:800 14px var(--fh);font-style:normal;color:#7a5600}
.cp-dot{flex:none;width:18px;height:18px;border-radius:50%;border:2px solid #cbd5cd;background:#fff;transition:.15s}
.cp-pkg.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.cp-pkg.on .cp-dot{border-color:var(--g);background:radial-gradient(circle,var(--g) 45%,#fff 50%)}
.cp-vbtn{width:100%;min-height:46px;margin-top:10px;border:0;border-radius:13px;background:var(--g);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.cp-vbtn:disabled{opacity:.7;cursor:progress}
.cp-cust{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#e8f5ed;border:1px solid #cfe8d8}
.cp-cust div{flex:1;min-width:0}
.cp-cust small{display:block;color:#167449;font-size:10.5px;font-weight:700}
.cp-cust strong{display:block;margin-top:2px;font:800 14px var(--fh);letter-spacing:-.02em}
.cp-pill{flex:none;padding:3px 10px;border-radius:99px;font-size:10px;font-weight:800}
.cp-pill.ok{background:#fff;color:#167449}
.cp-pill.due{background:#fff4d9;color:#9b6800}

.cp-bstrip{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px}
.cp-bstrip::-webkit-scrollbar{display:none}
.cp-bchip{flex:none;display:inline-flex;align-items:center;gap:7px;min-height:38px;max-width:160px;padding:0 13px 0 7px;border:1px solid var(--line);border-radius:99px;background:#fff;color:#4f5d54;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer}
.cp-bchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-bchip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.cp-bchip.add{padding:0 14px;border-style:dashed;border-color:#e0c872;background:var(--yl);color:#7a5600;font-weight:800}

.cp-phone{display:flex;align-items:stretch;border:1px solid #dbe6de;border-radius:14px;background:#fff;overflow:hidden;transition:border-color .15s,box-shadow .15s}
.cp-phone:focus-within{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.cp-phone.bad{border-color:#e4a39b;background:#fffafa}
.cp-phone.bad:focus-within{outline-color:#f1c4be;border-color:#b42318}
.cp-phone.good{border-color:#8fcaa6}
.cp-cc{display:inline-flex;align-items:center;gap:8px;padding:0 12px 0 14px;background:var(--p);border-right:1px solid #d6e8dc;color:var(--g);font:800 14px var(--fh);letter-spacing:-.01em;white-space:nowrap}
.cp-flag{width:20px;height:14px;border-radius:3px;background:linear-gradient(90deg,#008751 33.3%,#fff 33.3% 66.6%,#008751 66.6%);box-shadow:0 0 0 1px #0000001a}
.cp-phone input{flex:1;min-width:0;min-height:48px;padding:0 14px;border:0;outline:0;background:transparent;color:var(--ink);font:700 16px 'DM Sans',sans-serif;letter-spacing:.03em}
.cp-help{margin:8px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.cp-okmsg{display:flex;align-items:center;gap:7px;margin-top:9px;color:#167449;font-size:11.5px;font-weight:700}
.cp-warn{display:flex;align-items:center;gap:11px;margin-top:10px;padding:11px 12px;border-radius:14px;background:#fdecea;border:1px solid #f6d0cb;color:#66756b;font-size:11.5px;line-height:1.5;animation:cpshake .35s}
.cp-warn div{flex:1;min-width:0}
.cp-warn b{display:block;color:#b42318;font-size:12.5px}
.cp-warn-i{flex:none;font-size:20px}
.cp-warn button{flex:none;min-height:36px;padding:0 12px;border:0;border-radius:10px;background:#b42318;color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
@keyframes cpshake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}

.cp-save{margin-top:14px;padding:12px 14px;border-radius:14px;background:#f6f9f6;border:1px solid #e3ece6}
.cp-switch{display:flex;align-items:center;gap:12px;cursor:pointer}
.cp-switch input{position:absolute;opacity:0;pointer-events:none}
.cp-switch i{position:relative;flex:none;width:42px;height:24px;border-radius:99px;background:#cfd9d2;transition:background .2s}
.cp-switch i:after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}
.cp-switch input:checked+i{background:var(--g)}
.cp-switch input:checked+i:after{transform:translateX(18px)}
.cp-switch input:focus-visible+i{outline:3px solid #a8d8ba;outline-offset:2px}
.cp-switch div{font-size:12.5px;font-weight:700}
.cp-switch small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:500}

.cp-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.cp-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.cp-money{position:relative}
.cp-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.cp-money .cp-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.cp-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.cp-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.cp-quick button:hover,.cp-quick button.on{background:#ffefba;border-style:solid}
.cp-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.cp-sum-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.cp-sum-row+.cp-sum-row{border-top:1px dashed #e0e9e2}
.cp-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.cp-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.cp-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.cp-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.cp-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.cp-go:hover{transform:translateY(-1px)}
.cp-go.cp-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.cp-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.cp-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.cp-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.cp-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.cp-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.cp-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.cp-addbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border:1px dashed #e0c872;border-radius:14px;background:var(--yl);color:#7a5600;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.cp-addbtn:hover{background:#ffefba}
.cp-addform{padding:14px;border:1px solid var(--line);border-radius:18px;background:#fbfdfb}
.cp-addform .cp-q:first-of-type{margin-top:14px}
.cp-blist{margin-top:14px}
.cp-bene{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.cp-bene+.cp-bene{margin-top:10px}
.cp-bene-main{min-width:0;flex:1}
.cp-bene-name{font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-bene-sub{margin-top:3px;color:var(--muted);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-use{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.cp-del{flex:none;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:9px;background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd;cursor:pointer}
.cp-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.cp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.cp-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:cppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes cppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.cp-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.cp-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.cp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.cp-dbody{overflow-y:auto;padding:6px 18px 20px}
.cp-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.cp-h:hover{background:#f8faf8}
.cp-h:last-child{border-bottom:0}
.cp-h-main{min-width:0;flex:1}
.cp-h-t{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.cp-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.cp-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.cp-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.cp-crow:last-child{border-bottom:0}
.cp-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.cp-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.cp-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.cp-cbtns{display:flex;gap:10px;margin-top:18px}
.cp-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.cp-cbtns .no{background:#f0f3f0;color:#4f5d54}
.cp-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.cp-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.cp-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.cp-cico{width:68px;height:68px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.cp-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.cp-csub{margin-top:5px;color:var(--muted);font-size:12px}

.cp-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.cp-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.cp-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.cp-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:cpbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.cp-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.cp-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:cppulse2 1.6s .5s ease-out 2}
.cp-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes cppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.cp-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:cpdraw .45s .25s ease forwards}
@keyframes cpdraw{to{stroke-dashoffset:0}}
@keyframes cpbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.cp-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.cp-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.cp-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.cp-rbtns{width:100%}
.cp-res .cp-go{margin-top:18px}
.cp-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.cp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:cpconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes cpconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.cp-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:cpspin .9s linear infinite}
@keyframes cpspin{to{transform:rotate(360deg)}}

.cp-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:cpnet .3s ease}
.cp-net.ok{border-color:#cfe8d8}
.cp-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.cp-net.ok .cp-net-i{background:#e8f5ed}
.cp-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.cp-net b{display:block;color:#b42318;font-size:12.5px}
.cp-net.ok b{color:#126b3f}
.cp-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes cpnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.cp-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.cp-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.cp-drow{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.cp-drow span:first-child{color:#8b968f}
.cp-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.cp-drow.total strong{color:var(--g);font-size:14.5px}
.cp-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.cp-support:hover{background:#f8faf8}
.cp-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.cp-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.cp-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.cp-support>svg{color:#cbd5cd}

.cp-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.cp-receipt:before,.cp-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.cp-receipt:before{left:-6px;background-position:right 0}
.cp-receipt:after{right:-6px}
.cp-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.cp-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.cp-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.cp-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.cp-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.cp-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.cp-r-row:last-child{border-bottom:0}
.cp-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.cp-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.cp-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.cp-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.cp-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .cp-modal{padding:16px}
  .cp-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .cp-res{max-width:none}
  .cp-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .cp-card{padding:15px;border-radius:20px}
  .cp-hero{padding:16px 15px 17px;border-radius:20px}
  .cp-it{flex-basis:calc((100% - 10px)/2)}
  .cp-fab span{display:none}
  .cp-fab{width:56px;padding:0;justify-content:center}
  .cp-warn{flex-wrap:wrap}
  .cp-warn button{width:100%}
}
@media(max-width:380px){
  .cp-big{font-size:27px}
  .cp-nchip{font-size:9.5px}
}
@media(prefers-reduced-motion:reduce){.cp *,.cp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.cp-conf{display:none}}
`
