import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Child Plan — React panel
   Port of child-plan.php. One plan = one child (name, age / class, purpose,
   target). Auto-save moves the chosen amount from the Main wallet on each due
   date (daily / weekly / monthly), stops by itself when the target is reached,
   and has a per-plan ON/OFF switch. "Add money" is always allowed. Withdrawals
   are ALWAYS allowed — a child fund is never locked — and send the plan's full
   balance back to the Main wallet. A plan can be cancelled any time.
   Plans list, add money, withdraw, history → transaction details → receipt
   (share PNG / download PDF), Settings (language + hide balances), FAQ,
   language menu (EN / YO / IG / HA), hide-balance.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. `processDue` stands in for the server cron
   (child-auto-run.php): delete it (and its two calls) when you wire the real
   endpoints into `doCreate / doDeposit / doStatus / doWithdraw` and
   `loadStore`.
   ════════════════════════════════════════════════════════════════════════ */

type Freq = 'daily' | 'weekly' | 'monthly'
type PlanStatus = 'active' | 'paused' | 'cancelled' | 'completed'
type EvType = 'created' | 'paused' | 'resumed' | 'cancelled' | 'deposit' | 'withdrawal' | 'completed' | 'missed'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Plan { id: number; name: string; age: string; purpose: string; amount: number; frequency: Freq; startDate: string; target: number; saved: number; status: PlanStatus; nextRun: string | null }
interface Hist { id: number; planId: number; type: EvType; amount: number; planName: string; at: string }
interface Store { wallet: number; plans: Plan[]; history: Hist[]; planSeq: number; histSeq: number }
interface Tx { id: string; type: EvType; plan: string; amount: number; date: string }
interface ConfirmState { title: string; planName: string; note: string; noLabel: string; yesLabel: string; onOk: () => void }
interface ResultState { ok: boolean; title: string; msg: string; rows: [string, string][] }

const GOAL_NAME = 'Child savings'
const MIN = 100
const MAX_AMOUNT = 10_000_000
const MAX_TARGET = 100_000_000
const FREQS: Freq[] = ['daily', 'weekly', 'monthly']
const PER_MONTH: Record<Freq, number> = { daily: 30, weekly: 4.345, monthly: 1 }
const PURPOSES: [string, string][] = [['school', 'School fees'], ['uniform', 'Uniform & books'], ['medical', 'Medical'], ['birthday', 'Birthday'], ['future', 'Future / general'], ['other', 'Other']]
const PURPOSE_LABEL: Record<string, string> = Object.fromEntries(PURPOSES)
const QUICK = [500, 1000, 2000, 5000, 10000]
const DEMO_WALLET = 100000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_child_plan_v1'

const EV: Record<EvType, { ico: string; key: string; label: string; in: boolean; sign: string }> = {
  created: { ico: '📝', key: 'ev_created', label: 'Plan created', in: false, sign: '' },
  paused: { ico: '⏸️', key: 'ev_paused', label: 'Auto-save OFF', in: false, sign: '' },
  resumed: { ico: '▶️', key: 'ev_resumed', label: 'Auto-save ON', in: false, sign: '' },
  cancelled: { ico: '⚠️', key: 'ev_cancelled', label: 'Cancelled', in: false, sign: '' },
  deposit: { ico: '💰', key: 'ev_deposit', label: 'Deposit', in: true, sign: '+' },
  withdrawal: { ico: '💸', key: 'ev_withdrawal', label: 'Withdrawal', in: false, sign: '' },
  completed: { ico: '🎉', key: 'ev_completed', label: 'Completed', in: true, sign: '+' },
  missed: { ico: '⏰', key: 'ev_missed', label: 'Missed (low balance)', in: false, sign: '' },
}

/* ─────────────────────────── copy.
   English is what the PHP page prints in its markup; yo / ig / ha are the PHP's own
   translations (they cover the main labels — anything not translated shows in English). */
