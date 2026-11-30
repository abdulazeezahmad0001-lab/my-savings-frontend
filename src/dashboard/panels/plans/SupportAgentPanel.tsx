import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, MouseEvent as RMouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Support Inbox (staff) — React panel (same design language as the other panels)

   For agents, directors and super-admins: live queue with unread / NEW badges,
   sound + desktop alerts, claim-on-open, reply / edit / delete, attachments,
   quick replies (general + ticket-aware), transfer, request rating, clear
   chat for the customer, end chat, and "take over" for directors / super-admins.

   NO BACKEND CHANGES NEEDED. It uses your existing files exactly as they are:
     support_agent_api.php   (queue, claim, messages, send, transfer, end, takeover, file)
     support_chat_ext.php    (sync, reply, edit, delete, ctx, clear_chat, request_rating)
   The CSRF token comes from support_agent_api.php?action=whoami, and the list of
   staff for "Transfer" is read from your existing support-agent.php page.
   ════════════════════════════════════════════════════════════════════════ */

/** Folder that holds the PHP files. Keep '' if the React app is served from the same folder; use '/' or '/api/' otherwise. */
const BASE = ''
const AGENT_API = BASE + 'support_agent_api.php'
const EXT_URL = BASE + 'support_chat_ext.php'
const AGENT_PAGE_URL = BASE + 'support-agent.php'

type Status = 'waiting' | 'active' | 'ended'

interface QItem { id: number; user_id: number; subject: string; status: Status; ticket_code: string; agent_id: number | null; agent_name: string | null; preview: string; last_ts: number; customer: string; customer_avatar: string | null; unread: number; mine: boolean; taken_by_other: boolean }
interface ConvInfo { id: number; status: Status; subject: string; ticket: string; customer: string; customer_avatar: string | null; user_id: number; agent_id: number | null; agent_name: string | null; mine: boolean }
interface FileInfo { name: string; size?: number; mime?: string; img: boolean; url: string }
interface Quote { id: number; name: string; text: string }
interface Msg { key: string; id: number; sender: 'user' | 'agent' | 'system'; name: string; text: string; ts: number; file?: FileInfo | null; reply?: Quote | null; deleted?: boolean; edited?: boolean; mine?: boolean; failed?: boolean; pending?: boolean }
interface ServerMsg { id: number; sender: 'user' | 'agent' | 'system'; name: string; text: string; ts: number; file: FileInfo | null }
interface CtxTicket { code: string; issue: string; plan: string; amount: number | null; ref: string; date: string; note: string; status: string }
interface Ctx { customer: string; agent: string; ticket: string; tickets: CtxTicket[] }
interface Me { id: number; name: string; role: string; lead: boolean }
interface Staff { id: number; label: string }
interface Toast { id: number; title: string; text: string; convId: number }
interface ConfirmDlg { title: string; text: string; ok: string; danger?: boolean; onOk: () => void }

/* ─────────────────────────── quick replies (ported from support-agent.php) */
const QUICK_GEN: { k: string; t: string }[] = [
  { k: 'Greeting', t: 'Hello {customer}, this is {agent} from TAKE A STEP Support. How may I help you today?' },
  { k: 'One moment', t: 'Thank you, {customer}. Please give me a moment while I look into this for you.' },
  { k: 'Ask for receipt', t: 'Could you please send a photo or PDF of your payment receipt or bank alert so I can check it?' },
  { k: 'Anything else?', t: 'Is there anything else I can help you with today?' },
  { k: 'Goodbye', t: 'Thank you for chatting with TAKE A STEP Support, {customer}. Have a wonderful day!' },
]
const QUICK_TX: { k: string; t: string }[] = [
  { k: 'Complaint received', t: 'Hello {customer}, this is {agent}. I can see your complaint {ticket}: "{issue}" about your {txn}. I am checking it against our records now and will update you shortly.' },
  { k: 'Confirm details', t: '{customer}, to continue with {ticket}, please confirm the exact amount you paid, the date and time, and send your payment receipt (photo or PDF).' },
  { k: 'Still verifying', t: 'Update on {ticket}: your {txn} is still being verified. This can take a little while, and I will update you here as soon as it is done.' },
  { k: 'Credited', t: 'Good news, {customer}. We have confirmed your {txn} and it has now been credited to your plan. Please check your balance and let me know if everything looks right. (Ticket {ticket})' },
  { k: 'Not funded', t: '{customer}, I see your {txn} is showing as successful but not funded. We are reconciling this with the payment provider and will credit your account shortly. (Ticket {ticket})' },
  { k: 'Wrong amount', t: '{customer}, I have noted that the amount credited on {ticket} is not what you paid. We are correcting the balance now and will update you here.' },
  { k: 'Duplicate', t: '{customer}, I can see the double charge on your account. We are reversing the extra debit. It will reflect in your balance shortly. (Ticket {ticket})' },
]

/* ─────────────────────────── helpers */
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const naira = (v: number | string) => '₦' + Number(v).toLocaleString('en-NG', { minimumFractionDigits: 2 })
const ftime = (ts: number) => new Date(ts * 1000).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })
const nowTs = () => Math.floor(Date.now() / 1000)
const snip = (t: string, n = 70) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const fileUrl = (u: string) => (/^(https?:)?\/\//.test(u) || u.startsWith('/') || u.startsWith('blob:') ? u : BASE + u)
const safeAvatar = (a: string | null | undefined) => (a && !String(a).includes('..') ? a : null)

let csrfToken = ''
async function callApi<T = any>(url: string, data: Record<string, string | number | Blob>, extra: Record<string, string> = {}): Promise<T> {
  const fd = new FormData()
  fd.append('csrf', csrfToken)
  Object.entries({ ...extra, ...data }).forEach(([k, v]) => fd.append(k, v as string | Blob))
  const r = await fetch(url, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
  return r.json() as Promise<T>
}
const api = (action: string, data: Record<string, string | number | Blob> = {}) => callApi(AGENT_API, { action, ...data })
const ext = (action: string, data: Record<string, string | number | Blob> = {}) => callApi(EXT_URL, { action, ...data }, { mode: 'agent' })

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 16, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}
function Avatar({ name, src, size = 42 }: { name: string; src?: string | null; size?: number }) {
  const [bad, setBad] = useState(false)
  const s = safeAvatar(src)
  return (
    <span className="ag-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
      {s && !bad ? <img src={s} alt="" onError={() => setBad(true)} /> : (name || '?').charAt(0).toUpperCase()}
    </span>
  )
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
    <div className="ag-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ag-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && <div className="ag-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ag-x" onClick={onClose} aria-label="Close">×</button>}</div>}
        {children}
      </div>
    </div>
  )
}

