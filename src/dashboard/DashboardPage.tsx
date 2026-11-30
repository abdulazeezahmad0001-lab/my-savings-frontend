import { useCallback, useEffect, useRef, useState } from 'react'
import { ENDPOINTS, apiFetch } from '../api'
import { getToken, getUser } from '../auth'
import BrandLogo from '../components/BrandLogo'
import Icon from '../components/Icon'
import { useAuthModal } from '../components/LoginModal'
import Preloader, { PRELOADER_MS } from '../components/Preloader'
import { firstName, greeting, initials } from '../lib/format'
import { isStaffRole } from '../lib/roles'
import { Link, useRouter } from '../router'
import { useSeo } from '../seo'
import type { Summary } from '../types'
import { META, type PanelId } from './actions'
import { DashboardProvider, useDashboard } from './DashboardContext'
import PanelHost from './PanelHost'
import { Promo, PlanCards, RecentTransactions, Services, TxActions, WalletCard } from './sections'
import './Dashboard.css'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const SIDE: PanelId[] = ['plans', 'transactions', 'withdraw', 'send-money', 'loans', 'notifications', 'profile']

/** Close a small popup on outside click or Escape. */
function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, open, close])
}

/** Avatar button (left of the header) with a small dropdown. */
function ProfileMenu() {
  const { summary, openPanel, logout } = useDashboard()
  const { user } = summary
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  const go = (id: PanelId) => {
    setOpen(false)
    openPanel(id)
  }

  return (
    <div className="db-pop-wrap" ref={ref}>
      <button type="button" className="db-me" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen((o) => !o)}>
        {user.avatar ? <img src={user.avatar} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
        {initials(user.full_name)}
      </button>
      {open && (
        <div className="db-pop db-pop-left db-menu" role="menu">
          <div className="db-menu-who">
            <b>{user.full_name}</b>
            <small>Member</small>
          </div>
          <button type="button" role="menuitem" onClick={() => go('profile')}><Icon name="user" size={17} /> My account</button>
          <button type="button" role="menuitem" onClick={() => go('plans')}><Icon name="fixed" size={17} /> My plans</button>
          <button type="button" role="menuitem" onClick={() => go('support')}><Icon name="help" size={17} /> Support</button>
          <button type="button" role="menuitem" className="danger" onClick={logout}><Icon name="logout" size={17} /> Sign out</button>
        </div>
      )}
    </div>
  )
}

