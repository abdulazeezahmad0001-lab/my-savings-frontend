import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Education plan — React panel
   Port of education-plan.php: school-fees savings for students and parents.
   One goal per child (student, school, target, target date, who is saving),
   auto-save per goal (daily / weekly / monthly / termly), manual deposit and
   withdraw, 25 / 50 / 75 % milestones and "Target reached", next-term
   countdown, statistics + 6-month chart, FAQ, history → transaction details
   → receipt (share PNG / download PDF), hide-balance, offline banner.
   (The PHP page is English-only, so this panel is too.)

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. When the Node/PHP endpoints are ready, replace the
   `doGoal / doDeposit / doAuto / doStatus / doWithdraw / doDeleteGoal`
   bodies and `loadStore` with fetch calls (the server runs the deductions).
   ════════════════════════════════════════════════════════════════════════ */

type Freq = 'daily' | 'weekly' | 'monthly' | 'termly'
type AutoStatus = 'active' | 'paused' | 'cancelled'
type Role = 'parent' | 'guardian' | 'student' | 'self' | 'sponsor' | 'sibling' | 'relative' | 'other'
type EvType = 'deposit' | 'auto' | 'withdrawal' | 'missed' | 'created' | 'paused' | 'resumed' | 'cancelled' | 'goal_created' | 'milestone' | 'target_reached'

interface Goal { id: number; student: string; school: string; target: number; targetDate: string | null; balance: number; role: Role }
interface Auto { id: number; goalId: number; amount: number; frequency: Freq; startDate: string; nextRun: string; lastRun: string | null; totalDeducted: number; status: AutoStatus }
interface Hist { id: number; goalId: number; planId: number; type: EvType; amount: number; at: string }
interface Stats { in: number; out: number; n: number; best: number; since: string | null }
interface Store { wallet: number; goals: Goal[]; autos: Auto[]; history: Hist[]; goalSeq: number; autoSeq: number; histSeq: number; st: Stats }
interface Tx { id: string; type: EvType; amtTxt: string; date: string }
type RowT = [string, string, ('big' | 'bad')?]
interface ConfirmState { title: string; rows: RowT[]; note?: string; danger?: boolean; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; ms: boolean; title: string; msg: string; rows: RowT[]; bits: Bit[] }

const MIN = 100
const MAX_DEPOSIT = 100_000_000
const MAX_AUTO = 10_000_000
const MAX_PLANS = 10
const MAX_GOALS = 12
const FREQS: Freq[] = ['daily', 'weekly', 'monthly', 'termly']
const FREQ_LABEL: Record<Freq, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', termly: 'Termly' }
const ROLES: Role[] = ['parent', 'guardian', 'student', 'self', 'sponsor', 'sibling', 'relative', 'other']
const ROLE_LABEL: Record<Role, string> = { parent: 'Parent', guardian: 'Guardian', student: 'Student', self: 'Myself', sponsor: 'Sponsor', sibling: 'Sibling', relative: 'Relative', other: 'Other' }
const QUICK = [1000, 5000, 10000, 20000, 50000]
const DEMO_WALLET = 100000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_education_plan_v1'
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EV: Record<EvType, { ico: string; label: string; in: boolean }> = {
  deposit: { ico: '💰', label: 'Deposit', in: true },
  auto: { ico: '🔁', label: 'Auto-save', in: true },
  withdrawal: { ico: '💸', label: 'Withdrawal', in: false },
  missed: { ico: '⚠️', label: 'Missed (low wallet)', in: false },
  created: { ico: '📝', label: 'Auto-save set', in: false },
  paused: { ico: '⏸️', label: 'Paused', in: false },
  resumed: { ico: '▶️', label: 'Resumed', in: false },
  cancelled: { ico: '⚠️', label: 'Cancelled', in: false },
  goal_created: { ico: '🎯', label: 'Goal created', in: false },
  milestone: { ico: '🏆', label: 'Milestone reached', in: false },
  target_reached: { ico: '✅', label: 'Target reached', in: false },
}

const MSG: Record<string, string> = {
  goal_created: 'Education goal created successfully.',
  goal_deleted: 'Goal removed.',
  deposited: 'Deposit successful. Money added to the education goal.',
  target_reached_deposit: 'Target reached! You can withdraw this money now — or keep saving for the next term.',
  auto_created: 'Done! Your auto-save is now running for this goal.',
  withdrawn: 'Withdrawal successful. Money sent to your Main wallet.',
  paused: 'Auto-save paused.', resumed: 'Auto-save resumed.', cancelled: 'Auto-save cancelled.',
  invalid_amount: 'Enter an amount of ₦100 or more.', invalid_withdraw: 'Enter an amount to withdraw.',
  invalid_goal: 'Give the student a name.', invalid_target: 'Enter a target of ₦1,000 or more.',
  invalid_target_date: 'Choose a target date from today.', invalid_date: 'Choose a start date from today.',
  low_balance: 'Your Main wallet balance is not enough.', insufficient: 'Amount is more than this goal’s balance.',
  wallet_missing: 'Main wallet not found. Please contact support.', goal_missing: 'That education goal no longer exists.',
  goal_not_empty: 'Withdraw the remaining money first, then delete the goal.',
  too_many: 'You can have up to 10 active auto-saves.', too_many_goals: 'You can have up to 12 education goals.',
  error: 'Something went wrong. Please try again.',
}

const FAQ: [string, string][] = [
  ['What is the Education plan?', 'A dedicated savings space for school fees, uniforms, books, and exam fees. Create a goal per child, set a target and target date, and save steadily — manually or with auto-save.'],
  ['Who can be the saver?', 'Parent, guardian, student, myself, sponsor, sibling, relative, or other. This label shows on the goal card so the whole family knows who is putting money in.'],
  ['How does auto-save work?', 'Under each goal, tap "⚡ Auto-save to this goal". Pick how much, how often (daily, weekly, monthly, termly) and a start date. On each date the amount is taken from your Main wallet into that goal. If your wallet is short, that deduction is skipped and it retries next date.'],
  ['Can I still add money manually?', 'Yes. Every goal has an "Add money" button. Pick an amount, confirm, and it is taken from your Main wallet into that goal immediately.'],
  ['What happens when I reach the target?', 'The goal turns gold, the badge reads "Target reached", and you are told you can withdraw now — or keep the money for the next term.'],
  ['Can I withdraw?', 'Yes. From any goal, any time. Tap Withdraw (or the gold "Withdraw now"), pick the goal, enter the amount, and it goes back to your Main wallet.'],
  ['Can I add more goals?', 'Yes — up to 12 goals. Tap "New goal" inside "My goals" to add another child.'],
]

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const daysBetween = (a: Date, b: Date) => Math.round((+sod(b) - +sod(a)) / 864e5)
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/** milestones store a percentage, everything else is money */
const hamt = (type: EvType, amt: number) => (type === 'milestone' ? `${Math.round(amt)}%` : amt > 0 ? fmt(amt) : '')

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, goals: [], autos: [], history: [], goalSeq: 0, autoSeq: 0, histSeq: 0, st: { in: 0, out: 0, n: 0, best: 0, since: null } }
}

function addHist(d: Store, goalId: number, planId: number, type: EvType, amount: number, at = new Date()) {
  d.histSeq += 1
  d.history.unshift({ id: d.histSeq, goalId, planId, type, amount, at: at.toISOString() })
  if (d.history.length > 300) d.history.length = 300
  return d.histSeq
}
function countIn(d: Store, amt: number, at: Date) {
  d.st.in = round2(d.st.in + amt); d.st.n += 1; d.st.best = Math.max(d.st.best, amt)
  if (!d.st.since) d.st.since = at.toISOString()
}

