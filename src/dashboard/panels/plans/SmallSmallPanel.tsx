import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Auto Save ("Small Small") — React panel
   Port of auto-plan.php: open-ended plans (amount + daily/weekly/monthly),
   auto-deduct from Main wallet, pause / resume / cancel, withdraw to Main
   wallet, history → transaction details → receipt (share PNG / download PDF),
   12-month stats, FAQ, hide-balance, language menu, offline banner.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. When the Node/PHP endpoints are ready, replace the
   `doCreate / doStatus / doWithdraw` bodies and `loadStore` with fetch calls.
   ════════════════════════════════════════════════════════════════════════ */

type Freq = 'daily' | 'weekly' | 'monthly'
type PlanStatus = 'active' | 'paused' | 'cancelled' | 'completed'
type EvType = 'created' | 'paused' | 'resumed' | 'cancelled' | 'deposit' | 'withdrawal' | 'completed'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Plan { id: number; name: string; amount: number; frequency: Freq; startDate: string; deposits: number; saved: number; status: PlanStatus }
interface Hist { id: number; planId: number; type: EvType; amount: number; planName: string; at: string }
interface Store { wallet: number; plans: Plan[]; history: Hist[]; planSeq: number; histSeq: number }
interface Tx { id: string; type: EvType; plan: string; amount: number; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; hero?: { big: string; sub: string }; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; amt?: string; badge?: string; rows: [string, string][]; hist?: boolean; bits: Bit[] }

const MIN = 100
const MAX = 10_000_000
const DEMO_WALLET = 25000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_auto_save_v1'
const FREQS: Freq[] = ['daily', 'weekly', 'monthly']
const QUICK = [500, 1000, 2000, 5000, 10000]
const PER_YEAR: Record<Freq, number> = { daily: 365, weekly: 52, monthly: 12 }
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EV: Record<EvType, { ico: string; key: string; in: boolean }> = {
  created: { ico: '📝', key: 'ev_created', in: false },
  paused: { ico: '⏸️', key: 'ev_paused', in: false },
  resumed: { ico: '▶️', key: 'ev_resumed', in: false },
  cancelled: { ico: '⚠️', key: 'ev_cancelled', in: false },
  deposit: { ico: '💰', key: 'ev_deposit', in: true },
  withdrawal: { ico: '💸', key: 'ev_withdrawal', in: false },
  completed: { ico: '🎉', key: 'ev_completed', in: true },
}