const EN: Record<string, string> = {
  "setLang": "Language",
  "history": "History",
  "settings": "Settings",
  "faq": "FAQ",
  "savingsWallet": "Child savings",
  "totalSaved": "Total saved for your children",
  "mainWallet": "Main wallet",
  "activePlans": "Active plans",
  "autoOn": "Auto-save is ON",
  "autoNext": "next deduction",
  "autoLow": "Your Main wallet is below the next deduction. Top it up so it is not missed.",
  "autoOff": "Auto-save is OFF",
  "autoOffHint": "Create a plan below and it will save for your child automatically.",
  "anytime": "Each plan belongs to one child. Auto-save moves money from your Main wallet on each due date. You can switch auto-save off at any time, and you can still add money by hand. Withdraw any time — a child fund is never locked.",
  "withdraw": "Withdraw",
  "none": "No plan yet. Create your first one above.",
  "saved": "saved",
  "goal": "target",
  "startedOn": "Started",
  "autoDone": "stopped, goal reached",
  "autoPaused": "Auto-save is OFF",
  "goalReached": "Goal reached.",
  "toGo": "to go",
  "readyNoteTitle": "Goal reached.",
  "readyNoteBody": "Withdraw any time to use it for your child, or keep saving for more.",
  "addMoney": "Add money",
  "autoLbl": "Auto-save",
  "cancel": "Cancel",
  "myPlansShort": "My plans",
  "recent": "Recent activity",
  "noRecent": "Nothing yet",
  "nameQ": "Child's name",
  "ageQ": "Age / class (optional)",
  "purposeQ": "Purpose",
  "amountQ": "How much each time?",
  "freqQ": "How often?",
  "startQ": "When should it start?",
  "targetQ": "Target amount (optional but encouraged)",
  "sumAmt": "You will save",
  "sumFreq": "Frequency",
  "sumTarget": "Target",
  "sumTime": "Time to target",
  "create": "Start this plan",
  "note": "Auto-save runs from your Main wallet on each due date. Switch it off any time — your saved money stays. You can always add money by hand, and withdraw any time.",
  "txTitle": "Transaction Details",
  "successful": "Successful",
  "orderAmount": "Amount",
  "paymentAmount": "Total",
  "txType": "Transaction Type",
  "txPlan": "Plan Name",
  "txId": "Transaction ID",
  "txTime": "Date & time",
  "support": "Customer Support",
  "supportSub": "Any questions about this transaction?",
  "viewReceipt": "View Receipt",
  "receiptTitle": "Transaction Receipt",
  "share": "Share",
  "download": "Download",
  "myPlans": "My child plans",
  "wdEmpty": "You have no savings in any child plan yet. Add money to a plan and it will show here.",
  "wdIntro": "Withdraw moves the full balance of a plan to your Main wallet.",
  "m_invalid_amount": "Enter an amount from ₦100 upward.",
  "m_invalid_name": "Give the child a name.",
  "m_invalid_target": "Enter a target amount of ₦1,000 or more. It must be at least your saving amount.",
  "back": "Back",
  "f_daily": "Daily",
  "f_weekly": "Weekly",
  "f_monthly": "Monthly",
  "st_ready": "Goal reached",
  "st_active": "Active",
  "st_paused": "Paused",
  "st_completed": "Completed",
  "st_cancelled": "Cancelled",
  "autoOnShort": "On",
  "autoOffShort": "Off",
  "ev_created": "Plan created",
  "ev_paused": "Auto-save OFF",
  "ev_resumed": "Auto-save ON",
  "ev_cancelled": "Cancelled",
  "ev_deposit": "Deposit",
  "ev_withdrawal": "Withdrawal",
  "ev_completed": "Completed",
  "ev_missed": "Missed (low balance)",
  "m_saved": "Done! Your child plan is set up.",
  "m_deposited": "Deposit successful. Money added to this plan.",
  "m_paused": "Auto-save is now OFF. Your saved money stays.",
  "m_resumed": "Auto-save is now ON. Next deduction starts from the next due date.",
  "m_cancelled": "Plan cancelled.",
  "m_invalid_date": "Choose a start date from today.",
  "m_withdrawn": "Withdrawal successful. Money sent to your Main wallet.",
  "m_insufficient": "Amount is more than your saved balance.",
  "m_invalid_withdraw": "Enter an amount to withdraw.",
  "m_low_balance": "Your Main wallet balance is not enough.",
  "m_wallet_missing": "Main wallet not found. Please contact support.",
  "m_target_missing": "That child plan no longer exists.",
  "m_error": "Something went wrong. Please try again."
}
const RAW: Record<'yo' | 'ig' | 'ha', Record<string, string>> = {
    yo:{back:'Padà',history:'Ìtàn',savingsWallet:'Owó ọmọ',totalSaved:'Àpapọ̀ owó ọmọ tí o ti pamọ́',mainWallet:'Àpò owó àkọ́kọ́',activePlans:'Àwọn ètò tó ń lọ',withdraw:'Gba owó',settings:'Ètò',faq:'Ìbéèrè',myPlans:'Àwọn ètò ọmọ mi',none:'Kò sí ètò ọmọ síbẹ̀.',saved:'tí a pamọ́',goal:'àfojúsùn',startedOn:'Bẹ̀rẹ̀',addMoney:'Fi owó kún un',cancel:'Fagilé',recent:'Ìgbòkègbodò àìpẹ́',noRecent:'Kò sí nǹkan síbẹ̀',nameQ:'Orúkọ ọmọ',ageQ:'Ọjọ́ orí / kíláàsì (àṣàyàn)',purposeQ:'Èrè',amountQ:'Èló ní ìgbà kọ̀ọ̀kan?',freqQ:'Báwo ni ó ṣe máa ṣe déédéé?',startQ:'Ìgbà wo ni yóò bẹ̀rẹ̀?',targetQ:'Iye àfojúsùn (àṣàyàn)',create:'Bẹ̀rẹ̀ ètò yìí',f_daily:'Lójoojúmọ́',f_weekly:'Lọ́sọ̀ọ̀sẹ̀',f_monthly:'Lóṣooṣù',autoLbl:'Auto-save',autoOnShort:'On',autoOffShort:'Off',m_saved:'Ó ti parí! A ti ṣètò ètò ọmọ rẹ.',m_deposited:'Ó ti wọlé. A ti fi owó kún ètò rẹ.',m_withdrawn:'Ó ti jáde. A ti fi owó ránṣẹ́ sí àpò rẹ.',m_low_balance:'Owó inú àpò rẹ kò tó.',m_error:'Nǹkan kan ṣẹlẹ̀. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.'},
    ig:{back:'Laghachi',history:'Akụkọ',savingsWallet:'Ego ụmụaka',totalSaved:'Ngụkọta ego ụmụaka ị chekwara',mainWallet:'Akpa ego isi',activePlans:'Atụmatụ na-aga',withdraw:'Wepụ ego',settings:'Ntọala',faq:'Ajụjụ',myPlans:'Atụmatụ ụmụaka m',none:'Enweghị atụmatụ ụmụaka ugbu a.',saved:'echekwara',goal:'ebumnuche',startedOn:'Malitere',addMoney:'Tinye ego',cancel:'Kagbuo',recent:'Ihe na-adịbeghị anya',noRecent:'Enweghị ihe ugbu a',nameQ:'Aha nwa',ageQ:'Afọ / klaasị (nhọrọ)',purposeQ:'Ebumnuche',amountQ:'Ego ole oge ọ bụla?',freqQ:'Ugboro ole?',startQ:'Oge ole ka ọ ga-amalite?',targetQ:'Ego ebumnuche (nhọrọ)',create:'Malite atụmatụ a',f_daily:'Kwa ụbọchị',f_weekly:'Kwa izu',f_monthly:'Kwa ọnwa',autoLbl:'Auto-save',autoOnShort:'On',autoOffShort:'Off',m_saved:'Emechala! E setịpụla atụmatụ ụmụaka gị.',m_deposited:'Ego abanyela n’atụmatụ gị.',m_withdrawn:'E zigara ego n’akpa gị.',m_low_balance:'Ego dị n’akpa gị adịghị ezuru.',m_error:'Ihe ọ bụla gbagoro. Biko nwaa ọzọ.'},
    ha:{back:'Koma',history:'Tarihi',savingsWallet:'Kuɗin yara',totalSaved:'Jimillar kuɗin yara da ka adana',mainWallet:'Babban walat',activePlans:'Tsare-tsaren da ke gudana',withdraw:'Cire kuɗi',settings:'Saituna',faq:'Tambayoyi',myPlans:'Tsare-tsaren yara na',none:'Babu tsarin yara tukuna.',saved:'an adana',goal:'manufa',startedOn:'An fara',addMoney:'Ƙara kuɗi',cancel:'Soke',recent:'Ayyukan kwanan nan',noRecent:'Babu komai tukuna',nameQ:'Sunan yaro',ageQ:'Shekaru / aji (zaɓi)',purposeQ:'Manufa',amountQ:'Nawa kowane lokaci?',freqQ:'Sau nawa?',startQ:'Yaushe zai fara?',targetQ:'Adadin manufa (zaɓi)',create:'Fara wannan shiri',f_daily:'Kullum',f_weekly:'Mako-mako',f_monthly:'Wata-wata',autoLbl:'Auto-save',autoOnShort:'On',autoOffShort:'Off',m_saved:'An gama! An saita tsarin yara naka.',m_deposited:'An saka kuɗi a tsarinka.',m_withdrawn:'An tura kuɗi zuwa walat ɗinka.',m_low_balance:'Kuɗin da ke walat ɗinka bai isa ba.',m_error:'Wani abu ya faru. Da fatan a sake gwadawa.'}
  }
const DICT: Record<Lang, Record<string, string>> = { en: EN, yo: RAW.yo, ig: RAW.ig, ha: RAW.ha }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

