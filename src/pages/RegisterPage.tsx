import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, API_URL, ENDPOINTS, LOGIN_ENDPOINT, apiFetch } from '../api'
import { saveSession } from '../auth'
import BrandLogo from '../components/BrandLogo'
import Icon from '../components/Icon'
import { useAuthModal } from '../components/LoginModal'
import Preloader, { PRELOADER_MS } from '../components/Preloader'
import { Link, useRouter } from '../router'
import { useSeo } from '../seo'
import type { RegisterResult } from '../types'
import './RegisterPage.css'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const USERNAME_RE = /^[a-zA-Z0-9_]+$/
const PASSWORD_RE = /(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/
const GOOGLE = import.meta.env.VITE_ENABLE_GOOGLE === 'true'

type IdType = 'bvn' | 'nin' | 'skip'
type Errors = Record<string, string>

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.')

/** Strong random password that always satisfies the rules (upper, lower, number). */
function makePassword() {
  const rnd = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n
  const L = 'abcdefghjkmnpqrstuvwxyz'
  const U = 'ABCDEFGHJKMNPQRSTUVWXYZ'
  const D = '23456789'
  const S = '!@#$%'
  const all = L + U + D + S
  const chars = [L[rnd(L.length)], U[rnd(U.length)], D[rnd(D.length)], S[rnd(S.length)]]
  while (chars.length < 14) chars.push(all[rnd(all.length)])
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rnd(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export default function RegisterPage() {
  useSeo({
    title: 'Create your account | TAKE A STEP',
    description: 'Open your TAKE A STEP account in minutes. Verify your email, then start saving in small amounts and buying data from one wallet.',
    path: '/register',
  })

  const { loc, navigate } = useRouter()
  const { openLogin } = useAuthModal()

  const [step, setStep] = useState<1 | 2>(1)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [verified, setVerified] = useState(false)
  const [verifyToken, setVerifyToken] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [note, setNote] = useState('')

  const [idType, setIdType] = useState<IdType>('bvn')
  const [form, setForm] = useState({
    fullName: '',
    username: '',
    phone: '',
    referral: new URLSearchParams(loc.search).get('ref') ?? '',
    password: '',
    confirm: '',
    bvn: '',
    nin: '',
  })
  const [agree, setAgree] = useState(false)
  const [showPw, setShowPw] = useState(false)

  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState<null | 'send' | 'verify' | 'submit'>(null)
  const [done, setDone] = useState<RegisterResult | null>(null)
  const [copied, setCopied] = useState(false)
  const topRef = useRef<HTMLDivElement>(null)

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const digits = (k: 'bvn' | 'nin' | 'phone') => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, 11) }))

  /* resend countdown */
  useEffect(() => {
    if (countdown <= 0) return
    const id = window.setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => window.clearTimeout(id)
  }, [countdown])

  /* ---------- Step 1: verify email ---------- */
  const sendCode = async () => {
    const v = email.trim()
    if (!v) return setErrors({ email: 'Email is required' })
    if (!EMAIL_RE.test(v)) return setErrors({ email: 'Invalid email format' })
    setErrors({})
    setBusy('send')
    try {
      await apiFetch(ENDPOINTS.sendCode, { body: { email: v }, auth: false })
      setEmail(v)
      setCodeSent(true)
      setCountdown(60)
      setNote(`We sent a 6-digit code to ${v}. It stays valid for 10 minutes.`)
    } catch (e) {
      setErrors({ email: message(e) })
    } finally {
      setBusy(null)
    }
  }

  const verifyCode = async () => {
    const c = code.trim()
    if (!/^\d{6}$/.test(c)) return setErrors({ code: 'Enter the 6-digit code from your email' })
    setErrors({})
    setBusy('verify')
    try {
      const res = await apiFetch<{ verification_token?: string }>(ENDPOINTS.verifyCode, { body: { email, code: c }, auth: false })
      setVerifyToken(res.verification_token ?? '')
      setVerified(true)
      setNote('Email verified. Now create your account.')
      window.setTimeout(() => setStep(2), 800)
    } catch (e) {
      setErrors({ code: message(e) })
    } finally {
      setBusy(null)
    }
  }

  /* ---------- Step 2: create account ---------- */
  const validate = (): Errors => {
    const e: Errors = {}
    if (!form.fullName.trim()) e.full_name = 'Full name required'
    if (!form.username.trim()) e.username = 'Username required'
    else if (!USERNAME_RE.test(form.username.trim())) e.username = 'Only letters, numbers, underscore'
    if (!form.phone) e.phone = 'Phone required'
    else if (!/^\d{11}$/.test(form.phone)) e.phone = 'Must be 11 digits'
    if (!form.password) e.password = 'Password required'
    else if (form.password.length < 8) e.password = 'Minimum 8 characters'
    else if (!PASSWORD_RE.test(form.password)) e.password = 'Must contain uppercase, lowercase and a number'
    if (form.password !== form.confirm) e.confirm = 'Passwords do not match'
    if (idType === 'bvn') {
      if (!form.bvn) e.primary_id = 'Enter your BVN or choose "Skip for now"'
      else if (!/^\d{11}$/.test(form.bvn)) e.primary_id = 'BVN must be exactly 11 digits'
    }
    if (idType === 'nin') {
      if (!form.nin) e.primary_id = 'Enter your NIN or choose "Skip for now"'
      else if (!/^\d{11}$/.test(form.nin)) e.primary_id = 'NIN must be exactly 11 digits'
    }
    if (!agree) e.terms = 'You must agree to the terms to continue.'
    return e
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length) return

    setBusy('submit')
    try {
      const [res] = await Promise.all([
        apiFetch<RegisterResult>(ENDPOINTS.register, {
          auth: false,
          body: {
            full_name: form.fullName.trim(),
            username: form.username.trim(),
            email,
            phone: form.phone,
            password: form.password,
            id_type: idType === 'skip' ? '' : idType,
            bvn: idType === 'bvn' ? form.bvn : '',
            nin: idType === 'nin' ? form.nin : '',
            referral_code: form.referral.trim(),
            verification_token: verifyToken,
          },
        }),
        wait(PRELOADER_MS), // lets the whole logo animation play
      ])

      let { token, user } = res
      if (!token || !user) {
        // the server did not sign us in: do it with the details just used
        const r = await fetch(LOGIN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: form.password }),
        })
        const d = (await r.json().catch(() => ({}))) as { token?: string; user?: RegisterResult['user'] }
        token = d.token
        user = d.user
      }
      if (token && user) saveSession(token, user, true)
      setDone(res)
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields)
      else setErrors({ general: message(e) })
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } finally {
      setBusy(null)
    }
  }

  const copyAccount = async () => {
    const n = done?.virtual_account?.account_number
    if (!n) return
    try {
      await navigator.clipboard.writeText(n)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      /* clipboard blocked */
    }
  }

  const err = (k: string) => (errors[k] ? <p className="rg-err" id={`rg-${k}-err`} role="alert">{errors[k]}</p> : null)
  const aria = (k: string) => ({ 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k] ? `rg-${k}-err` : undefined })

  return (
    <main id="main" className="rg">
      <div className="rg-card">
        {/* Brand panel */}
        <aside className="rg-side" aria-hidden="true">
          <span className="rg-rings" />
          <BrandLogo />
          <div>
            <span className="rg-pill">Your savings journey starts here</span>
            <p className="rg-big">
              Take your
              <b>first step.</b>
            </p>
            <ul className="rg-perks">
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
          <div className="rg-stairs">
            <i />
            <i />
            <i />
          </div>
        </aside>

        {/* Form panel */}
        <div className="rg-main">
          <div ref={topRef} />
          <div className="rg-top">
            <Link to="/" className="rg-back">
              <Icon name="arrowl" size={16} />
              Back to home
            </Link>
            <span className="rg-mobile-brand">
              <BrandLogo />
            </span>
          </div>

          <h1 className="rg-title">
            Create your account<span>.</span>
          </h1>
          <p className="rg-sub">Verify your email, then set up your profile. It takes about two minutes.</p>

          <ol className="rg-steps" aria-label="Progress">
            <li className={step === 1 ? 'active' : 'done'}>
              <span>{step === 2 ? <Icon name="check" size={15} /> : 1}</span>Verify email
            </li>
            <li className={step === 2 ? 'active' : ''}>
              <span>2</span>Create account
            </li>
          </ol>

          {errors.general && (
            <div className="rg-alert" role="alert">
              <Icon name="alert" size={18} />
              <span>{errors.general}</span>
            </div>
          )}

          {/* STEP 1 */}
          {step === 1 && (
            <div className="rg-step">
              <label className="rg-label" htmlFor="rg-email">
                Email address
              </label>
              <div className="rg-inline">
                <div className="rg-field">
                  <span className="rg-ico">
                    <Icon name="mail" size={18} />
                  </span>
                  <input
                    id="rg-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@email.com"
                    value={email}
                    disabled={verified}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void sendCode())}
                    {...aria('email')}
                  />
                </div>
                <button type="button" className="rg-ghost" onClick={sendCode} disabled={busy === 'send' || countdown > 0 || verified}>
                  {busy === 'send' ? 'Sending...' : countdown > 0 ? `Resend (${countdown}s)` : codeSent ? 'Resend code' : 'Send code'}
                </button>
              </div>
              {err('email')}

              {codeSent && (
                <>
                  <label className="rg-label" htmlFor="rg-code">
                    Verification code
                  </label>
                  <div className="rg-inline">
                    <div className="rg-field">
                      <span className="rg-ico">
                        <Icon name="lock" size={18} />
                      </span>
                      <input
                        id="rg-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="6-digit code"
                        value={code}
                        disabled={verified}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void verifyCode())}
                        {...aria('code')}
                      />
                    </div>
                    <button type="button" className="rg-btn rg-btn-sm" onClick={verifyCode} disabled={busy === 'verify' || verified}>
                      {busy === 'verify' ? 'Checking...' : verified ? 'Verified' : 'Verify'}
                    </button>
                  </div>
                  {err('code')}
                </>
              )}
              {note && <p className={`rg-note${verified ? ' ok' : ''}`} role="status">{note}</p>}
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <form className="rg-step" onSubmit={submit} noValidate>
              <div className="rg-kyc">
                <div className="rg-kyc-head">
                  <strong>Identity verification</strong>
                  <em>Optional</em>
                </div>
                <div className="rg-seg" role="tablist" aria-label="Identity type">
                  {(['bvn', 'nin', 'skip'] as IdType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={idType === t}
                      className={idType === t ? 'on' : ''}
                      onClick={() => {
                        setIdType(t)
                        setErrors((x) => ({ ...x, primary_id: '' }))
                      }}
                    >
                      {t === 'bvn' ? 'Use BVN' : t === 'nin' ? 'Use NIN' : 'Skip for now'}
                    </button>
                  ))}
                </div>
                {idType === 'bvn' && (
                  <>
                    <input className="rg-plain" inputMode="numeric" autoComplete="off" placeholder="Enter 11-digit BVN" value={form.bvn} onChange={digits('bvn')} {...aria('primary_id')} />
                    <p className="rg-info">
                      Your BVN opens your personal deposit account. It is encrypted and never shared publicly. Dial <b>*565*0#</b> on your registered phone to get it.
                    </p>
                  </>
                )}
                {idType === 'nin' && (
                  <>
                    <input className="rg-plain" inputMode="numeric" autoComplete="off" placeholder="Enter 11-digit NIN" value={form.nin} onChange={digits('nin')} {...aria('primary_id')} />
                    <p className="rg-info">
                      Your NIN verifies your identity and is encrypted. Dial <b>*346#</b> to get it. To receive deposits you will need to add your BVN later.
                    </p>
                  </>
                )}
                {idType === 'skip' && (
                  <p className="rg-info warn">
                    <b>You are skipping this for now.</b> You can still use the platform, but add your BVN later from your profile to unlock your deposit account.
                  </p>
                )}
                {err('primary_id')}
              </div>

              <div className="rg-row">
                <div>
                  <label className="rg-label" htmlFor="rg-name">Full name</label>
                  <input id="rg-name" className="rg-plain" autoComplete="name" placeholder="Your full name" value={form.fullName} onChange={set('fullName')} {...aria('full_name')} />
                  {err('full_name')}
                </div>
                <div>
                  <label className="rg-label" htmlFor="rg-user">Username</label>
                  <input id="rg-user" className="rg-plain" autoComplete="username" autoCapitalize="none" placeholder="johndoe_123" value={form.username} onChange={set('username')} {...aria('username')} />
                  {err('username')}
                </div>
              </div>

              <label className="rg-label" htmlFor="rg-phone">Phone number</label>
              <input id="rg-phone" className="rg-plain" type="tel" inputMode="numeric" autoComplete="tel" placeholder="08123456789" value={form.phone} onChange={digits('phone')} {...aria('phone')} />
              {err('phone')}
              {!errors.phone && <p className="rg-hint">11-digit Nigerian number</p>}

              <label className="rg-label" htmlFor="rg-ref">Referral code (optional)</label>
              <input id="rg-ref" className="rg-plain" autoCapitalize="none" placeholder="Enter your friend's code" value={form.referral} onChange={set('referral')} {...aria('referral')} />
              {err('referral')}

              <label className="rg-label" htmlFor="rg-pw">Password</label>
              <div className="rg-inline">
                <div className="rg-field">
                  <input id="rg-pw" className="rg-pw" type={showPw ? 'text' : 'password'} autoComplete="new-password" placeholder="Create a strong password" value={form.password} onChange={set('password')} {...aria('password')} />
                  <button type="button" className="rg-eye" aria-label={showPw ? 'Hide passwords' : 'Show passwords'} aria-pressed={showPw} onClick={() => setShowPw((s) => !s)}>
                    <Icon name={showPw ? 'eyeoff' : 'eye'} size={18} />
                  </button>
                </div>
                <button
                  type="button"
                  className="rg-ghost"
                  onClick={() => {
                    const p = makePassword()
                    setForm((f) => ({ ...f, password: p, confirm: p }))
                    setShowPw(true)
                  }}
                >
                  Generate
                </button>
              </div>
              {err('password')}
              {!errors.password && <p className="rg-hint">At least 8 characters with upper case, lower case and a number</p>}

              <label className="rg-label" htmlFor="rg-cpw">Confirm password</label>
              <input id="rg-cpw" className="rg-plain" type={showPw ? 'text' : 'password'} autoComplete="new-password" placeholder="Confirm password" value={form.confirm} onChange={set('confirm')} {...aria('confirm')} />
              {err('confirm')}

              <label className="rg-terms">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>
                  I agree to the{' '}
                  <a href="/terms-and-conditions" target="_blank" rel="noopener">Terms of Service</a> and{' '}
                  <a href="/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>.
                </span>
              </label>
              {err('terms')}

              <button type="submit" className="rg-btn" disabled={busy === 'submit'}>
                Create account
                <Icon name="arrowr" size={18} />
              </button>
            </form>
          )}

          {GOOGLE && step === 1 && (
            <>
              <p className="rg-or"><span>or continue with</span></p>
              <a className="rg-google" href={API_URL + ENDPOINTS.google}>Sign in with Google</a>
            </>
          )}

          <p className="rg-login">
            Already have an account?{' '}
            <button type="button" onClick={openLogin}>
              Log in
            </button>
          </p>
        </div>
      </div>

      {busy === 'submit' && <Preloader mode="overlay" label="Creating your account..." />}

      {/* Success */}
      {done && (
        <div className="rg-overlay" role="presentation">
          <div className="rg-dialog" role="dialog" aria-modal="true" aria-labelledby="rg-done-title">
            <span className="rg-done-ico">
              <Icon name="check" size={30} />
            </span>
            <h2 id="rg-done-title">
              Account <span>created!</span>
            </h2>
            {done.virtual_account?.account_number ? (
              <>
                <p>Your TAKE A STEP account is ready. Here are your deposit account details.</p>
                <div className="rg-va">
                  <small>Your deposit account</small>
                  <strong>{done.virtual_account.account_number}</strong>
                  <span>{done.virtual_account.bank_name}</span>
                  <button type="button" onClick={copyAccount}>
                    <Icon name={copied ? 'check' : 'copy'} size={15} />
                    {copied ? 'Copied' : 'Copy number'}
                  </button>
                </div>
              </>
            ) : (
              <p>{done.virtual_account_warning || 'Your account is ready. Add your BVN later from your profile to unlock your deposit account.'}</p>
            )}
            <button type="button" className="rg-btn" autoFocus onClick={() => navigate('/dashboard')}>
              Continue to Dashboard
              <Icon name="arrowr" size={18} />
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