/* ═══════════════════════════ component */
export default function SupportAgentPanel() {
  const { toast: dashToast } = useDashboard()

  /* session */
  const [me, setMe] = useState<Me | null>(null)
  const [initErr, setInitErr] = useState('')
  const [staff, setStaff] = useState<Staff[]>([])

  /* queue */
  const [queue, setQueue] = useState<QItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [offline, setOffline] = useState(false)
  const [showEnded, setShowEnded] = useState(() => read('agent_show_ended') === '1')
  const [alertsOn, setAlertsOn] = useState(() => read('agent_alerts') !== '0')
  const [menu, setMenu] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])

  /* thread */
  const [convId, setConvId] = useState(0)
  const [conv, setConv] = useState<ConvInfo | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [loadingThread, setLoadingThread] = useState(false)
  const [ended, setEnded] = useState(false)
  const [custTyping, setCustTyping] = useState(false)
  const [showChat, setShowChat] = useState(false) // mobile: list ↔ chat
  const [pane, setPane] = useState<null | { title: string; text: string }>(null)
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<Quote | null>(null)
  const [editing, setEditing] = useState<{ id: number } | null>(null)
  const [mmenu, setMmenu] = useState<{ m: Msg; top: number; left: number } | null>(null)
  const [qOpen, setQOpen] = useState(false)
  const [qInstant, setQInstant] = useState(true)
  const [qTick, setQTick] = useState(0)
  const [ctx, setCtx] = useState<Ctx | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferTo, setTransferTo] = useState('')
  const [confirmDlg, setConfirmDlg] = useState<ConfirmDlg | null>(null)
  const [busy, setBusy] = useState(false)

  const r = useRef({ convId: 0, last: 0, ids: new Set<number>(), mine: new Set<number>(), lastKey: 0, typingOn: false, sbusy: false, pbusy: false, seq: 0, prevQ: null as Map<number, number> | null })
  const convRef = useRef<ConvInfo | null>(null)
  const draftRef = useRef('')
  const alertsRef = useRef(alertsOn)
  const endedRef = useRef(showEnded)
  const meRef = useRef<Me | null>(null)
  const acRef = useRef<AudioContext | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  draftRef.current = draft
  alertsRef.current = alertsOn
  endedRef.current = showEnded
  meRef.current = me
  const myFirst = (me?.name ?? 'Agent').split(' ')[0]

  /* fonts (same pair as the other panels) */
  useEffect(() => {
    if (document.getElementById('ss-fonts')) return
    const l = document.createElement('link')
    l.id = 'ss-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(l)
  }, [])

  /* unlock sound after the first interaction (browser rule) */
  useEffect(() => {
    const unlock = () => { try { acRef.current = acRef.current || new (window.AudioContext || (window as any).webkitAudioContext)(); if (acRef.current.state === 'suspended') void acRef.current.resume() } catch { /* no audio */ } }
    const evs = ['click', 'keydown', 'touchstart']
    evs.forEach(e => document.addEventListener(e, unlock, { passive: true }))
    return () => evs.forEach(e => document.removeEventListener(e, unlock))
  }, [])

  /* menus: close on outside click */
  useEffect(() => {
    if (!menu) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menu])
  useEffect(() => {
    if (!mmenu) return
    const c = () => setMmenu(null)
    document.addEventListener('click', c)
    return () => document.removeEventListener('click', c)
  }, [mmenu])

  /* ───────── start-up: session, csrf and staff list */
  useEffect(() => {
    let dead = false
    ;(async () => {
      try {
        const w = await (await fetch(`${AGENT_API}?action=whoami`, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })).json()
        if (!w.ok) throw new Error(w.error || 'denied')
        csrfToken = String(w.csrf)
        if (!dead) setMe({ id: w.id, name: w.name, role: w.role, lead: !!w.lead })
      } catch { if (!dead) setInitErr('Support staff only. Please sign in with a staff account.'); return }
      try {
        const html = await (await fetch(AGENT_PAGE_URL, { credentials: 'same-origin' })).text()
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const list = Array.from(doc.querySelectorAll<HTMLOptionElement>('#transferSelect option')).filter(o => o.value).map(o => ({ id: Number(o.value), label: (o.textContent || '').trim() }))
        if (!dead) setStaff(list)
      } catch { /* transfer list stays empty */ }
    })()
    return () => { dead = true }
  }, [])

  /* ───────── alerts */
  const beep = () => {
    const ac = acRef.current
    if (!alertsRef.current || !ac) return
    try {
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain()
      o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1175, t + 0.12)
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.42)
    } catch { /* ignore */ }
  }
  const pushToast = (title: string, text: string, cid: number, ms = 7000) => {
    const id = Date.now() + Math.random()
    setToasts(p => [...p.slice(-3), { id, title, text, convId: cid }])
    window.setTimeout(() => setToasts(p => p.filter(x => x.id !== id)), ms)
  }
  const notify = (title: string, text: string, cid: number) => {
    pushToast(title, text, cid); beep()
    if (alertsRef.current && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { const n = new Notification(title, { body: text, tag: 'inbox-' + cid }); n.onclick = () => { window.focus(); void openChat(cid); n.close() } } catch { /* ignore */ }
    }
  }
  const toggleAlerts = () => {
    const on = !alertsOn
    setAlertsOn(on); write('agent_alerts', on ? '1' : '0')
    if (on && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    pushToast(on ? 'Alerts on' : 'Alerts off', on ? 'You will hear a sound and get desktop alerts.' : 'Pop-ups will still appear on screen.', 0, 2500)
  }

  /* ───────── queue */
  const loadQueue = useCallback(async () => {
    try {
      const j = await api('queue', endedRef.current ? { ended: 1 } : {})
      if (!j.ok) { setOffline(true); return }
      setOffline(false)
      const chats: QItem[] = j.chats || []
      const c = r.current
      if (c.prevQ) chats.forEach(q => {
        const prev = c.prevQ!.get(q.id), away = q.id !== c.convId || document.hidden
        if (prev === undefined && (q.status === 'waiting' || q.unread > 0) && away) notify('New chat · ' + q.customer, q.preview || 'A customer wants to chat.', q.id)
        else if (prev !== undefined && q.unread > prev && away) notify('New message · ' + q.customer, q.preview || '', q.id)
      })
      c.prevQ = new Map(chats.map(q => [q.id, Number(q.unread) || 0]))
      setQueue(chats); setLoaded(true)
      const total = chats.reduce((a, q) => a + (Number(q.unread) || 0), 0)
      document.title = (total ? `(${total}) ` : '') + 'Support Inbox | Staff'
    } catch { setOffline(true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!me) return
    void loadQueue()
    const id = window.setInterval(() => { void loadQueue() }, 4000)
    return () => window.clearInterval(id)
  }, [me, loadQueue])
  useEffect(() => { if (me) void loadQueue() }, [showEnded, me, loadQueue])

  /* ───────── thread engine */
  const setConvBoth = (c: ConvInfo | null) => { convRef.current = c; setConv(c) }
  const clearComposer = (keepText = false) => { setReplyTo(null); setEditing(null); if (!keepText) setDraft('') }

  const toMsg = (m: ServerMsg): Msg => ({ key: 's' + m.id, id: m.id, sender: m.sender, name: m.name, text: m.text, ts: m.ts, file: m.file ? { ...m.file, url: fileUrl(m.file.url) } : null, mine: m.sender === 'agent' && r.current.mine.has(m.id) })

  const ingest = useCallback((list: ServerMsg[]) => {
    const c = r.current
    const fresh: Msg[] = []
    list.forEach(m => {
      if (m.id && c.ids.has(m.id)) return
      if (m.id) { c.ids.add(m.id); c.last = Math.max(c.last, m.id) }
      fresh.push(toMsg(m))
      if (m.sender === 'user' && document.hidden && c.convId) notify('New message · ' + (convRef.current?.customer || 'Customer'), m.text || '📎 Attachment', c.convId)
    })
    if (fresh.length) setMsgs(prev => [...prev, ...fresh])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applySync = useCallback((j: any) => {
    r.current.mine = new Set<number>(j.mine || [])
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
      const mine = n.sender === 'agent' && !n.deleted && r.current.mine.has(n.id)
      return mine === !!n.mine ? n : { ...n, mine }
    }))
  }, [])

  const pollNow = useCallback(async () => {
    const c = r.current
    if (!c.convId || c.pbusy) return
    c.pbusy = true; const cid = c.convId
    try {
      const p = await api('messages', { conv_id: cid, after: c.last })
      if (p.ok && c.convId === cid) { if (p.conv) setConvBoth(p.conv); if (p.messages?.length) ingest(p.messages) }
    } catch { /* offline */ } finally { c.pbusy = false }
  }, [ingest])

  const syncTick = useCallback(async () => {
    const c = r.current
    if (!c.convId || c.sbusy) return
    c.sbusy = true; const cid = c.convId
    try {
      const typing = (c.lastKey && Date.now() - c.lastKey < 3000 && draftRef.current.trim()) ? 1 : 0
      if (!typing) c.typingOn = false
      const j = await ext('sync', { conv_id: cid, typing })
      if (c.convId !== cid) return
      if (j.ok) { applySync(j); setCustTyping(!!j.typing); setEnded(!!j.ended); if (j.last_id > c.last) void pollNow() }
    } catch { /* offline */ } finally { c.sbusy = false }
  }, [applySync, pollNow])

  useEffect(() => {
    if (!convId) return
    const a = window.setInterval(() => { void syncTick() }, 1500)
    const b = window.setInterval(() => { void pollNow() }, 8000)
    return () => { window.clearInterval(a); window.clearInterval(b) }
  }, [convId, syncTick, pollNow])

  useEffect(() => { const b = bodyRef.current; if (b) b.scrollTop = b.scrollHeight }, [msgs.length, custTyping, convId])

  const loadCtx = async (id: number) => {
    setCtx(null); setQTick(0)
    try { const j = await ext('ctx', { conv_id: id }); if (j.ok && r.current.convId === id) setCtx(j as Ctx) } catch { /* optional */ }
  }

  const openChat = async (id: number) => {
    const c = r.current
    c.convId = 0; c.last = 0; c.ids.clear(); c.mine.clear()
    setConvId(id); setPane(null); setMsgs([]); setConvBoth(null); clearComposer(); setCtx(null); setQOpen(false); setCustTyping(false)
    setLoadingThread(true); setShowChat(true); setMenu(false); setMmenu(null)
    try {
      try { await api('claim', { conv_id: id }) } catch { /* someone else may own it */ }
      const j = await api('messages', { conv_id: id, after: 0 })
      if (!j.ok) { dashToast(j.error || 'Error loading chat.'); setShowChat(false); setConvId(0); return }
      c.convId = id
      setConvBoth(j.conv); setEnded(j.conv.status === 'ended'); ingest(j.messages)
      void loadCtx(id); void syncTick(); void loadQueue()
    } catch { dashToast('Network error.'); setShowChat(false); setConvId(0) } finally { setLoadingThread(false) }
  }

  const resetPane = (title: string, text: string) => {
    r.current.convId = 0
    setConvId(0); setConvBoth(null); setMsgs([]); setPane({ title, text }); setQOpen(false); clearComposer(); setShowChat(false); setCtx(null)
    void loadQueue()
  }

  /* composer */
  const onDraft = (v: string) => {
    setDraft(v)
    const c = r.current
    c.lastKey = Date.now()
    if (!c.typingOn) { c.typingOn = true; void syncTick() }
    const ta = taRef.current
    if (ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px' }
  }
  useEffect(() => { if (!draft && taRef.current) taRef.current.style.height = '' }, [draft])

  const cust = conv?.customer || 'Customer'
  const startReply = (m: Msg) => {
    if (editing) clearComposer()
    const who = m.sender === 'agent' ? 'You' : cust
    setReplyTo({ id: m.id, name: who, text: snip(m.text || '📎 Attachment') }); taRef.current?.focus()
  }
  const startEdit = (m: Msg) => { setReplyTo(null); setEditing({ id: m.id }); setDraft(m.text); taRef.current?.focus() }
  const delMsg = (m: Msg) => {
    setConfirmDlg({
      title: 'Delete message', text: 'Delete this message for everyone?', ok: 'Delete', danger: true,
      onOk: async () => {
        try {
          const j = await ext('delete', { conv_id: r.current.convId, msg_id: m.id })
          if (j.ok) setMsgs(p => p.map(x => (x.id === m.id ? { ...x, deleted: true, text: '', file: null, reply: null, mine: false } : x)))
          else dashToast(j.error || 'Could not delete.')
        } catch { dashToast('Network error.') }
      },
    })
  }
  const openMsgMenu = (m: Msg, e: RMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const rc = e.currentTarget.getBoundingClientRect()
    let top = rc.bottom + 4
    if (top + 130 > window.innerHeight - 8) top = rc.top - 134
    setMmenu({ m, top: Math.max(8, top), left: Math.max(8, Math.min(window.innerWidth - 148, rc.right - 140)) })
  }
  const jumpTo = (id: number) => {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash')
  }

  const sendText = async (raw: string, fromBox: boolean) => {
    const text = String(raw || '').trim(), c = r.current
    if (!text || !c.convId || ended) return
    if (editing) {
      const ed = editing; clearComposer()
      try {
        const j = await ext('edit', { conv_id: c.convId, msg_id: ed.id, text })
        if (j.ok) setMsgs(p => p.map(x => (x.id === ed.id ? { ...x, text, edited: true } : x)))
        else dashToast(j.error || 'Could not edit.')
      } catch { dashToast('Network error.') }
      return
    }
    const rp = replyTo
    setReplyTo(null)
    if (fromBox) { setDraft(''); c.lastKey = 0 }
    const key = 'l' + (++c.seq)
    setMsgs(p => [...p, { key, id: 0, sender: 'agent', name: myFirst, text, ts: nowTs(), reply: rp, mine: true, pending: true }])
    try {
      const j = rp ? await ext('reply', { conv_id: c.convId, reply_to: rp.id, message: text }) : await api('send', { conv_id: c.convId, message: text })
      if (!j.ok) { setMsgs(p => p.map(x => (x.key === key ? { ...x, failed: true, pending: false } : x))); dashToast(j.error || 'Failed to send.'); return }
      const id = (j.msg && j.msg.id) || j.id
      if (id) {
        if (c.ids.has(id)) setMsgs(p => p.filter(x => x.key !== key))
        else { c.ids.add(id); c.mine.add(id); setMsgs(p => p.map(x => (x.key === key ? { ...x, id, pending: false, mine: true } : x))) }
      } else setMsgs(p => p.filter(x => x.key !== key))
      void syncTick()
    } catch { setMsgs(p => p.map(x => (x.key === key ? { ...x, failed: true, pending: false } : x))); dashToast('Failed to send.') }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void sendText(draft, true) }

  const onFile = async (file: File | undefined) => {
    const c = r.current
    if (!file || !c.convId) return
    const isImg = file.type.startsWith('image/')
    const key = 'l' + (++c.seq)
    const preview = isImg ? URL.createObjectURL(file) : '#'
    setMsgs(p => [...p, { key, id: 0, sender: 'agent', name: myFirst, text: '', ts: nowTs(), file: { name: file.name, img: isImg, url: preview }, mine: true, pending: true }])
    try {
      const j = await api('send', { conv_id: c.convId, file })
      setMsgs(p => p.filter(x => x.key !== key))
      if (j.ok && j.msg) { c.mine.add(j.msg.id); ingest([j.msg]) } else dashToast('Upload failed: ' + (j.error || ''))
    } catch { setMsgs(p => p.filter(x => x.key !== key)); dashToast('Upload failed. Check your connection.') }
    if (isImg) URL.revokeObjectURL(preview)
    if (fileRef.current) fileRef.current.value = ''
  }

  /* quick replies */
  const curTicket = (): CtxTicket | null => (ctx?.tickets && ctx.tickets[qTick]) || null
  const fillTpl = (tpl: string) => {
    const tk = curTicket()
    let txn = tk && tk.plan ? tk.plan + ' payment' : 'payment'
    if (tk && tk.amount !== null && tk.amount !== undefined) txn = (tk.plan ? tk.plan + ' ' : '') + 'payment of ' + naira(tk.amount)
    if (tk && tk.ref) txn += ' (Ref #' + tk.ref + ')'
    if (tk && tk.date) txn += ' on ' + tk.date
    const vars: Record<string, string> = { customer: ctx?.customer || conv?.customer || 'there', agent: ctx?.agent || myFirst || 'your agent', ticket: tk ? tk.code : '', issue: tk ? tk.issue : '', txn }
    return tpl.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')
  }
  const applyQuick = (tpl: string, instantOk: boolean) => {
    const txt = fillTpl(tpl)
    setQOpen(false)
    if (instantOk && qInstant) void sendText(txt, false)
    else { setDraft(txt); window.setTimeout(() => { taRef.current?.focus(); onDraft(txt) }, 0) }
  }

  /* header actions */
  const doTransfer = async () => {
    if (!transferTo) { dashToast('Select an agent first.'); return }
    setBusy(true)
    try {
      const j = await api('transfer', { conv_id: r.current.convId, to_user_id: transferTo })
      if (j.ok) { setTransferOpen(false); setTransferTo(''); resetPane('Transferred', 'This chat has been reassigned.') } else dashToast(j.error || 'Failed to transfer.')
    } catch { dashToast('Network error.') } finally { setBusy(false) }
  }
  const askRating = async () => {
    if (!r.current.convId) return
    try { const j = await ext('request_rating', { conv_id: r.current.convId }); if (j.ok) { dashToast('Rating request sent!'); void syncTick() } else dashToast(j.error || 'Failed to send request.') } catch { dashToast('Network error.') }
  }
  const askClear = () => setConfirmDlg({
    title: 'Clear chat for customer', text: 'They will only see new messages from now on. You will still see the full history.', ok: 'Clear chat', danger: true,
    onOk: async () => { try { const j = await ext('clear_chat', { conv_id: r.current.convId }); if (j.ok) { dashToast('Chat cleared for customer.'); void syncTick() } else dashToast(j.error || 'Failed to clear.') } catch { dashToast('Network error.') } },
  })
  const askEnd = () => setConfirmDlg({
    title: 'End this chat?', text: 'The customer will see that the chat has ended and can start a new one.', ok: 'End chat', danger: true,
    onOk: async () => { try { const j = await api('end', { conv_id: r.current.convId }); if (j.ok) resetPane('Chat ended', 'You can pick the next conversation from the queue.'); else dashToast(j.error || 'Failed to end chat.') } catch { dashToast('Network error.') } },
  })
  const takeOver = async () => {
    try {
      const j = await api('takeover', { conv_id: r.current.convId })
      if (j.ok) { dashToast('You now own this chat.'); const m = await api('messages', { conv_id: r.current.convId, after: r.current.last }); if (m.ok && m.conv) setConvBoth(m.conv); if (m.messages?.length) ingest(m.messages); void loadQueue() }
      else dashToast(j.error || 'Could not take over.')
    } catch { dashToast('Network error.') }
  }

  /* ═════════ render */
  const waiting = queue.filter(q => q.status === 'waiting').length
  const active = queue.filter(q => q.status === 'active').length
  const unreadTotal = queue.reduce((a, q) => a + (Number(q.unread) || 0), 0)
  const others = !!conv && !conv.mine && conv.agent_id !== null && conv.status !== 'ended'
  const canWrite = !!conv && conv.mine && !ended

  if (initErr) return <div className="ag"><style>{CSS}</style><div className="ag-err">{initErr}</div></div>

  return (
    <div className="ag">
      <style>{CSS}</style>

      <section className="ag-hero">
        <div className="ag-deco" />
        <span className="ag-tag">{me ? (me.lead ? 'Support lead' : 'Support agent') : 'Connecting…'}</span>
        <h1>Support inbox</h1>
        <p>{me ? `Signed in as ${me.name}` : 'Loading your session…'}</p>
        <div className="ag-stats">
          <div className="ag-stat"><small>Waiting</small><strong>{waiting}</strong></div>
          <div className="ag-stat"><small>Active</small><strong>{active}</strong></div>
          <div className="ag-stat"><small>Unread</small><strong className="gold">{unreadTotal}</strong></div>
        </div>
      </section>

      <section className={`ag-split${showChat ? ' show-chat' : ''}`}>
        {/* queue */}
        <aside className="ag-side">
          <div className="ag-sidehead"><h2>Inbox</h2>{unreadTotal > 0 && <span className="ag-cnt">{unreadTotal}</span>}</div>
          {offline && <div className="ag-off">Connection lost. Retrying…</div>}
          <div className="ag-list">
            {!loaded && <p className="ag-none">Loading chats…</p>}
            {loaded && queue.length === 0 && <p className="ag-none">No active chats.</p>}
            {queue.map(q => (
              <button type="button" key={q.id} className={`ag-item${q.id === convId ? ' on' : ''}`} onClick={() => void openChat(q.id)}>
                <Avatar name={q.customer} src={q.customer_avatar} />
                <span className="info">
                  <b>{q.customer || 'Customer'}</b>
                  <span>{q.preview || 'New chat…'}</span>
                  {q.status !== 'ended' && q.agent_name && !q.mine && <em>With {q.agent_name}</em>}
                </span>
                <span className="meta"><time>{ftime(q.last_ts)}</time>{q.unread > 0 && <i className="unread">{q.unread}</i>}{q.status === 'waiting' && <i className="new">NEW</i>}{q.status === 'ended' && <i className="end">ended</i>}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* thread */}
        <div className="ag-main">
          {convId > 0 && conv ? (
            <>
              <div className="ag-chead">
                <button type="button" className="ag-back" onClick={() => setShowChat(false)} aria-label="Back to inbox"><Ic size={18} sw={2.6}><path d="m15 6-6 6 6 6" /></Ic></button>
                <Avatar name={cust} src={conv.customer_avatar} size={40} />
                <div className="who"><b>{cust}</b><span>{ended ? 'Chat ended' : conv.status === 'waiting' ? 'Waiting for response' : conv.mine ? 'Active chat · yours' : conv.agent_name ? `With ${conv.agent_name}` : 'Active chat'}</span></div>
                {!ended && canWrite && (
                  <div className="acts">
                    <button type="button" onClick={() => setTransferOpen(true)} title="Transfer"><Ic size={15}><path d="M4 7h11M4 7l4-4M4 7l4 4M20 17H9M20 17l-4-4M20 17l-4 4" /></Ic><span>Transfer</span></button>
                    <button type="button" onClick={() => void askRating()} title="Ask the customer to rate this chat"><Ic size={15}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></Ic><span>Rate user</span></button>
                    <button type="button" onClick={askClear} title="Clear chat for the customer"><Ic size={15}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M5 6l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14" /></Ic><span>Clear</span></button>
                    <button type="button" className="danger" onClick={askEnd} title="End chat"><Ic size={15}><path d="M6 6l12 12M18 6 6 18" /></Ic><span>End</span></button>
                  </div>
                )}
              </div>

              {others && (
                <div className="ag-owner">
                  <span>This chat is being handled by <b>{conv.agent_name || 'another agent'}</b>. You can read it, but only they can reply.</span>
                  {me?.lead && <button type="button" onClick={() => void takeOver()}>Take over</button>}
                </div>
              )}

              <div className="ag-body" ref={bodyRef} aria-live="polite">
                {loadingThread && msgs.length === 0 && <p className="ag-none">Loading…</p>}
                {msgs.map(m => m.sender === 'system'
                  ? <div className="ag-sys" key={m.key}>{m.text === 'RATE_REQUEST' ? 'Rating requested from the customer' : m.text}</div>
                  : (
                    <div key={m.key} data-mid={m.id || undefined} className={`ag-msg ${m.sender === 'agent' ? 'out' : 'in'}${m.deleted ? ' gone' : ''}${m.failed ? ' fail' : ''}${m.pending ? ' pend' : ''}`}>
                      <span className="sname">{m.sender === 'agent' ? (m.mine ? 'You' : m.name || 'Agent') : (m.name || cust)}</span>
                      {m.id > 0 && !m.deleted && <button type="button" className="mx" aria-label="Message options" onClick={e => openMsgMenu(m, e)}><Ic size={14} sw={2.6}><path d="m6 9 6 6 6-6" /></Ic></button>}
                      {m.reply && !m.deleted && <div className="quote" onClick={() => jumpTo(m.reply!.id)}><b>{m.reply.name}</b><span>{m.reply.text}</span></div>}
                      <div className="mb">
                        {m.deleted ? <i>This message was deleted</i> : (
                          <>
                            {m.file?.img && <a href={m.file.url} target="_blank" rel="noreferrer"><img className="pic" src={m.file.url} alt={m.file.name} /></a>}
                            {m.file && !m.file.img && <a className="fileline" href={m.file.url} target="_blank" rel="noreferrer">📎 {m.file.name || 'Attachment'}</a>}
                            {m.text && <div className="tx">{m.text}</div>}
                          </>
                        )}
                      </div>
                      <div className="meta">{m.edited && !m.deleted && <em>edited</em>}<span>{ftime(m.ts)}</span></div>
                    </div>
                  ))}
                {custTyping && <div className="ag-typing"><span /><span /><span /><em>{cust} is typing…</em></div>}
              </div>

              {qOpen && canWrite && (
                <div className="ag-qpanel">
                  <div className="qh"><b>Quick replies</b><label className="sw"><input type="checkbox" checked={qInstant} onChange={e => setQInstant(e.target.checked)} /> Send general replies instantly</label></div>
                  <div className="sec">General</div>
                  <div className="chips">{QUICK_GEN.map(q => <button type="button" key={q.k} className="chip" title={fillTpl(q.t)} onClick={() => applyQuick(q.t, true)}>{q.k}</button>)}</div>
                  <div className="sec"><span>Transaction issue</span>
                    {(ctx?.tickets.length ?? 0) > 1 && <select value={qTick} onChange={e => setQTick(Number(e.target.value))} aria-label="Ticket">{ctx!.tickets.map((tk, i) => <option key={tk.code + i} value={i}>{tk.code} · {tk.issue}</option>)}</select>}
                  </div>
                  <div className="chips">{QUICK_TX.map(q => <button type="button" key={q.k} className="chip tx" disabled={!(ctx?.tickets.length)} title={ctx?.tickets.length ? fillTpl(q.t) : ''} onClick={() => applyQuick(q.t, false)}>{q.k}</button>)}</div>
                  <div className="hint">{!ctx ? 'Loading customer details…' : (curTicket() ? `Transaction replies are filled with ${curTicket()!.code} (${curTicket()!.issue}${curTicket()!.amount !== null ? ', ' + naira(curTicket()!.amount as number) : ''}). Edit them, then press send.` : 'This customer has not submitted a complaint yet, so transaction replies are unavailable.')}</div>
                </div>
              )}

              {(replyTo || editing) && (
                <div className="ag-rbar">
                  <div><b>{editing ? 'Editing message' : `Replying to ${replyTo?.name}`}</b><span>{editing ? snip(draft) : replyTo?.text}</span></div>
                  <button type="button" aria-label="Cancel" onClick={() => clearComposer(!editing)}>×</button>
                </div>
              )}

              <form className="ag-composer" onSubmit={submit}>
                <input ref={fileRef} type="file" hidden accept="image/*,.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx" onChange={e => void onFile(e.target.files?.[0])} />
                <button type="button" className="cbtn soft" title="Quick replies" disabled={!canWrite} onClick={() => setQOpen(o => !o)}><Ic size={20} sw={2}><path d="M13 2 3 14h9l-1 8 10-12h-9z" /></Ic></button>
                <button type="button" className="cbtn soft" title="Attach a file" disabled={!canWrite} onClick={() => fileRef.current?.click()}><Ic size={20} sw={2.2}><path d="m21 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6L15 6.5" /></Ic></button>
                <textarea ref={taRef} rows={1} value={draft} disabled={!canWrite} maxLength={1000}
                  placeholder={ended ? 'This chat has ended' : others ? 'Another agent is handling this chat' : 'Type your reply…'}
                  aria-label="Reply"
                  onChange={e => onDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Escape' && (editing || replyTo)) clearComposer(!editing)
                    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); void sendText(draft, true) }
                  }} />
                <button type="submit" className="cbtn send" aria-label="Send" disabled={!canWrite || !draft.trim()}><Ic size={20} sw={2.2}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></Ic></button>
              </form>
            </>
          ) : (
            <div className="ag-empty">
              <Ic size={64} sw={1.4}><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5Z" /></Ic>
              <h3>{pane?.title ?? 'Select a conversation'}</h3>
              <p>{pane?.text ?? 'Choose a chat from the inbox to start responding to customers.'}</p>
            </div>
          )}
        </div>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ag-m">
          <div className="ag-dd ag-dd-pin" ref={menuRef}>
            <button type="button" className={`ag-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(m => !m)}><i /></button>
            <div className={`ag-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="ag-hitem" role="menuitem" onClick={toggleAlerts}>
                <span className="hic"><Ic><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></Ic></span><span>Sound &amp; desktop alerts</span><em className={alertsOn ? 'on' : ''}>{alertsOn ? 'ON' : 'OFF'}</em>
              </button>
              <button type="button" className="ag-hitem" role="menuitem" onClick={() => { const v = !showEnded; setShowEnded(v); write('agent_show_ended', v ? '1' : '0') }}>
                <span className="hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>Show ended chats</span><em className={showEnded ? 'on' : ''}>{showEnded ? 'ON' : 'OFF'}</em>
              </button>
            </div>
          </div>

          <div className="ag-toasts" aria-live="polite">
            {toasts.map(t => (
              <div className="ag-toast" key={t.id} role="status" onClick={() => { setToasts(p => p.filter(x => x.id !== t.id)); if (t.convId) void openChat(t.convId) }}>
                <span className="ti"><Ic size={18}><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5Z" /></Ic></span>
                <span className="tb"><b>{t.title}</b><span>{snip(t.text, 120)}</span></span>
                <button type="button" aria-label="Dismiss" onClick={e => { e.stopPropagation(); setToasts(p => p.filter(x => x.id !== t.id)) }}>×</button>
              </div>
            ))}
          </div>

          {mmenu && (
            <div className="ag-mmenu" style={{ top: mmenu.top, left: mmenu.left }} onClick={e => e.stopPropagation()}>
              {!mmenu.m.deleted && <button type="button" className="mi" onClick={() => { startReply(mmenu.m); setMmenu(null) }}>Reply</button>}
              {mmenu.m.mine && !!mmenu.m.text && <button type="button" className="mi" onClick={() => { startEdit(mmenu.m); setMmenu(null) }}>Edit</button>}
              {mmenu.m.mine && <button type="button" className="mi dng" onClick={() => { delMsg(mmenu.m); setMmenu(null) }}>Delete</button>}
            </div>
          )}

          <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer chat">
            <div className="ag-dbody" style={{ paddingTop: 14 }}>
              {staff.length === 0 ? <p className="ag-none">No other staff are available right now.</p> : (
                <div className="ag-staff" role="radiogroup" aria-label="Transfer to">
                  {staff.map(s => (
                    <button type="button" role="radio" aria-checked={transferTo === String(s.id)} key={s.id} className={`ag-staffitem${transferTo === String(s.id) ? ' on' : ''}`} onClick={() => setTransferTo(String(s.id))}>
                      <Avatar name={s.label} size={34} /><span>{s.label}</span><i className="dot" />
                    </button>
                  ))}
                </div>
              )}
              <div className="ag-btns">
                <button type="button" className="no" onClick={() => setTransferOpen(false)}>Cancel</button>
                <button type="button" className="yes" disabled={!transferTo || busy} onClick={() => void doTransfer()}>{busy ? 'Transferring…' : 'Transfer'}</button>
              </div>
            </div>
          </Modal>

          <Modal open={!!confirmDlg} onClose={() => setConfirmDlg(null)} title={confirmDlg?.title ?? ''}>
            {confirmDlg && (
              <div className="ag-dbody" style={{ paddingTop: 14 }}>
                <p className="ag-note">{confirmDlg.text}</p>
                <div className="ag-btns">
                  <button type="button" className="no" onClick={() => setConfirmDlg(null)}>Cancel</button>
                  <button type="button" className={`yes${confirmDlg.danger ? ' danger' : ''}`} autoFocus onClick={() => { const ok = confirmDlg.onOk; setConfirmDlg(null); ok() }}>{confirmDlg.ok}</button>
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

/* ═══════════════════════════ styles — green & gold, scoped with ag- */
const CSS = `
.ag,.ag-m{--g:#07552f;--gd:#043d22;--gl:#0b6840;--p:#edf7f0;--y:#f4c542;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ag{max-width:1100px;margin:0 auto;padding-bottom:24px}
.ag *,.ag-m *{box-sizing:border-box}
.ag h1,.ag h2,.ag h3,.ag-m h3{margin:0}
.ag button,.ag-m button{font-family:inherit;-webkit-tap-highlight-color:transparent;cursor:pointer}
.ag button:focus-visible,.ag-m button:focus-visible,.ag textarea:focus-visible,.ag select:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}
.ag-err{padding:14px;border-radius:14px;background:#fdecea;color:#b42318;font-size:13px;font-weight:700}
.ag-none{padding:18px;text-align:center;color:var(--muted);font-size:12.5px;margin:0}
.ag-note{margin:0 0 4px;color:#66756b;font-size:13px;line-height:1.6}

.ag-dd{position:relative}
.ag-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ag-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ag-burger i,.ag-burger i:before,.ag-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ag-burger i{position:relative}
.ag-burger i:before,.ag-burger i:after{content:"";position:absolute;left:0}
.ag-burger i:before{top:-6px}.ag-burger i:after{top:6px}
.ag-burger.on{background:var(--yl);border-color:var(--yb)}
.ag-burger.on i{background:transparent}
.ag-burger.on i:before{top:0;transform:rotate(45deg)}
.ag-burger.on i:after{top:0;transform:rotate(-45deg)}
.ag-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(280px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ag-hpanel.open{opacity:1;visibility:visible;transform:none}
.ag-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left}
.ag-hitem:hover{background:var(--p)}
.ag-hitem .hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ag-hitem .hic.y{background:#fff3cf;color:#8a6200}
.ag-hitem em{margin-left:auto;font-style:normal;font-weight:800;font-size:10.5px;padding:3px 9px;border-radius:99px;background:#eef1ef;color:#7b877f}
.ag-hitem em.on{background:var(--yl);color:#7a5600;box-shadow:inset 0 0 0 1px var(--yb)}

.ag-hero{position:relative;padding:18px 18px 20px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ag-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ag-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ag-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ag-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ag-hero>*:not(.ag-deco){position:relative;z-index:1}
.ag-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ag-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ag-hero h1{margin:12px 0 4px;font:800 clamp(22px,6vw,28px)/1.15 var(--fh);letter-spacing:-.04em}
.ag-hero p{margin:0;font-size:12.5px;color:#ffffffcc}
.ag-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}
.ag-stat{padding:10px 12px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14}
.ag-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ag-stat strong{display:block;margin-top:3px;font:800 18px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.ag-stat strong.gold{color:#ffe08a}

.ag-split{display:grid;grid-template-columns:330px 1fr;height:clamp(520px,calc(100dvh - 250px),860px);margin-top:14px;border:1px solid var(--line);border-radius:22px;background:#fff;overflow:hidden;box-shadow:0 10px 26px -20px #12301f66}
.ag-side{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line);background:#fbfdfb}
.ag-sidehead{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line);flex:none}
.ag-sidehead h2{font:800 16px var(--fh);letter-spacing:-.02em}
.ag-cnt{min-width:22px;height:22px;display:grid;place-items:center;padding:0 7px;border-radius:99px;background:#e5483a;color:#fff;font:800 11px 'DM Sans',sans-serif}
.ag-off{padding:8px 14px;background:#fff4cc;color:#8a6200;font-size:11.5px;font-weight:700;flex:none;border-bottom:1px solid var(--yb)}
.ag-list{flex:1;min-height:0;overflow-y:auto;padding:8px}
.ag-item{display:flex;align-items:center;gap:11px;width:100%;padding:11px;margin-bottom:4px;border:1px solid transparent;border-radius:16px;background:none;text-align:left;color:inherit;transition:background .15s,border-color .15s}
.ag-item:hover{background:var(--p)}
.ag-item.on{background:var(--yl);border-color:var(--yb);box-shadow:0 0 0 3px #f4c54222}
.ag-avatar{flex:none;display:inline-grid;place-items:center;border-radius:50%;background:radial-gradient(circle at 30% 25%,#2fa56a 0,var(--gl) 40%,var(--gd) 100%);color:#ffe08a;font:800 15px var(--fh);overflow:hidden;box-shadow:0 0 0 3px #f4c54233}
.ag-avatar img{width:100%;height:100%;object-fit:cover;display:block}
.ag-item .info{flex:1;min-width:0;display:block}
.ag-item .info b{display:block;font:800 13px 'DM Sans',sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ag-item .info span{display:block;margin-top:2px;font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ag-item .info em{display:block;margin-top:2px;font:700 10.5px 'DM Sans',sans-serif;font-style:normal;color:#7a5600}
.ag-item .meta{display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex:none}
.ag-item time{font-size:10.5px;color:var(--muted)}
.ag-item i{font-style:normal;font:800 10px 'DM Sans',sans-serif;padding:3px 8px;border-radius:99px}
.ag-item i.unread{min-width:20px;text-align:center;background:#e5483a;color:#fff}
.ag-item i.new{background:var(--y);color:#173d28}
.ag-item i.end{background:#eef1ef;color:#7b877f}

.ag-main{display:flex;flex-direction:column;min-width:0;min-height:0;background:#f4f7f5}
.ag-chead{position:relative;display:flex;align-items:center;gap:11px;padding:12px 14px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;flex:none}
.ag-chead:after{content:"";position:absolute;left:14px;right:14px;bottom:0;height:2px;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y));border-radius:2px 2px 0 0}
.ag-chead .who{flex:1;min-width:0}
.ag-chead .who b{display:block;font:800 15px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ag-chead .who span{display:block;margin-top:2px;font-size:11.5px;color:#ffffffd9}
.ag-back{display:none;width:36px;height:36px;flex:none;border:0;border-radius:12px;background:#ffffff29;color:#fff;place-items:center}
.ag-chead .acts{display:flex;gap:6px;flex:none}
.ag-chead .acts button{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 11px;border:1px solid #ffffff30;border-radius:11px;background:#ffffff1c;color:#fff;font:800 11.5px 'DM Sans',sans-serif}
.ag-chead .acts button:hover{background:#ffffff33}
.ag-chead .acts button.danger{background:#e5483a;border-color:#e5483a}
.ag-owner{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--yl);border-bottom:1px solid var(--yb);color:#7a5600;font-size:12px;line-height:1.5;flex:none}
.ag-owner span{flex:1}
.ag-owner button{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:10px;background:var(--g);color:#fff;font:800 11.5px 'DM Sans',sans-serif}
.ag-body{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:6px}
.ag-msg{position:relative;max-width:78%;padding:7px 12px 6px;border-radius:18px;font:500 13.5px/1.45 'DM Sans',sans-serif;word-wrap:break-word}
.ag-msg .sname{display:block;margin-bottom:2px;font:800 10.5px 'DM Sans',sans-serif;opacity:.75}
.ag-msg.in{align-self:flex-start;background:#fff;border:1px solid var(--line);border-bottom-left-radius:5px;box-shadow:0 2px 8px -6px #12301f66}
.ag-msg.out{align-self:flex-end;background:linear-gradient(135deg,#0b6840,#07552f);color:#fff;border-bottom-right-radius:5px;box-shadow:0 6px 14px -8px #07552fcc}
.ag-msg.pend{opacity:.75}
.ag-msg.fail{opacity:.55;outline:1px dashed #e5483a}
.ag-msg.flash{animation:agflash 1.2s ease}
@keyframes agflash{0%,60%{box-shadow:0 0 0 4px #f4c54299}100%{box-shadow:none}}
.ag-msg .meta{display:flex;justify-content:flex-end;align-items:center;gap:6px;margin-top:3px;font-size:10px;opacity:.7}
.ag-msg .meta em{font-style:italic}
.ag-msg .mx{position:absolute;top:4px;right:5px;width:22px;height:22px;border:0;border-radius:50%;background:transparent;color:inherit;display:grid;place-items:center;opacity:0;transition:opacity .2s}
.ag-msg:hover .mx,.ag-msg .mx:focus-visible{opacity:.8}
@media(hover:none){.ag-msg .mx{opacity:.6}}
.ag-msg .quote{margin:2px 0 6px;padding:6px 9px;border-left:3px solid var(--y);border-radius:8px;background:#07552f14;cursor:pointer;font-size:12px;line-height:1.35}
.ag-msg.out .quote{background:#ffffff29}
.ag-msg .quote b{display:block;font:700 11px 'DM Sans',sans-serif;opacity:.85}
.ag-msg .quote span{display:block;opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px}
.ag-msg .tx{white-space:pre-wrap}
.ag-msg.gone .mb i{opacity:.65;font-size:12.5px}
.ag-msg img.pic{display:block;max-width:240px;max-height:260px;width:auto;border-radius:14px;background:#e8eeea}
.ag-msg .fileline{color:inherit;font-weight:700;text-decoration:underline;word-break:break-all}
.ag-sys{align-self:center;margin:6px 0;padding:7px 13px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font:700 11.5px/1.45 'DM Sans',sans-serif;text-align:center}
.ag-typing{display:flex;align-items:center;gap:5px;padding:7px 12px;border-radius:14px;background:#fff;border:1px solid var(--line);font:600 11.5px 'DM Sans',sans-serif;color:var(--muted);align-self:flex-start}
.ag-typing span{width:6px;height:6px;border-radius:50%;background:var(--y);animation:agbnc 1.2s infinite}
.ag-typing span:nth-child(2){animation-delay:.15s}.ag-typing span:nth-child(3){animation-delay:.3s}
.ag-typing em{font-style:normal}
@keyframes agbnc{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}

.ag-qpanel{flex:none;max-height:42%;overflow-y:auto;padding:12px 14px;background:#fff;border-top:1px solid var(--line)}
.ag-qpanel .qh{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}
.ag-qpanel .qh b{font:800 13px var(--fh)}
.ag-qpanel .sw{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted);font-weight:600}
.ag-qpanel .sec{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0 6px;font:800 10.5px 'DM Sans',sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#7a5600}
.ag-qpanel select{max-width:60%;min-height:32px;padding:0 8px;border:1px solid var(--line);border-radius:9px;background:#fff;font:600 11.5px 'DM Sans',sans-serif;color:var(--ink)}
.ag-qpanel .chips{display:flex;flex-wrap:wrap;gap:7px}
.ag-qpanel .chip{min-height:34px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif}
.ag-qpanel .chip:hover:not(:disabled){background:#ffefba;border-style:solid}
.ag-qpanel .chip.tx{background:var(--p);border-color:#cfe3d6;color:var(--g)}
.ag-qpanel .chip:disabled{opacity:.45;cursor:not-allowed}
.ag-qpanel .hint{margin-top:10px;font-size:11px;color:var(--muted);line-height:1.55}
.ag-rbar{display:flex;align-items:center;gap:10px;margin:0 12px 6px;padding:8px 10px;border-radius:14px;background:var(--yl);border-left:4px solid var(--y);flex:none}
.ag-rbar div{flex:1;min-width:0}
.ag-rbar b{display:block;font:800 12px 'DM Sans',sans-serif;color:#7a5600}
.ag-rbar span{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ag-rbar button{width:28px;height:28px;border:0;border-radius:50%;background:#fff;color:var(--g);font:800 14px 'DM Sans',sans-serif}
.ag-composer{display:flex;align-items:flex-end;gap:8px;padding:10px 12px;background:#fff;border-top:1px solid var(--line);flex:none}
.ag-composer textarea{flex:1;min-height:44px;max-height:120px;padding:11px 14px;border:1px solid #dbe6de;border-radius:22px;font:500 13.5px/1.35 'DM Sans',sans-serif;resize:none;background:#f8faf9;color:var(--ink)}
.ag-composer textarea:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g);background:#fff}
.ag-composer textarea:disabled{opacity:.6}
.ag-composer .cbtn{width:44px;height:44px;flex:none;border:0;border-radius:50%;display:grid;place-items:center}
.ag-composer .soft{background:var(--p);color:var(--g)}
.ag-composer .send{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 8px 16px -8px #e0a800}
.ag-composer .cbtn:disabled{opacity:.4;cursor:not-allowed}
.ag-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:30px;text-align:center;color:var(--muted)}
.ag-empty svg{color:#cbd8d0;margin-bottom:8px}
.ag-empty h3{font:800 17px var(--fh);color:var(--ink);letter-spacing:-.02em}
.ag-empty p{margin:0;font-size:12.5px;max-width:300px;line-height:1.6}

.ag-toasts{position:fixed;top:calc(env(safe-area-inset-top,0px) + 66px);right:16px;z-index:2700;display:flex;flex-direction:column;gap:8px;width:min(340px,calc(100vw - 32px))}
.ag-toast{display:flex;align-items:flex-start;gap:11px;padding:12px;border-radius:16px;background:#fff;border:1px solid var(--yb);border-left:4px solid var(--y);box-shadow:0 16px 36px -12px #0a2a18aa;cursor:pointer;animation:agtoast .3s ease}
@keyframes agtoast{from{transform:translateX(20px);opacity:0}to{transform:none;opacity:1}}
.ag-toast .ti{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:11px;background:var(--p);color:var(--g)}
.ag-toast .tb{flex:1;min-width:0}
.ag-toast .tb b{display:block;font:800 12.5px 'DM Sans',sans-serif}
.ag-toast .tb span{display:block;margin-top:2px;font-size:11.5px;color:var(--muted);line-height:1.4}
.ag-toast button{border:0;background:none;color:var(--muted);font:800 17px/1 'DM Sans',sans-serif}
.ag-mmenu{position:fixed;z-index:2800;width:140px;padding:5px;border-radius:14px;background:#fff;border:1px solid var(--line);box-shadow:0 16px 34px -10px #072816b3}
.ag-mmenu .mi{display:block;width:100%;padding:10px 12px;border:0;border-radius:10px;background:none;text-align:left;font:700 13px 'DM Sans',sans-serif;color:var(--ink)}
.ag-mmenu .mi:hover{background:var(--yl)}.ag-mmenu .mi.dng{color:#d23b2f}

.ag-modal{position:fixed;inset:0;z-index:2600;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ag-dialog{width:100%;max-width:440px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:agpop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes agpop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ag-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ag-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ag-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1}
.ag-dbody{overflow-y:auto;padding:6px 18px 20px}
.ag-staff{display:grid;gap:8px}
.ag-staffitem{display:flex;align-items:center;gap:11px;width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:15px;background:#fff;text-align:left;font:700 13px 'DM Sans',sans-serif;color:var(--ink);transition:.15s}
.ag-staffitem span{flex:1;min-width:0}
.ag-staffitem .dot{width:20px;height:20px;flex:none;border:2px solid #cbd5cd;border-radius:50%;background:#fff}
.ag-staffitem.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.ag-staffitem.on .dot{border-color:var(--g);background:var(--g);box-shadow:inset 0 0 0 3px #fff}
.ag-btns{display:flex;gap:10px;margin-top:18px}
.ag-btns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif}
.ag-btns .no{background:#f0f3f0;color:#4f5d54}
.ag-btns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ag-btns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ag-btns .yes:disabled{opacity:.5;cursor:not-allowed}

@media(max-width:820px){
  .ag-split{grid-template-columns:1fr;height:clamp(520px,calc(100dvh - 230px),900px)}
  .ag-main{display:none}
  .ag-split.show-chat .ag-side{display:none}
  .ag-split.show-chat .ag-main{display:flex}
  .ag-back{display:grid}
  .ag-chead .acts button span{display:none}
  .ag-chead .acts button{padding:0;width:36px;justify-content:center}
  .ag-msg{max-width:88%}
  .ag-toasts{left:12px;right:12px;width:auto;top:calc(env(safe-area-inset-top,0px) + 64px)}
}
@media(max-width:520px){.ag-hero{padding:16px 15px 18px;border-radius:20px}.ag-split{border-radius:20px}}
@media(prefers-reduced-motion:reduce){.ag *,.ag-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`