/* ─────────────────────────── copy (EN complete; add yo / ig / ha keys as you translate — missing keys fall back to English) */
const EN: Record<string, string> = {
  menu: 'Menu', close: 'Close', retry: 'Retry', done: 'Done', success: 'Successful', failed: 'Not successful', successful: 'Successful',
  netT: 'No connection', netM: 'Your network connection failed. Check your internet and try again.', netBack: 'You are back online.',
  procT: 'Processing…', procM: 'Please wait a moment. Do not close this page.',
  setLang: 'Language', history: 'History', histTitle: 'Plan history', noHist: 'No history yet. Your plans will show here.',
  savingsWallet: 'Savings wallet', totalSaved: 'Total saved so far', hideBal: 'Hide balance', showBal: 'Show balance',
  mainWallet: 'Main wallet', activePlans: 'Active plans', nextDeduct: 'Next deduction', dueNow: 'Due now', tomorrow: 'Tomorrow', inDays: 'in {n} days',
  anytime: 'You can collect your money anytime. Tap Withdraw and it goes straight to your Main wallet.',
  withdraw: 'Withdraw', stats: 'Stats', faq: 'FAQ', recent: 'Recent activity', noRecent: 'Nothing yet',
  newPlan: 'Start a new plan', newPlanSub: 'Set an amount and we save it for you automatically.',
  amountQ: 'How much each time?', freqQ: 'How often?', startQ: 'Start date',
  cAmount: 'Each deposit', cFreq: 'Frequency', firstDeduct: 'First deduction', balAfter: 'Main wallet now', proj: 'Saved in one year', total: 'You will save',
  go: 'Start saving', how: 'Money is taken from your Main wallet on each date until you pause or cancel. Keep your wallet funded.',
  lowWallet: 'Your Main wallet is below this amount. Fund it before the first deduction so it goes through.',
  myPlans: 'My Small Small plans', myPlansShort: 'My plans', none: 'No plan yet. Start your first one above.',
  eachTime: 'Each time', saved: 'Saved', startedOn: 'Started', deposits: 'Deposits', nextLabel: 'Next',
  pause: 'Pause', resume: 'Resume', cancel: 'Cancel', cancelBtn: 'Cancel', confirm: 'Confirm',
  confirmCreate: 'Confirm your plan', confirmCancel: 'Cancel this plan?', cCancelWarn: 'This stops the plan. Money already saved stays yours. You can start a new plan any time.', cPlan: 'Plan',
  withdrawTitle: 'Withdraw savings', wAmountQ: 'How much do you want to collect?', available: 'Available to collect', all: 'All',
  wGo: 'Withdraw', wTo: 'Goes to', wAfter: 'Left in savings', wNote: 'The money will be added to your Main wallet.', confirmWithdraw: 'Confirm withdrawal', yesWd: 'Yes, withdraw', cwSub: 'will be sent to your Main wallet',
  rcOk: 'Withdrawal successful', rcSub: 'Your money has been sent to your Main wallet.', rcFrom: 'From', rcFromV: 'Savings wallet', rcTo: 'To', rcTime: 'Date & time', rcRef: 'Reference', rcBal: 'Main wallet balance', rcLeft: 'Left in savings',
  statsTitle: 'Savings statistics', savedThisMonth: 'Saved this month', statsNote: 'The bar shows how much of your combined money (savings + Main wallet) is sitting in savings.', last12: 'Last 12 months', autoDeducts: 'Auto-deductions',
  faqTitle: 'Frequently asked questions',
  q1: 'How does Auto Save work?', a1: 'You choose an amount and how often: daily, weekly or monthly. It is taken from your Main wallet on each date and kept in your savings.',
  q2: 'Can I collect my money anytime?', a2: 'Yes. Tap Withdraw, enter the amount, and it goes straight back to your Main wallet.',
  q3: 'How do I stop saving?', a3: 'Pause to take a break and Resume later, or Cancel to stop for good. Money already saved stays yours and you can still withdraw it.',
  q4: 'Where can I see what I have saved?', a4: 'The Savings wallet card shows the total of everything taken so far. Every action also appears in History.',
  txTitle: 'Transaction details', txType: 'Transaction type', txPlan: 'Plan name', txId: 'Transaction ID', txTime: 'Date & time', orderAmount: 'Amount', paymentAmount: 'Total paid',
  support: 'Customer support', supportSub: 'Questions about this transaction?', supportSoon: 'Support opens from the dashboard menu.', viewReceipt: 'View receipt', receiptTitle: 'Transaction receipt', share: 'Share', download: 'Download',
  shareSaved: 'Receipt image saved. Attach it in WhatsApp or any app to share.', shareFail: 'Could not prepare the receipt. Try again.', pdfFail: 'Could not create the PDF. Check your connection and try again.',
  ev_created: 'Plan created', ev_paused: 'Paused', ev_resumed: 'Resumed', ev_cancelled: 'Cancelled', ev_deposit: 'Deposit', ev_withdrawal: 'Withdrawal', ev_completed: 'Completed',
  f_daily: 'Daily', f_weekly: 'Weekly', f_monthly: 'Monthly', st_active: 'Active', st_paused: 'Paused', st_completed: 'Completed', st_cancelled: 'Cancelled',
  m_saved: 'Done! Your plan is set up.', m_paused: 'Plan paused.', m_resumed: 'Plan resumed.', m_cancelled: 'Plan cancelled.',
  m_invalid_amount: 'Enter an amount from ₦100 upward.', m_invalid_date: 'Choose a start date from today (up to 60 days ahead).', m_error: 'Something went wrong. Please try again.',
  m_withdrawn: 'Withdrawal successful. Money sent to your Main wallet.', m_insufficient: 'Amount is more than your saved balance.', m_invalid_withdraw: 'Enter an amount to withdraw.', m_nothing: 'You have nothing to withdraw yet.',
}
const DICT: Record<Lang, Record<string, string>> = { en: EN, yo: {}, ig: {}, ha: {} }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, plans: [], history: [], planSeq: 0, histSeq: 0 }
}

function addHist(d: Store, planId: number, type: EvType, amount: number, planName: string, at = new Date()) {
  d.histSeq += 1
  d.history.unshift({ id: d.histSeq, planId, type, amount, planName, at: at.toISOString() })
  if (d.history.length > 200) d.history.length = 200
  return d.histSeq
}

function nextDue(p: Plan, hist: Hist[]): Date {
  const last = hist.find(h => h.planId === p.id && h.type === 'deposit')
  if (!last) return parseYmd(p.startDate)
  const d = sod(new Date(last.at))
  if (p.frequency === 'daily') d.setDate(d.getDate() + 1)
  else if (p.frequency === 'weekly') d.setDate(d.getDate() + 7)
  else d.setMonth(d.getMonth() + 1)
  return d
}

/** Auto-deduct engine (mirror of ap_run_auto_deduct): one due deposit per active plan per run. Mutates draft. */
function runAutoDeduct(d: Store, now: Date): boolean {
  const today = sod(now)
  let changed = false
  for (const p of d.plans) {
    if (p.status !== 'active' || parseYmd(p.startDate) > today) continue
    if (nextDue(p, d.history) > today || d.wallet < p.amount) continue
    d.wallet = round2(d.wallet - p.amount)
    p.saved = round2(p.saved + p.amount)
    p.deposits += 1
    addHist(d, p.id, 'deposit', p.amount, p.name, now)
    changed = true
  }
  return changed
}

