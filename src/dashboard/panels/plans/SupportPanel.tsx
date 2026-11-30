import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, MouseEvent as RMouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'
import { API_URL } from '../../../api'
import { getToken } from '../../../auth'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Customer Support — React panel (same design language as the other panels)

   Complaints (plan → payment → issue), FAQ, recent complaints + history,
   and the full LIVE CHAT (conversation list, typing, attachments, reply /
   edit / delete, ended-chat notice, star rating) wired to the Node backend:
     /api/support/boot  /api/support/act  /api/support/ext

   Sends the member's login token with every request.

   Needs: nothing extra (no html2canvas / jspdf here).
   Header image(s): put yours in /public/images/ and list them in HEADER_IMAGES.
   ════════════════════════════════════════════════════════════════════════ */

/** Node backend (routes/support.ts). API_URL comes from VITE_API_URL in your .env. */
const SUPPORT_URL = API_URL + '/api/support/act'
const EXT_URL = API_URL + '/api/support/ext'
const BOOT_URL = API_URL + '/api/support/boot'
/** ← header illustration(s). The panel rotates through them (tap to switch). Missing files hide themselves. */
const HEADER_IMAGES = ['/images/customer1.png', '/images/customer2.png']

type Lang = 'en' | 'yo' | 'ig' | 'ha'
type Status = 'open' | 'in_progress' | 'resolved'

interface PlanDef { key: string; name: string; sub: string }
interface Txn { id: number | string; amount: number | string | null; date: string | null; label: string }
interface Ticket { id: number; ticket_code: string; category: string; plan_label: string; issue_type: string; transaction_ref: string; amount: number | string | null; txn_date: string | null; message: string | null; status: Status; created_at: string }
interface Boot { txns: Record<string, Txn[]>; all: Ticket[]; tickConv: Record<string, { id: number; status: string }> }
interface ChatInfo { id: number; status: string; subject: string; ticket: string; agent_name: string; agent_role: string; agent_typing: boolean; ended_by: string; rating: number | null }
interface ChatItem { id: number; subject: string; status: string; agent_name: string; ticket_code: string; last_ts: number; preview: string; unread: number }
interface FileInfo { name: string; size?: number; mime?: string; img: boolean; url: string }
interface Quote { id: number; name: string; text: string }
interface Msg { key: string; id: number; sender: 'user' | 'agent' | 'system'; text: string; ts: number; file?: FileInfo | null; reply?: Quote | null; deleted?: boolean; edited?: boolean; mine?: boolean; failed?: boolean; pending?: boolean }
interface ServerMsg { id: number; sender: 'user' | 'agent' | 'system'; text: string; ts: number; file: FileInfo | null }
interface SheetTarget { id: number | string; date: string | null; amount: number | string | null; label: string }

/* ─────────────────────────── static data (plans, issues, FAQ) */
const PLANS: PlanDef[] = [
  { key: 'small_small', name: 'Small Small', sub: 'Auto savings' },
  { key: 'fixed_plan', name: 'Fixed Plan', sub: 'Locked savings' },
  { key: 'special_plan', name: 'Special Plan', sub: 'Target savings' },
  { key: 'business', name: 'Business', sub: 'Start-up account' },
  { key: 'emergency', name: 'Emergency Fund', sub: 'Rainy day' },
  { key: 'education', name: 'Education', sub: 'School fees' },
  { key: 'rent_fund', name: 'Rent Fund', sub: 'Yearly rent' },
  { key: 'child_plan', name: 'Child Plan', sub: 'For your kids' },
  { key: 'loans', name: 'Loans', sub: 'Borrowed funds' },
  { key: 'withdrawals', name: 'Withdrawals', sub: 'Money out' },
]
const ICONS: Record<string, string> = {
  small_small: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M9 15l2 2 4-4"/>',
  fixed_plan: '<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/>',
  special_plan: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  business: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  emergency: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 9v6M9 12h6"/>',
  education: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>',
  rent_fund: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  child_plan: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  loans: '<rect x="2" y="6" width="20" height="12" rx="3"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>',
  withdrawals: '<path d="M7 17L17 7"/><path d="M9 7h8v8"/>',
}
const ISSUES: { key: string; title: string; desc: string }[] = [
  { key: 'not_funded', title: 'Successful but not funded', desc: 'Payment went through but my balance did not change' },
  { key: 'double_debit', title: 'Debited more than once', desc: 'I was charged twice for one payment' },
  { key: 'wrong_amount', title: 'Wrong amount credited', desc: 'The amount on my plan is not what I paid' },
  { key: 'pending', title: 'Still pending', desc: 'It has been processing for too long' },
  { key: 'other', title: 'Something else', desc: 'Tell us what happened in your own words' },
]
const FAQS: [string, string][] = [
  ['My payment was successful but my plan was not funded. What do I do?', 'Pick the plan, tap the specific payment, and choose "Successful but not funded". We will check it against our records and update the ticket status on this page.'],
  ['I already have a pending complaint. Can I submit the same complaint again?', 'Yes. If you select "Still pending" for the same transaction, it will update your existing open complaint instead of creating a duplicate. Our agents will see your latest message immediately.'],
  ['Where can I see all my past complaints?', 'Open the menu at the top right and tap "Complaint history", or tap "View all history" above your complaints list. From there you can chat with an agent about any past issue or report it again.'],
  ['The agent ended my chat, but I have a new issue. How do I chat again?', 'Tap the "Live chat" button. A notice will show that the old chat ended. Just tap "Start new chat" to begin a fresh conversation.'],
  ['How do I rate an agent after a chat?', 'When the agent requests a rating, a star popup will appear on your screen. Tap the stars, leave an optional comment, and submit.'],
  ['Can I edit or delete a message I sent in live chat?', 'Yes. Tap the small arrow on your sent message and choose "Edit" or "Delete". You can only edit your own messages within 15 minutes of sending them.'],
  ['What should I have ready before I report a payment issue?', 'Your payment receipt or bank alert, the exact amount, and the date. In live chat, you can attach a photo, PDF or Word file of the receipt.'],
  ['What happens after I submit a complaint?', 'You will get a ticket number (for example TAS-000123) and a confirmation popup. We will review it and update the status on this page.'],
]