function milestone(bal: number, target: number) {
  if (target <= 0) return 0
  const p = (bal / target) * 100
  return p >= 100 ? 100 : p >= 75 ? 75 : p >= 50 ? 50 : p >= 25 ? 25 : 0
}
function checkMilestones(d: Store, goalId: number, oldBal: number, newBal: number, target: number, planId: number, at: Date) {
  if (target <= 0) return
  if (newBal + 0.001 >= target && oldBal + 0.001 < target) addHist(d, goalId, planId, 'target_reached', newBal, at)
  const o = milestone(oldBal, target), n = milestone(newBal, target)
  if (n > o && n < 100) addHist(d, goalId, planId, 'milestone', n, at)
}

/** next scheduled date strictly after today (ed_advance) — termly = every 4 months */
function advance(from: string, freq: Freq, todayStr: string): string {
  let d = parseYmd(from)
  do {
    d = freq === 'daily' ? addDays(d, 1) : freq === 'weekly' ? addDays(d, 7)
      : freq === 'termly' ? new Date(d.getFullYear(), d.getMonth() + 4, d.getDate())
      : new Date(d.getFullYear(), d.getMonth() + 1, d.getDate())
  } while (ymd(d) <= todayStr)
  return ymd(d)
}

/** run every auto-save that is due (one per plan per run; missed dates are skipped, never stacked). Mutates draft. */
function processDue(d: Store, now: Date): boolean {
  const ts = ymd(now)
  let changed = false
  for (const p of d.autos) {
    if (p.status !== 'active' || p.nextRun > ts) continue
    const next = advance(p.nextRun, p.frequency, ts)
    const g = d.goals.find(x => x.id === p.goalId)
    if (g && d.wallet + 0.001 >= p.amount) {
      const old = g.balance
      d.wallet = round2(d.wallet - p.amount)
      g.balance = round2(g.balance + p.amount)
      p.lastRun = ts
      p.totalDeducted = round2(p.totalDeducted + p.amount)
      addHist(d, g.id, p.id, 'auto', p.amount, now)
      countIn(d, p.amount, now)
      checkMilestones(d, g.id, old, g.balance, g.target, p.id, now)
    } else addHist(d, p.goalId, p.id, 'missed', p.amount, now)
    p.nextRun = next
    changed = true
  }
  return changed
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
    <div className="ed-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ed-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="ed-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ed-x" onClick={onClose} aria-label="Close">×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`ed-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/** "⚡ Auto-save to this goal" — keeps its own form state so typing never resets other cards */
function GoalAuto({ wallet, minD, maxD, mask, onSubmit }: { wallet: number; minD: string; maxD: string; mask: (n: number) => string; onSubmit: (a: number, f: Freq, start: string) => string | null }) {
  const [amt, setAmt] = useState('')
  const [freq, setFreq] = useState<Freq>('weekly')
  const [start, setStart] = useState(minD)
  const [err, setErr] = useState('')
  const submit = (e: FormEvent) => { e.preventDefault(); setErr(onSubmit(round2(parseFloat(amt) || 0), freq, start) ?? '') }
  return (
    <details className="ed-autosave">
      <summary>⚡ Auto-save to this goal</summary>
      <form className="grid" onSubmit={submit} autoComplete="off">
        <div>
          <label>How much each time?</label>
          <div className="ed-money"><b>₦</b><input className="ed-field money" type="number" min={MIN} max={MAX_AUTO} step={50} required placeholder="1000" value={amt} onChange={e => { setAmt(e.target.value); setErr('') }} /></div>
        </div>
        <div>
          <label>How often?</label>
          <div className="freq">{FREQS.map(f => <label key={f}><input type="radio" name="freq" checked={freq === f} onChange={() => setFreq(f)} /><span>{FREQ_LABEL[f]}</span></label>)}</div>
        </div>
        <div className="row">
          <div><label>Start date</label><input className="ed-field" type="date" required value={start} min={minD} max={maxD} onChange={e => { setStart(e.target.value); setErr('') }} /></div>
          <div><label>Main wallet now</label><div className="ed-field" style={{ display: 'flex', alignItems: 'center' }}>{mask(wallet)}</div></div>
        </div>
        {err && <div className="ed-err" role="alert">{err}</div>}
        <button className="go" type="submit">Start auto-save</button>
      </form>
    </details>
  )
}

/* ═══════════════════════════ component */
export default function EducationPlanPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { toast, openPanel } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [modal, setModal] = useState<null | 'goals' | 'autos' | 'goalnew' | 'deposit' | 'withdraw' | 'stats' | 'faq' | 'history' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [net, setNet] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const today = sod(new Date())
  const maxStart = useMemo(() => addDays(sod(new Date()), 90), [])
  const maxTarget = useMemo(() => { const d = sod(new Date()); return new Date(d.getFullYear() + 10, d.getMonth(), d.getDate()) }, [])

  /* new-goal form */
  const [gStudent, setGStudent] = useState('')
  const [gSchool, setGSchool] = useState('')
  const [gTarget, setGTarget] = useState('')
  const [gDate, setGDate] = useState(ymd(maxStart))
  const [gRole, setGRole] = useState<Role>('parent')
  const [gErr, setGErr] = useState('')
  /* quick deposit */
  const [dqGoal, setDqGoal] = useState<number | null>(null)
  const [dqAmt, setDqAmt] = useState('')
  const [dqErr, setDqErr] = useState('')
  /* withdraw */
  const [wGoal, setWGoal] = useState<number | null>(null)
  const [wAmount, setWAmount] = useState('')
  const [wErr, setWErr] = useState('')

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence + engine (runs due auto-saves when the panel opens) */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const d = clone(storeRef.current)
    if (processDue(d, new Date())) setStore(d)
  }, [])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('ed-fonts')) return
    const l = document.createElement('link')
    l.id = 'ed-fonts'; l.rel = 'stylesheet'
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
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false) }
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
  const totalSaved = round2(store.goals.reduce((s, g) => s + g.balance, 0))
  const shown = useCountUp(totalSaved, hide)
  const activeCount = store.autos.filter(p => p.status === 'active').length
  const autos = useMemo(() => store.autos.filter(p => p.status !== 'cancelled').sort((a, b) => b.id - a.id).slice(0, 20), [store.autos])
  const goalName = (id: number) => store.goals.find(g => g.id === id)?.student ?? ''
  const withdrawable = store.goals.filter(g => g.balance > 0)
  const wSel = withdrawable.find(g => g.id === wGoal) ?? withdrawable[0] ?? null
  const dqSel = store.goals.find(g => g.id === dqGoal) ?? null
  const avg = store.st.n ? store.st.in / store.st.n : 0

  const daysToTerm = useMemo(() => {
    const t = sod(new Date())
    let next: Date | null = null
    for (const mo of [0, 4, 8]) { // 1 Jan, 1 May, 1 Sep
      const c = new Date(t.getFullYear(), mo, 1)
      if (c >= t) { next = c; break }
    }
    if (!next) next = new Date(t.getFullYear() + 1, 0, 1)
    return daysBetween(t, next)
  }, [])

  const months = useMemo(() => {
    const now = new Date()
    const buckets: { key: string; label: string; v: number }[] = []
    for (let i = 5; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1)
      buckets.push({ key: `${m.getFullYear()}-${pad(m.getMonth() + 1)}`, label: niceDate(m, { month: 'short' }), v: 0 })
    }
    for (const h of store.history) {
      if (h.type !== 'deposit' && h.type !== 'auto') continue
      const d = new Date(h.at), b = buckets.find(x => x.key === `${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
      if (b) b.v += h.amount
    }
    return { buckets, max: Math.max(0, ...buckets.map(b => b.v)), month: buckets[5].v }
  }, [store.history])

  /* ───────── api layer (swap these for real endpoints) */
  const finish = (r: { ok: boolean; msg: string; rows?: RowT[]; ms?: boolean; party?: boolean }) =>
    setResult({ ok: r.ok, ms: !!r.ms, title: r.ok ? 'Successful' : 'Not successful', msg: r.msg, rows: r.ok ? r.rows ?? [] : [], bits: r.party ? makeBits() : [] })
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, msg: MSG[code] ?? MSG.error })

  const doGoal = (student: string, school: string, target: number, td: Date, role: Role) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      if (d.goals.length >= MAX_GOALS) return fail('too_many_goals')
      d.goalSeq += 1
      d.goals.push({ id: d.goalSeq, student, school, target, targetDate: ymd(td), balance: 0, role })
      addHist(d, d.goalSeq, 0, 'goal_created', target, now)
      setStore(d)
      setGStudent(''); setGSchool(''); setGTarget(''); setGDate(ymd(maxStart)); setGRole('parent')
      const rows: RowT[] = [['Student', student]]
      if (school) rows.push(['School', school])
      rows.push(['Target', fmt(target), 'big'], ['Target date', niceDate(td, SHORT)], ['Saving as', ROLE_LABEL[role]])
      finish({ ok: true, msg: MSG.goal_created, rows, ms: true, party: true })
    } catch { fail('error') }
  }

  const doDeposit = (goalId: number, a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const g = d.goals.find(x => x.id === goalId)
      if (!g) return fail('goal_missing')
      if (d.wallet + 0.001 < a) return fail('low_balance')
      const old = g.balance
      d.wallet = round2(d.wallet - a)
      g.balance = round2(g.balance + a)
      addHist(d, g.id, 0, 'deposit', a, now)
      countIn(d, a, now)
      checkMilestones(d, g.id, old, g.balance, g.target, 0, now)
      const reached = g.target > 0 && old + a + 0.001 >= g.target && old + 0.001 < g.target
      setStore(d)
      setDqAmt('')
      const rows: RowT[] = [['For', g.student], ['Amount', fmt(a), 'big']]
      if (reached) rows.push(['Target', fmt(g.target)])
      rows.push(['Date', niceDate(now, LONG)])
      finish({ ok: true, msg: reached ? MSG.target_reached_deposit : MSG.deposited, rows, ms: reached, party: true })
    } catch { fail('error') }
  }

  const doAuto = (goalId: number, a: number, f: Freq, s: Date) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const g = d.goals.find(x => x.id === goalId)
      if (!g) return fail('goal_missing')
      if (d.autos.filter(p => p.status === 'active' || p.status === 'paused').length >= MAX_PLANS) return fail('too_many')
      d.autoSeq += 1
      d.autos.unshift({ id: d.autoSeq, goalId, amount: a, frequency: f, startDate: ymd(s), nextRun: ymd(s), lastRun: null, totalDeducted: 0, status: 'active' })
      addHist(d, goalId, d.autoSeq, 'created', a, now)
      processDue(d, now) // the PHP reloads the page after saving, which runs anything due today
      setStore(d)
      finish({ ok: true, msg: MSG.auto_created, rows: [['For', g.student], ['Amount', fmt(a), 'big'], ['Frequency', FREQ_LABEL[f]], ['First deduction', niceDate(s, LONG)]], party: true })
    } catch { fail('error') }
  }

  const doStatus = (id: number, act: 'pause' | 'resume' | 'cancel') => {
    const d = clone(storeRef.current), p = d.autos.find(x => x.id === id)
    const allowed = act === 'pause' ? ['active'] : act === 'resume' ? ['paused'] : ['active', 'paused']
    if (!p || !allowed.includes(p.status)) return fail('error')
    p.status = act === 'pause' ? 'paused' : act === 'resume' ? 'active' : 'cancelled'
    if (act === 'resume' && p.nextRun <= ymd(new Date())) p.nextRun = advance(p.nextRun, p.frequency, ymd(new Date()))
    addHist(d, p.goalId, p.id, act === 'pause' ? 'paused' : act === 'resume' ? 'resumed' : 'cancelled', p.amount)
    setStore(d)
    finish({ ok: true, msg: MSG[act === 'pause' ? 'paused' : act === 'resume' ? 'resumed' : 'cancelled'] })
  }

  const doWithdraw = (goalId: number, a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const g = d.goals.find(x => x.id === goalId)
      if (!g) return fail('goal_missing')
      if (a > round2(g.balance)) return fail('insufficient')
      g.balance = round2(g.balance - a)
      d.wallet = round2(d.wallet + a)
      d.st.out = round2(d.st.out + a)
      addHist(d, g.id, 0, 'withdrawal', a, now)
      setStore(d)
      finish({ ok: true, msg: MSG.withdrawn, rows: [['For', g.student], ['Withdraw amount', fmt(a), 'big']], party: true })
    } catch { fail('error') }
  }

  const doDeleteGoal = (id: number) => {
    const d = clone(storeRef.current), g = d.goals.find(x => x.id === id)
    if (!g) return fail('goal_missing')
    if (g.balance > 0.001) return fail('goal_not_empty')
    d.goals = d.goals.filter(x => x.id !== id)
    d.autos.forEach(p => { if (p.goalId === id && p.status !== 'cancelled') p.status = 'cancelled' }) // local mode: don't leave orphaned auto-saves running
    setStore(d)
    finish({ ok: true, msg: MSG.goal_deleted })
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const submitGoal = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const student = gStudent.trim(), target = round2(parseFloat(gTarget) || 0)
    if (!student) return setGErr('Give the student a name.')
    if (!(target >= 1000)) return setGErr('Enter a target of ₦1,000 or more.')
    if (!gDate) return setGErr('Choose a target date.')
    const td = parseYmd(gDate)
    if (isNaN(+td) || td < today || td > maxTarget) return setGErr('Choose a target date from today.')
    setGErr('')
    setModal(null)
    runBusy(() => doGoal(student, gSchool.trim(), target, td, gRole))
  }

  const openDeposit = (g: Goal) => { setDqGoal(g.id); setDqAmt(''); setDqErr(''); setModal('deposit') }
  const submitDeposit = (e: FormEvent) => {
    e.preventDefault()
    if (!guard() || !dqSel) return
    const a = round2(parseFloat(dqAmt) || 0)
    if (!(a >= MIN)) return setDqErr(MSG.invalid_amount)
    if (a > store.wallet + 0.001) return setDqErr(MSG.low_balance)
    setDqErr('')
    setModal(null)
    runBusy(() => doDeposit(dqSel.id, a))
  }

  /** returns an error string for the inline form, or null when the auto-save was started */
  const submitAuto = (goalId: number, a: number, f: Freq, start: string): string | null => {
    if (!guard()) return null
    if (a < MIN || a > MAX_AUTO) return MSG.invalid_amount
    const s = parseYmd(start)
    if (isNaN(+s) || s < today || s > maxStart) return MSG.invalid_date
    setModal(null)
    runBusy(() => doAuto(goalId, a, f, s))
    return null
  }

  const openWithdraw = (g?: Goal, full = false) => {
    setWGoal(g ? g.id : null); setWAmount(g && full ? g.balance.toFixed(2) : ''); setWErr(''); setModal('withdraw')
  }
  const submitWithdraw = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    if (!wSel) return setWErr('No goal has money to withdraw yet.')
    const a = round2(parseFloat(wAmount) || 0)
    if (!(a >= 1)) return setWErr(MSG.invalid_withdraw)
    if (a > wSel.balance + 0.001) return setWErr(MSG.insufficient)
    setWErr('')
    const g = wSel
    askConfirm({
      title: 'Confirm withdrawal',
      rows: [['For', g.student], ['Withdraw amount', fmt(a), 'big'], ['Left in goal', fmt(Math.max(g.balance - a, 0))], ['Goes to', 'Main wallet']],
      note: 'The money will be added to your Main wallet.', onOk: () => runBusy(() => doWithdraw(g.id, a)),
    })
  }

  const onDeleteGoal = (g: Goal) => { if (guard()) askConfirm({ title: 'Remove goal?', rows: [['Goal', g.student]], danger: true, onOk: () => runBusy(() => doDeleteGoal(g.id)) }) }
  const onCancelAuto = (p: Auto) => {
    if (guard()) askConfirm({ title: 'Cancel this auto-save?', rows: [['Plan', fmt(p.amount)]], note: 'This stops future deductions. Money already saved stays in the goal.', danger: true, onOk: () => runBusy(() => doStatus(p.id, 'cancel')) })
  }
  const onToggleAuto = (p: Auto) => { if (guard()) { setModal(null); runBusy(() => doStatus(p.id, p.status === 'active' ? 'pause' : 'resume')) } }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-${h.type.slice(0, 3).toUpperCase()}-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, type: h.type, amtTxt: hamt(h.type, h.amount) || fmt(0), date: stamp(h.at) })
    setModal('tx')
  }

  const toggleHide = () => { const n = !hide; setHide(n); write('fp_hide', n ? '1' : '0') }

  /* ───────── receipt export */
  const receiptName = (ext: string) => `TAKE_A_STEP_Receipt_${(tx?.id ?? 'transaction').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`
  const receiptCanvas = async () => {
    if (!receiptRef.current) throw new Error('Receipt not found')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, {
      scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
      onclone: doc => { const el = doc.querySelector('.ed-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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

  /* ═════════ render */
  return (
    <div className="ed">
      <style>{CSS}</style>

      {/* hero */}
      <section className="ed-hero">
        <div className="ed-deco" />
        <div className="ed-top"><span className="ed-tag">Education savings</span></div>
        <div className="ed-lbl">
          <span>Total saved for school</span>
          <button type="button" className="ed-eye" onClick={toggleHide} aria-label={hide ? 'Show balance' : 'Hide balance'}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="ed-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="ed-stats">
          <div className="ed-stat"><small>Main wallet</small><strong>{mask(store.wallet)}</strong></div>
          <div className="ed-stat"><small>Goals</small><strong>{store.goals.length}</strong></div>
        </div>
        <div className="ed-term"><span>Next school term in</span><b>{daysToTerm} {daysToTerm === 1 ? 'day' : 'days'}</b></div>
      </section>

      {/* actions */}
      <section className="ed-card">
        <p className="ed-anytime">Each goal saves automatically when you set an auto-save. You can also add money or withdraw manually any time.</p>
        <div className="ed-wbtns">
          <button type="button" className="ed-w-main" onClick={() => openWithdraw()}><Ic size={15} sw={2.2}><path d="M12 5v12M6 11l6 6 6-6M5 20h14" /></Ic><span>Withdraw</span></button>
          <button type="button" className="ed-w-sec" onClick={() => setModal('stats')}><Ic size={14}><path d="M5 20v-6M12 20V5M19 20v-10" /><path d="M3 20h18" /></Ic><span>Stats</span></button>
          <button type="button" className="ed-w-sec" onClick={() => setModal('faq')}><Ic size={14}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6M12 17.2h.01" /></Ic><span>FAQ</span></button>
        </div>
        <div className="ed-plansrow">
          <button type="button" className="ed-plans-btn" onClick={() => setModal('goals')} aria-haspopup="dialog">
            <span className="ed-hic y"><Ic><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></Ic></span>
            <span className="lbl">My goals</span>
            {store.goals.length > 0 && <em>{store.goals.length}</em>}
          </button>
          <button type="button" className="ed-plans-btn" onClick={() => setModal('autos')} aria-haspopup="dialog">
            <span className="ed-hic y"><Ic><path d="M3 7h18M3 12h18M3 17h18" /></Ic></span>
            <span className="lbl">My auto-saves</span>
            {activeCount > 0 && <em>{activeCount}</em>}
          </button>
        </div>
      </section>

      {/* recent activity */}
      <section className="ed-recent">
        <div className="ed-rt"><h4>Recent activity</h4></div>
        {store.history.length === 0 ? <div className="ed-none">Nothing yet</div> : (
          <div className="ed-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              const txt = hamt(h.type, h.amount)
              return (
                <button type="button" key={h.id} className={`ed-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="ed-it-t"><span>{m.ico}</span><span>{m.label}</span></div>
                  <div className="ed-it-a">{h.type === 'milestone' ? txt : txt ? mask(h.amount) : '—'}</div>
                  <div className="ed-it-d">{niceDate(new Date(h.at), SHORT)}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ed-m">
          <div className="ed-dd ed-dd-pin" ref={menuRef}>
            <button type="button" className={`ed-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(m => !m)}><i /></button>
            <div className={`ed-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="ed-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="ed-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>History</span>
              </button>
            </div>
          </div>

          {/* my education goals */}
          <Modal open={modal === 'goals'} onClose={() => setModal(null)} title="My education goals">
            <div className="ed-dbody" style={{ paddingTop: 14 }}>
              {store.goals.length === 0 ? (
                <div className="ed-goal-empty"><span style={{ fontSize: 30 }}>🎓</span><div>No goals yet. Create one below — one per child — then set auto-save so it fills up on its own.</div></div>
              ) : (
                <div className="ed-goalgrid">
                  {store.goals.map(g => {
                    const pct = g.target > 0 ? Math.min(100, (g.balance / g.target) * 100) : 0
                    const reached = g.target > 0 && g.balance + 0.001 >= g.target
                    const ms = milestone(g.balance, g.target)
                    const daysLeft = g.targetDate ? daysBetween(today, parseYmd(g.targetDate)) : null
                    const dueSoon = daysLeft !== null && daysLeft <= 60 && !reached
                    return (
                      <article key={g.id} className={`ed-goal${reached ? ' reached' : ''}`}>
                        {ms >= 25 && !reached && <span className="ed-milestone">🏆 {ms}%</span>}
                        <div className="ed-goal-top">
                          <span className="ed-goal-emo">🎓</span>
                          <div className="ed-goal-main">
                            <div className="ed-goal-name">{g.student}</div>
                            {g.school && <div className="ed-goal-school">{g.school}</div>}
                            <div className="ed-goal-meta">{g.targetDate ? `Target · ${niceDate(parseYmd(g.targetDate), SHORT)}` : 'No deadline'} · Saving as {ROLE_LABEL[g.role] ?? g.role}</div>
                          </div>
                          <span className={`ed-goal-badge${reached ? ' reached' : dueSoon ? ' due' : ''}`}>{reached ? 'Target reached' : dueSoon ? `${daysLeft} days` : 'On track'}</span>
                        </div>
                        <div className="ed-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct.toFixed(1)}%` }} /></div>
                        <div className="ed-goal-legend"><span><strong>{mask(g.balance)}</strong> of {fmt(g.target)}</span><span>{Math.round(pct)}%</span></div>
                        {reached && <div className="ed-goal-reached-note"><b>✅ Target reached.</b> {g.balance > g.target ? `Saved ${fmt(g.balance)} — you can withdraw everything now, or keep the extra for next term.` : 'You can withdraw this money now, or keep it for the next term.'}</div>}
                        <div className="ed-goal-acts">
                          {reached
                            ? <button type="button" className="gold" onClick={() => openWithdraw(g, true)}>Withdraw now</button>
                            : <>
                                <button type="button" className="p" onClick={() => openDeposit(g)}>Add money</button>
                                {g.balance > 0 && <button type="button" className="s" onClick={() => openWithdraw(g)}>Withdraw</button>}
                              </>}
                          {g.balance < 0.01 && <button type="button" className="x" onClick={() => onDeleteGoal(g)}>Remove</button>}
                        </div>
                        {!reached && <GoalAuto wallet={store.wallet} minD={ymd(today)} maxD={ymd(maxStart)} mask={mask} onSubmit={(a, f, s) => submitAuto(g.id, a, f, s)} />}
                      </article>
                    )
                  })}
                </div>
              )}
              <div className="ed-actions-row">
                <button type="button" className="primary" onClick={() => { setGErr(''); setModal('goalnew') }}>＋ New goal</button>
              </div>
            </div>
          </Modal>

          {/* my auto-saves */}
          <Modal open={modal === 'autos'} onClose={() => setModal(null)} title="My auto-saves">
            <div className="ed-dbody" style={{ paddingTop: 14 }}>
              {autos.length === 0 ? (
                <div className="ed-goal-empty"><span style={{ fontSize: 30 }}>🔁</span><div>No auto-save yet. Open a goal in "My goals" and tap "⚡ Auto-save to this goal".</div></div>
              ) : autos.map(p => (
                <article key={p.id} className={`ed-plan ${p.status}`}>
                  <div className="ed-plan-top">
                    <span className="ed-emo">🔁</span>
                    <div className="ed-plan-main">
                      <div className="ed-plan-name">{fmt(p.amount)} · {FREQ_LABEL[p.frequency]}{goalName(p.goalId) ? ` · ${goalName(p.goalId)}` : ''}</div>
                      <div className="ed-plan-sub"><b>{mask(p.totalDeducted)}</b> deducted so far</div>
                    </div>
                    <span className={`ed-st ${p.status}`}>{p.status === 'active' ? 'Active' : 'Paused'}</span>
                  </div>
                  <div className="ed-meta">Next deduction <b>{niceDate(parseYmd(p.nextRun), SHORT)}</b></div>
                  <div className="ed-acts">
                    <button type="button" className={p.status === 'active' ? 'neutral' : ''} onClick={() => onToggleAuto(p)}>{p.status === 'active' ? 'Pause' : 'Resume'}</button>
                    <button type="button" className="warn" onClick={() => onCancelAuto(p)}>Cancel</button>
                  </div>
                </article>
              ))}
            </div>
          </Modal>

          {/* new goal */}
          <Modal open={modal === 'goalnew'} onClose={() => setModal('goals')} title="New education goal">
            <div className="ed-dbody" style={{ paddingTop: 16 }}>
              <form className="ed-goal-form" onSubmit={submitGoal} autoComplete="off" noValidate>
                <div><label>Student name</label><input className="ed-field" type="text" maxLength={120} placeholder="e.g. Ada Obi" value={gStudent} onChange={e => { setGStudent(e.target.value); setGErr('') }} required /></div>
                <div><label>School (optional)</label><input className="ed-field" type="text" maxLength={160} placeholder="e.g. Greenfield Academy" value={gSchool} onChange={e => setGSchool(e.target.value)} /></div>
                <div className="row2">
                  <div><label>Target amount</label><div className="ed-money"><b>₦</b><input className="ed-field" type="number" inputMode="numeric" min={1000} max={MAX_DEPOSIT} step={100} placeholder="250000" value={gTarget} onChange={e => { setGTarget(e.target.value); setGErr('') }} required /></div></div>
                  <div><label>Target date</label><input className="ed-field" type="date" value={gDate} min={ymd(today)} max={ymd(maxTarget)} onChange={e => { setGDate(e.target.value); setGErr('') }} required /></div>
                </div>
                <div>
                  <label>Who is saving?</label>
                  <div className="role-pick">{ROLES.map(r => <label key={r}><input type="radio" name="role" checked={gRole === r} onChange={() => setGRole(r)} /><span>{ROLE_LABEL[r]}</span></label>)}</div>
                </div>
                <div className={`go-form-err${gErr ? ' show' : ''}`} role="alert">{gErr}</div>
                <button className="ed-go" type="submit">Create goal</button>
              </form>
            </div>
          </Modal>

          {/* quick deposit */}
          <Modal open={modal === 'deposit' && !!dqSel} onClose={() => setModal('goals')} title="Add money manually">
            <div className="ed-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={submitDeposit} autoComplete="off" noValidate>
                <div className="ed-q" style={{ marginTop: 0 }}>For: <b>{dqSel?.student ?? '—'}</b></div>
                <div className="ed-money"><b>₦</b><input className="ed-field" type="number" inputMode="numeric" min={MIN} max={MAX_DEPOSIT} step={50} placeholder="5000" value={dqAmt} onChange={e => { setDqAmt(e.target.value); setDqErr('') }} required /></div>
                <div className="ed-quick">{QUICK.map(q => <button type="button" key={q} className={parseFloat(dqAmt) === q ? 'on' : ''} onClick={() => { setDqAmt(String(q)); setDqErr('') }}>₦{q.toLocaleString()}</button>)}</div>
                <div className="ed-sum"><div className="ed-sum-row"><span>Main wallet now</span><strong>{mask(store.wallet)}</strong></div></div>
                {dqErr && <div className="ed-err" role="alert">{dqErr}</div>}
                <button className="ed-go" type="submit">Deposit now</button>
              </form>
            </div>
          </Modal>

          {/* withdraw */}
          <Modal open={modal === 'withdraw'} onClose={() => setModal(null)} title="Withdraw to Main wallet">
            <div className="ed-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={submitWithdraw} autoComplete="off" noValidate>
                <div className="ed-q" style={{ marginTop: 0 }}>Which child / goal?</div>
                <select className="ed-field" value={wSel?.id ?? ''} onChange={e => { setWGoal(Number(e.target.value)); setWErr('') }} required>
                  {withdrawable.length === 0 && <option value="">No goal has money yet</option>}
                  {withdrawable.map(g => <option key={g.id} value={g.id}>{g.student} — {fmt(g.balance)}</option>)}
                </select>
                <div className="ed-q" style={{ marginTop: 14 }}>How much do you want to withdraw?</div>
                <div className="ed-money"><b>₦</b><input className="ed-field" type="number" inputMode="decimal" min={1} step={0.01} max={wSel?.balance} placeholder="0.00" value={wAmount} onChange={e => { setWAmount(e.target.value); setWErr('') }} required /></div>
                <div className="ed-quick"><button type="button" onClick={() => { setWAmount(wSel ? wSel.balance.toFixed(2) : ''); setWErr('') }}>All</button></div>
                <div className="ed-sum">
                  <div className="ed-sum-row"><span>Available in selected goal</span><strong>{wSel ? fmt(wSel.balance) : '—'}</strong></div>
                  <div className="ed-sum-row"><span>Goes to</span><strong>Main wallet</strong></div>
                </div>
                {wErr && <div className="ed-err" role="alert">{wErr}</div>}
                <button className="ed-go" type="submit">Withdraw</button>
              </form>
            </div>
          </Modal>

          {/* stats */}
          <Modal open={modal === 'stats'} onClose={() => setModal(null)} title="Education statistics">
            <div className="ed-dbody" style={{ paddingTop: 16 }}>
              <div className="ed-stgrid">
                <div className="ed-stc wide"><small>Balance now</small><strong>{fmt(totalSaved)}</strong></div>
                <div className="ed-stc"><small>Total deposited</small><strong>{fmt(store.st.in)}</strong></div>
                <div className="ed-stc"><small>Total withdrawn</small><strong>{fmt(store.st.out)}</strong></div>
                <div className="ed-stc"><small>Number of deposits</small><strong>{store.st.n}</strong></div>
                <div className="ed-stc"><small>Average deposit</small><strong>{fmt(avg)}</strong></div>
                <div className="ed-stc"><small>Biggest deposit</small><strong>{fmt(store.st.best)}</strong></div>
                <div className="ed-stc"><small>Deposited this month</small><strong>{fmt(months.month)}</strong></div>
                <div className="ed-stc wide"><small>Saving since</small><strong>{store.st.since ? niceDate(new Date(store.st.since), { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</strong></div>
              </div>
              <div className="ed-q" style={{ marginTop: 18 }}>Deposits in the last 6 months</div>
              {months.max > 0 ? (
                <div className="ed-bars">
                  {months.buckets.map(b => (
                    <div className="ed-col" key={b.key}>
                      <b>{b.v > 0 ? `${(b.v / 1000).toFixed(b.v >= 100000 ? 0 : 1)}K` : ''}</b>
                      <i style={{ height: `${Math.max(4, Math.round((b.v / months.max) * 100))}%` }} />
                      <span>{b.label}</span>
                    </div>
                  ))}
                </div>
              ) : <div className="ed-none">No deposits yet</div>}
            </div>
          </Modal>

          {/* faq */}
          <Modal open={modal === 'faq'} onClose={() => setModal(null)} title="How this page works">
            <div className="ed-dbody">
              {FAQ.map(([q, a], i) => <details className="ed-faq" key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title="Education history">
            <div className="ed-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="ed-none">No history yet. Your deposits will show here.</div> : store.history.slice(0, 60).map(h => {
                const m = EV[h.type]
                const txt = hamt(h.type, h.amount)
                return (
                  <button type="button" key={h.id} className={`ed-h ${m.in ? 'in' : 'out'}`} onClick={() => openTx(h)}>
                    <span className="ed-h-ico">{m.ico}</span>
                    <div className="ed-h-main"><div className="ed-h-t">{m.label}</div><div className="ed-h-s">{stamp(h.at)}</div></div>
                    <div className="ed-h-amt">{h.type === 'milestone' ? txt : txt ? mask(h.amount) : ''}</div>
                    <svg className="ed-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title="Transaction Details">
            {tx && (
              <div className="ed-dbody" style={{ padding: 16 }}>
                <div className="ed-dcard">
                  <div className="ed-dstatus"><span>Successful</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="ed-drow"><span>Amount</span><strong>{tx.amtTxt}</strong></div>
                  <div className="ed-drow total"><span>Total Paid</span><strong>{tx.amtTxt}</strong></div>
                </div>
                <div className="ed-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="ed-drow"><span>Transaction Type</span><strong>{EV[tx.type].label}</strong></div>
                  <div className="ed-drow"><span>Transaction ID</span><strong>{tx.id}</strong></div>
                  <div className="ed-drow"><span>Date &amp; time</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="ed-support" onClick={() => (onSupport ? onSupport() : openPanel('support'))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>Customer Support<small>Any Questions about this transaction?</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="ed-go ed-outline" onClick={() => setModal('receipt')}>View Receipt</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title="Transaction Receipt">
            {tx && (
              <div className="ed-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="ed-receipt" ref={receiptRef}>
                  <div className="ed-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="ed-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="ed-r-big">{tx.amtTxt}</div>
                  <div className="ed-r-sub">Successful</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="ed-r-row"><span>Transaction Type</span><strong>{EV[tx.type].label}</strong></div>
                  <div className="ed-r-row"><span>Amount</span><strong>{tx.amtTxt}</strong></div>
                  <div className="ed-r-row"><span>Transaction ID</span><strong>{tx.id}</strong></div>
                  <div className="ed-r-row"><span>Date</span><strong>{tx.date}</strong></div>
                </div>
                <div className="ed-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>Share</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>Download</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''}>
            {confirm && (
              <div className="ed-dbody">
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="ed-cnote">{confirm.note}</p>}
                <div className="ed-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>Cancel</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>Confirm</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="ed-res">
            <div className="ed-spin" /><h3>Processing…</h3><p>Please wait a moment. Do not close this page.</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="ed-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="ed-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`ed-res-ico ${result.ms ? 'ms' : result.ok ? 'ok' : 'bad'}`}>
                  {result.ms
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></svg>
                    : result.ok
                      ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ed-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.rows.length > 0 && <div className="ed-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>}
                <div className="ed-rbtns">
                  <button type="button" className="ed-go" autoFocus onClick={() => setResult(null)}>Done</button>
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {net && (
            <div className={`ed-net${net === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="ed-net-i">{net === 'ok' ? '✅' : '📡'}</span>
              <div><b>{net === 'ok' ? 'You are back online.' : 'No connection'}</b>{net === 'off' && <span>Your network connection failed. Check your internet and try again.</span>}</div>
              {net === 'off' && <button type="button" onClick={() => { if (navigator.onLine) { setNet('ok'); window.setTimeout(() => setNet(null), 2200) } }}>Retry</button>}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with ed- */
const CSS = `
.ed,.ed-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ed{max-width:760px;margin:0 auto;padding-bottom:100px}
.ed *,.ed-m *{box-sizing:border-box}
.ed h3,.ed h4,.ed-m h3{margin:0}
.ed button,.ed-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ed button:focus-visible,.ed-m button:focus-visible,.ed-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.ed-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.ed-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.ed-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.ed-dd{position:relative}
.ed-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ed-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ed-burger i,.ed-burger i:before,.ed-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ed-burger i{position:relative}
.ed-burger i:before,.ed-burger i:after{content:"";position:absolute;left:0}
.ed-burger i:before{top:-6px}.ed-burger i:after{top:6px}
.ed-burger.on{background:var(--yl);border-color:var(--yb)}
.ed-burger.on i{background:transparent}
.ed-burger.on i:before{top:0;transform:rotate(45deg)}
.ed-burger.on i:after{top:0;transform:rotate(-45deg)}
.ed-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ed-hpanel.open{opacity:1;visibility:visible;transform:none}
.ed-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.ed-hitem:hover{background:var(--p)}
.ed-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ed-hic.y{background:#fff3cf;color:#8a6200}
.ed-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.ed-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.ed-menu.open{display:grid}
.ed-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.ed-menu button:hover{background:var(--p);color:var(--g)}
.ed-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.ed-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ed-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ed-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ed-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ed-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ed-hero>*:not(.ed-deco){position:relative;z-index:1}
.ed-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ed-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ed-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.ed-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.ed-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.ed-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.ed-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.ed-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ed-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-stat:first-child strong{color:#ffe08a}
.ed-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.ed-next small{color:#ffffffc9;font-size:11px}
.ed-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.ed-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:edpulse 2s ease-out infinite}
@keyframes edpulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.ed-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.ed-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.ed-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.ed-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.ed-anytime:before{content:"💡";flex:none}
.ed-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.ed-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.ed-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.ed-w-main:hover{transform:translateY(-1px)}
.ed-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.ed-w-sec:hover{background:#e0f0e6}

.ed-recent{margin-top:16px}
.ed-rt{margin:0 4px 9px}
.ed-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.ed-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.ed-strip::-webkit-scrollbar{display:none}
.ed-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.ed-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-it.in .ed-it-a{color:#167449}
.ed-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.ed-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.ed-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.ed-h3+.ed-sub+.ed-q{margin-top:0}
.ed-chips{display:flex;flex-wrap:wrap;gap:8px}
.ed-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.ed-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ed-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.ed-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ed-money{position:relative}
.ed-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.ed-money .ed-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.ed-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ed-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ed-quick button:hover,.ed-quick button.on{background:#ffefba;border-style:solid}
.ed-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.ed-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.ed-sum-row+.ed-sum-row{border-top:1px dashed #e0e9e2}
.ed-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.ed-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.ed-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ed-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.ed-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.ed-go:hover{transform:translateY(-1px)}
.ed-go.ed-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.ed-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ed-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.ed-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.ed-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.ed-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.ed-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.ed-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.ed-plan.paused{border-left-color:#d5ddd8;background:#fff}
.ed-plan.completed{border-left-color:#7fa3de}
.ed-plan+.ed-plan{margin-top:10px}
.ed-plan-top{display:flex;align-items:center;gap:10px}
.ed-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.ed-plan-main{min-width:0;flex:1}
.ed-plan-name{font-size:13px;font-weight:800}
.ed-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.ed-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.ed-due{font-size:10px;font-weight:700;color:var(--g)}
.ed-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.ed-st.paused{background:#fff4d9;color:#9b6800}
.ed-st.completed{background:#eaf0fb;color:#2a55a0}
.ed-st.cancelled{background:#fdecea;color:#b42318}
.ed-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.ed-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.ed-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.ed-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-pst.gold{background:var(--yl);border-color:var(--yb)}
.ed-pst.gold strong{color:#7a5600}
.ed-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.ed-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.ed-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.ed-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.ed-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.ed-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ed-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:edpop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes edpop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ed-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ed-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ed-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.ed-dbody{overflow-y:auto;padding:6px 18px 20px}
.ed-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.ed-h:hover{background:#f8faf8}
.ed-h:last-child{border-bottom:0}
.ed-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.ed-h.in .ed-h-ico{background:#e8f5ed}
.ed-h-main{min-width:0;flex:1}
.ed-h-t{font-size:12.5px;font-weight:700}
.ed-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ed-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.ed-h.in .ed-h-amt{color:#167449}
.ed-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.ed-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.ed-crow:last-child{border-bottom:0}
.ed-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.ed-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.ed-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ed-cbtns{display:flex;gap:10px;margin-top:18px}
.ed-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.ed-cbtns .no{background:#f0f3f0;color:#4f5d54}
.ed-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ed-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ed-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.ed-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.ed-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.ed-csub{margin-top:5px;color:var(--muted);font-size:12px}

.ed-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.ed-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.ed-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.ed-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:edbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.ed-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.ed-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:edpulse2 1.6s .5s ease-out 2}
.ed-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes edpulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.ed-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:eddraw .45s .25s ease forwards}
@keyframes eddraw{to{stroke-dashoffset:0}}
@keyframes edbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.ed-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.ed-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.ed-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.ed-rbtns{width:100%}
.ed-res .ed-go{margin-top:18px}
.ed-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.ed-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:edconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes edconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.ed-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:edspin .9s linear infinite}
@keyframes edspin{to{transform:rotate(360deg)}}

.ed-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:ednet .3s ease}
.ed-net.ok{border-color:#cfe8d8}
.ed-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.ed-net.ok .ed-net-i{background:#e8f5ed}
.ed-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.ed-net b{display:block;color:#b42318;font-size:12.5px}
.ed-net.ok b{color:#126b3f}
.ed-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes ednet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.ed-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.ed-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.ed-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.ed-stat-card.green{background:var(--p);border-color:#d6e8dc}
.ed-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.ed-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.ed-stat-card.gold strong{color:#7a5600}
.ed-stat-card.green strong{color:var(--g)}
.ed-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.ed-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.ed-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.ed-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.ed-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.ed-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.ed-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.ed-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.ed-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.ed-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.ed-chart-bar.current .ed-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.ed-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.ed-chart-bar.current .ed-chart-lbl{color:var(--g);font-weight:800}
.ed-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.ed-chart-bar:hover .ed-chart-tip,.ed-chart-bar.sel .ed-chart-tip{opacity:1}

.ed-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.ed-faq:last-child{border-bottom:0}
.ed-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.ed-faq summary::-webkit-details-marker{display:none}
.ed-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.ed-faq[open] summary:after{content:"−"}
.ed-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.ed-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.ed-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.ed-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.ed-drow span:first-child{color:#8b968f}
.ed-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.ed-drow.total strong{color:var(--g);font-size:14.5px}
.ed-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.ed-support:hover{background:#f8faf8}
.ed-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.ed-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.ed-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.ed-support>svg{color:#cbd5cd}

.ed-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.ed-receipt:before,.ed-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.ed-receipt:before{left:-6px;background-position:right 0}
.ed-receipt:after{right:-6px}
.ed-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.ed-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.ed-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.ed-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.ed-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.ed-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.ed-r-row:last-child{border-bottom:0}
.ed-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.ed-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.ed-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.ed-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.ed-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .ed-modal{padding:16px}
  .ed-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .ed-res{max-width:none}
  .ed-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .ed-card{padding:15px;border-radius:20px}
  .ed-hero{padding:16px 15px 17px;border-radius:20px}
  .ed-wbtns{grid-template-columns:1fr 1fr}
  .ed-w-main{grid-column:1/-1}
  .ed-it{flex-basis:calc((100% - 10px)/2)}
  .ed-fab span{display:none}
  .ed-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .ed-pstats{grid-template-columns:1fr 1fr}
  .ed-pstats .ed-pst:last-child{grid-column:1/-1}
  .ed-big{font-size:27px}
  .ed-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.ed *,.ed-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.ed-conf{display:none}}

/* ---- Education specifics (from education-plan.php) ---- */
.ed-term{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;padding:11px 13px;border-radius:14px;background:#ffffff14;border:1px solid #ffffff10;font-size:11.5px;font-weight:600;color:#ffffffc9}
.ed-term b{font:800 14px 'Plus Jakarta Sans','DM Sans',sans-serif;color:var(--y)}
.ed-plansrow{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.ed-plans-btn{position:relative;display:flex;align-items:center;gap:9px;width:100%;min-width:0;min-height:52px;padding:0 10px;border:1px solid var(--line);border-radius:14px;background:#fff;color:var(--ink);font:800 12px 'DM Sans',sans-serif;text-align:left;cursor:pointer;box-shadow:0 4px 12px -8px #12301f66;transition:background .15s,border-color .15s}
.ed-plans-btn:hover{background:var(--p);border-color:#d6e8dc}
.ed-plans-btn .ed-hic{width:30px;height:30px;flex:none;border-radius:10px;background:#fff3cf;color:#8a6200}
.ed-plans-btn .lbl{min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-plans-btn em{flex:none;min-width:22px;height:22px;display:grid;place-items:center;padding:0 7px;border-radius:99px;background:var(--y);color:#173d28;font:800 11px 'DM Sans',sans-serif;font-style:normal}
.ed-autosave .ed-money b{left:11px;font-size:13px}
.ed-goal-empty{display:flex;flex-direction:column;align-items:center;gap:10px;padding:22px 10px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}
.ed-goal{position:relative;padding:14px;border:1px solid var(--line);border-left:4px solid var(--g);border-radius:16px;background:#fff;transition:transform .2s}
.ed-goal.reached{border-color:#b58700;background:linear-gradient(180deg,#fffdf5,#fff)}
.ed-goal-top{display:flex;align-items:flex-start;gap:11px}
.ed-goal-emo{width:40px;height:40px;flex:none;display:grid;place-items:center;border-radius:12px;background:#f0f7f2;font-size:19px}
.ed-goal-main{min-width:0;flex:1}
.ed-goal-name{font-size:13px;font-weight:800;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-goal-school{margin-top:3px;color:var(--muted);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ed-goal-meta{margin-top:6px;font-size:10.5px;color:#66756b}
.ed-goal-badge{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449;white-space:nowrap}
.ed-goal-badge.due{background:#fff4d9;color:#9b6800}
.ed-goal-badge.reached{background:linear-gradient(135deg,#f4c542,#b58700);color:#fff}
.ed-milestone{position:absolute;top:-8px;right:12px;padding:3px 8px;border-radius:99px;font:800 9.5px 'DM Sans',sans-serif;background:linear-gradient(135deg,#f4c542,#b58700);color:#fff;letter-spacing:.03em}
.ed-goal.reached .ed-bar i{background:linear-gradient(90deg,#f4c542,#b58700)}
.ed-goal-legend{display:flex;justify-content:space-between;gap:10px;font-size:10.5px;color:#66756b}
.ed-goal-legend strong{color:var(--g);font:800 13px 'Plus Jakarta Sans','DM Sans',sans-serif;letter-spacing:-.02em}
.ed-goal-reached-note{margin-top:10px;padding:10px 12px;border-radius:10px;background:#fff8e6;color:#7a5600;font-size:11px;line-height:1.55;border:1px solid #f0e0b0}
.ed-goal-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:11px}
.ed-goal-acts button{padding:9px 13px;border:0;border-radius:10px;font:700 11px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.ed-goal-acts .p{background:var(--g);color:#fff}
.ed-goal-acts .p:hover{background:var(--gd)}
.ed-goal-acts .s{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.ed-goal-acts .s:hover{background:#e0f0e6}
.ed-goal-acts .x{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.ed-goal-acts .x:hover{background:#fdecea}
.ed-goal-acts .gold{background:#f4c542;color:#173d28}
.ed-goal-acts .gold:hover{background:#ffda69}
.ed-goal-acts form{margin:0}
.ed-autosave{margin-top:12px;padding:12px;border:1px dashed #cfe0d4;border-radius:12px;background:#f9fcf9}
.ed-autosave summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font:800 11.5px 'DM Sans',sans-serif;color:var(--g);cursor:pointer;list-style:none}
.ed-autosave summary::-webkit-details-marker{display:none}
.ed-autosave summary:after{content:"＋";color:var(--g);font-size:14px;line-height:1}
.ed-autosave[open] summary:after{content:"−"}
.ed-autosave .grid{margin-top:10px;display:grid;gap:8px}
.ed-autosave .row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ed-autosave .row>div{min-width:0}
.ed-autosave label{display:block;font-size:10.5px;font-weight:700;color:#55635a;margin-bottom:4px}
.ed-autosave .ed-field{min-height:40px;font-size:12.5px}
.ed-autosave .ed-field.money{padding-left:26px;font:700 14px 'Plus Jakarta Sans','DM Sans',sans-serif}
.ed-autosave .go{width:100%;min-height:42px;margin-top:4px;border:0;border-radius:10px;background:var(--g);color:#fff;font:800 12px 'DM Sans',sans-serif;cursor:pointer}
.ed-autosave .go:hover{background:var(--gd)}
.ed-autosave .freq{display:flex;flex-wrap:wrap;gap:6px}
.ed-autosave .freq label{margin:0;position:relative;display:inline-block}
.ed-autosave .freq input{position:absolute;opacity:0;inset:0;cursor:pointer}
.ed-autosave .freq span{display:inline-block;padding:7px 11px;border:1px solid var(--line);border-radius:10px;background:#fff;font-size:11px;font-weight:600;color:#55635a}
.ed-autosave .freq input:checked+span{border-color:var(--g);background:var(--p);color:var(--g);font-weight:800}
.ed-meta{font-size:10.5px;color:#66756b;line-height:1.6;margin-top:10px}
.ed-goal-form{display:grid;gap:10px}
.ed-goal-form label{display:block;font-size:11.5px;font-weight:700;margin-bottom:5px}
.ed-goal-form .row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ed-goal-form .row2>div{min-width:0}
.ed-goal-form .ed-money .ed-field{font-size:16px}
.ed-goal-form .role-pick{display:flex;flex-wrap:wrap;gap:6px}
.ed-goal-form .role-pick label{display:inline-block;margin:0;cursor:pointer;position:relative;text-align:center}
.ed-goal-form .role-pick input{position:absolute;opacity:0;inset:0;cursor:pointer}
.ed-goal-form .role-pick span{display:block;padding:8px 11px;border:1px solid var(--line);border-radius:10px;background:#fff;font-size:11px;font-weight:600;color:#55635a;transition:.15s}
.ed-goal-form .role-pick input:checked+span{border-color:var(--g);background:var(--p);color:var(--g);font-weight:800}
.ed-goal-form .role-pick input:focus-visible+span{outline:3px solid #a8d8ba;outline-offset:2px}
.ed-goal-form .go-form-err{display:none;margin-top:6px;padding:8px 11px;border-radius:9px;background:#fdecea;color:#b42318;font-size:11px;font-weight:600}
.ed-goal-form .go-form-err.show{display:block}
.ed-actions-row{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
.ed-actions-row button{padding:10px 14px;border:1px solid var(--line);border-radius:11px;background:#fff;color:var(--g);font:700 11.5px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.ed-actions-row button:hover{background:var(--p)}
.ed-actions-row button.primary{background:var(--g);border-color:var(--g);color:#fff}
.ed-actions-row button.primary:hover{background:var(--gd)}
.ed-stgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}
.ed-stc{padding:12px;border:1px solid var(--line);border-radius:14px;background:#f6f9f6;min-width:0}
.ed-stc small{display:block;font-size:10px;color:var(--muted)}
.ed-stc strong{display:block;margin-top:4px;font:800 14px 'Plus Jakarta Sans','DM Sans',sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ed-stc.wide{grid-column:1/-1}
.ed-col{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:5px;min-width:0}
.ed-col i{display:block;width:100%;max-width:36px;border-radius:7px 7px 3px 3px;background:linear-gradient(180deg,#0b6840,#07552f);min-height:3px}
.ed-col span{font-size:9.5px;color:var(--muted);font-weight:600}
.ed-col b{font-size:8.5px;color:var(--ink);font-weight:700;white-space:nowrap}
@media(max-width:380px){.ed-goal-form .row2,.ed-autosave .row{grid-template-columns:1fr}}
.ed-goalgrid{display:grid;grid-template-columns:1fr;gap:10px}
.ed-res-ico.ms{background:linear-gradient(135deg,#f4c542,#b58700)}
.ed-goal-form .go-form-err{display:none}
.ed-bars{display:flex;align-items:flex-end;gap:8px;height:120px;margin-top:10px;padding-top:6px}
.ed-faq p{white-space:pre-line}
.ed-plan.paused{border-left-color:#d5ddd8;background:#fff}
.ed-plan-sub b,.ed-meta b{color:var(--ink)}
select.ed-field{appearance:auto}
`