const FAQ: [string, string][] = [
  ['What is the Child Plan?', 'A savings plan for your child. Each plan belongs to one child, and you choose how much and how often to save. It works automatically from your Main wallet.'],
  ['What can I save for?', 'Anything for your child: school fees, uniform and books, medical, birthday, or a general future fund. Just pick a purpose on the form.'],
  ['How does auto-save work?', 'On each due date (daily, weekly or monthly), the amount you chose is deducted from your Main wallet and added to this plan. If your wallet balance is too low, that day is skipped and shows as Missed in History. We never take a partial amount.'],
  ['How do I switch auto-save off?', 'Tap the switch on the plan card. It turns off and no further deductions happen until you turn it back on. Your saved money stays.'],
  ['How do I switch it back on?', 'Tap the switch again. It turns on and saving resumes from the next due date. Missed days are not back-charged.'],
  ['Can I add extra money?', 'Yes. Tap Add money on a plan any time, whether auto-save is ON or OFF.'],
  ['Can I withdraw any time?', 'Yes. A child fund is never locked. Tap Withdraw, choose the plan, and the full balance moves back to your Main wallet.'],
  ['What happens when I reach the target?', 'The card shows a Goal reached badge, auto-save stops by itself, and you can withdraw what you need. You can also keep saving beyond the target if you wish.'],
]

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const isReady = (p: Plan) => p.target > 0 && p.saved + 0.001 >= p.target
const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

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
  if (d.history.length > 300) d.history.length = 300
  return d.histSeq
}

/** monthly step clamped to month length (31st → 28th/30th) */
function nextStep(d: Date, f: Freq): Date {
  if (f === 'daily') return addDays(d, 1)
  if (f === 'weekly') return addDays(d, 7)
  const first = new Date(d.getFullYear(), d.getMonth() + 1, 1)
  const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), dim))
}
/** first due date strictly after today — missed days are never back-charged */
function advance(from: string, f: Freq, todayStr: string): string {
  let d = parseYmd(from)
  do { d = nextStep(d, f) } while (ymd(d) <= todayStr)
  return ymd(d)
}

/** stands in for the server cron. The last deposit is capped to what the target still needs. Mutates the draft. */
function processDue(d: Store, now: Date): boolean {
  const ts = ymd(now)
  let changed = false
  for (const p of d.plans) {
    if (p.status !== 'active' || !p.nextRun || p.nextRun > ts) continue
    if (p.target > 0 && p.saved >= p.target) continue
    let amount = p.amount
    if (p.target > 0) {
      const remaining = round2(p.target - p.saved)
      if (remaining <= 0) continue
      amount = Math.min(amount, remaining)
    }
    const next = advance(p.nextRun, p.frequency, ts)
    if (d.wallet + 0.001 >= amount) {
      d.wallet = round2(d.wallet - amount)
      p.saved = round2(p.saved + amount)
      addHist(d, p.id, 'deposit', amount, p.name, now)
    } else addHist(d, p.id, 'missed', amount, p.name, now)
    p.nextRun = next
    changed = true
  }
  return changed
}

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 16, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}