/* ─────────────────────────── copy (EN complete; add yo / ig / ha keys as you translate — missing keys fall back to English) */
const EN: Record<string, string> = {
  menu: 'Menu', close: 'Close', retry: 'Retry', done: 'Done', setLang: 'Language', history: 'Complaint history',
  netT: 'No connection', netM: 'Your network connection failed. Check your internet and try again.', netBack: 'You are back online.', netErr: 'Network error. Check your connection and try again.',
  online: 'Support is online', heroT: 'How can we help today?', heroT2: 'Which payment?', heroSub: 'Pick the plan with the problem and we will find the payment.', liveChat: 'Live chat',
  s1: 'Plan', s2: 'Payment', s3: 'Issue',
  plansQ: 'Which plan is it about?', recentN: '{n} recent', noAct: 'No activity',
  payTitle: '{p} payments', changePlan: 'Change plan', tapPay: 'Tap the payment with the problem', mostRecent: 'Most recent first', noPay: 'No recent payments found.', generalBtn: 'File a general complaint', ref: 'Ref #',
  faqT: 'Frequently asked questions', recentC: 'Your recent complaints', viewAll: 'View all history', noC: 'No recent complaints found.', chatShort: 'Chat', prev: '← Prev', next: 'Next →', pageOf: 'Page {a} of {b}',
  wrong: 'What went wrong?', chooseBest: 'Choose the one that fits best.', generalIssue: 'General issue', writePh: 'Tell us what happened: when you paid, how much, and what you expected.', sendC: 'Send complaint', sending: 'Sending…', processing: 'Processing your request…',
  sentFail: 'Could not send. Please try again.', other10: 'Please describe the problem (at least 10 characters).',
  recvT: 'Complaint received', recvM: 'Thank you for submitting. We will review this and get back to you.', updT: 'Complaint updated', updM: 'We added your latest message to your existing open complaint.',
  histT: 'Complaint history', loading: 'Loading…', noHist: 'No past complaints found.', histFail: 'Could not load history.', chatAgent: 'Chat with agent', reportAgain: 'Report again',
  st_open: 'open', st_in_progress: 'in progress', st_resolved: 'resolved',
  chatT: 'Live chat', yourConvos: 'Your conversations', agentLbl: 'Support team', agentWith: '{n} (support)', waiting: 'Connecting you to an agent…', activeS: 'Active', endedS: 'Ended', waitingS: 'Waiting',
  noChats: 'No conversations yet.', newChat: 'Start new chat', backList: 'Back to conversations',
  typingL: 'typing…', typePh: 'Type your message…', endedPh: 'This chat has ended', attach: 'Attach a file', send: 'Send',
  closedT: 'Chat closed', closedM: 'This chat has ended. If you have a new issue or complaint, please start a new chat.',
  lateT: 'Sorry, it is taking longer than usual. Please submit your issue and an agent will reply to you soon.',
  replyTo: 'Replying to {n}', editing: 'Editing message', reply: 'Reply', edit: 'Edit', del: 'Delete', delConfirm: 'Delete this message for everyone?', deleted: 'This message was deleted', edited: 'edited', imgLoad: 'Image is loading, please wait…', attachment: '📎 Attachment', you: 'You', support: 'Support',
  delFail: 'Could not delete.', editFail: 'Could not edit.', notSent: 'Message not sent.', upFail: 'Upload failed. Check your connection.', startFail: 'Could not start chat.',
  rateT: 'Rate this chat', rateQ: 'How was your support experience?', ratePh: 'Optional comment…', rateBtn: 'Submit rating', rateSending: 'Submitting…', rateThanks: 'Thank you for your feedback!', rateFail: 'Could not submit rating.',
  now: 'just now',
}
const DICT: Record<Lang, Record<string, string>> = { en: EN, yo: {}, ig: {}, ha: {} }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const naira = (v: number | string | null | undefined) => '₦' + Number(v ?? 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })
const fdate = (s: string | null | undefined) => { if (!s) return ''; const d = new Date(String(s).replace(' ', 'T')); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) }
const fdateTime = (s: string) => { const d = new Date(String(s).replace(' ', 'T')); return isNaN(d.getTime()) ? '' : d.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) }
const ftime = (ts: number) => new Date(ts * 1000).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })
const nowTs = () => Math.floor(Date.now() / 1000)
const snip = (t: string, n = 70) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const wait = (ms: number) => new Promise<void>(r => window.setTimeout(r, ms))
const fileUrl = (u: string) => (/^(https?:)?\/\//.test(u) || u.startsWith('/') || u.startsWith('blob:') ? u : API_URL + u)
const ticketCode = (t: Ticket) => t.ticket_code || 'TAS-' + String(t.id).padStart(6, '0')
const issueKeyByTitle = (title: string) => ISSUES.find(i => i.title === title)?.key ?? ''

const authHeaders = (): Record<string, string> => { const t = getToken(); return t ? { Authorization: `Bearer ${t}` } : {} }
async function parseJson<T>(r: Response, url: string): Promise<T> {
  const text = await r.text()
  try { return JSON.parse(text) as T } catch {
    console.error(`[support] ${r.status} from ${url} was not JSON (is /api/support mounted and the server running?):`, text.slice(0, 200))
    throw new Error(`HTTP ${r.status}`)
  }
}
async function authGet<T = any>(url: string): Promise<T> {
  const r = await fetch(url, { headers: authHeaders() })
  return parseJson<T>(r, url)
}
async function callApi<T = any>(url: string, data: Record<string, string | number | Blob>): Promise<T> {
  const fd = new FormData()
  Object.entries(data).forEach(([k, v]) => fd.append(k, v as string | Blob))
  const r = await fetch(url, { method: 'POST', body: fd, headers: authHeaders() })
  return parseJson<T>(r, url)
}
const post = (data: Record<string, string | number | Blob>) => callApi(SUPPORT_URL, data)
const ext = (action: string, data: Record<string, string | number | Blob> = {}) => callApi(EXT_URL, { action, mode: 'user', ...data })

function makeBits() {
  if (reduce) return []
  const cols = ['#07552f', '#f4c542', '#0b6840', '#ffe08a', '#e0a800', '#ffffff']
  return Array.from({ length: 44 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 140
    return { x: Math.cos(a) * dist, y: Math.sin(a) * dist * 0.85 + 50, r: Math.random() * 720 - 360, bg: cols[i % cols.length], delay: Math.random() * 0.15, round: i % 3 === 0 }
  })
}

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 16, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}
function PlanIcon({ k, size = 26 }: { k: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[k] ?? ICONS.special_plan }} />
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
    <div className="sp-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`sp-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="sp-dhead"><h3>{title}</h3>{onClose && <button type="button" className="sp-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