function dueText(d: Date, today: Date, t: (k: string) => string) {
  const diff = Math.round((+sod(d) - +today) / 864e5)
  if (diff <= 0) return t('dueNow')
  if (diff === 1) return t('tomorrow')
  if (diff < 7) return t('inDays').replace('{n}', String(diff))
  return niceDate(d, { day: 'numeric', month: 'short' })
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
    <div className="ss-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ss-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="ss-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ss-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`ss-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/* ═══════════════════════════ component */
export default function SmallSmallPanel({ onSupport }: { onSupport?: () => void }) {
  const { toast } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'plans' | 'stats' | 'faq' | 'history' | 'withdraw' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [net, setNet] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)
  const [tip, setTip] = useState<number | null>(null)

  const today = sod(new Date())
  const maxStart = useMemo(() => { const d = sod(new Date()); d.setDate(d.getDate() + 60); return d }, [])
  const [amount, setAmount] = useState('')
  const [freq, setFreq] = useState<Freq>('weekly')
  const [start, setStart] = useState(ymd(today))
  const [err, setErr] = useState('')
  const [wAmount, setWAmount] = useState('')
  const [wErr, setWErr] = useState('')

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? EN[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence + engine */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const d = clone(storeRef.current)
    if (runAutoDeduct(d, new Date())) setStore(d)
  }, [])

  /* fonts (same pair as the PHP page) */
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
    const off = () => setNet('off')
    const on = () => { setNet(n => (n === 'off' ? 'ok' : n)); window.clearTimeout(timer); timer = window.setTimeout(() => setNet(null), 2600) }
    window.addEventListener('offline', off); window.addEventListener('online', on)
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); window.clearTimeout(timer) }
  }, [])
  const guard = () => { if (typeof navigator !== 'undefined' && navigator.onLine === false) { setNet('off'); return false } return true }

  /* menu: close on outside click */
  useEffect(() => {
    if (!menu) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) { setMenu(false); setLangOpen(false) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menu])

  /* recent-activity strip auto-scroll (pauses while touched) */
  useEffect(() => {
    const el = stripRef.current
    if (!el || el.children.length <= 3 || reduce) return
    let hold = false
    const on = () => { hold = true }, off = () => { hold = false }
    const down = ['pointerdown', 'pointerenter', 'touchstart'], up = ['pointerup', 'pointerleave', 'touchend']
    down.forEach(e => el.addEventListener(e, on)); up.forEach(e => el.addEventListener(e, off))
    const id = window.setInterval(() => {
      if (hold) return
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) el.scrollTo({ left: 0, behavior: 'smooth' })
      else el.scrollBy({ left: (el.children[0] as HTMLElement).offsetWidth + 8, behavior: 'smooth' })
    }, 2800)
    return () => { window.clearInterval(id); down.forEach(e => el.removeEventListener(e, on)); up.forEach(e => el.removeEventListener(e, off)) }
  }, [store.history.length])

  /* derived */
  const plans = useMemo(() => store.plans.filter(p => p.status !== 'cancelled').sort((a, b) => b.id - a.id), [store.plans])
  const activeCount = store.plans.filter(p => p.status === 'active').length
  const totalSaved = round2(store.plans.reduce((s, p) => s + p.saved, 0))
  const grand = store.wallet + totalSaved
  const shown = useCountUp(totalSaved, hide)

  const nextUp = useMemo(() => {
    const live = store.plans.filter(p => p.status === 'active').map(p => ({ p, d: nextDue(p, store.history) }))
    live.sort((a, b) => +a.d - +b.d)
    return live[0] ?? null
  }, [store.plans, store.history])

  const monthly = useMemo(() => {
    const now = new Date()
    const buckets: { key: string; label: string; amount: number }[] = []
    for (let i = 11; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1)
      buckets.push({ key: `${m.getFullYear()}-${pad(m.getMonth() + 1)}`, label: niceDate(m, { month: 'short' }), amount: 0 })
    }
    for (const h of store.history) {
      if (h.type !== 'deposit') continue
      const d = new Date(h.at), b = buckets.find(x => x.key === `${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
      if (b) b.amount += h.amount
    }
    return { buckets, max: Math.max(1, ...buckets.map(b => b.amount)), thisMonth: buckets[11].amount, cur: buckets[11].key }
  }, [store.history])

  /* ───────── api layer (swap these for real endpoints) */
  const finish = (r: Omit<ResultState, 'bits'> & { party?: boolean }) => {
    const { party, ...rest } = r
    setResult({ ...rest, bits: party ? makeBits() : [] })
  }
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, title: t('failed'), msg: t('m_' + code), rows: [] })

  const doCreate = (a: number, f: Freq, s: Date) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      d.planSeq += 1
      d.plans.unshift({ id: d.planSeq, name: 'Auto Save', amount: a, frequency: f, startDate: ymd(s), deposits: 0, saved: 0, status: 'active' })
      addHist(d, d.planSeq, 'created', 0, 'Auto Save', now)
      runAutoDeduct(d, now)
      setStore(d)
      setAmount('')
      finish({ ok: true, title: t('success'), msg: t('m_saved'), rows: [[t('cAmount'), fmt(a)], [t('cFreq'), t('f_' + f)], [t('firstDeduct'), niceDate(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })]], party: true })
    } catch { fail('error') }
  }

  const doStatus = (id: number, act: 'pause' | 'resume' | 'cancel') => {
    const d = clone(storeRef.current), p = d.plans.find(x => x.id === id)
    const allowed = act === 'pause' ? ['active'] : act === 'resume' ? ['paused'] : ['active', 'paused']
    if (!p || !allowed.includes(p.status)) return fail('error')
    p.status = act === 'pause' ? 'paused' : act === 'resume' ? 'active' : 'cancelled'
    addHist(d, p.id, act === 'pause' ? 'paused' : act === 'resume' ? 'resumed' : 'cancelled', p.amount, p.name)
    setStore(d)
    finish({ ok: true, title: t('success'), msg: t(act === 'pause' ? 'm_paused' : act === 'resume' ? 'm_resumed' : 'm_cancelled'), rows: [[t('cPlan'), p.name]] })
  }

  const doWithdraw = (a: number) => {
    const d = clone(storeRef.current), now = new Date()
    const rows = d.plans.filter(p => p.saved > 0).sort((x, y) => x.id - y.id)
    const avail = round2(rows.reduce((s, p) => s + p.saved, 0))
    if (a > avail) return fail('insufficient')
    let left = a, refId = 0
    for (const p of rows) {
      if (left <= 0) break
      const take = round2(Math.min(left, p.saved))
      if (take <= 0) continue
      p.saved = round2(p.saved - take)
      const hid = addHist(d, p.id, 'withdrawal', take, p.name, now)
      if (!refId) refId = hid
      left = round2(left - take)
    }
    d.wallet = round2(d.wallet + a)
    setStore(d)
    finish({
      ok: true, title: t('rcOk'), msg: t('rcSub'), amt: fmt(a), badge: `✓ ${t('rcTo')} ${t('mainWallet')}`, hist: true, party: true,
      rows: [
        [t('rcFrom'), t('rcFromV')], [t('rcTo'), t('mainWallet')],
        [t('rcTime'), now.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })],
        [t('rcRef'), `TAS-WD-${yymmdd(now)}-${pad(refId, 5)}`], [t('rcBal'), fmt(d.wallet)], [t('rcLeft'), fmt(Math.max(0, avail - a))],
      ],
    })
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onCreate = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(amount) || 0), s = parseYmd(start)
    if (a < MIN || a > MAX) return setErr(t('m_invalid_amount'))
    if (isNaN(+s) || s < today || s > maxStart) return setErr(t('m_invalid_date'))
    setErr('')
    const rows: ConfirmState['rows'] = [[t('cAmount'), fmt(a)], [t('cFreq'), t('f_' + freq)], [t('firstDeduct'), niceDate(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })], [t('total'), `${fmt(a)} · ${t('f_' + freq)}`, 'big'], [t('balAfter'), fmt(store.wallet)]]
    askConfirm({ title: t('confirmCreate'), rows, note: t('how'), onOk: () => runBusy(() => doCreate(a, freq, s)) })
  }

  const onCancelPlan = (p: Plan) => {
    if (!guard()) return
    askConfirm({ title: t('confirmCancel'), rows: [[t('cPlan'), p.name]], note: t('cCancelWarn'), danger: true, onOk: () => runBusy(() => doStatus(p.id, 'cancel')) })
  }

  const onToggle = (p: Plan) => { if (guard()) runBusy(() => doStatus(p.id, p.status === 'active' ? 'pause' : 'resume')) }

  const openWithdraw = () => { setWAmount(''); setWErr(''); setModal('withdraw') }
  const onWithdraw = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(wAmount) || 0)
    if (totalSaved <= 0) return setWErr(t('m_nothing'))
    if (a < 1) return setWErr(t('m_invalid_withdraw'))
    if (a > totalSaved + 0.001) return setWErr(t('m_insufficient'))
    setWErr('')
    askConfirm({
      title: t('confirmWithdraw'), okKey: 'yesWd', hero: { big: fmt(a), sub: t('cwSub') }, note: t('wNote'),
      rows: [[t('rcFrom'), t('rcFromV')], [t('rcTo'), t('mainWallet')], [t('wAfter'), fmt(Math.max(totalSaved - a, 0))]],
      onOk: () => runBusy(() => doWithdraw(a)),
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-${h.type.slice(0, 3).toUpperCase()}-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, type: h.type, plan: h.planName, amount: h.amount, date: stamp(h.at) })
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
      onclone: doc => { const el = doc.querySelector('.ss-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
    })
  }
  const saveBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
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

  /* ───────── form preview */
  const a = parseFloat(amount) || 0
  const startD = parseYmd(start)
  const startOk = !isNaN(+startD)

  /* ═════════ render */
  return (
    <div className="ss">
      <style>{CSS}</style>

      {/* hero */}
      <section className="ss-hero">
        <div className="ss-deco" />
        <div className="ss-top"><span className="ss-tag">{t('savingsWallet')}</span></div>
        <div className="ss-lbl">
          <span>{t('totalSaved')}</span>
          <button type="button" className="ss-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="ss-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="ss-stats">
          <div className="ss-stat"><small>{t('mainWallet')}</small><strong>{mask(store.wallet)}</strong></div>
          <div className="ss-stat"><small>{t('activePlans')}</small><strong>{activeCount}</strong></div>
        </div>
        {nextUp && (
          <div className="ss-next">
            <span className="ss-pulse" />
            <small>{t('nextDeduct')}</small>
            <strong>{dueText(nextUp.d, today, t)} · {mask(nextUp.p.amount)}</strong>
          </div>
        )}
      </section>

      {/* actions */}
      <section className="ss-card">
        <p className="ss-anytime">{t('anytime')}</p>
        <div className="ss-wbtns">
          <button type="button" className="ss-w-main" onClick={openWithdraw}><Ic size={15} sw={2.2}><path d="M12 5v12M6 11l6 6 6-6M5 20h14" /></Ic><span>{t('withdraw')}</span></button>
          <button type="button" className="ss-w-sec" onClick={() => setModal('stats')}><Ic size={14}><path d="M3 20h18" /><rect x="5" y="11" width="3.5" height="6" rx="1" /><rect x="10.5" y="6" width="3.5" height="11" rx="1" /><rect x="16" y="8.5" width="3.5" height="8.5" rx="1" /></Ic><span>{t('stats')}</span></button>
          <button type="button" className="ss-w-sec" onClick={() => setModal('faq')}><Ic size={14}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6M12 17.2h.01" /></Ic><span>{t('faq')}</span></button>
        </div>
      </section>

      {/* recent activity */}
      <section className="ss-recent">
        <div className="ss-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="ss-none">{t('noRecent')}</div> : (
          <div className="ss-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              return (
                <button type="button" key={h.id} className={`ss-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="ss-it-t"><span>{m.ico}</span><span>{t(m.key)}</span></div>
                  <div className="ss-it-a">{h.amount > 0 ? mask(h.amount) : '—'}</div>
                  <div className="ss-it-d">{niceDate(new Date(h.at), { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* new plan */}
      <section className="ss-card">
        <form onSubmit={onCreate} autoComplete="off">
          <h3 className="ss-h3" style={{ marginBottom: 6 }}>⚡ <span>{t('newPlan')}</span></h3>
          <p className="ss-sub" style={{ marginTop: 0 }}>{t('newPlanSub')}</p>

          <div className="ss-q">{t('amountQ')}</div>
          <div className="ss-money"><b>₦</b><input className="ss-field" type="number" inputMode="numeric" min={MIN} max={MAX} step={50} required placeholder="1000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="ss-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>

          <div className="ss-q">{t('freqQ')}</div>
          <div className="ss-chips" role="radiogroup">
            {FREQS.map(f => <button type="button" role="radio" aria-checked={freq === f} key={f} className={`ss-chip${freq === f ? ' on' : ''}`} onClick={() => setFreq(f)}>{t('f_' + f)}</button>)}
          </div>

          <div className="ss-q">{t('startQ')}</div>
          <input className="ss-field" type="date" required value={start} min={ymd(today)} max={ymd(maxStart)} onChange={e => { setStart(e.target.value); setErr('') }} />

          <div className="ss-sum" aria-live="polite">
            <div className="ss-sum-row"><span>{t('cAmount')}</span><strong>{fmt(a)}</strong></div>
            <div className="ss-sum-row"><span>{t('cFreq')}</span><strong>{t('f_' + freq)}</strong></div>
            <div className="ss-sum-row"><span>{t('firstDeduct')}</span><strong>{startOk ? niceDate(startD, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</strong></div>
            <div className="ss-sum-row"><span>{t('balAfter')}</span><strong>{mask(store.wallet)}</strong></div>
            <div className="ss-sum-row"><span>{t('proj')}</span><strong>{a > 0 ? '≈ ' + fmt(a * PER_YEAR[freq]) : '—'}</strong></div>
            <div className="ss-sum-row big"><span>{t('total')}</span><strong>{fmt(a)} · {t('f_' + freq)}</strong></div>
          </div>
          {a > 0 && store.wallet < a && <div className="ss-hint">{t('lowWallet')}</div>}
          {err && <div className="ss-err" role="alert">{err}</div>}
          <button className="ss-go" type="submit">{t('go')}</button>
          <p className="ss-note">{t('how')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ss-m">
          <div className="ss-dd ss-dd-pin" ref={menuRef}>
          <button type="button" className={`ss-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
          <div className={`ss-hpanel${menu ? ' open' : ''}`} role="menu">
            <button type="button" className="ss-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
              <span className="ss-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
              <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
            </button>
            <div className={`ss-menu${langOpen ? ' open' : ''}`}>
              {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
            </div>
            <button type="button" className="ss-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
              <span className="ss-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
            </button>
          </div>
        </div>
          <button type="button" className="ss-fab" onClick={() => setModal('plans')} aria-haspopup="dialog" aria-label={t('myPlans')}>
            <i><Ic size={16} sw={2.1}><path d="M3 7h18M3 12h18M3 17h18" /></Ic></i><span>{t('myPlansShort')}</span>
            {activeCount > 0 && <em>{activeCount}</em>}
          </button>

          {/* my plans */}
          <Modal open={modal === 'plans'} onClose={() => setModal(null)} title={t('myPlans')} closeLabel={t('close')}>
            <div className="ss-dbody" style={{ paddingTop: 14 }}>
              {plans.length === 0 ? <div className="ss-empty">{t('none')}</div> : plans.map(p => {
                const nd = nextDue(p, store.history)
                return (
                  <article key={p.id} className={`ss-plan ${p.status}`}>
                    <div className="ss-plan-top">
                      <span className="ss-emo">💰</span>
                      <div className="ss-plan-main"><div className="ss-plan-name">{p.name}</div><div className="ss-plan-sub"><span className="ss-freq">{t('f_' + p.frequency)}</span>{p.status === 'active' && <span className="ss-due">{t('nextLabel')}: {dueText(nd, today, t)}</span>}</div></div>
                      <span className={`ss-st ${p.status}`}>{t('st_' + p.status)}</span>
                    </div>
                    <div className="ss-pstats">
                      <div className="ss-pst"><small>{t('eachTime')}</small><strong>{mask(p.amount)}</strong></div>
                      <div className="ss-pst gold"><small>{t('saved')}</small><strong>{mask(p.saved)}</strong></div>
                      <div className="ss-pst"><small>{t('startedOn')}</small><strong>{niceDate(parseYmd(p.startDate), { day: 'numeric', month: 'short', year: 'numeric' })}</strong></div>
                    </div>
                    {(p.status === 'active' || p.status === 'paused') && (
                      <div className="ss-acts">
                        <button type="button" className={p.status === 'active' ? 'neutral' : ''} onClick={() => onToggle(p)}>{t(p.status === 'active' ? 'pause' : 'resume')}</button>
                        <button type="button" className="warn" onClick={() => onCancelPlan(p)}>{t('cancel')}</button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </Modal>

          {/* stats */}
          <Modal open={modal === 'stats'} onClose={() => setModal(null)} title={t('statsTitle')} closeLabel={t('close')}>
            <div className="ss-dbody" style={{ paddingTop: 16 }}>
              <div className="ss-stat-grid">
                <div className="ss-stat-card gold"><small>{t('totalSaved')}</small><strong>{fmt(totalSaved)}</strong></div>
                <div className="ss-stat-card green"><small>{t('mainWallet')}</small><strong>{fmt(store.wallet)}</strong></div>
                <div className="ss-stat-card"><small>{t('activePlans')}</small><strong>{activeCount}</strong></div>
                <div className="ss-stat-card"><small>{t('savedThisMonth')}</small><strong>{fmt(monthly.thisMonth)}</strong></div>
              </div>
              <div className="ss-bar2" aria-hidden="true"><span style={{ width: `${grand > 0 ? Math.min(100, Math.round((totalSaved / grand) * 1000) / 10) : 0}%` }} /></div>
              <p className="ss-stat-note">{t('statsNote')}</p>
              <div className="ss-chart-wrap">
                <div className="ss-chart-title"><h4>{t('last12')}</h4><small>{t('autoDeducts')}</small></div>
                <div className="ss-chart">
                  {monthly.buckets.map((b, i) => (
                    <button type="button" key={b.key} className={`ss-chart-bar${b.key === monthly.cur ? ' current' : ''}${tip === i ? ' sel' : ''}`} onClick={() => setTip(tip === i ? null : i)} aria-label={`${b.label}: ${fmt(b.amount)}`}>
                      <div className="ss-chart-tip">{fmt(b.amount)}</div>
                      <div className="ss-chart-fill" style={{ height: `${Math.max(2, (b.amount / monthly.max) * 100)}%` }} />
                      <div className="ss-chart-lbl">{b.label}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Modal>

          {/* faq */}
          <Modal open={modal === 'faq'} onClose={() => setModal(null)} title={t('faqTitle')} closeLabel={t('close')}>
            <div className="ss-dbody">
              {[1, 2, 3, 4].map(n => <details className="ss-faq" key={n} open={n === 1}><summary>{t('q' + n)}</summary><p>{t('a' + n)}</p></details>)}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="ss-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="ss-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => {
                const m = EV[h.type]
                return (
                  <button type="button" key={h.id} className={`ss-h ${m.in ? 'in' : 'out'}`} onClick={() => openTx(h)}>
                    <span className="ss-h-ico">{m.ico}</span>
                    <div className="ss-h-main"><div className="ss-h-t">{t(m.key)}</div><div className="ss-h-s">{h.planName} · {niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                    <div className="ss-h-amt">{m.in ? '+' : ''}{mask(h.amount)}</div>
                    <svg className="ss-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ss-dbody" style={{ padding: 16 }}>
                <div className="ss-dcard">
                  <div className="ss-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="ss-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ss-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="ss-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="ss-drow"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="ss-drow"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="ss-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ss-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="ss-support" onClick={() => (onSupport ? onSupport() : toast(t('supportSoon')))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="ss-go ss-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ss-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="ss-receipt" ref={receiptRef}>
                  <div className="ss-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="ss-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="ss-r-big">{fmt(tx.amount)}</div>
                  <div className="ss-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="ss-r-row"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="ss-r-row"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="ss-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ss-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ss-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="ss-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* withdraw */}
          <Modal open={modal === 'withdraw'} onClose={() => setModal(null)} title={t('withdrawTitle')} closeLabel={t('close')}>
            <div className="ss-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={onWithdraw} autoComplete="off">
                <div className="ss-q" style={{ marginTop: 0 }}>{t('wAmountQ')}</div>
                <div className="ss-money"><b>₦</b><input className="ss-field" type="number" inputMode="decimal" min={1} step={0.01} max={totalSaved > 0 ? totalSaved : undefined} required placeholder="0.00" value={wAmount} onChange={e => { setWAmount(e.target.value); setWErr('') }} /></div>
                <div className="ss-quick">
                  {[25, 50, 75].map(p => <button type="button" key={p} onClick={() => { setWAmount(totalSaved > 0 ? (Math.floor(totalSaved * p) / 100).toFixed(2) : ''); setWErr('') }}>{p}%</button>)}
                  <button type="button" onClick={() => { setWAmount(totalSaved > 0 ? totalSaved.toFixed(2) : ''); setWErr('') }}>{t('all')}</button>
                </div>
                <div className="ss-sum">
                  <div className="ss-sum-row"><span>{t('available')}</span><strong>{fmt(totalSaved)}</strong></div>
                  <div className="ss-sum-row"><span>{t('wTo')}</span><strong>{t('mainWallet')}</strong></div>
                </div>
                {wErr && <div className="ss-err" role="alert">{wErr}</div>}
                <button className="ss-go" type="submit">{t('wGo')}</button>
              </form>
            </div>
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="ss-dbody">
                {confirm.hero && <div className="ss-chero"><div className="ss-cico">💸</div><div className="ss-cbig">{confirm.hero.big}</div><div className="ss-csub">{confirm.hero.sub}</div></div>}
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="ss-cnote">{confirm.note}</p>}
                <div className="ss-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="ss-res">
            <div className="ss-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="ss-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="ss-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`ss-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ss-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.amt && <div className="ss-rcamt">{result.amt}</div>}
                {result.badge && <span className="ss-rcbadge">{result.badge}</span>}
                {result.rows.length > 0 && <div className="ss-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="ss-rbtns">
                  <button type="button" className="ss-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="ss-ghost" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {net && (
            <div className={`ss-net${net === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="ss-net-i">{net === 'ok' ? '✅' : '📡'}</span>
              <div><b>{net === 'ok' ? t('netBack') : t('netT')}</b>{net === 'off' && <span>{t('netM')}</span>}</div>
              {net === 'off' && <button type="button" onClick={() => { if (navigator.onLine) { setNet('ok'); window.setTimeout(() => setNet(null), 2200) } }}>{t('retry')}</button>}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with ss- */
const CSS = `
.ss,.ss-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ss{max-width:760px;margin:0 auto;padding-bottom:100px}
.ss *,.ss-m *{box-sizing:border-box}
.ss h3,.ss h4,.ss-m h3{margin:0}
.ss button,.ss-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ss button:focus-visible,.ss-m button:focus-visible,.ss-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.ss-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.ss-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.ss-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.ss-dd{position:relative}
.ss-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ss-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ss-burger i,.ss-burger i:before,.ss-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ss-burger i{position:relative}
.ss-burger i:before,.ss-burger i:after{content:"";position:absolute;left:0}
.ss-burger i:before{top:-6px}.ss-burger i:after{top:6px}
.ss-burger.on{background:var(--yl);border-color:var(--yb)}
.ss-burger.on i{background:transparent}
.ss-burger.on i:before{top:0;transform:rotate(45deg)}
.ss-burger.on i:after{top:0;transform:rotate(-45deg)}
.ss-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ss-hpanel.open{opacity:1;visibility:visible;transform:none}
.ss-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.ss-hitem:hover{background:var(--p)}
.ss-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ss-hic.y{background:#fff3cf;color:#8a6200}
.ss-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.ss-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.ss-menu.open{display:grid}
.ss-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.ss-menu button:hover{background:var(--p);color:var(--g)}
.ss-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.ss-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ss-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ss-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ss-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ss-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ss-hero>*:not(.ss-deco){position:relative;z-index:1}
.ss-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ss-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ss-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.ss-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.ss-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.ss-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.ss-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.ss-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ss-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-stat:first-child strong{color:#ffe08a}
.ss-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.ss-next small{color:#ffffffc9;font-size:11px}
.ss-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.ss-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:sspulse 2s ease-out infinite}
@keyframes sspulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.ss-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.ss-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.ss-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.ss-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.ss-anytime:before{content:"💡";flex:none}
.ss-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.ss-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.ss-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.ss-w-main:hover{transform:translateY(-1px)}
.ss-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.ss-w-sec:hover{background:#e0f0e6}

.ss-recent{margin-top:16px}
.ss-rt{margin:0 4px 9px}
.ss-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.ss-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.ss-strip::-webkit-scrollbar{display:none}
.ss-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.ss-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-it.in .ss-it-a{color:#167449}
.ss-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.ss-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.ss-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.ss-h3+.ss-sub+.ss-q{margin-top:0}
.ss-chips{display:flex;flex-wrap:wrap;gap:8px}
.ss-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.ss-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ss-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.ss-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ss-money{position:relative}
.ss-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.ss-money .ss-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.ss-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ss-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ss-quick button:hover,.ss-quick button.on{background:#ffefba;border-style:solid}
.ss-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.ss-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.ss-sum-row+.ss-sum-row{border-top:1px dashed #e0e9e2}
.ss-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.ss-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.ss-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ss-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.ss-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.ss-go:hover{transform:translateY(-1px)}
.ss-go.ss-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.ss-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ss-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.ss-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.ss-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.ss-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.ss-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.ss-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.ss-plan.paused{border-left-color:#d5ddd8;background:#fff}
.ss-plan.completed{border-left-color:#7fa3de}
.ss-plan+.ss-plan{margin-top:10px}
.ss-plan-top{display:flex;align-items:center;gap:10px}
.ss-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.ss-plan-main{min-width:0;flex:1}
.ss-plan-name{font-size:13px;font-weight:800}
.ss-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.ss-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.ss-due{font-size:10px;font-weight:700;color:var(--g)}
.ss-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.ss-st.paused{background:#fff4d9;color:#9b6800}
.ss-st.completed{background:#eaf0fb;color:#2a55a0}
.ss-st.cancelled{background:#fdecea;color:#b42318}
.ss-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.ss-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.ss-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.ss-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-pst.gold{background:var(--yl);border-color:var(--yb)}
.ss-pst.gold strong{color:#7a5600}
.ss-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.ss-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.ss-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.ss-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.ss-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.ss-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ss-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:sspop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes sspop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ss-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ss-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ss-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.ss-dbody{overflow-y:auto;padding:6px 18px 20px}
.ss-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.ss-h:hover{background:#f8faf8}
.ss-h:last-child{border-bottom:0}
.ss-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.ss-h.in .ss-h-ico{background:#e8f5ed}
.ss-h-main{min-width:0;flex:1}
.ss-h-t{font-size:12.5px;font-weight:700}
.ss-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ss-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.ss-h.in .ss-h-amt{color:#167449}
.ss-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.ss-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.ss-crow:last-child{border-bottom:0}
.ss-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.ss-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.ss-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ss-cbtns{display:flex;gap:10px;margin-top:18px}
.ss-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.ss-cbtns .no{background:#f0f3f0;color:#4f5d54}
.ss-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ss-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ss-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.ss-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.ss-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.ss-csub{margin-top:5px;color:var(--muted);font-size:12px}

.ss-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.ss-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.ss-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.ss-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:ssbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.ss-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.ss-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:sspulse2 1.6s .5s ease-out 2}
.ss-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes sspulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.ss-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:ssdraw .45s .25s ease forwards}
@keyframes ssdraw{to{stroke-dashoffset:0}}
@keyframes ssbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.ss-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.ss-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.ss-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.ss-rbtns{width:100%}
.ss-res .ss-go{margin-top:18px}
.ss-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.ss-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:ssconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes ssconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.ss-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:ssspin .9s linear infinite}
@keyframes ssspin{to{transform:rotate(360deg)}}

.ss-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:ssnet .3s ease}
.ss-net.ok{border-color:#cfe8d8}
.ss-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.ss-net.ok .ss-net-i{background:#e8f5ed}
.ss-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.ss-net b{display:block;color:#b42318;font-size:12.5px}
.ss-net.ok b{color:#126b3f}
.ss-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes ssnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.ss-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.ss-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.ss-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.ss-stat-card.green{background:var(--p);border-color:#d6e8dc}
.ss-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.ss-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.ss-stat-card.gold strong{color:#7a5600}
.ss-stat-card.green strong{color:var(--g)}
.ss-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.ss-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.ss-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.ss-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.ss-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.ss-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.ss-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.ss-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.ss-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.ss-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.ss-chart-bar.current .ss-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.ss-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.ss-chart-bar.current .ss-chart-lbl{color:var(--g);font-weight:800}
.ss-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.ss-chart-bar:hover .ss-chart-tip,.ss-chart-bar.sel .ss-chart-tip{opacity:1}

.ss-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.ss-faq:last-child{border-bottom:0}
.ss-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.ss-faq summary::-webkit-details-marker{display:none}
.ss-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.ss-faq[open] summary:after{content:"−"}
.ss-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.ss-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.ss-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.ss-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.ss-drow span:first-child{color:#8b968f}
.ss-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.ss-drow.total strong{color:var(--g);font-size:14.5px}
.ss-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.ss-support:hover{background:#f8faf8}
.ss-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.ss-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.ss-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.ss-support>svg{color:#cbd5cd}

.ss-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.ss-receipt:before,.ss-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.ss-receipt:before{left:-6px;background-position:right 0}
.ss-receipt:after{right:-6px}
.ss-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.ss-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.ss-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.ss-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.ss-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.ss-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.ss-r-row:last-child{border-bottom:0}
.ss-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.ss-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.ss-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.ss-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.ss-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .ss-modal{padding:16px}
  .ss-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .ss-res{max-width:none}
  .ss-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .ss-card{padding:15px;border-radius:20px}
  .ss-hero{padding:16px 15px 17px;border-radius:20px}
  .ss-wbtns{grid-template-columns:1fr 1fr}
  .ss-w-main{grid-column:1/-1}
  .ss-it{flex-basis:calc((100% - 10px)/2)}
  .ss-fab span{display:none}
  .ss-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .ss-pstats{grid-template-columns:1fr 1fr}
  .ss-pstats .ss-pst:last-child{grid-column:1/-1}
  .ss-big{font-size:27px}
  .ss-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.ss *,.ss-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.ss-conf{display:none}}
`