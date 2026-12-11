import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { LOGIN_ENDPOINT, networkMessage } from '../api'
import { saveSession, type SessionUser } from '../auth'
import { homePathFor } from '../lib/roles'
import { useRouter } from '../router'
import Icon from './Icon'
import './LoginModal.css'

/* ------------------------------------------------------------------ */
/* Open / close from anywhere: const { openLogin } = useAuthModal()     */
/* ------------------------------------------------------------------ */
type Ctx = { isOpen: boolean; openLogin: () => void; closeLogin: () => void }
const AuthModalContext = createContext<Ctx | null>(null)

export function useAuthModal() {
  const ctx = useContext(AuthModalContext)
  if (!ctx) throw new Error('useAuthModal must be used inside <AuthModalProvider>')
  return ctx
}

export function AuthModalProvider({ children }: { children: ReactNode }) {
  const { loc, navigate } = useRouter()
  const [open, setOpen] = useState(false)

  const openLogin = useCallback(() => setOpen(true), [])
  const closeLogin = useCallback(() => {
    setOpen(false)
    // if someone arrived on /login directly, closing the popup returns them to the home page
    if (window.location.pathname === '/login') navigate('/')
  }, [navigate])

  // visiting /login opens the popup over the home page
  useEffect(() => {
    if (loc.path === '/login') setOpen(true)
  }, [loc.path])

  const value = useMemo(() => ({ isOpen: open, openLogin, closeLogin }), [open, openLogin, closeLogin])

  const handleSuccess = useCallback(
    (path: string) => {
      setOpen(false)
      navigate(path)
    },
    [navigate],
  )

  return (
    <AuthModalContext.Provider value={value}>
      {children}
      {open && createPortal(<LoginDialog onClose={closeLogin} onSuccess={handleSuccess} />, document.body)}
    </AuthModalContext.Provider>
  )
}

/* ------------------------------------------------------------------ */
/* The popup                                                            */
/* ------------------------------------------------------------------ */
type LoginResponse = { token?: string; user?: SessionUser; error?: string }

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
const isPhone = (v: string) => /^\+?\d{10,15}$/.test(v.replace(/[\s-]/g, ''))
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'

function Logo() {
  const [failed, setFailed] = useState(false)
  return (
    <span className="lm-logo">
      {failed ? (
        <b>TAKE A STEP</b>
      ) : (
        <img src="/logo.png" alt="TAKE A STEP" onError={() => setFailed(true)} />
      )}
    </span>
  )
}