/** Bell with a small popup instead of jumping straight to a full panel. */
function NotificationPop() {
  const { summary, openPanel } = useDashboard()
  const { unread } = summary
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  return (
    <div className="db-pop-wrap" ref={ref}>
      <button type="button" className="db-icon-btn" aria-haspopup="dialog" aria-expanded={open} aria-label="Notifications" onClick={() => setOpen((o) => !o)}>
        <Icon name="bell" size={19} />
        {unread > 0 && <span className="db-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="db-pop db-pop-right db-notif" role="dialog" aria-label="Notifications">
          <div className="db-notif-ico"><Icon name="bell" size={20} /></div>
          <strong>{unread > 0 ? `${unread} new ${unread === 1 ? 'notification' : 'notifications'}` : 'You are all caught up'}</strong>
          <p>{unread > 0 ? 'You have updates waiting for you.' : 'New deposits, transfers and messages will show up here.'}</p>
          <button type="button" onClick={() => { setOpen(false); openPanel('notifications') }}>
            View all <Icon name="right" size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

function Layout() {
  const { summary, openPanel, logout } = useDashboard()
  const { user, unread } = summary
  const today = new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="db">
      {/* DESKTOP SIDEBAR */}
      <aside className="db-side" aria-label="Dashboard menu">
        <Link className="db-brand" to="/dashboard" aria-label="TAKE A STEP dashboard">
          <BrandLogo className="plain" />
        </Link>
        <nav className="db-nav" aria-label="Main">
          <button type="button" className="on" aria-current="page" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <Icon name="home" size={19} /> Overview
          </button>
          {SIDE.map((id) => (
            <button key={id} type="button" onClick={() => openPanel(id)}>
              <Icon name={META[id].icon} size={19} />
              {id === 'profile' ? 'My profile' : META[id].label}
              {id === 'notifications' && unread > 0 && <em>{unread}</em>}
            </button>
          ))}
        </nav>
        <div className="db-side-foot">
          <div className="db-help">
            <strong>Need a hand?</strong>
            <p>We are here to help you make every step count.</p>
            <button type="button" onClick={() => openPanel('support')}>
              Contact support <Icon name="right" size={15} />
            </button>
          </div>
          <button type="button" className="db-signout" onClick={logout}>
            <Icon name="logout" size={18} /> Sign out
          </button>
        </div>
      </aside>

      <div className="db-main">
        {/* TOP BAR: profile on the left, support + notifications on the right */}
        <header className="db-top">
          <div className="db-who">
            <ProfileMenu />
            <div className="db-hello">
              <h1>{greeting()}, {firstName(user.full_name)}</h1>
              <p>{today}</p>
            </div>
          </div>
          <div className="db-top-actions">
            <button type="button" className="db-icon-btn" aria-label="Support" onClick={() => openPanel('support')}>
              <Icon name="help" size={19} />
            </button>
            <NotificationPop />
          </div>
        </header>

        <main id="main" className="db-body">
          <section className="db-hero">
            <WalletCard />
            <RecentTransactions />
          </section>

          {/* Send / Withdraw / Loan: phones only, right after transactions */}
          <TxActions />

          {/* VTU + savings plans, joined */}
          <Services />

          <section className="db-lower">
            <PlanCards />
            <Promo />
          </section>
          <footer className="db-foot">© {new Date().getFullYear()} TAKE A STEP · Student &amp; Low-Income Earner Savings</footer>
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="db-bottom" aria-label="Mobile navigation">
        <button type="button" className="on" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <Icon name="home" size={21} /> Home
        </button>
        <button type="button" onClick={() => openPanel('rewards')}>
          <Icon name="star" size={21} /> Rewards
        </button>
        <button type="button" className="fab" aria-label="Send money" onClick={() => openPanel('send-money')}>
          <Icon name="send" size={24} />
        </button>
        <button type="button" onClick={() => openPanel('loans')}>
          <Icon name="loan" size={21} /> Loans
        </button>
        <button type="button" onClick={() => openPanel('profile')}>
          <Icon name="user" size={21} /> Me
        </button>
      </nav>

      <PanelHost />
    </div>
  )
}

type State = { status: 'loading' } | { status: 'ready'; data: Summary } | { status: 'error'; message: string }

export default function DashboardPage() {
  useSeo({ title: 'Dashboard | TAKE A STEP', description: 'Your TAKE A STEP dashboard.', path: '/dashboard', noindex: true })
  const { navigate } = useRouter()
  const { openLogin } = useAuthModal()
  const [state, setState] = useState<State>({ status: 'loading' })
  const signedIn = Boolean(getToken())

  const backToLogin = useCallback(() => {
    navigate('/')
    openLogin()
  }, [navigate, openLogin])

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const [data] = await Promise.all([apiFetch<Summary>(ENDPOINTS.summary), wait(PRELOADER_MS)])
      setState({ status: 'ready', data })
    } catch (e) {
      setState({ status: 'error', message: e instanceof Error ? e.message : 'We could not load your dashboard.' })
    }
  }, [])

  useEffect(() => {
    if (!signedIn) { backToLogin(); return }
    // staff (agent, director, super admin) belong in the staff console, not the member dashboard
    if (isStaffRole(getUser()?.role)) { navigate('/superadmin-dashboard'); return }
    void load()
  }, [signedIn, backToLogin, navigate, load])

  if (!signedIn) return null
  if (state.status === 'loading') return <Preloader mode="full" label="Getting your dashboard ready..." />

  if (state.status === 'error')
    return (
      <main className="db-error">
        <span><Icon name="alert" size={30} /></span>
        <h1>We could not load your dashboard</h1>
        <p>{state.message}</p>
        <div>
          <button type="button" className="pn-btn" onClick={() => void load()}>Try again</button>
          <button type="button" className="pn-btn ghost" onClick={backToLogin}>Back to log in</button>
        </div>
      </main>
    )

  return (
    <DashboardProvider initial={state.data}>
      <Layout />
    </DashboardProvider>
  )
}
