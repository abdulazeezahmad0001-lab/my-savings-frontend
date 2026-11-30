import { Suspense, lazy, useEffect } from 'react'
import { getToken, getUser } from './auth'
import DashboardPage from './dashboard/DashboardPage'
import Footer from './components/Footer'
import Landing from './components/Landing'
import { AuthModalProvider, useAuthModal } from './components/LoginModal'
import Nav from './components/Nav'
import Preloader, { warmPreloader } from './components/Preloader'
import AboutPage from './pages/AboutPage'
import ContactPage from './pages/ContactPage'
import NotFoundPage from './pages/NotFoundPage'
import PrivacyPage from './pages/PrivacyPage'
import RegisterPage from './pages/RegisterPage'
import SupportPage from './pages/SupportPage'
import TermsPage from './pages/TermsPage'
import { isStaffRole } from './lib/roles'
import { Router, useRouter } from './router'

/* The staff console (overview, members, withdrawals, transactions, complaints, live chat, settings) loads only for staff. */
const StaffConsole = lazy(() => import('./dashboard/superadmin/StaffConsole'))

function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <main id="main" style={{ padding: '140px 24px 100px', textAlign: 'center', minHeight: '60vh' }}>
      <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.6rem)', margin: '0 auto', maxWidth: 'none' }}>{title}</h1>
      <p style={{ fontSize: 16, marginTop: 16, color: '#5a6b61' }}>{text}</p>
    </main>
  )
}

/** Full-screen staff area. Not signed in -> login popup. Signed in as a member -> member dashboard. */
function StaffGate() {
  const { navigate } = useRouter()
  const { openLogin } = useAuthModal()
  const signedIn = Boolean(getToken())
  const staff = isStaffRole(getUser()?.role)

  useEffect(() => {
    if (!signedIn) {
      navigate('/')
      openLogin()
    } else if (!staff) {
      navigate('/dashboard')
    }
  }, [signedIn, staff, navigate, openLogin])

  if (!signedIn || !staff) return null
  return (
    <Suspense fallback={<Preloader mode="full" label="Opening the staff console..." />}>
      <StaffConsole />
    </Suspense>
  )
}

function Pages() {
  const { loc } = useRouter()

  // Pages that use the whole screen (no website menu or footer)
  if (loc.path === '/register') return <RegisterPage />
  if (loc.path === '/dashboard') return <DashboardPage />
  if (loc.path === '/superadmin-dashboard') return <StaffGate />

  let page
  switch (loc.path) {
    case '/':
    case '/login': // /login opens the login popup over the home page (see LoginModal.tsx)
      page = <Landing />
      break
    case '/about':
      page = <AboutPage />
      break
    case '/support':
      page = <SupportPage />
      break
    case '/contact':
      page = <ContactPage />
      break
    case '/privacy-policy':
      page = <PrivacyPage />
      break
    case '/terms-and-conditions':
      page = <TermsPage />
      break

    // TODO: replace these placeholders with your real pages
    case '/forgot-password':
      page = <ComingSoon title="Reset your password" text="The password reset page is coming soon." />
      break

    default:
      page = <NotFoundPage />
  }

  return (
    <>
      <Nav />
      {page}
      <Footer />
    </>
  )
}

function AppContent() {
  const { loading } = useRouter()
  return (
    <>
      <Pages />
      {loading && <Preloader mode="full" label="Getting things ready..." />}
    </>
  )
}

export default function App() {
  useEffect(() => {
    warmPreloader() // so the GIF is cached before it is needed
  }, [])

  return (
    <Router>
      <AuthModalProvider>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <AppContent />
      </AuthModalProvider>
    </Router>
  )
}