function Modal({ open, onClose, title, className = '', children }: { open: boolean; onClose?: () => void; title?: string; className?: string; children: ReactNode }) {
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
    <div className="ch-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ch-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="ch-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ch-x" onClick={onClose} aria-label="Close">×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

/* ═══════════════════════════ component */
export default function ChildPlanPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { toast, openPanel } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'plans' | 'deposit' | 'withdraw' | 'history' | 'settings' | 'faq' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const today = sod(new Date())
  const maxStart = useMemo(() => addDays(sod(new Date()), 60), [])

  /* create form */
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [purpose, setPurpose] = useState('school')
  const [amount, setAmount] = useState('')
  const [freq, setFreq] = useState<Freq>('weekly')
  const [start, setStart] = useState(ymd(today))
  const [target, setTarget] = useState('')
  const [err, setErr] = useState('')
  /* add money */
  const [dPlan, setDPlan] = useState<number | null>(null)
  const [dAmt, setDAmt] = useState('')
  const [dErr, setDErr] = useState('')
  /* withdraw: undefined = list every plan with savings, number = just that plan */
  const [wOnly, setWOnly] = useState<number | null>(null)

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string, fb = '') => (lang !== 'en' && DICT[lang][k]) || EN[k] || fb
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence + engine (stands in for the server cron while there is no backend) */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const d = clone(storeRef.current)
    if (processDue(d, new Date())) setStore(d)
  }, [])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('ch-fonts')) return
    const l = document.createElement('link')
    l.id = 'ch-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(l)
  }, [])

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
    if (!el || el.children.length <= 3 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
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
  const plans = useMemo(() => store.plans.filter(p => p.status !== 'cancelled').sort((a, b) => b.id - a.id).slice(0, 30), [store.plans])
  const totalSaved = round2(store.plans.reduce((s, p) => s + p.saved, 0))
  const activeCount = store.plans.filter(p => p.status === 'active').length
  const withdrawable = store.plans.filter(p => p.saved > 0).sort((a, b) => b.id - a.id)
  const wList = wOnly == null ? withdrawable : withdrawable.filter(p => p.id === wOnly)
  const dSel = store.plans.find(p => p.id === dPlan) ?? null

  const auto = useMemo(() => {
    let next: string | null = null, amt = 0
    for (const p of store.plans) {
      if (p.status === 'active' && p.nextRun && (p.target === 0 || p.saved < p.target) && (next === null || p.nextRun < next)) { next = p.nextRun; amt = p.amount }
    }
    return { next, amt }
  }, [store.plans])

  /* ───────── api layer (swap these for real endpoints) */
  const finish = (r: { ok: boolean; msg: string; rows?: [string, string][] }) =>
    setResult({ ok: r.ok, title: r.ok ? 'Success' : 'Oops', msg: r.msg, rows: r.ok ? r.rows ?? [] : [] })
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, msg: t('m_' + code) })

  const doCreate = (n: string, ag: string, pu: string, a: number, f: Freq, s: Date, tg: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      d.planSeq += 1
      d.plans.unshift({ id: d.planSeq, name: n, age: ag, purpose: pu, amount: a, frequency: f, startDate: ymd(s), target: Math.round(tg), saved: 0, status: 'active', nextRun: ymd(s) })
      addHist(d, d.planSeq, 'created', 0, n, now)
      processDue(d, now) // the server cron does this once a day; run it now so a plan starting today shows up straight away
      setStore(d)
      setName(''); setAge(''); setAmount(''); setTarget('')
      const rows: [string, string][] = [['Child', n]]
      if (ag) rows.push(['Age / class', ag])
      rows.push(['Purpose', PURPOSE_LABEL[pu] ?? pu], ['Amount', fmt(a)], ['Frequency', t('f_' + f, ucfirst(f))], ['First auto-save', niceDate(s, LONG)], ['Target', fmt(tg)])
      finish({ ok: true, msg: t('m_saved'), rows })
    } catch { fail('error') }
  }

  const doDeposit = (id: number, a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const p = d.plans.find(x => x.id === id && (x.status === 'active' || x.status === 'paused'))
      if (!p) return fail('target_missing')
      if (d.wallet + 0.001 < a) return fail('low_balance')
      d.wallet = round2(d.wallet - a)
      p.saved = round2(p.saved + a)
      addHist(d, p.id, 'deposit', a, p.name, now)
      setStore(d)
      setDAmt('')
      finish({ ok: true, msg: t('m_deposited'), rows: [['Amount', fmt(a)]] })
    } catch { fail('error') }
  }

  const doStatus = (id: number, act: 'pause' | 'resume' | 'cancel') => {
    const d = clone(storeRef.current), p = d.plans.find(x => x.id === id)
    const allowed = act === 'pause' ? ['active'] : act === 'resume' ? ['paused'] : ['active', 'paused']
    if (!p || !allowed.includes(p.status)) return fail('error')
    p.status = act === 'pause' ? 'paused' : act === 'resume' ? 'active' : 'cancelled'
    if (act === 'resume') { const td = ymd(new Date()); if (!p.nextRun || p.nextRun < td) p.nextRun = td } // resume from today at the earliest — no catch-up
    addHist(d, p.id, act === 'pause' ? 'paused' : act === 'resume' ? 'resumed' : 'cancelled', p.amount, p.name)
    setStore(d)
    finish({ ok: true, msg: t(act === 'pause' ? 'm_paused' : act === 'resume' ? 'm_resumed' : 'm_cancelled') })
  }

  const doWithdraw = (id: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const p = d.plans.find(x => x.id === id)
      if (!p) return fail('target_missing')
      const amt = round2(p.saved)
      if (amt < 0.01) return fail('insufficient')
      p.saved = 0
      if (p.status === 'active' || p.status === 'paused') { p.status = 'completed'; p.nextRun = null }
      d.wallet = round2(d.wallet + amt)
      addHist(d, p.id, 'withdrawal', amt, p.name, now)
      setStore(d)
      finish({ ok: true, msg: t('m_withdrawn'), rows: [['Amount', fmt(amt)]] })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const perMonthTxt = () => {
    const a = parseFloat(amount) || 0, g = parseFloat(target) || 0
    if (!(a > 0 && g > 0)) return '—'
    const mo = g / (a * PER_MONTH[freq])
    return mo < 1 ? 'Under a month' : mo < 24 ? `About ${Math.ceil(mo)} month${Math.ceil(mo) > 1 ? 's' : ''}` : `About ${(mo / 12).toFixed(1)} years`
  }

  const onCreate = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim().slice(0, 80)
    if (!n) return setErr(t('m_invalid_name'))
    const a = round2(parseFloat(amount) || 0)
    if (a < MIN || a > MAX_AMOUNT) return setErr(t('m_invalid_amount'))
    const s = parseYmd(start)
    if (isNaN(+s) || s < today || s > maxStart) return setErr(t('m_invalid_date', 'Choose a start date from today.'))
    const g = round2(parseFloat(target) || 0)
    if (g < a || g < 1000 || g > MAX_TARGET) return setErr(t('m_invalid_target'))
    setErr('')
    const pu = PURPOSE_LABEL[purpose] ? purpose : 'other', f = freq, ag = age.trim().slice(0, 20)
    runBusy(() => doCreate(n, ag, pu, a, f, s, g))
  }

  const openDeposit = (p: Plan) => { setDPlan(p.id); setDAmt(''); setDErr(''); setModal('deposit') }
  const onDeposit = (e: FormEvent) => {
    e.preventDefault()
    if (!dSel) return
    const a = round2(parseFloat(dAmt) || 0)
    if (!(a >= MIN)) return setDErr(t('m_invalid_amount'))
    setDErr('')
    setModal(null)
    runBusy(() => doDeposit(dSel.id, a))
  }

  const openWithdraw = (only: number | null = null) => { setWOnly(only); setModal('withdraw') }
  const onWithdraw = (p: Plan) => { setModal(null); runBusy(() => doWithdraw(p.id)) }

  const onToggle = (p: Plan) => { setModal(null); runBusy(() => doStatus(p.id, p.status === 'active' ? 'pause' : 'resume')) }
  const onCancel = (p: Plan) => {
    setModal(null)
    setConfirm({
      title: `${t('cancel', 'Cancel')}?`, planName: p.name,
      note: 'Cancelling stops this plan and its automatic saving. Any money already saved can still be withdrawn.',
      noLabel: 'Keep plan', yesLabel: `${t('cancel', 'Cancel')} plan`, onOk: () => runBusy(() => doStatus(p.id, 'cancel')),
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-${h.type.slice(0, 3).toUpperCase()}-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, type: h.type, plan: h.planName, amount: h.amount, date: stamp(h.at) })
    setModal('tx')
  }

  const chooseLang = (l: Lang) => { setLang(l); write('tas_lang', l); setLangOpen(false); setMenu(false) }
  const setHidden = (v: boolean) => { setHide(v); write('fp_hide', v ? '1' : '0') }

  /* ───────── receipt export */
  const receiptName = (ext: string) => `TAKE_A_STEP_Receipt_${(tx?.id ?? 'transaction').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`
  const receiptCanvas = async () => {
    if (!receiptRef.current) throw new Error('Receipt not found')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, {
      scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
      onclone: doc => { const el = doc.querySelector('.ch-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
    })
  }
  const saveBlob = (blob: Blob, n: string) => {
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = n; document.body.appendChild(a); a.click(); a.remove()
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
      else { saveBlob(blob, receiptName('png')); toast('Receipt image saved. Attach it in WhatsApp or your preferred app to share.') }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast('Unable to prepare the receipt for sharing. Please try again.', true)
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
    } catch { toast('Could not create the PDF receipt. Please try again.', true) } finally { setExporting(null) }
  }

  const a = parseFloat(amount) || 0
  const g = parseFloat(target) || 0

  /* ═════════ render */
  return (
    <div className="ch">
      <style>{CSS}</style>

      {/* hero */}
      <section className="ch-hero">
        <div className="ch-deco" />
        <div className="ch-top"><span className="ch-tag">{t('savingsWallet')}</span></div>
        <div className="ch-lbl">
          <span>{t('totalSaved')}</span>
          <button type="button" className="ch-eye" onClick={() => setHidden(!hide)} aria-label={hide ? 'Show balance' : 'Hide balance'}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="ch-big">{mask(totalSaved)}</div>
        <div className="ch-stats">
          <div className="ch-stat"><small>{t('mainWallet')}</small><strong>{mask(store.wallet)}</strong></div>
          <div className="ch-stat"><small>{t('activePlans')}</small><strong>{activeCount}</strong></div>
        </div>
        <div className="ch-auto">
          {auto.next
            ? <>⚡ <b>{t('autoOn')}</b> · <span>{t('autoNext')}</span> <b>{niceDate(parseYmd(auto.next), { weekday: 'short', day: 'numeric', month: 'short' })}</b> (<b>{mask(auto.amt)}</b>)
                {store.wallet + 0.001 < auto.amt && <><br />⚠️ <span>{t('autoLow')}</span></>}</>
            : <>⚡ <b>{t('autoOff')}</b> · <span>{t('autoOffHint')}</span></>}
        </div>
      </section>

      {/* actions */}
      <section className="ch-card">
        <p className="ch-anytime">{t('anytime')}</p>
        <div className="ch-wbtns">
          <button type="button" className="ch-w-main" onClick={() => openWithdraw()}><Ic size={15} sw={2.2}><path d="M12 5v12M6 11l6 6 6-6M5 20h14" /></Ic><span>{t('withdraw')}</span></button>
        </div>
      </section>

      {/* recent activity */}
      <section className="ch-recent" aria-label={t('recent')}>
        <div className="ch-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="ch-none">{t('noRecent')}</div> : (
          <div className="ch-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              return (
                <button type="button" key={h.id} className={`ch-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="ch-it-t"><span>{m.ico}</span><span>{t(m.key, m.label)}</span></div>
                  <div className="ch-it-a">{h.amount > 0 ? mask(h.amount) : '—'}</div>
                  <div className="ch-it-d">{niceDate(new Date(h.at), SHORT)}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* create form */}
      <section className="ch-card">
        <form onSubmit={onCreate} autoComplete="off">
          <div className="ch-row2">
            <div>
              <div className="ch-q">{t('nameQ')}</div>
              <input className="ch-field" type="text" maxLength={80} required placeholder="e.g. Ada" value={name} onChange={e => { setName(e.target.value); setErr('') }} />
            </div>
            <div>
              <div className="ch-q">{t('ageQ')}</div>
              <input className="ch-field" type="text" maxLength={20} placeholder="e.g. 7 · Primary 2" value={age} onChange={e => setAge(e.target.value)} />
            </div>
          </div>
          <div className="ch-q">{t('purposeQ')}</div>
          <select className="ch-field" value={purpose} onChange={e => setPurpose(e.target.value)}>
            {PURPOSES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <div className="ch-q">{t('amountQ')}</div>
          <div className="ch-money"><b>₦</b><input className="ch-field" type="number" inputMode="numeric" min={MIN} max={MAX_AMOUNT} step={50} required placeholder="1000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="ch-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>
          <div className="ch-q">{t('freqQ')}</div>
          <div className="ch-chips" role="radiogroup">
            {FREQS.map(f => <button type="button" role="radio" aria-checked={freq === f} key={f} className={`ch-chip${freq === f ? ' on' : ''}`} onClick={() => setFreq(f)}>{t('f_' + f, ucfirst(f))}</button>)}
          </div>
          <div className="ch-q">{t('startQ')}</div>
          <input className="ch-field" type="date" required value={start} min={ymd(today)} max={ymd(maxStart)} onChange={e => { setStart(e.target.value); setErr('') }} />
          <div className="ch-q">{t('targetQ')}</div>
          <div className="ch-money"><b>₦</b><input className="ch-field" type="number" inputMode="numeric" min={1000} max={MAX_TARGET} step={1} required placeholder="e.g. 500000" value={target} onChange={e => { setTarget(e.target.value); setErr('') }} /></div>

          <div className="ch-sum" aria-live="polite">
            <div className="ch-sum-row"><span>{t('sumAmt')}</span><strong>{a > 0 ? fmt(a) : '—'}</strong></div>
            <div className="ch-sum-row"><span>{t('sumFreq')}</span><strong>{t('f_' + freq, ucfirst(freq))}</strong></div>
            <div className="ch-sum-row"><span>{t('sumTarget')}</span><strong>{g > 0 ? fmt(g) : 'None'}</strong></div>
            <div className="ch-sum-row big"><span>{t('sumTime')}</span><strong>{perMonthTxt()}</strong></div>
          </div>
          {err && <div className="ch-err" role="alert">{err}</div>}
          <button className="ch-go" type="submit" disabled={busy}>{t('create')}</button>
          <p className="ch-note">{t('note')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ch-m">
          <div className="ch-dd ch-dd-pin" ref={menuRef}>
            <button type="button" className={`ch-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label="Menu" onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`ch-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="ch-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="ch-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang', 'Language')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`ch-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="ch-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="ch-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
              <button type="button" className="ch-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('settings') }}>
                <span className="ch-hic"><Ic><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Ic></span><span>{t('settings')}</span>
              </button>
              <button type="button" className="ch-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('faq') }}>
                <span className="ch-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></Ic></span><span>{t('faq')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="ch-fab" onClick={() => setModal('plans')} aria-haspopup="dialog" aria-label={t('myPlans', 'My child plans')}>
            <i><Ic size={16} sw={2.1}><path d="M3 7h18M3 12h18M3 17h18" /></Ic></i><span>{t('myPlansShort')}</span>
            {activeCount > 0 && <em>{activeCount}</em>}
          </button>

          {/* my child plans */}
          <Modal open={modal === 'plans'} onClose={() => setModal(null)} title={t('myPlans', 'My child plans')}>
            <div className="ch-dbody" style={{ paddingTop: 14 }}>
              {plans.length === 0 ? <div className="ch-empty">{t('none')}</div> : plans.map(p => {
                const st = p.status
                const ready = isReady(p)
                const pct = p.target > 0 ? Math.min(100, Math.round((p.saved / p.target) * 100)) : 0
                const badge = ready && st === 'active' ? 'ready' : st
                const badgeTxt = ready && st === 'active' ? 'Goal reached' : ucfirst(st)
                const left = Math.max(0, p.target - p.saved)
                const ms = pct >= 100 ? '100%' : pct >= 75 ? '75%' : pct >= 50 ? '50%' : pct >= 25 ? '25%' : ''
                return (
                  <article key={p.id} className={`ch-plan${ready && st === 'active' ? ' ready' : ''}`}>
                    {ms && <span className="ch-milestone">{pct >= 100 ? '🎉' : '🎈'} {ms}</span>}
                    <div className="ch-plan-top">
                      <span className="ch-emo">🧒</span>
                      <div className="ch-plan-main">
                        <div className="ch-plan-name">{p.name}</div>
                        <div className="ch-plan-sub"><b>{fmt(p.amount)}</b> · <span>{t('f_' + p.frequency, ucfirst(p.frequency))}</span>{p.age ? ` · ${p.age}` : ''}</div>
                      </div>
                      <span className={`ch-st ${badge}`}>{t('st_' + badge, badgeTxt)}</span>
                    </div>
                    <div className="ch-meta">
                      <span className="ch-pill">{PURPOSE_LABEL[p.purpose] ?? ucfirst(p.purpose)}</span>
                      {mask(p.saved)} <span>{t('saved')}</span>{p.target > 0 && <> · <span>{t('goal')}</span> <b>{fmt(p.target)}</b></>} · <span>{t('startedOn')}</span> <b>{niceDate(parseYmd(p.startDate), SHORT)}</b>
                    </div>
                    {st === 'active' && (
                      <div className="ch-autoline">⚡ <b>{t('autoOn')}</b> · {fmt(p.amount)} <span>{t('f_' + p.frequency, ucfirst(p.frequency))}</span>
                        {p.nextRun && !ready && <> · <span>{t('autoNext')}</span> <b>{niceDate(parseYmd(p.nextRun), SHORT)}</b></>}
                        {ready && <> · <span>{t('autoDone')}</span></>}</div>
                    )}
                    {st === 'paused' && <div className="ch-autoline off">⏸️ <b>{t('autoPaused')}</b></div>}
                    {p.target > 0 && (
                      <div className="ch-lock">
                        <div className="ch-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
                        <div className="ch-lock-t">{ready
                          ? <><b>{t('goalReached')}</b> {mask(p.saved)} <span>{t('saved')}</span>.</>
                          : <><b>{fmt(left)}</b> <span>{t('toGo')}</span></>}</div>
                      </div>
                    )}
                    {ready && st === 'active' && <div className="ch-ready-note"><b>🎉 <span>{t('readyNoteTitle')}</span></b> <span>{t('readyNoteBody')}</span></div>}
                    {(st === 'active' || st === 'paused') && (
                      <div className="ch-acts">
                        <button type="button" className="add" onClick={() => openDeposit(p)}><span>{t('addMoney')}</span></button>
                        {p.saved > 0 && <button type="button" className="gold" onClick={() => openWithdraw(p.id)}><span>{t('withdraw')}</span></button>}
                        <button type="button" className={`ch-toggle${st === 'active' ? ' on' : ''}`} role="switch" aria-checked={st === 'active'} aria-label={st === 'active' ? 'Auto-save is On, tap to turn Off' : 'Auto-save is Off, tap to turn On'} onClick={() => onToggle(p)}>
                          <span className="ch-toggle-track"><span className="ch-toggle-knob" /></span>
                          <span className="ch-toggle-lbl"><span>{t('autoLbl')}</span>: <b>{t(st === 'active' ? 'autoOnShort' : 'autoOffShort', st === 'active' ? 'On' : 'Off')}</b></span>
                        </button>
                        <button type="button" className="warn" onClick={() => onCancel(p)}>{t('cancel')}</button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </Modal>

          {/* add money */}
          <Modal open={modal === 'deposit' && !!dSel} onClose={() => setModal('plans')} title={t('addMoney')}>
            <div className="ch-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={onDeposit} autoComplete="off" noValidate>
                <div className="ch-q" style={{ marginTop: 0 }}>{dSel?.name} · Main wallet: <b>{mask(store.wallet)}</b></div>
                <div className="ch-money"><b>₦</b><input className="ch-field" type="number" inputMode="numeric" min={MIN} max={MAX_AMOUNT} step={50} required placeholder="1000" value={dAmt} onChange={e => { setDAmt(e.target.value); setDErr('') }} /></div>
                <div className="ch-quick">{QUICK.map(q => <button type="button" key={q} onClick={() => { setDAmt(String(q)); setDErr('') }}>₦{q.toLocaleString()}</button>)}</div>
                {dErr && <div className="ch-err" role="alert">{dErr}</div>}
                <button className="ch-go" type="submit">{t('addMoney')}</button>
              </form>
            </div>
          </Modal>

          {/* withdraw */}
          <Modal open={modal === 'withdraw'} onClose={() => setModal(null)} title={t('withdraw')}>
            <div className="ch-dbody" style={{ paddingTop: 14 }}>
              {wList.length === 0
                ? <p className="ch-cnote">{t('wdEmpty', 'You have no savings in any child plan yet. Add money to a plan and it will show here.')}</p>
                : <>
                    <p className="ch-note" style={{ margin: '6px 0 4px' }}>{t('wdIntro', 'Withdraw moves the full balance of a plan to your Main wallet.')}</p>
                    {wList.map(p => (
                      <div key={p.id} className="ch-h" style={{ gap: 12 }}>
                        <div className="ch-h-main"><div className="ch-h-t">{p.name}</div><div className="ch-h-s">{mask(p.saved)}</div></div>
                        <button type="button" className="ch-go" style={{ width: 'auto', minHeight: 40, margin: 0, padding: '0 16px' }} onClick={() => onWithdraw(p)}>{t('withdraw')}</button>
                      </div>
                    ))}
                  </>}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('history')}>
            <div className="ch-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="ch-empty">{t('noRecent')}</div> : store.history.slice(0, 50).map(h => {
                const m = EV[h.type]
                return (
                  <button type="button" key={h.id} className={`ch-h${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                    <span className="ch-h-ico">{m.ico}</span>
                    <div className="ch-h-main">
                      <div className="ch-h-t"><span>{t(m.key, m.label)}</span> · {h.planName}</div>
                      <div className="ch-h-s">{new Date(h.at).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                    </div>
                    <div className="ch-h-amt">{h.amount > 0 ? `${m.sign}${mask(h.amount)}` : '—'}</div>
                    <svg className="ch-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* settings */}
          <Modal open={modal === 'settings'} onClose={() => setModal(null)} title={t('settings', 'Settings')}>
            <div className="ch-dbody" style={{ paddingTop: 16 }}>
              <div className="ch-q" style={{ marginTop: 0 }}>Language</div>
              <div className="ch-lchips">
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={`ch-lchip${l === lang ? ' on' : ''}`} onClick={() => { setLang(l); write('tas_lang', l) }}>{LANG_NAMES[l]}</button>)}
              </div>
              <div className="ch-set-row">
                <div><div className="ch-set-t">Hide balances</div><div className="ch-set-s">Mask amounts at the top of this page</div></div>
                <button type="button" className="ch-switch" role="switch" aria-checked={hide} aria-label="Hide balances" onClick={() => setHidden(!hide)} />
              </div>
            </div>
          </Modal>

          {/* faq */}
          <Modal open={modal === 'faq'} onClose={() => setModal(null)} title={t('faq', 'FAQ')}>
            <div className="ch-dbody">
              {FAQ.map(([q, ans]) => <details className="ch-faq" key={q}><summary>{q}</summary><p>{ans}</p></details>)}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')}>
            {tx && (
              <div className="ch-dbody" style={{ padding: 16 }}>
                <div className="ch-dcard">
                  <div className="ch-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="ch-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ch-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="ch-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="ch-drow"><span>{t('txType')}</span><strong>{t(EV[tx.type].key, EV[tx.type].label)}</strong></div>
                  <div className="ch-drow"><span>{t('txPlan')}</span><strong>{tx.plan || GOAL_NAME}</strong></div>
                  <div className="ch-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ch-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="ch-support" onClick={() => (onSupport ? onSupport() : openPanel('support'))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="ch-go ch-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')}>
            {tx && (
              <div className="ch-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="ch-receipt" ref={receiptRef}>
                  <div className="ch-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="ch-r-logo">TAKE A STEP</div>
                  </div>
                  <div className="ch-r-big">{fmt(tx.amount)}</div>
                  <div className="ch-r-sub">{tx.date}</div>
                  <div className="ch-r-row"><span>{t('txType')}</span><strong>{t(EV[tx.type].key, EV[tx.type].label)}</strong></div>
                  <div className="ch-r-row"><span>{t('txPlan')}</span><strong>{tx.plan || GOAL_NAME}</strong></div>
                  <div className="ch-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ch-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ch-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="ch-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* cancel confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''}>
            {confirm && (
              <div className="ch-dbody">
                <div className="ch-crow"><span>Plan</span><strong>{confirm.planName}</strong></div>
                <p className="ch-cnote">{confirm.note}</p>
                <div className="ch-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{confirm.noLabel}</button>
                  <button type="button" className="yes danger" onClick={() => { const ok = confirm.onOk; setConfirm(null); ok() }}>{confirm.yesLabel}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="ch-res">
            <div className="ch-spin" /><h3>Processing…</h3><p>Please wait a moment. Do not close this page.</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="ch-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className={`ch-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ch-tick" d="M5 12.5l4.5 4.5L19 7" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.rows.length > 0 && <div className="ch-rrows">{result.rows.map(([k, v]) => <div className="ch-crow" key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>}
                <button type="button" className="ch-go" autoFocus onClick={() => setResult(null)}>OK</button>
              </>
            )}
          </Modal>
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with ch- */
const CSS = `
.ch,.ch-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ch{max-width:760px;margin:0 auto;padding-bottom:100px}
.ch *,.ch-m *{box-sizing:border-box}
.ch h3,.ch h4,.ch-m h3{margin:0}
.ch button,.ch-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ch button:focus-visible,.ch-m button:focus-visible,.ch-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.ch-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.ch-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.ch-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.ch-dd{position:relative}
.ch-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ch-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ch-burger i,.ch-burger i:before,.ch-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ch-burger i{position:relative}
.ch-burger i:before,.ch-burger i:after{content:"";position:absolute;left:0}
.ch-burger i:before{top:-6px}.ch-burger i:after{top:6px}
.ch-burger.on{background:var(--yl);border-color:var(--yb)}
.ch-burger.on i{background:transparent}
.ch-burger.on i:before{top:0;transform:rotate(45deg)}
.ch-burger.on i:after{top:0;transform:rotate(-45deg)}
.ch-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ch-hpanel.open{opacity:1;visibility:visible;transform:none}
.ch-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.ch-hitem:hover{background:var(--p)}
.ch-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ch-hic.y{background:#fff3cf;color:#8a6200}
.ch-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.ch-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.ch-menu.open{display:grid}
.ch-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.ch-menu button:hover{background:var(--p);color:var(--g)}
.ch-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.ch-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ch-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ch-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ch-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ch-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ch-hero>*:not(.ch-deco){position:relative;z-index:1}
.ch-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ch-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ch-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.ch-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.ch-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.ch-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.ch-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.ch-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ch-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-stat:first-child strong{color:#ffe08a}
.ch-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.ch-next small{color:#ffffffc9;font-size:11px}
.ch-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.ch-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:chpulse 2s ease-out infinite}
@keyframes chpulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.ch-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.ch-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.ch-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.ch-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.ch-anytime:before{content:"💡";flex:none}
.ch-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.ch-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.ch-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.ch-w-main:hover{transform:translateY(-1px)}
.ch-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.ch-w-sec:hover{background:#e0f0e6}

.ch-recent{margin-top:16px}
.ch-rt{margin:0 4px 9px}
.ch-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.ch-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.ch-strip::-webkit-scrollbar{display:none}
.ch-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.ch-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-it.in .ch-it-a{color:#167449}
.ch-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.ch-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.ch-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.ch-h3+.ch-sub+.ch-q{margin-top:0}
.ch-chips{display:flex;flex-wrap:wrap;gap:8px}
.ch-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.ch-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ch-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.ch-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ch-money{position:relative}
.ch-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.ch-money .ch-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.ch-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ch-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ch-quick button:hover,.ch-quick button.on{background:#ffefba;border-style:solid}
.ch-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.ch-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.ch-sum-row+.ch-sum-row{border-top:1px dashed #e0e9e2}
.ch-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.ch-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.ch-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ch-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.ch-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.ch-go:hover{transform:translateY(-1px)}
.ch-go.ch-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.ch-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ch-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.ch-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.ch-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.ch-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.ch-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.ch-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.ch-plan.paused{border-left-color:#d5ddd8;background:#fff}
.ch-plan.completed{border-left-color:#7fa3de}
.ch-plan+.ch-plan{margin-top:10px}
.ch-plan-top{display:flex;align-items:center;gap:10px}
.ch-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.ch-plan-main{min-width:0;flex:1}
.ch-plan-name{font-size:13px;font-weight:800}
.ch-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.ch-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.ch-due{font-size:10px;font-weight:700;color:var(--g)}
.ch-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.ch-st.paused{background:#fff4d9;color:#9b6800}
.ch-st.completed{background:#eaf0fb;color:#2a55a0}
.ch-st.cancelled{background:#fdecea;color:#b42318}
.ch-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.ch-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.ch-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.ch-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-pst.gold{background:var(--yl);border-color:var(--yb)}
.ch-pst.gold strong{color:#7a5600}
.ch-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.ch-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.ch-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.ch-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.ch-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.ch-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ch-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:chpop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes chpop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ch-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ch-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ch-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.ch-dbody{overflow-y:auto;padding:6px 18px 20px}
.ch-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.ch-h:hover{background:#f8faf8}
.ch-h:last-child{border-bottom:0}
.ch-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.ch-h.in .ch-h-ico{background:#e8f5ed}
.ch-h-main{min-width:0;flex:1}
.ch-h-t{font-size:12.5px;font-weight:700}
.ch-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ch-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.ch-h.in .ch-h-amt{color:#167449}
.ch-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.ch-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.ch-crow:last-child{border-bottom:0}
.ch-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.ch-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.ch-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ch-cbtns{display:flex;gap:10px;margin-top:18px}
.ch-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.ch-cbtns .no{background:#f0f3f0;color:#4f5d54}
.ch-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ch-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ch-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.ch-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.ch-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.ch-csub{margin-top:5px;color:var(--muted);font-size:12px}

.ch-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.ch-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.ch-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.ch-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:chbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.ch-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.ch-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:chpulse2 1.6s .5s ease-out 2}
.ch-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes chpulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.ch-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:chdraw .45s .25s ease forwards}
@keyframes chdraw{to{stroke-dashoffset:0}}
@keyframes chbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.ch-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.ch-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.ch-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.ch-rbtns{width:100%}
.ch-res .ch-go{margin-top:18px}
.ch-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.ch-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:chconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes chconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.ch-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:chspin .9s linear infinite}
@keyframes chspin{to{transform:rotate(360deg)}}

.ch-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:chnet .3s ease}
.ch-net.ok{border-color:#cfe8d8}
.ch-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.ch-net.ok .ch-net-i{background:#e8f5ed}
.ch-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.ch-net b{display:block;color:#b42318;font-size:12.5px}
.ch-net.ok b{color:#126b3f}
.ch-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes chnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.ch-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.ch-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.ch-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.ch-stat-card.green{background:var(--p);border-color:#d6e8dc}
.ch-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.ch-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.ch-stat-card.gold strong{color:#7a5600}
.ch-stat-card.green strong{color:var(--g)}
.ch-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.ch-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.ch-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.ch-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.ch-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.ch-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.ch-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.ch-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.ch-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.ch-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.ch-chart-bar.current .ch-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.ch-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.ch-chart-bar.current .ch-chart-lbl{color:var(--g);font-weight:800}
.ch-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.ch-chart-bar:hover .ch-chart-tip,.ch-chart-bar.sel .ch-chart-tip{opacity:1}

.ch-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.ch-faq:last-child{border-bottom:0}
.ch-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.ch-faq summary::-webkit-details-marker{display:none}
.ch-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.ch-faq[open] summary:after{content:"−"}
.ch-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.ch-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.ch-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.ch-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.ch-drow span:first-child{color:#8b968f}
.ch-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.ch-drow.total strong{color:var(--g);font-size:14.5px}
.ch-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.ch-support:hover{background:#f8faf8}
.ch-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.ch-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.ch-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.ch-support>svg{color:#cbd5cd}

.ch-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.ch-receipt:before,.ch-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.ch-receipt:before{left:-6px;background-position:right 0}
.ch-receipt:after{right:-6px}
.ch-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.ch-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.ch-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.ch-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.ch-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.ch-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.ch-r-row:last-child{border-bottom:0}
.ch-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.ch-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.ch-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.ch-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.ch-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .ch-modal{padding:16px}
  .ch-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .ch-res{max-width:none}
  .ch-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .ch-card{padding:15px;border-radius:20px}
  .ch-hero{padding:16px 15px 17px;border-radius:20px}
  .ch-wbtns{grid-template-columns:1fr 1fr}
  .ch-w-main{grid-column:1/-1}
  .ch-it{flex-basis:calc((100% - 10px)/2)}
  .ch-fab span{display:none}
  .ch-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .ch-pstats{grid-template-columns:1fr 1fr}
  .ch-pstats .ch-pst:last-child{grid-column:1/-1}
  .ch-big{font-size:27px}
  .ch-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.ch *,.ch-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.ch-conf{display:none}}

/* ---- Child Plan specifics (from child-plan.php) ---- */
.ch-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ch-auto{margin-top:12px;padding:10px 12px;border-radius:12px;background:#f4c5421f;border:1px solid #f4c54259;color:#fff;font-size:11px;line-height:1.55}
.ch-meta{margin-top:12px;font-size:10.5px;color:#66756b;line-height:1.6}
.ch-pill{display:inline-block;padding:2px 8px;border-radius:99px;background:#eef6f0;color:var(--g);font-size:9.5px;font-weight:700;margin-right:6px}
.ch-lock{margin-top:10px;padding:10px 12px;border-radius:10px;background:#f6f9f6;border:1px solid #e3ece6}
.ch-lock-t{margin-top:8px;color:#4f5d54;font-size:11px;line-height:1.5}
.ch-ready-note{margin-top:10px;padding:10px 12px;border-radius:10px;background:#fff8e6;color:#7a5600;font-size:11px;line-height:1.55;border:1px solid #f0e0b0}
.ch-autoline{margin-top:10px;padding:8px 11px;border-radius:10px;background:#fff8e6;border:1px solid #f0e0b0;color:#7a5600;font-size:10.5px;line-height:1.5}
.ch-autoline.off{background:#f4f5f4;border-color:#e3e7e4;color:#66756b}
.ch-milestone{position:absolute;top:10px;right:10px;padding:3px 8px;border-radius:99px;font:800 9.5px 'DM Sans',sans-serif;background:linear-gradient(135deg,#f4c542,#b58700);color:#fff;letter-spacing:.03em}
.ch-toggle{display:inline-flex;align-items:center;gap:9px;padding:6px 12px 6px 6px;border:1px solid var(--line);border-radius:12px;background:#fff;color:#55635a;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.ch-toggle:hover{background:#f6f9f6}
.ch-toggle-track{position:relative;display:inline-block;width:38px;height:22px;border-radius:99px;background:#d5ddd8;transition:background .2s}
.ch-toggle-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0002;transition:left .2s}
.ch-toggle.on{border-color:#0b6a3c;background:#e8f5ed;color:#0b6a3c}
.ch-toggle.on .ch-toggle-track{background:var(--g)}
.ch-toggle.on .ch-toggle-knob{left:18px}
.ch-toggle-lbl b{font-weight:800}
.ch-row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ch-row2>div{min-width:0}
.ch-it.ch-tx{cursor:pointer;transition:border-color .15s,box-shadow .15s}
.ch-it.ch-tx:hover{border-color:#c7dfcf;box-shadow:0 6px 16px #123d270d}
.ch-lchips{display:flex;flex-wrap:wrap;gap:8px}
.ch-lchip{padding:9px 14px;border:1px solid var(--line);border-radius:12px;background:#fff;color:#55635a;font:600 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ch-lchip.on{border-color:var(--g);background:var(--p);color:var(--g);font-weight:800}
.ch-set-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:18px;padding:14px 0 4px;border-top:1px solid var(--line)}
.ch-set-t{font-size:12.5px;font-weight:700}
.ch-set-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ch-switch{position:relative;flex:none;width:46px;height:26px;border:0;border-radius:99px;background:#d5ddd8;cursor:pointer;transition:background .2s}
.ch-switch:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .2s}
.ch-switch[aria-checked="true"]{background:var(--g)}
.ch-switch[aria-checked="true"]:after{left:23px}
.ch-faq p{white-space:pre-line}
select.ch-field{appearance:auto}
.ch-plan.ready{border-color:#b58700;border-left-color:#b58700}
.ch-st.ready{background:linear-gradient(135deg,#f4c542,#b58700);color:#fff}
.ch-st.paused{background:#fff4d9;color:#9b6800}
.ch-st.completed{background:#eef1ef;color:#66756b}
`
