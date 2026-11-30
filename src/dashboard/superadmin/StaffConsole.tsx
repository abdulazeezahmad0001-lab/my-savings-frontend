import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { clearSession } from '../../auth'
import { useRouter } from '../../router'
import { chatQueue, getMe, listWithdrawals, pollTickets } from './api'
import { Equalizer, LiveDesk } from './LiveDesk'
import { ROLE_LABEL } from './types'
import type { ChatRow, Me } from './types'
import { Avatar, Icon, Skeleton, ToastProvider, cx, useToast, usePoll } from './ui'
import './StaffConsole.css'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Staff console (React)
   One shell for every staff page — Overview, Members, Withdrawals, Transactions, Complaints,
   Live chat and Settings — plus the Live Desk bar. Sections switch with the URL hash (#/members …)
   so no router changes are needed. Light / dark theme, alert sound and Live Desk state are remembered.
   Wire-up: render <StaffConsole /> on your '/superadmin-dashboard' route.
   ════════════════════════════════════════════════════════════════════════ */

export type Section = 'overview' | 'members' | 'withdrawals' | 'transactions' | 'complaints' | 'chat' | 'settings'
export interface Live { waiting: number; active: number; unread: number; open: number; pendingWd: number }
export interface PageProps { me: Me; go: (s: Section, arg?: number | string) => void; arg?: number | string; live: Live; refreshLive: () => void; openDesk: () => void }

const OverviewPage = lazy(() => import('./pages/Overview'))
const MembersPage = lazy(() => import('./pages/Members'))
const WithdrawalsPage = lazy(() => import('./pages/Withdrawals'))
const TransactionsPage = lazy(() => import('./pages/Transactions'))
const ComplaintsPage = lazy(() => import('./pages/Complaints'))
const ChatPage = lazy(() => import('./pages/LiveChat'))
const SettingsPage = lazy(() => import('./pages/Settings'))

const NAV: { key: Section; label: string; icon: string; roles?: Me['role'][] }[] = [
  { key: 'overview', label: 'Overview', icon: 'home' },
  { key: 'members', label: 'Members', icon: 'users' },
  { key: 'withdrawals', label: 'Withdrawals', icon: 'wallet' },
  { key: 'transactions', label: 'Transactions', icon: 'list' },
  { key: 'complaints', label: 'Complaints', icon: 'ticket' },
  { key: 'chat', label: 'Live chat', icon: 'chat' },
  { key: 'settings', label: 'Settings', icon: 'user' },
]
const TITLES: Record<Section, [string, string]> = {
  overview: ['Mission control', 'Everything happening across TAKE A STEP, live.'],
  members: ['Members', 'Search, verify and look after every member.'],
  withdrawals: ['Withdrawals', 'Approve or reject payout requests.'],
  transactions: ['Transactions', 'Every naira in and out, across all plans.'],
  complaints: ['Complaints', 'Member tickets that need an answer.'],
  chat: ['Live chat', 'Talk to members in real time.'],
  settings: ['Settings', 'Your profile, password and preferences.'],
}
const parseHash = (): Section => { const h = window.location.hash.replace(/^#\/?/, '') as Section; return NAV.some(n => n.key === h) ? h : 'overview' }
const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/** short two-tone chime made with WebAudio (no external sound file) */
function chime() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC(), t = ctx.currentTime
    ;[[880, 0], [1175, 0.13]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination)
      g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.22)
      o.start(t + d); o.stop(t + d + 0.25)
    })
    window.setTimeout(() => ctx.close(), 700)
  } catch { /* audio blocked */ }
}