/* ═══════════════════════════ component */
export default function SupportPanel() {
  const { toast } = useDashboard()

  /* general */
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [conn, setConn] = useState<null | 'off' | 'ok'>(null)
  const [boot, setBoot] = useState<Boot | null>(null)
  const [bootErr, setBootErr] = useState(false)
  const [unread, setUnread] = useState(0)
  const [tpage, setTpage] = useState(1)
  const [faqOpen, setFaqOpen] = useState<number | null>(null)
  const [art, setArt] = useState(0)

  /* complaint flow */
  const [view, setView] = useState<'plans' | 'txns'>('plans')
  const [plan, setPlan] = useState<PlanDef | null>(null)
  const [sheet, setSheet] = useState<SheetTarget | null | false>(false) // false = closed, null = general issue
  const [issue, setIssue] = useState('')
  const [message, setMessage] = useState('')
  const [formErr, setFormErr] = useState('')
  const [sending, setSending] = useState(false)
  const [okInfo, setOkInfo] = useState<null | { code: string; update: boolean; bits: ReturnType<typeof makeBits> }>(null)
  const [histOpen, setHistOpen] = useState(false)
  const [hist, setHist] = useState<Ticket[] | null | 'err'>(null)

  /* chat */
  const [chatOpen, setChatOpen] = useState(false)
  const [chatView, setChatView] = useState<'list' | 'thread'>('list')
  const [chatList, setChatList] = useState<ChatItem[]>([])
  const [chatBusy, setChatBusy] = useState(false)
  const [conv, setConv] = useState<ChatInfo | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [ended, setEnded] = useState(false)
  const [agentTyping, setAgentTyping] = useState(false)
  const [typingLate, setTypingLate] = useState(false)
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<Quote | null>(null)
  const [editing, setEditing] = useState<{ id: number } | null>(null)
  const [mmenu, setMmenu] = useState<{ m: Msg; top: number; left: number } | null>(null)
  const [rateOpen, setRateOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [rateNote, setRateNote] = useState('')
  const [rateBusy, setRateBusy] = useState(false)

  const cr = useRef({ convId: 0, last: 0, ids: new Set<number>(), mine: new Set<number>(), lastKey: 0, typingOn: false, sbusy: false, pbusy: false, seq: 0, typingTimer: 0 })
  const convRef = useRef<ChatInfo | null>(null)
  const draftRef = useRef('')
  const bodyRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  draftRef.current = draft

  const t = (k: string) => DICT[lang][k] ?? EN[k] ?? k
  const tf = (k: string, o: Record<string, string>) => Object.entries(o).reduce((s, [a, b]) => s.replace(`{${a}}`, b), t(k))
  const step = sheet !== false ? 3 : view === 'txns' ? 2 : 1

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

  /* menu: close on outside click */
  useEffect(() => {
    if (!menu) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) { setMenu(false); setLangOpen(false) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menu])

  /* message menu: close on any click */
  useEffect(() => {
    if (!mmenu) return
    const c = () => setMmenu(null)
    document.addEventListener('click', c)
    return () => document.removeEventListener('click', c)
  }, [mmenu])

  /* header image rotation */
  useEffect(() => {
    if (HEADER_IMAGES.length < 2) return
    const id = window.setInterval(() => setArt(a => (a + 1) % HEADER_IMAGES.length), 5000)
    return () => window.clearInterval(id)
  }, [art])

  /* ───────── load page data (Node API) */
  const loadBoot = useCallback(async () => {
    try {
      const j = await authGet<{ ok: boolean; txns: Record<string, Txn[]>; tickConv: Record<string, { id: number; status: string }>; tickets: Ticket[] }>(BOOT_URL)
      if (!j.ok) { console.error('[support] boot refused:', j); throw new Error('not signed in') }
      setBoot({ txns: j.txns ?? {}, all: j.tickets ?? [], tickConv: j.tickConv ?? {} })
      setBootErr(false)
      try { const u = await post({ action: 'chat_unread' }); if (u.ok) setUnread(u.unread) } catch { /* offline */ }
    } catch { setBootErr(true) }
  }, [])
  useEffect(() => { void loadBoot() }, [loadBoot])

  /* unread badge while the chat is closed */
  useEffect(() => {
    if (chatOpen || !boot) return
    const id = window.setInterval(async () => { try { const j = await post({ action: 'chat_unread' }); if (j.ok) setUnread(j.unread) } catch { /* offline */ } }, 30000)
    return () => window.clearInterval(id)
  }, [chatOpen, boot])

  /* ───────── complaint flow */
  const pickPlan = (p: PlanDef) => { setPlan(p); setView('txns'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const backToPlans = () => { setView('plans'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const openSheet = (tx: SheetTarget | null, preIssue = '', preMsg = '') => { setSheet(tx); setIssue(preIssue); setMessage(preMsg); setFormErr('') }
  const closeSheet = () => setSheet(false)
  const canSend = !!issue && (issue !== 'other' || message.trim().length >= 10) && !sending

  const submitComplaint = async (e: FormEvent) => {
    e.preventDefault()
    if (!plan || !canSend) return
    setSending(true); setFormErr('')
    const t0 = Date.now()
    try {
      const j = await post({ action: 'submit_complaint', category: plan.key, issue, txn_id: sheet ? String(sheet.id) : '0', message })
      const el = Date.now() - t0
      if (el < 1200) await wait(1200 - el)
      if (j.ok) { setSheet(false); setOkInfo({ code: j.ticket, update: !!j.is_update, bits: makeBits() }) }
      else setFormErr(j.dup ? `${j.error} Ticket: ${j.dup}` : (j.error || t('sentFail')))
    } catch {
      const el = Date.now() - t0
      if (el < 1200) await wait(1200 - el)
      setFormErr(t('netErr'))
    }
    setSending(false)
  }
  const finishOk = () => { setOkInfo(null); setView('plans'); setPlan(null); setTpage(1); void loadBoot() }

  /* ───────── history */
  const openHistory = async () => {
    setMenu(false); setHistOpen(true); setHist(null)
    try {
      const j = await authGet<{ ok: boolean; tickets: Ticket[] }>(BOOT_URL)
      setHist(j.ok ? (j.tickets as Ticket[]) : 'err')
    } catch { setHist('err') }
  }
  const reportAgain = (tk: Ticket) => {
    const p = PLANS.find(x => x.key === tk.category) ?? { key: tk.category, name: tk.plan_label, sub: '' }
    setHistOpen(false); setPlan(p); setView('txns')
    openSheet({ id: tk.transaction_ref || 0, date: tk.txn_date, amount: tk.amount, label: tk.plan_label }, issueKeyByTitle(tk.issue_type), tk.message ?? '')
  }

  /* ───────── chat engine */
  const setConvBoth = (c: ChatInfo | null) => { convRef.current = c; setConv(c) }
  const clearComposer = (keepText = false) => { setReplyTo(null); setEditing(null); if (!keepText) setDraft('') }

  const toMsg = (m: ServerMsg): Msg => ({ key: 's' + m.id, id: m.id, sender: m.sender, text: m.text, ts: m.ts, file: m.file ? { ...m.file, url: fileUrl(m.file.url) } : null, mine: m.sender === 'user' && cr.current.mine.has(m.id) })

  const ingest = useCallback((list: ServerMsg[]) => {
    const c = cr.current
    const fresh: Msg[] = []
    list.forEach(m => {
      if (m.id && c.ids.has(m.id)) return
      if (m.id) { c.ids.add(m.id); c.last = Math.max(c.last, m.id) }
      if (m.sender === 'system' && m.text === 'RATE_REQUEST') { if (convRef.current && !convRef.current.rating) setRateOpen(true); return }
      fresh.push(toMsg(m))
    })
    if (fresh.length) setMsgs(prev => [...prev, ...fresh])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applySync = useCallback((j: any) => {
    cr.current.mine = new Set<number>(j.mine || [])
    const meta = new Map<number, any>((j.meta || []).map((x: any) => [x.id, x]))
    setMsgs(prev => prev.map(m => {
      if (!m.id) return m
      let n = m
      const x = meta.get(m.id)
      if (x) {
        if (x.deleted) n = { ...m, deleted: true, text: '', file: null, reply: null, edited: false }
        else {
          if (x.edited) n = { ...n, edited: true, text: x.text != null ? x.text : n.text }
          if (x.reply) n = { ...n, reply: x.reply }
        }
      }
      const mine = n.sender === 'user' && !n.deleted && cr.current.mine.has(n.id)
      return mine === !!n.mine ? n : { ...n, mine }
    }))
  }, [])

  const pollNow = useCallback(async () => {
    const c = cr.current
    if (!c.convId || c.pbusy) return
    c.pbusy = true; const cid = c.convId
    try {
      const p = await post({ action: 'chat_poll', conv_id: cid, after: c.last })
      if (p.ok && c.convId === cid) { setConvBoth(p.conv); ingest(p.messages); setEnded(p.conv.status === 'ended') }
    } catch { /* offline */ } finally { c.pbusy = false }
  }, [ingest])

  const syncTick = useCallback(async () => {
    const c = cr.current
    if (!c.convId || c.sbusy) return
    c.sbusy = true; const cid = c.convId
    try {
      const typing = (c.lastKey && Date.now() - c.lastKey < 3000 && draftRef.current.trim()) ? 1 : 0
      if (!typing) c.typingOn = false
      const j = await ext('sync', { conv_id: cid, typing })
      if (c.convId !== cid) return
      if (j.ok) {
        applySync(j); setEnded(!!j.ended)
        if (j.typing) {
          setAgentTyping(true); setTypingLate(false)
          window.clearTimeout(c.typingTimer)
          c.typingTimer = window.setTimeout(() => { setAgentTyping(false); setTypingLate(true) }, 10 * 60 * 1000)
        } else setAgentTyping(false)
        if (j.last_id > c.last) void pollNow()
      }
    } catch { /* offline */ } finally { c.sbusy = false }
  }, [applySync, pollNow])

  /* polling loops live only while a thread is open */
  useEffect(() => {
    if (!chatOpen || chatView !== 'thread' || !conv?.id) return
    const a = window.setInterval(() => { void syncTick() }, 1500)
    const b = window.setInterval(() => { void pollNow() }, 8000)
    return () => { window.clearInterval(a); window.clearInterval(b) }
  }, [chatOpen, chatView, conv?.id, syncTick, pollNow])

  /* keep the thread scrolled to the newest message */
  useEffect(() => { const b = bodyRef.current; if (b) b.scrollTop = b.scrollHeight }, [msgs.length, agentTyping, ended, chatView])

  const refreshList = async () => { try { const j = await post({ action: 'chat_list' }); if (j.ok) { setChatList(j.chats || []); return (j.chats || []) as ChatItem[] } } catch { /* offline */ } return [] as ChatItem[] }

  const showThread = async (id: number) => {
    const c = cr.current
    c.convId = 0; setChatView('thread'); setMsgs([]); setAgentTyping(false); setTypingLate(false); setChatBusy(true)
    try {
      const j = await post({ action: 'chat_open', conv_id: id })
      if (!j.ok) { toast(j.error || t('startFail')); setChatView('list'); return }
      c.convId = id; c.last = 0; c.ids.clear(); c.mine.clear()
      setConvBoth(j.conv); setEnded(j.conv.status === 'ended'); clearComposer(); setMsgs([])
      ingest(j.messages)
      void syncTick()
    } catch { toast(t('netErr')); setChatView('list') } finally { setChatBusy(false) }
  }

  const startNewChat = async (ticket?: string) => {
    setChatBusy(true)
    try {
      const j = await post(ticket ? { action: 'chat_start', ticket } : { action: 'chat_start' })
      if (j.ok) await showThread(j.conv_id); else toast(j.error || t('startFail'))
    } catch { toast(t('netErr')) } finally { setChatBusy(false) }
  }

  const openChat = async (ticket?: string) => {
    setChatOpen(true); setChatView('list'); setUnread(0); setMenu(false)
    setChatBusy(true)
    try {
      const chats = await refreshList()
      if (ticket) {
        const known = boot?.tickConv[ticket]
        if (known) { await showThread(known.id); return }
        await startNewChat(ticket); return
      }
      const active = chats.find(x => x.status !== 'ended') ?? chats[0]
      if (active) await showThread(active.id)
      else await startNewChat()
    } catch { toast(t('netErr')) } finally { setChatBusy(false) }
  }

  const closeChat = () => {
    cr.current.convId = 0
    setChatOpen(false); setMmenu(null); setRateOpen(false)
    window.clearTimeout(cr.current.typingTimer)
  }
  const backToList = () => { cr.current.convId = 0; setChatView('list'); setConvBoth(null); void refreshList() }

  /* composer */
  const onDraft = (v: string) => {
    setDraft(v)
    const c = cr.current
    c.lastKey = Date.now()
    if (!c.typingOn) { c.typingOn = true; void syncTick() }
  }
  const startReply = (m: Msg) => {
    if (editing) clearComposer()
    setReplyTo({ id: m.id, name: m.sender === 'user' ? t('you') : t('support'), text: snip(m.text || t('attachment')) })
    taRef.current?.focus()
  }
  const startEdit = (m: Msg) => { setReplyTo(null); setEditing({ id: m.id }); setDraft(m.text); taRef.current?.focus() }
  const delMsg = async (m: Msg) => {
    if (!convRef.current || !window.confirm(t('delConfirm'))) return
    try {
      const j = await ext('delete', { conv_id: convRef.current.id, msg_id: m.id })
      if (j.ok) setMsgs(p => p.map(x => (x.id === m.id ? { ...x, deleted: true, text: '', file: null, reply: null, mine: false } : x)))
      else toast(j.error || t('delFail'))
    } catch { toast(t('netErr')) }
  }
  const openMsgMenu = (m: Msg, e: RMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    let top = r.bottom + 4
    if (top + 130 > window.innerHeight - 8) top = r.top - 134
    setMmenu({ m, top: Math.max(8, top), left: Math.max(8, Math.min(window.innerWidth - 148, r.right - 140)) })
  }
  const jumpTo = (id: number) => {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash')
  }

  const sendMsg = async (e?: FormEvent) => {
    e?.preventDefault()
    const text = draft.trim(), c = cr.current, cv = convRef.current
    if (!text || !cv || ended) return
    if (editing) {
      const ed = editing; clearComposer()
      try {
        const j = await ext('edit', { conv_id: cv.id, msg_id: ed.id, text })
        if (j.ok) setMsgs(p => p.map(x => (x.id === ed.id ? { ...x, text, edited: true } : x)))
        else toast(j.error || t('editFail'))
      } catch { toast(t('netErr')) }
      return
    }
    const rp = replyTo; clearComposer(); c.lastKey = 0
    const key = 'l' + (++c.seq)
    setMsgs(p => [...p, { key, id: 0, sender: 'user', text, ts: nowTs(), reply: rp, mine: true, pending: true }])
    try {
      const j = rp ? await ext('reply', { conv_id: cv.id, reply_to: rp.id, message: text }) : await post({ action: 'chat_send', conv_id: cv.id, message: text })
      if (j.ok && j.id) {
        if (c.ids.has(j.id)) setMsgs(p => p.filter(x => x.key !== key)) // the poll already delivered it
        else { c.ids.add(j.id); c.mine.add(j.id); setMsgs(p => p.map(x => (x.key === key ? { ...x, id: j.id, pending: false, mine: true } : x))) }
      } else {
        setMsgs(p => p.map(x => (x.key === key ? { ...x, failed: true, pending: false } : x)))
        toast(j.error || t('notSent'))
      }
    } catch { setMsgs(p => p.map(x => (x.key === key ? { ...x, failed: true, pending: false } : x))) }
  }

  const onFile = async (file: File | undefined) => {
    const c = cr.current, cv = convRef.current
    if (!file || !cv) return
    const isImg = file.type.startsWith('image/')
    const key = 'l' + (++c.seq)
    const preview = isImg ? URL.createObjectURL(file) : '#'
    setMsgs(p => [...p, { key, id: 0, sender: 'user', text: '', ts: nowTs(), file: { name: file.name, img: isImg, url: preview }, mine: true, pending: true }])
    try {
      const j = await post({ action: 'chat_upload', conv_id: cv.id, file })
      setMsgs(p => p.filter(x => x.key !== key))
      if (j.ok) ingest([j.msg]); else toast('Upload failed: ' + (j.error || ''))
    } catch { setMsgs(p => p.filter(x => x.key !== key)); toast(t('upFail')) }
    if (isImg) URL.revokeObjectURL(preview)
    if (fileRef.current) fileRef.current.value = ''
  }

  const submitRate = async () => {
    if (!rating || !convRef.current) return
    setRateBusy(true)
    try {
      const j = await ext('rate', { conv_id: convRef.current.id, rating, note: rateNote })
      if (j.ok) { setRateOpen(false); setConvBoth({ ...convRef.current, rating }); toast(t('rateThanks')) }
      else toast(j.error || t('rateFail'))
    } catch { toast(t('rateFail')) }
    setRateBusy(false)
  }

  const chooseLang = (l: Lang) => { setLang(l); write('tas_lang', l); setLangOpen(false); setMenu(false) }

  /* ═════════ render */
  const PER = 5
  const pages = Math.max(1, Math.ceil((boot?.all.length ?? 0) / PER))
  const tickets = (boot?.all ?? []).slice((tpage - 1) * PER, tpage * PER)
  return (
    <div className="sp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="sp-hero">
        <div className="sp-deco" />
        <div className="sp-hero-body">
          <div className="sp-copy">
            <span className="sp-tag">{t('online')}</span>
            <h1>{view === 'plans' ? t('heroT') : t('heroT2')}</h1>
            <p>{t('heroSub')}</p>
            <button type="button" className="sp-herochat" onClick={() => void openChat()}>{t('liveChat')}</button>
          </div>
          {HEADER_IMAGES.length > 0 && (
            <div className="sp-art" onClick={() => setArt(a => (a + 1) % HEADER_IMAGES.length)} aria-hidden="true">
              {HEADER_IMAGES.map((src, i) => <div key={src} className={`sp-art-s${i === art ? ' on' : ''}`}><img src={src} alt="" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /></div>)}
            </div>
          )}
        </div>
        <div className="sp-steps" aria-label="Progress">
          {[1, 2, 3].map(n => (
            <span key={n} style={{ display: 'contents' }}>
              <div className={`sp-step${step === n ? ' on' : step > n ? ' done' : ''}`}><i>{step > n ? '✓' : n}</i>{t('s' + n)}</div>
              {n < 3 && <div className={`sp-bar${step > n ? ' full' : ''}`}><b /></div>}
            </span>
          ))}
        </div>
      </section>

      {bootErr && <div className="sp-err" style={{ marginTop: 14 }}>{t('netErr')} <button type="button" className="sp-link" onClick={() => void loadBoot()}>{t('retry')}</button></div>}

      {/* plans */}
      {view === 'plans' && (
        <section className="sp-view" key="plans">
          <div className="sp-sech"><h2>{t('plansQ')}</h2></div>
          <div className="sp-grid">
            {PLANS.map(p => {
              const n = boot?.txns[p.key]?.length ?? 0
              return (
                <button type="button" key={p.key} className="sp-pc" onClick={() => pickPlan(p)}>
                  <span className={`sp-pcn${n ? '' : ' zero'}`}>{n ? tf('recentN', { n: String(n) }) : t('noAct')}</span>
                  <span className="sp-orb"><PlanIcon k={p.key} /></span>
                  <span className="sp-pctx"><b>{p.name}</b><span>{p.sub}</span></span>
                </button>
              )
            })}
          </div>

          <div className="sp-faqwrap">
            <h3>{t('faqT')}</h3>
            {FAQS.map(([q, a], i) => (
              <div className={`sp-faq${faqOpen === i ? ' open' : ''}`} key={i}>
                <button type="button" className="sp-faqq" aria-expanded={faqOpen === i} onClick={() => setFaqOpen(faqOpen === i ? null : i)}>
                  <span>{q}</span>
                  <i className="sp-faqi"><Ic size={14} sw={3}><path d="M12 5v14M5 12h14" /></Ic></i>
                </button>
                <div className="sp-faqa"><div><p>{a}</p></div></div>
              </div>
            ))}
          </div>

          <div className="sp-twrap">
            <div className="sp-trow"><h3>{t('recentC')}</h3><button type="button" className="sp-link" onClick={() => void openHistory()}>{t('viewAll')}</button></div>
            {tickets.length === 0 ? <p className="sp-none">{t('noC')}</p> : tickets.map(tk => {
              const code = ticketCode(tk), tc = boot?.tickConv[code]
              return (
                <div className="sp-titem" key={tk.id}>
                  <div>
                    <b>{tk.issue_type}</b>
                    <span className="m">{tk.plan_label || 'Support'} · {code} · <strong>{fdateTime(tk.created_at)}</strong></span>
                  </div>
                  <div className="sp-tr">
                    <span className={`sp-pill ${tk.status}`}>{t('st_' + tk.status)}</span>
                    <button type="button" className={`sp-tchat ${tc?.status ?? ''}`} onClick={() => void openChat(code)}><i />{t('chatShort')}</button>
                  </div>
                </div>
              )
            })}
            {pages > 1 && (
              <div className="sp-pager">
                {tpage > 1 && <button type="button" onClick={() => setTpage(tpage - 1)}>{t('prev')}</button>}
                <span>{tf('pageOf', { a: String(tpage), b: String(pages) })}</span>
                {tpage < pages && <button type="button" onClick={() => setTpage(tpage + 1)}>{t('next')}</button>}
              </div>
            )}
          </div>
        </section>
      )}

      {/* payments of the chosen plan */}
      {view === 'txns' && plan && (
        <section className="sp-view" key="txns">
          <div className="sp-sech"><h2>{tf('payTitle', { p: plan.name })}</h2><button type="button" className="sp-chip" onClick={backToPlans}>{t('changePlan')}</button></div>
          <div className="sp-txcard">
            <div className="sp-txhead"><span className="sp-orb"><PlanIcon k={plan.key} /></span><div><b>{t('tapPay')}</b><span>{t('mostRecent')}</span></div></div>
            {(boot?.txns[plan.key] ?? []).length === 0 ? (
              <div className="sp-empty">{t('noPay')}<br /><br /><button type="button" className="sp-gen" onClick={() => openSheet(null)}>{t('generalBtn')}</button></div>
            ) : (boot?.txns[plan.key] ?? []).map(tx => (
              <button type="button" className="sp-txn" key={String(tx.id)} onClick={() => openSheet({ id: tx.id, date: tx.date, amount: tx.amount, label: tx.label })}>
                <div><b>{tx.label}</b><span>{fdate(tx.date)} · {t('ref')}{tx.id}</span></div>
                <div className="amt">{naira(tx.amount)}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="sp-m">
          <div className="sp-dd sp-dd-pin" ref={menuRef}>
            <button type="button" className={`sp-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`sp-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="sp-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="sp-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`sp-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="sp-hitem" role="menuitem" onClick={() => void openHistory()}>
                <span className="sp-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          <button type="button" className="sp-fab" onClick={() => void openChat()} aria-label={t('liveChat')}>
            <i><Ic size={17} sw={2.2}><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5Z" /></Ic></i><span>{t('liveChat')}</span>
            {unread > 0 && <em>{unread}</em>}
          </button>

          {/* issue form */}
          <Modal open={sheet !== false && !!plan} onClose={closeSheet} title={t('wrong')} closeLabel={t('close')}>
            <form className="sp-dbody" onSubmit={submitComplaint} autoComplete="off" style={{ paddingTop: 14 }}>
              <p className="sp-sub">{t('chooseBest')}</p>
              {plan && (
                <div className="sp-ctx">
                  <div><b>{plan.name}</b><span>{sheet ? `${fdate(sheet.date)} · ${t('ref')}${sheet.id}` : t('generalIssue')}</span></div>
                  <div className="a">{sheet && sheet.amount != null && sheet.amount !== '' ? naira(sheet.amount) : ''}</div>
                </div>
              )}
              {ISSUES.map(i => (
                <label key={i.key} className={`sp-opt${issue === i.key ? ' sel' : ''}`}>
                  <input type="radio" name="issue" value={i.key} checked={issue === i.key} onChange={() => { setIssue(i.key); setFormErr('') }} />
                  <span className="dot" /><span><b>{i.title}</b><span className="d">{i.desc}</span></span>
                </label>
              ))}
              <div className={`sp-formbox${issue === 'other' ? ' open' : ''}`}><div>
                <textarea maxLength={1000} placeholder={t('writePh')} value={message} onChange={e => setMessage(e.target.value)} aria-label={t('writePh')} />
              </div></div>
              {issue === 'other' && message.trim().length < 10 && message.length > 0 && <p className="sp-help">{t('other10')}</p>}
              {formErr && <div className="sp-err" role="alert">{formErr}</div>}
              <button type="submit" className="sp-go" disabled={!canSend}>{sending ? t('sending') : t('sendC')}</button>
            </form>
          </Modal>

          {/* complaint received */}
          <Modal open={!!okInfo} className="sp-res">
            {okInfo && (
              <>
                <div className="sp-conf">{okInfo.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className="sp-resico"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="sp-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
                <h3>{okInfo.update ? t('updT') : t('recvT')}</h3>
                <p>{okInfo.update ? t('updM') : t('recvM')}</p>
                <span className="sp-code">{okInfo.code}</span>
                <button type="button" className="sp-go" autoFocus onClick={finishOk}>{t('done')}</button>
              </>
            )}
          </Modal>

          {/* processing */}
          <Modal open={sending} className="sp-res"><div className="sp-spin" /><h3>{t('processing')}</h3></Modal>

          {/* history */}
          <Modal open={histOpen} onClose={() => setHistOpen(false)} title={t('histT')} closeLabel={t('close')}>
            <div className="sp-dbody" style={{ padding: '12px 16px 18px' }}>
              {hist === null && <p className="sp-none">{t('loading')}</p>}
              {hist === 'err' && <p className="sp-none" style={{ color: '#b42318' }}>{t('histFail')}</p>}
              {Array.isArray(hist) && hist.length === 0 && <p className="sp-none">{t('noHist')}</p>}
              {Array.isArray(hist) && hist.map(tk => (
                <div className="sp-hticket" key={tk.id}>
                  <h4>{tk.issue_type}</h4>
                  <div className="meta"><span>{tk.plan_label}</span> · <span>{ticketCode(tk)}</span> · <span className={`sp-pill ${tk.status}`}>{t('st_' + tk.status)}</span></div>
                  {tk.message && <div className="note">“{tk.message}”</div>}
                  <div className="acts">
                    <button type="button" className="chat" onClick={() => { setHistOpen(false); void openChat(ticketCode(tk)) }}>{t('chatAgent')}</button>
                    <button type="button" className="rep" onClick={() => reportAgain(tk)}>{t('reportAgain')}</button>
                  </div>
                </div>
              ))}
            </div>
          </Modal>

          {/* LIVE CHAT */}
          <Modal open={chatOpen} onClose={closeChat} className="sp-chatdlg">
            <div className="sp-chath">
              {chatView === 'thread' && <button type="button" className="sp-ibtn" onClick={backToList} aria-label={t('backList')}><Ic size={18} sw={2.6}><path d="m15 6-6 6 6 6" /></Ic></button>}
              <div className="sp-av" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="48" r="20" fill="#fff" opacity=".95" /><path d="M22 112c3-24 20-36 38-36s35 12 38 36z" fill="#fff" opacity=".95" /><path d="M36 50a24 24 0 0 1 48 0" fill="none" stroke="#f4c542" strokeWidth="6" strokeLinecap="round" /><rect x="28" y="46" width="9" height="16" rx="4.5" fill="#f4c542" /><rect x="83" y="46" width="9" height="16" rx="4.5" fill="#f4c542" /><path d="M87 62c0 10-8 14-18 14" fill="none" stroke="#f4c542" strokeWidth="4" strokeLinecap="round" /></svg></div>
              <div className="sp-ht">
                <b>{chatView === 'thread' && conv?.agent_name ? tf('agentWith', { n: conv.agent_name }) : t('chatT')}</b>
                <span><i />{chatView === 'thread' ? (ended ? t('endedS') : conv?.status === 'waiting' ? t('waiting') : conv?.agent_name ? t('activeS') : t('waiting')) : t('yourConvos')}</span>
              </div>
              <button type="button" className="sp-ibtn" onClick={closeChat} aria-label={t('close')}><Ic size={18} sw={2.6}><path d="M6 6l12 12M18 6 6 18" /></Ic></button>
            </div>

            {chatView === 'list' ? (
              <div className="sp-clist">
                {chatBusy && chatList.length === 0 && <p className="sp-none">{t('loading')}</p>}
                {!chatBusy && chatList.length === 0 && <p className="sp-none">{t('noChats')}</p>}
                {chatList.map(c => (
                  <button type="button" className="sp-citem" key={c.id} onClick={() => void showThread(c.id)}>
                    <span className={`dot ${c.status}`} />
                    <div><b>{c.ticket_code ? `${c.subject} · ${c.ticket_code}` : c.subject}</b><span>{c.preview || (c.status === 'waiting' ? t('waiting') : '—')}</span></div>
                    <div className="r"><small>{ftime(c.last_ts)}</small>{c.unread > 0 && <em>{c.unread}</em>}</div>
                  </button>
                ))}
                <button type="button" className="sp-go" onClick={() => void startNewChat()} disabled={chatBusy}>{t('newChat')}</button>
              </div>
            ) : (
              <>
                <div className="sp-chatb" ref={bodyRef} aria-live="polite">
                  {chatBusy && msgs.length === 0 && <p className="sp-none">{t('loading')}</p>}
                  {msgs.map(m => m.sender === 'system'
                    ? <div className="sp-sys" key={m.key}>{m.text}</div>
                    : (
                      <div key={m.key} data-mid={m.id || undefined} className={`sp-msg ${m.sender === 'user' ? 'me' : 'them'}${m.deleted ? ' gone' : ''}${m.failed ? ' fail' : ''}${m.pending ? ' pend' : ''}`}>
                        {m.id > 0 && !m.deleted && <button type="button" className="mx" aria-label="Message options" onClick={e => openMsgMenu(m, e)}><Ic size={14} sw={2.6}><path d="m6 9 6 6 6-6" /></Ic></button>}
                        {m.reply && !m.deleted && <div className="quote" onClick={() => jumpTo(m.reply!.id)}><b>{m.reply.name}</b><span>{m.reply.text}</span></div>}
                        <div className="mb">
                          {m.deleted ? <i>{t('deleted')}</i> : (
                            <>
                              {m.file?.img && <img className="pic" src={m.file.url} alt={m.file.name} />}
                              {m.file && !m.file.img && <a className="fileline" href={m.file.url} target="_blank" rel="noreferrer">📎 {m.file.name}</a>}
                              {m.file?.img && m.pending && <div className="imgload">{t('imgLoad')}</div>}
                              {m.text && <div className="tx">{m.text}</div>}
                            </>
                          )}
                        </div>
                        <div className="meta">{m.edited && !m.deleted && <em>{t('edited')}</em>}<span>{ftime(m.ts)}</span></div>
                      </div>
                    ))}
                  {agentTyping && <div className="sp-typing"><span /><span /><span /><em>{t('typingL')}</em></div>}
                  {typingLate && !agentTyping && <div className="sp-late">{t('lateT')}</div>}
                </div>

                {(replyTo || editing) && (
                  <div className="sp-rbar">
                    <div><b>{editing ? t('editing') : tf('replyTo', { n: replyTo?.name ?? '' })}</b><span>{editing ? snip(draft) : replyTo?.text}</span></div>
                    <button type="button" aria-label={t('close')} onClick={() => clearComposer(!editing)}>×</button>
                  </div>
                )}

                {ended ? (
                  <div className="sp-endnote">
                    <Ic size={40} sw={2}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Ic>
                    <h4>{t('closedT')}</h4><p>{t('closedM')}</p>
                    <button type="button" onClick={() => void startNewChat()}>{t('newChat')}</button>
                  </div>
                ) : (
                  <form className="sp-chatf" onSubmit={sendMsg}>
                    <input ref={fileRef} type="file" hidden accept="image/*,.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx" onChange={e => void onFile(e.target.files?.[0])} />
                    <button type="button" className="cbtn att" aria-label={t('attach')} onClick={() => fileRef.current?.click()}><Ic size={20} sw={2.2}><path d="m21 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6L15 6.5" /></Ic></button>
                    <textarea ref={taRef} rows={1} maxLength={1000} placeholder={t('typePh')} value={draft} aria-label={t('typePh')}
                      onChange={e => onDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Escape' && (editing || replyTo)) clearComposer(!editing)
                        if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); void sendMsg() }
                      }} />
                    <button type="submit" className="cbtn snd" aria-label={t('send')} disabled={!draft.trim()}><Ic size={20} sw={2.2}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></Ic></button>
                  </form>
                )}
              </>
            )}
          </Modal>

          {/* message menu */}
          {mmenu && (
            <div className="sp-mmenu" style={{ top: mmenu.top, left: mmenu.left }} onClick={e => e.stopPropagation()}>
              {!mmenu.m.deleted && <button type="button" className="mi" onClick={() => { startReply(mmenu.m); setMmenu(null) }}>{t('reply')}</button>}
              {mmenu.m.mine && !!mmenu.m.text && <button type="button" className="mi" onClick={() => { startEdit(mmenu.m); setMmenu(null) }}>{t('edit')}</button>}
              {mmenu.m.mine && <button type="button" className="mi dng" onClick={() => { void delMsg(mmenu.m); setMmenu(null) }}>{t('del')}</button>}
            </div>
          )}

          {/* rating */}
          <Modal open={rateOpen} onClose={() => setRateOpen(false)} className="sp-res">
            <h3>{t('rateT')}</h3><p>{t('rateQ')}</p>
            <div className="sp-stars" role="radiogroup" aria-label={t('rateT')}>
              {[1, 2, 3, 4, 5].map(v => <button type="button" role="radio" aria-checked={rating === v} aria-label={`${v}`} key={v} className={v <= rating ? 'on' : ''} onClick={() => setRating(v)}>★</button>)}
            </div>
            <input className="sp-field" placeholder={t('ratePh')} maxLength={250} value={rateNote} onChange={e => setRateNote(e.target.value)} aria-label={t('ratePh')} />
            <button type="button" className="sp-go" disabled={!rating || rateBusy} onClick={() => void submitRate()}>{rateBusy ? t('rateSending') : t('rateBtn')}</button>
          </Modal>

          {/* network banner */}
          {conn && (
            <div className={`sp-net${conn === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="sp-net-i">{conn === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with sp- */
const CSS = `
.sp,.sp-m{--g:#07552f;--gd:#043d22;--gl:#0b6840;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.sp{max-width:760px;margin:0 auto;padding-bottom:100px}
.sp *,.sp-m *{box-sizing:border-box}
.sp h1,.sp h2,.sp h3,.sp h4,.sp-m h3,.sp-m h4{margin:0}
.sp button,.sp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent;cursor:pointer}
.sp button:focus-visible,.sp-m button:focus-visible,.sp-m input:focus-visible,.sp-m textarea:focus-visible,.sp-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}
.sp-link{border:0;background:none;color:var(--g);font:800 12px 'DM Sans',sans-serif;text-decoration:underline}

.sp-dd{position:relative}
.sp-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.sp-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.sp-burger i,.sp-burger i:before,.sp-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.sp-burger i{position:relative}
.sp-burger i:before,.sp-burger i:after{content:"";position:absolute;left:0}
.sp-burger i:before{top:-6px}.sp-burger i:after{top:6px}
.sp-burger.on{background:var(--yl);border-color:var(--yb)}
.sp-burger.on i{background:transparent}
.sp-burger.on i:before{top:0;transform:rotate(45deg)}
.sp-burger.on i:after{top:0;transform:rotate(-45deg)}
.sp-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.sp-hpanel.open{opacity:1;visibility:visible;transform:none}
.sp-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left}
.sp-hitem:hover{background:var(--p)}
.sp-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.sp-hic.y{background:#fff3cf;color:#8a6200}
.sp-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.sp-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.sp-menu.open{display:grid}
.sp-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif}
.sp-menu button:hover{background:var(--p);color:var(--g)}
.sp-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

/* hero */
.sp-hero{position:relative;padding:18px 18px 22px;border-radius:22px;background:#fff;color:var(--ink);box-shadow:0 14px 34px #07552f1f,0 2px 6px #07552f0f}
.sp-hero:before{content:"";position:absolute;inset:0;border-radius:inherit;padding:3px;pointer-events:none;z-index:2;background:conic-gradient(from var(--a),#07552f,#f4c542,#ffe08a,#0b6840,#07552f);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:sproll 5s linear infinite}
.sp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.sp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #07552f1f;border-radius:50%;box-shadow:0 0 0 20px #07552f08,0 0 0 45px #07552f05}
.sp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54233,transparent 70%)}
.sp-hero>*:not(.sp-deco){position:relative;z-index:1}
.sp-hero-body{display:flex;align-items:center;gap:8px}
.sp-copy{flex:1;min-width:0}
.sp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:var(--p);color:var(--g);font-size:10.5px;font-weight:800;letter-spacing:.04em}
.sp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240;animation:sppulse 2s ease-out infinite}
@keyframes sppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}
@property --a{syntax:'<angle>';inherits:false;initial-value:0deg}
@keyframes sproll{to{--a:360deg}}
.sp-hero h1{margin:14px 0 6px;font:800 clamp(22px,6vw,28px)/1.15 var(--fh);letter-spacing:-.04em;color:var(--gd)}
.sp-hero p{margin:0;font-size:12.5px;line-height:1.6;color:#4f5d54;max-width:300px}
.sp-herochat{margin-top:16px;min-height:44px;padding:0 20px;border:0;border-radius:14px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 12.5px 'DM Sans',sans-serif;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s}
.sp-herochat:hover{transform:translateY(-1px)}
.sp-art{position:relative;width:140px;height:170px;flex:none;margin-right:-2px;cursor:pointer}
.sp-art:before{content:"";position:absolute;left:-3px;right:-3px;top:-3px;bottom:11px;border-radius:22px;padding:3px;pointer-events:none;z-index:2;background:conic-gradient(from var(--a),#07552f,#f4c542,#ffe08a,#0b6840,#07552f);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:sproll 3.5s linear infinite reverse}
.sp-art-s{position:absolute;inset:0 0 14px 0;opacity:0;transform:translateX(16px) scale(.94);transition:opacity .6s ease,transform .6s cubic-bezier(.2,.9,.3,1);pointer-events:none}
.sp-art-s.on{opacity:1;transform:none}
.sp-art-s img{width:100%;height:100%;object-fit:contain;background:#fff;border-radius:19px}
.sp-steps{display:flex;align-items:center;margin-top:22px}
.sp-step{display:flex;align-items:center;gap:8px;font:600 12px 'DM Sans',sans-serif;color:#7b877f}
.sp-step i{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font:800 11px var(--fh);border:1.5px solid #cfd9d2;font-style:normal;background:#fff}
.sp-step.on{color:var(--gd)}.sp-step.on i{background:var(--y);border-color:var(--y);color:#173d28}
.sp-step.done{color:var(--g)}.sp-step.done i{background:var(--p);border-color:var(--g);color:var(--g)}
.sp-bar{flex:1;height:3px;margin:0 8px;background:#e3ebe5;border-radius:3px;min-width:10px;overflow:hidden}
.sp-bar b{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--g),var(--y));transition:width .5s ease}
.sp-bar.full b{width:100%}

.sp-err{padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;margin:12px 0 0;font-size:12px;font-weight:700}
.sp-help{margin:8px 2px 0;color:var(--muted);font-size:11px;line-height:1.6}
.sp-none{padding:18px;text-align:center;color:var(--muted);font-size:12.5px;margin:0}

/* views */
.sp-view{margin-top:18px;animation:spview .4s ease both}
@keyframes spview{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}
.sp-sech{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:0 4px 12px}
.sp-sech h2{font:800 16px var(--fh);letter-spacing:-.02em}
.sp-chip{flex:none;min-height:34px;padding:0 14px;border:1px solid var(--yb);border-radius:99px;background:var(--yl);color:#7a5600;font:800 12px 'DM Sans',sans-serif}
.sp-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.sp-pc{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:14px;min-height:150px;padding:16px;border:1px solid var(--line);border-radius:22px;background:#fff;color:var(--ink);text-align:left;box-shadow:0 10px 26px -20px #12301f66;transition:transform .25s,border-color .25s,box-shadow .25s}
.sp-pc:hover{transform:translateY(-4px);border-color:var(--y);box-shadow:0 14px 28px -18px #12301f88,0 0 0 3px #f4c54230}
.sp-pcn{position:absolute;top:14px;right:12px;padding:4px 10px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);font:800 10.5px 'DM Sans',sans-serif;color:#7a5600}
.sp-pcn.zero{background:#f1f4f2;border-color:#e6ece8;color:#8a958e}
.sp-pctx{margin-top:auto}
.sp-pctx b{display:block;font:800 14.5px/1.2 var(--fh);letter-spacing:-.02em}
.sp-pctx span{display:block;margin-top:3px;font:500 11.5px 'DM Sans',sans-serif;color:var(--muted)}
.sp-orb{width:54px;height:54px;flex:none;border-radius:50%;display:grid;place-items:center;color:#ffe08a;background:radial-gradient(circle at 30% 25%,#2fa56a 0,var(--gl) 38%,var(--gd) 100%);box-shadow:0 8px 18px -6px #043d22bf,0 0 0 4px #f4c54247,inset 0 -4px 8px #0000002e}
.sp-faqwrap{margin-top:26px}
.sp-faqwrap h3,.sp-trow h3{margin:0 4px 10px;font:800 15px var(--fh);letter-spacing:-.02em}
.sp-faq{background:#fff;border:1px solid var(--line);border-radius:18px;margin-bottom:8px;overflow:hidden;transition:border-color .2s}
.sp-faq.open{border-color:var(--yb)}
.sp-faqq{display:flex;align-items:center;gap:12px;width:100%;padding:14px;border:0;background:none;text-align:left;color:var(--ink);font:700 13px/1.35 'DM Sans',sans-serif}
.sp-faqq span{flex:1}
.sp-faqi{width:28px;height:28px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--p);color:var(--g);transition:transform .35s,background .25s}
.sp-faq.open .sp-faqi{transform:rotate(45deg);background:var(--y);color:#173d28}
.sp-faqa{display:grid;grid-template-rows:0fr;transition:grid-template-rows .35s ease}
.sp-faq.open .sp-faqa{grid-template-rows:1fr}
.sp-faqa>div{overflow:hidden}
.sp-faqa p{margin:0;padding:0 16px 16px;font-size:12.5px;line-height:1.65;color:#66756b}
.sp-twrap{margin-top:26px}
.sp-trow{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.sp-trow h3{margin:0 4px}
.sp-titem{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:13px 14px;background:#fff;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;margin-bottom:8px;box-shadow:0 4px 12px -10px #12301f66}
.sp-titem b{display:block;font:700 13px 'DM Sans',sans-serif}
.sp-titem .m{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}
.sp-tr{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}
.sp-pill{font:800 10.5px 'DM Sans',sans-serif;padding:5px 11px;border-radius:99px;text-transform:capitalize;white-space:nowrap}
.sp-pill.open{background:#fff2cc;color:#8a6200}.sp-pill.in_progress{background:#e3f0ff;color:#14538f}.sp-pill.resolved{background:#e8f5ed;color:#167449}
.sp-tchat{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border:1px solid var(--line);border-radius:99px;background:#fff;color:var(--g);font:800 11px 'DM Sans',sans-serif}
.sp-tchat i{width:7px;height:7px;border-radius:50%;background:#b8c2bc}
.sp-tchat.waiting i{background:var(--y)}.sp-tchat.active i{background:#22b573}
.sp-pager{display:flex;justify-content:center;align-items:center;gap:8px;margin-top:12px;font-size:12px;color:var(--muted)}
.sp-pager button{padding:7px 12px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--g);font:800 12px 'DM Sans',sans-serif}
.sp-txcard{background:#fff;border:1px solid var(--line);border-radius:22px;padding:6px;box-shadow:0 10px 26px -20px #12301f66}
.sp-txhead{display:flex;align-items:center;gap:12px;padding:12px}
.sp-txhead b{display:block;font:800 14.5px var(--fh);letter-spacing:-.02em}
.sp-txhead span:not(.sp-orb){display:block;margin-top:2px;font-size:12px;color:var(--muted)}
.sp-txn{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;padding:14px 12px;border:0;background:none;text-align:left;border-radius:16px;color:inherit;transition:background .2s}
.sp-txn:hover{background:var(--yl)}
.sp-txn+.sp-txn{border-top:1px solid #f0f4f1;border-radius:0 0 16px 16px}
.sp-txn b{display:block;font:700 14px 'DM Sans',sans-serif}
.sp-txn span{display:block;font-size:12px;color:var(--muted);margin-top:3px}
.sp-txn .amt{font:800 15px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap}
.sp-empty{padding:28px 20px;text-align:center;color:var(--muted);font-size:13px}
.sp-gen{padding:12px 18px;border:0;border-radius:14px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 12.5px 'DM Sans',sans-serif}

/* floating chat button */
.sp-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 12px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.sp-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.sp-fab i{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.sp-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:22px;height:22px;display:grid;place-items:center;padding:0 6px;border-radius:99px;background:#e5483a;color:#fff;font:800 11px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

/* modals */
.sp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.sp-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:sppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes sppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.sp-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.sp-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.sp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1}
.sp-dbody{overflow-y:auto;padding:6px 18px 20px}
.sp-sub{margin:0 0 14px;font-size:12.5px;color:var(--muted)}
.sp-ctx{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:13px 15px;margin-bottom:14px;background:var(--yl);border:1px solid var(--yb);border-radius:16px}
.sp-ctx b{display:block;font:700 13.5px 'DM Sans',sans-serif}.sp-ctx span{display:block;margin-top:2px;font-size:12px;color:#7a6a3a}
.sp-ctx .a{font:800 15px var(--fh);color:#7a5600;white-space:nowrap}
.sp-opt{position:relative;display:flex;align-items:center;gap:12px;width:100%;padding:14px;margin-bottom:8px;border:1px solid var(--line);border-radius:16px;background:#fff;cursor:pointer;transition:.15s}
.sp-opt input{position:absolute;opacity:0;pointer-events:none}
.sp-opt b{display:block;font:800 13.5px 'DM Sans',sans-serif}
.sp-opt .d{display:block;margin-top:2px;font-size:11.5px;color:var(--muted)}
.sp-opt .dot{width:20px;height:20px;flex:none;border:2px solid #cbd5cd;border-radius:50%;background:#fff;transition:.15s}
.sp-opt.sel{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.sp-opt.sel .dot{border-color:var(--g);background:var(--g);box-shadow:inset 0 0 0 3px #fff}
.sp-opt:focus-within{outline:3px solid #a8d8ba;outline-offset:2px}
.sp-formbox{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .4s ease,opacity .3s}
.sp-formbox.open{grid-template-rows:1fr;opacity:1}
.sp-formbox>div{overflow:hidden}
.sp-formbox textarea{display:block;width:100%;min-height:98px;margin-bottom:2px;padding:12px 14px;border:1px solid #dbe6de;border-radius:15px;font:500 13.5px/1.45 'DM Sans',sans-serif;resize:vertical;background:#fff;color:var(--ink)}
.sp-formbox textarea:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.sp-field{width:100%;min-height:46px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 13px 'DM Sans',sans-serif;margin-bottom:12px}
.sp-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.sp-go{width:100%;min-height:52px;margin-top:12px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s}
.sp-go:hover:not(:disabled){transform:translateY(-1px)}
.sp-go:disabled{opacity:.45;box-shadow:none;cursor:not-allowed}
.sp-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:400px;overflow-y:auto}
.sp-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.sp-res p{margin:8px 0 14px;color:#66756b;font-size:12.5px;line-height:1.6}
.sp-resico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a;animation:spbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.sp-resico:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:sppulse2 1.6s .5s ease-out 2}
@keyframes sppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
@keyframes spbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.sp-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:spdraw .45s .25s ease forwards}
@keyframes spdraw{to{stroke-dashoffset:0}}
.sp-code{display:inline-block;padding:8px 16px;margin-bottom:6px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;border-radius:99px;font:800 14px var(--fh);letter-spacing:.02em}
.sp-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.sp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:spconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes spconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.sp-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:spspin .9s linear infinite}
@keyframes spspin{to{transform:rotate(360deg)}}
.sp-hticket{padding:14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;margin-bottom:10px;background:#fff;box-shadow:0 4px 12px -10px #12301f66}
.sp-hticket h4{margin:0 0 4px;font:800 14px var(--fh);letter-spacing:-.02em}
.sp-hticket .meta{font-size:12px;color:var(--muted);margin-bottom:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.sp-hticket .note{font-size:12px;color:#4f5d54;background:#f6f9f6;border:1px solid #e3ece6;padding:9px 11px;border-radius:11px;margin-bottom:10px;line-height:1.55}
.sp-hticket .acts{display:flex;gap:8px}
.sp-hticket .acts button{flex:1;min-height:40px;padding:8px;border:1px solid var(--line);border-radius:11px;background:#fff;font:800 12px 'DM Sans',sans-serif}
.sp-hticket .chat{color:#fff;border-color:var(--g)!important;background:var(--g)!important}
.sp-hticket .rep{color:#7a5600;border-color:var(--yb)!important;background:var(--yl)!important}

/* live chat */
.sp-chatdlg{max-width:520px;height:min(720px,92dvh);max-height:92dvh;overflow:hidden}
.sp-chath{position:relative;display:flex;align-items:center;gap:10px;padding:14px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;flex:none}
.sp-chath:after{content:"";position:absolute;left:14px;right:14px;bottom:0;height:2px;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y));border-radius:2px 2px 0 0}
.sp-ibtn{width:36px;height:36px;flex:none;border:0;border-radius:12px;background:#ffffff29;color:#fff;display:grid;place-items:center}
.sp-av{width:44px;height:44px;flex:none;border-radius:50%;background:#ffffff24;box-shadow:0 0 0 2px #f4c54280;overflow:hidden}
.sp-av svg{width:100%;height:100%;display:block}
.sp-ht{flex:1;min-width:0}.sp-ht b{display:block;font:800 15px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-ht span{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:11.5px;color:#ffffffd9}
.sp-ht i{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c5424d}
.sp-clist{flex:1;overflow-y:auto;padding:14px;background:#f4f7f5}
.sp-citem{display:flex;align-items:center;gap:12px;width:100%;padding:13px;margin-bottom:8px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:left;color:inherit;box-shadow:0 4px 12px -10px #12301f66}
.sp-citem>div:not(.r){flex:1;min-width:0}
.sp-citem b{display:block;font:800 13px 'DM Sans',sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-citem span:not(.dot){display:block;margin-top:2px;font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-citem .dot{width:10px;height:10px;flex:none;border-radius:50%;background:#b8c2bc}
.sp-citem .dot.active{background:#22b573}.sp-citem .dot.waiting{background:var(--y)}
.sp-citem .r{display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex:none}
.sp-citem small{font-size:10.5px;color:var(--muted)}
.sp-citem em{font-style:normal;min-width:20px;height:20px;display:grid;place-items:center;padding:0 6px;border-radius:99px;background:#e5483a;color:#fff;font:800 10.5px 'DM Sans',sans-serif}
.sp-chatb{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:6px;background:#f4f7f5}
.sp-msg{max-width:82%;padding:9px 12px 6px;border-radius:18px;font:500 13.5px/1.45 'DM Sans',sans-serif;word-wrap:break-word;position:relative}
.sp-msg.them{align-self:flex-start;background:#fff;border:1px solid var(--line);border-bottom-left-radius:5px;box-shadow:0 2px 8px -6px #12301f66}
.sp-msg.me{align-self:flex-end;background:linear-gradient(135deg,#0b6840,#07552f);color:#fff;border-bottom-right-radius:5px;box-shadow:0 6px 14px -8px #07552fcc}
.sp-msg.pend{opacity:.75}
.sp-msg.fail{opacity:.55;outline:1px dashed #e5483a}
.sp-msg.flash{animation:spflash 1.2s ease}
@keyframes spflash{0%,60%{box-shadow:0 0 0 4px #f4c54299}100%{box-shadow:none}}
.sp-msg .meta{display:flex;justify-content:flex-end;align-items:center;gap:6px;margin-top:3px;font-size:10px;opacity:.7}
.sp-msg .meta em{font-style:italic}
.sp-msg .mx{position:absolute;top:5px;right:5px;width:22px;height:22px;border:0;border-radius:50%;background:transparent;color:inherit;display:grid;place-items:center;opacity:0;transition:opacity .2s}
.sp-msg:hover .mx,.sp-msg .mx:focus-visible{opacity:.8}
@media(hover:none){.sp-msg .mx{opacity:.6}}
.sp-msg .quote{margin:0 0 6px;padding:6px 9px;border-left:3px solid var(--y);border-radius:8px;background:#07552f14;cursor:pointer;font-size:12px;line-height:1.35}
.sp-msg.me .quote{background:#ffffff29}
.sp-msg .quote b{display:block;font:700 11px 'DM Sans',sans-serif;opacity:.85}
.sp-msg .quote span{display:block;opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px}
.sp-msg .tx{white-space:pre-wrap}
.sp-msg .mb{position:relative}
.sp-msg.gone .mb i{opacity:.65;font-size:12.5px}
.sp-msg img.pic{display:block;max-width:230px;max-height:260px;width:auto;border-radius:14px;background:#e8eeea}
.sp-msg .fileline{color:inherit;font-weight:700;text-decoration:underline;word-break:break-all}
.sp-msg .imgload{position:absolute;inset:0;display:grid;place-items:center;background:#ffffffcc;font-size:11px;font-weight:700;color:var(--g);border-radius:14px;text-align:center;padding:6px}
.sp-sys{align-self:center;margin:6px 0;padding:7px 13px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font:700 11.5px/1.45 'DM Sans',sans-serif;text-align:center}
.sp-typing{display:flex;align-items:center;gap:5px;padding:7px 12px;border-radius:14px;background:#fff;border:1px solid var(--line);font:600 11.5px 'DM Sans',sans-serif;color:var(--muted);align-self:flex-start}
.sp-typing span{width:6px;height:6px;border-radius:50%;background:var(--y);animation:spbnc 1.2s infinite}
.sp-typing span:nth-child(2){animation-delay:.15s}.sp-typing span:nth-child(3){animation-delay:.3s}
.sp-typing em{font-style:normal}
@keyframes spbnc{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}
.sp-late{padding:12px;background:var(--yl);color:#7a5600;border-radius:12px;font-size:12.5px;font-weight:700;text-align:center;border:1px dashed #e0c872}
.sp-rbar{display:flex;align-items:center;gap:10px;margin:0 12px 6px;padding:8px 10px;border-radius:14px;background:var(--yl);border-left:4px solid var(--y);flex:none}
.sp-rbar div{flex:1;min-width:0}
.sp-rbar b{display:block;font:800 12px 'DM Sans',sans-serif;color:#7a5600}
.sp-rbar span{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-rbar button{width:28px;height:28px;border:0;border-radius:50%;background:#fff;color:var(--g);font:800 14px 'DM Sans',sans-serif}
.sp-chatf{display:flex;align-items:flex-end;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));background:#fff;border-top:1px solid var(--line);flex:none}
.sp-chatf textarea{flex:1;max-height:100px;min-height:44px;padding:11px 14px;border:1px solid #dbe6de;border-radius:22px;font:500 13.5px/1.35 'DM Sans',sans-serif;resize:none;background:#f8faf9;color:var(--ink)}
.sp-chatf textarea:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g);background:#fff}
.sp-chatf .cbtn{width:44px;height:44px;flex:none;border:0;border-radius:50%;display:grid;place-items:center}
.sp-chatf .att{background:var(--p);color:var(--g)}
.sp-chatf .snd{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 8px 16px -8px #e0a800}
.sp-chatf .cbtn:disabled{opacity:.4;cursor:not-allowed}
.sp-endnote{display:flex;flex-direction:column;align-items:center;padding:20px;background:#fff;border:1px solid var(--line);border-radius:18px;margin:10px 14px 14px;text-align:center;flex:none}
.sp-endnote svg{color:#c9d3cd;margin-bottom:10px}
.sp-endnote h4{margin:0 0 6px;font:800 15px var(--fh)}
.sp-endnote p{margin:0 0 14px;font-size:13px;color:var(--muted);line-height:1.45}
.sp-endnote button{padding:11px 22px;border:0;border-radius:13px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 12.5px 'DM Sans',sans-serif}
.sp-mmenu{position:fixed;z-index:2500;width:140px;padding:5px;border-radius:14px;background:#fff;border:1px solid var(--line);box-shadow:0 16px 34px -10px #072816b3}
.sp-mmenu .mi{display:block;width:100%;padding:10px 12px;border:0;border-radius:10px;background:none;text-align:left;font:700 13px 'DM Sans',sans-serif;color:var(--ink)}
.sp-mmenu .mi:hover{background:var(--yl)}.sp-mmenu .mi.dng{color:#d23b2f}
.sp-stars{display:flex;justify-content:center;gap:6px;margin:4px 0 18px}
.sp-stars button{border:0;background:none;font-size:36px;line-height:1;color:#d5ddd8;transition:.2s}
.sp-stars button.on,.sp-stars button:hover{color:var(--y);transform:scale(1.1)}

.sp-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2600;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:spnet .3s ease}
.sp-net.ok{border-color:#cfe8d8}
.sp-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.sp-net.ok .sp-net-i{background:#e8f5ed}
.sp-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.sp-net b{display:block;color:#b42318;font-size:12.5px}
.sp-net.ok b{color:#126b3f}
.sp-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif}
@keyframes spnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

@media(max-width:600px){
  .sp-modal{padding:16px}
  .sp-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .sp-res{max-width:none}
  .sp-chatdlg{height:100dvh;max-height:100dvh;border-radius:0}
  .sp-modal:has(.sp-chatdlg){padding:0}
  .sp-chath{padding:12px 12px calc(12px)}
  .sp-msg{max-width:88%}
  .sp-msg img.pic{max-width:min(230px,70vw)}
}
@media(max-width:520px){
  .sp-hero{padding:16px 15px 20px;border-radius:20px}
  .sp-art{width:116px;height:146px}
  .sp-fab span{display:none}
  .sp-fab{width:56px;padding:0;justify-content:center}
  .sp-step{font-size:11px;gap:6px}
}
@media(prefers-reduced-motion:reduce){.sp *,.sp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.sp-conf{display:none}}
`