function LoginDialog({ onClose, onSuccess }: { onClose: () => void; onSuccess: (path: string) => void }) {
  const [step, setStep] = useState<1 | 2>(1)
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [closing, setClosing] = useState(false)

  const dialogRef = useRef<HTMLDivElement>(null)
  const idRef = useRef<HTMLInputElement>(null)
  const pwRef = useRef<HTMLInputElement>(null)
  const closeTimer = useRef(0)
  // remembered before the first paint, so focus can go back to the button that opened this
  const returnFocus = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)

  /* Smooth close */
  const requestClose = useCallback(() => {
    if (closing) return
    setClosing(true)
    closeTimer.current = window.setTimeout(onClose, 190)
  }, [closing, onClose])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  /* Lock page scroll, hide the page from screen readers and keyboards while open */
  useEffect(() => {
    const html = document.documentElement
    const root = document.getElementById('root')
    const scrollbar = window.innerWidth - html.clientWidth
    html.classList.add('lm-open')
    if (scrollbar > 0) html.style.paddingRight = `${scrollbar}px`
    root?.setAttribute('inert', '')
    const back = returnFocus.current
    return () => {
      html.classList.remove('lm-open')
      html.style.paddingRight = ''
      root?.removeAttribute('inert')
      back?.focus?.()
    }
  }, [])

  /* Escape closes */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [requestClose])

  /* Focus the right field. On touch screens skip step 1, so the keyboard does not cover the sheet. */
  useEffect(() => {
    const touch = window.matchMedia('(pointer: coarse)').matches
    if (step === 1 && !touch) idRef.current?.focus()
    if (step === 2) pwRef.current?.focus()
  }, [step])

  /* Keep Tab inside the popup */
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return
    const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
    if (!nodes || nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  /* Step 1: who are you */
  const handleContinue = (e: FormEvent) => {
    e.preventDefault()
    const v = identifier.trim()
    if (!v) return setError('Enter your email address or phone number.')
    if (!isEmail(v) && !isPhone(v)) return setError('That does not look like an email address or phone number. Please check it.')
    setIdentifier(v)
    setError('')
    setStep(2)
  }

  /* Step 2: password, then talk to the server */
  const handleLogin = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) return setError('Enter your password.')

    setError('')
    setLoading(true)
    try {
      const res = await fetch(LOGIN_ENDPOINT, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit', // the app signs in with a token, not cookies, so no credentialed CORS is needed
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: identifier, password }),
      })
      if (res.status >= 502 && res.status <= 504) throw new TypeError(`gateway error ${res.status}`)
      const data = (await res.json().catch(() => ({}))) as LoginResponse

      if (!res.ok) throw new Error(data.error || 'Login failed. Please check your details and try again.')
      if (!data.token || !data.user) throw new Error('The server sent an unexpected reply. Please try again.')

      saveSession(data.token, data.user, remember)
      onSuccess(homePathFor(data.user.role)) // staff, directors and super admins go to the staff console
    } catch (err) {
      setError(
        err instanceof TypeError
          ? // TEMPORARY DEBUG: the [brackets] show the real cause. Put networkMessage() back after the phone problem is fixed.
            `We could not reach the server. Check your connection and try again. [${err.name}: ${err.message} | ${LOGIN_ENDPOINT} | Site: ${window.location.origin}]`
          : err instanceof Error
            ? err.message
            : 'Something went wrong. Please try again.',
      )
    } finally {
      setLoading(false)
    }
  }

  const goTo = (path: string) => {
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      onSuccess(path) // closes the popup and opens the page without a reload
    }, 150)
  }

  return (
    <div
      className={`lm-overlay${closing ? ' is-closing' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        ref={dialogRef}
        className="lm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lm-title"
        aria-describedby="lm-sub"
        onKeyDown={onKeyDown}
      >
        {/* Left: branding (desktop and tablet only) */}
        <aside className="lm-side" aria-hidden="true">
          <span className="lm-rings" />
          <Logo />
          <div>
            <span className="lm-pill">Your savings journey starts here</span>
            <p className="lm-big">
              Small steps.
              <b>Stronger future.</b>
            </p>
            <ul className="lm-perks">
              {['Save in small amounts, your way', 'Buy cheap data and airtime', 'See every naira that moves'].map((t) => (
                <li key={t}>
                  <i>
                    <Icon name="check" size={14} />
                  </i>
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="lm-stairs">
            <i />
            <i />
            <i />
          </div>
        </aside>

        {/* Right: the form */}
        <div className="lm-main">
          <button type="button" className="lm-close" aria-label="Close sign in" onClick={requestClose}>
            <Icon name="x" size={20} />
          </button>

          <div className="lm-inner">
            <span className="lm-grab" aria-hidden="true" />
            <div className="lm-mobile-brand">
              <Logo />
            </div>

            <div className="lm-progress" aria-hidden="true">
              <i className="on" />
              <i className={step === 2 ? 'on' : ''} />
            </div>

            <h2 id="lm-title" className="lm-title">
              Welcome back<span>.</span>
            </h2>
            <p id="lm-sub" className="lm-sub">
              {step === 1
                ? 'Enter your email address or phone number to get started.'
                : 'Enter your password to securely open your account.'}
            </p>

            {error && (
              <div className="lm-alert" role="alert" key={error}>
                <Icon name="alert" size={18} />
                <span>{error}</span>
              </div>
            )}

            {step === 1 && (
              <form className="lm-step" onSubmit={handleContinue} noValidate>
                <label className="lm-label" htmlFor="lm-id">
                  Email address or phone number
                </label>
                <div className="lm-input">
                  <span className="lm-ico">
                    <Icon name="user" size={18} />
                  </span>
                  <input
                    id="lm-id"
                    ref={idRef}
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="name@example.com or 0801 234 5678"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
                <p className="lm-hint">Use the email or phone number linked to your account.</p>

                <button type="submit" className="lm-btn">
                  Continue
                  <Icon name="arrowr" size={18} />
                </button>
              </form>
            )}

            {step === 2 && (
              <form className="lm-step" onSubmit={handleLogin} noValidate>
                <div className="lm-who">
                  <i>
                    <Icon name="user" size={16} />
                  </i>
                  <span title={identifier}>{identifier}</span>
                  <button type="button" onClick={() => { setStep(1); setError('') }}>
                    Change
                  </button>
                </div>

                <label className="lm-label" htmlFor="lm-pw">
                  Your password
                </label>
                <div className="lm-input has-action">
                  <span className="lm-ico">
                    <Icon name="lock" size={18} />
                  </span>
                  <input
                    id="lm-pw"
                    ref={pwRef}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="lm-eye"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    <Icon name={showPassword ? 'eyeoff' : 'eye'} size={19} />
                  </button>
                </div>

                <div className="lm-row">
                  <label className="lm-check">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    Remember me
                  </label>
                  <button type="button" className="lm-link" onClick={() => goTo('/forgot-password')}>
                    Forgot password?
                  </button>
                </div>

                <button type="submit" className="lm-btn" disabled={loading}>
                  {loading ? (
                    <>
                      <span className="lm-spin" aria-hidden="true" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign in securely
                      <Icon name="arrowr" size={18} />
                    </>
                  )}
                </button>

                <button type="button" className="lm-back" onClick={() => { setStep(1); setError('') }}>
                  <Icon name="arrowl" size={16} />
                  Back to email or phone
                </button>
              </form>
            )}

            <div className="lm-foot">
              <button type="button" className="lm-alt" onClick={() => goTo('/register')}>
                <Icon name="plus" size={17} />
                Create an account
              </button>
              <p className="lm-secure">
                <Icon name="shield" size={15} />
                Secure sign-in. Your information stays protected.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