function Shell({ me }: { me: Me }) {
  const toast = useToast()
  const { navigate } = useRouter()
  const [section, setSection] = useState<Section>(parseHash)
  const [arg, setArg] = useState<number | string | undefined>()
  const [theme, setTheme] = useState(() => read('theme', 'light'))
  const [sound, setSound] = useState(() => read('sc.sound', '1') === '1')
  const [menu, setMenu] = useState(false)
  const [desk, setDesk] = useState(false)
  const [prof, setProf] = useState(false)
  const [queue, setQueue] = useState<ChatRow[]>([])
  const [qLoading, setQLoading] = useState(true)
  const [open, setOpen] = useState(0)
  const [pendingWd, setPendingWd] = useState(0)
  const lastUnread = useRef(0)
  const lastWaiting = useRef(-1)
  const lastTicket = useRef(0)

  useEffect(() => { const on = () => { setSection(parseHash()); setMenu(false) }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on) }, [])
  useEffect(() => { write('theme', theme) }, [theme])
  useEffect(() => { write('sc.sound', sound ? '1' : '0') }, [sound])
  useEffect(() => { document.title = `${TITLES[section][0]} | Staff` }, [section])
  useEffect(() => { if (!prof) return; const h = () => setProf(false); window.addEventListener('click', h); return () => window.removeEventListener('click', h) }, [prof])

  const go = useCallback((s: Section, a?: number | string) => { setArg(a); setDesk(false); window.location.hash = `/${s}`; setSection(s); window.scrollTo({ top: 0 }) }, [])

  /* live signals: chat queue (8s), complaints (12s), pending withdrawals (20s) */
  const loadQueue = useCallback(async () => {
    try {
      const rows = await chatQueue(true)
      setQueue(rows)
      const unread = rows.filter(r => r.status !== 'ended').reduce((s, r) => s + r.unread, 0)
      const waiting = rows.filter(r => r.status === 'waiting').length
      if ((unread > lastUnread.current || (lastWaiting.current >= 0 && waiting > lastWaiting.current)) && sound) chime()
      if (lastWaiting.current >= 0 && waiting > lastWaiting.current) toast('New chat waiting', 'info', 'A member just started a conversation.')
      lastUnread.current = unread; lastWaiting.current = waiting
    } catch { /* keep the last known queue */ } finally { setQLoading(false) }
  }, [sound, toast])
  usePoll(() => { void loadQueue() }, 8000, [loadQueue])
  usePoll(() => {
    pollTickets(lastTicket.current).then(r => {
      setOpen(r.open_count)
      if (r.latest) {
        if (lastTicket.current > 0 && r.latest.id > lastTicket.current) { toast('New complaint', 'info', `${r.latest.customer} · ${r.latest.issue_type}`); if (sound) chime() }
        lastTicket.current = Math.max(lastTicket.current, r.latest.id)
      }
    }).catch(() => undefined)
  }, 12000, [sound])
  usePoll(() => { listWithdrawals('pending').then(r => setPendingWd(r.length)).catch(() => undefined) }, 20000)

  const live: Live = {
    waiting: queue.filter(r => r.status === 'waiting').length,
    active: queue.filter(r => r.status === 'active').length,
    unread: queue.filter(r => r.status !== 'ended').reduce((s, r) => s + r.unread, 0),
    open, pendingWd,
  }
  const props: PageProps = { me, go, arg, live, refreshLive: () => void loadQueue(), openDesk: () => setDesk(true) }
  const [title, sub] = TITLES[section]
  const badge = (k: Section) => (k === 'complaints' ? live.open : k === 'chat' ? live.waiting : k === 'withdrawals' ? live.pendingWd : 0)
  const logout = () => { clearSession(); navigate('/') }

  const page: ReactNode = (() => {
    switch (section) {
      case 'members': return <MembersPage {...props} />
      case 'withdrawals': return <WithdrawalsPage {...props} />
      case 'transactions': return <TransactionsPage {...props} />
      case 'complaints': return <ComplaintsPage {...props} />
      case 'chat': return <ChatPage {...props} queue={queue} />
      case 'settings': return <SettingsPage {...props} theme={theme} onTheme={setTheme} sound={sound} onSound={setSound} />
      default: return <OverviewPage {...props} />
    }
  })()

  return (
    <div className="sc" data-theme={theme}>
      <div className={cx('sc-veil', menu && 'open')} onClick={() => setMenu(false)} />
      <aside className={cx('sc-side', menu && 'open')} aria-label="Staff navigation">
        <a className="sc-brand" href="#/overview" onClick={e => { e.preventDefault(); go('overview') }}>
          <img src="/images/logo.jpg" alt="" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
          <div><b>TAKE A STEP</b><small>Staff console</small></div>
        </a>
        <nav className="sc-nav">
          {NAV.filter(n => !n.roles || n.roles.includes(me.role)).map(n => (
            <button key={n.key} type="button" className={cx(section === n.key && 'on')} aria-current={section === n.key ? 'page' : undefined} onClick={() => go(n.key)}>
              <span className="ic"><Icon name={n.icon} size={18} /></span><span className="tx">{n.label}</span>
              {badge(n.key) > 0 && <em className={cx(n.key === 'chat' && 'live')}>{badge(n.key)}</em>}
            </button>
          ))}
        </nav>
        <div className="sc-me">
          <Avatar name={me.name} size={38} ring="on" />
          <div><b>{me.name.split(' ')[0]}</b><small>{ROLE_LABEL[me.role]} · online</small></div>
          <button type="button" onClick={logout} aria-label="Sign out" title="Sign out"><Icon name="logout" size={17} /></button>
        </div>
      </aside>

      <div className="sc-main">
        <header className="sc-top">
          <button type="button" className="sc-ico menu" onClick={() => setMenu(true)} aria-label="Open menu"><Icon name="menu" size={20} /></button>
          <div className="sc-title"><h1>{title}</h1><p>{sub}</p></div>
          <button type="button" className={cx('sc-ticker', live.waiting > 0 && 'hot')} onClick={() => setDesk(true)} aria-label="Open Live Desk">
            <Equalizer level={live.waiting} />
            <span><b>{live.waiting}</b> waiting</span><span className="sep" /><span><b>{live.active}</b> active</span>
            {live.unread > 0 && <em>{live.unread}</em>}
          </button>
          <div className="sc-tools">
            <button type="button" className="sc-ico" onClick={() => go('complaints')} aria-label="Complaints" title="Complaints"><Icon name="ticket" size={19} />{live.open > 0 && <i className="dot">{live.open > 9 ? '9+' : live.open}</i>}</button>
            <button type="button" className="sc-ico desk" onClick={() => setDesk(true)} aria-label="Live Desk" title="Live Desk"><Icon name="chat" size={19} />{live.unread > 0 && <i className="dot live">{live.unread > 9 ? '9+' : live.unread}</i>}</button>
            <button type="button" className="sc-ico" onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))} aria-label="Toggle theme" title="Light / dark"><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
            <div className="sc-prof" onClick={e => e.stopPropagation()}>
              <button type="button" onClick={() => setProf(p => !p)} aria-haspopup="menu" aria-expanded={prof}><Avatar name={me.name} size={30} /><span>{me.name.split(' ')[0]}</span><Icon name="chev" size={14} /></button>
              {prof && (
                <div className="sc-menu" role="menu">
                  <div className="h"><b>{me.name}</b><small>{ROLE_LABEL[me.role]}</small></div>
                  <button type="button" role="menuitem" onClick={() => { setProf(false); go('settings') }}><Icon name="user" size={16} />Settings</button>
                  <button type="button" role="menuitem" className="danger" onClick={logout}><Icon name="logout" size={16} />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="sc-body" key={section}>
          <Suspense fallback={<div className="sc-card pad"><Skeleton rows={6} /></div>}>{page}</Suspense>
        </main>
      </div>

      <LiveDesk open={desk} onClose={() => setDesk(false)} rows={queue} me={me} loading={qLoading} sound={sound} onSound={setSound}
        onRefresh={() => void loadQueue()} onOpen={id => { setDesk(false); go('chat', id) }} />
    </div>
  )
}

export default function StaffConsole() {
  const [me, setMe] = useState<Me | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { getMe().then(setMe).catch(e => setErr((e as Error).message || 'Could not verify your staff session.')) }, [])
  if (err) return <div className="sc-fatal"><b>Staff session needed</b><p>{err}</p><button type="button" onClick={() => window.location.reload()}>Try again</button></div>
  if (!me) return <div className="sc-fatal"><div className="sc-spin" /><p>Opening the console…</p></div>
  return <ToastProvider><Shell me={me} /></ToastProvider>
}
