import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { API_URL, ApiError, USE_MOCK, apiFetch } from '../../../api'
import { getToken, getUser } from '../../../auth'
import { useRouter } from '../../../router'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Withdraw — React panel (bank-app style, same family as the other panels)

   The whole journey in one smooth panel:
     1. Details  → amount, searchable bank list, account number with automatic
                   name lookup, recent accounts, review sheet
     2. PIN      → 4-dot PIN pad (auto-submits, shakes on a wrong PIN)
     3. Done     → animated success + receipt (share PNG / download PDF)
     ·  Forgot PIN → email code + new PIN (set / reset), then back to withdrawing

   TALKS TO YOUR NODE SERVER (src/api.ts):
     POST /api/withdraw            { amount, bank_name, bank_code, account_number, account_name, pin }
                                   -> { balance }      (the server checks the PIN and moves the money)
        403 = wrong PIN · 428 = no PIN set yet · 409/400/422 = cannot withdraw (message is shown)
     POST /api/withdraw/pin/code   { email }            -> sends a 6-digit code to the member's email
     POST /api/withdraw/pin/reset  { otp, new_pin }     -> sets / resets the 4-digit PIN
     GET  /api/withdraw/banks      -> { banks: [{ name, code }] }   (optional: a built-in list is used if missing)
     GET  /api/withdraw/resolve?account_number=&bank_code=  -> { account_name }   (optional: name can be typed)
   The balance comes from your dashboard summary, and updates after a withdrawal.

   PREVIEW WITHOUT A BACKEND: set VITE_USE_MOCK=true in .env and restart. Demo PIN is 1234, demo reset code is 123456.

   Needs:  npm i html2canvas jspdf          (loaded only when a receipt is shared)
   ════════════════════════════════════════════════════════════════════════ */

const LOGO = '/images/logo.jpg'
const WD_MIN = 1000 // keep the same as the minimum on your server
const FACE_MIN = 50_000 // withdrawals of this amount and above need a face check (same as FACE_VERIFY_MIN on your server)
const QUICK = [5000, 10000, 20000, 50000, 100000]
const RECENT_KEY = 'tas_wd_recent'
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

type Stage = 'details' | 'face' | 'pin' | 'done' | 'forgot'
type Boot = 'loading' | 'ready' | 'error' | 'auth'
type Resolve = 'idle' | 'loading' | 'ok' | 'manual' | 'net'
type FStep = 'email' | 'otp' | 'done'

interface Bank { name: string; code: string }
interface Recent { bank: string; acc: string; name: string }
interface Pending { amount: string; bank: string; account: string }
interface Receipt { amount: number; bank: string; acc: string; name: string; at: string }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }

/* ─────────────────────────── helpers */
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const wait = (ms: number) => new Promise<void>(r => window.setTimeout(r, ms))
const buzz = (ms = 8) => { try { navigator.vibrate?.(ms) } catch { /* unsupported */ } }
const parseAmt = (s: string) => Math.round((parseFloat(s.replace(/,/g, '')) || 0) * 100) / 100
const stamp = (d: Date) => d.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const maskAcc = (a: string) => (a.length === 10 ? a.slice(0, 3) + ' ••• ' + a.slice(6) : a)

/** "12345.5" → "12,345.5" while the user types (max 2 decimals) */
function groupAmount(raw: string) {
  let v = raw.replace(/[^\d.]/g, '')
  const dot = v.indexOf('.')
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2)
  const [i, d] = v.split('.')
  const gi = (i || '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return d !== undefined ? `${gi || '0'}.${d}` : gi
}

/** soft, stable colour for a bank's initials badge */
function badge(name: string) {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360
  return { background: `hsl(${h} 42% 38%)` } as CSSProperties
}
const initials = (name: string) => name.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

function makeBits(): Bit[] {
  if (reduce) return []
  const cols = ['#07552f', '#f4c542', '#0b6840', '#ffe08a', '#e0a800', '#ffffff']
  return Array.from({ length: 44 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 140
    return { x: Math.cos(a) * dist, y: Math.sin(a) * dist * 0.85 + 50, r: Math.random() * 720 - 360, bg: cols[i % cols.length], delay: Math.random() * 0.15, round: i % 3 === 0 }
  })
}

/** Used when your server has no /api/withdraw/banks route yet. Codes are only used to look up account names. */
const STATIC_BANKS: Bank[] = [
  ['Access Bank', '044'], ['Citibank Nigeria', '023'], ['Ecobank Nigeria', '050'], ['Fidelity Bank', '070'], ['First Bank of Nigeria', '011'],
  ['First City Monument Bank (FCMB)', '214'], ['Guaranty Trust Bank (GTBank)', '058'], ['Heritage Bank', '030'], ['Jaiz Bank', '301'], ['Keystone Bank', '082'],
  ['Kuda Bank', '50211'], ['Moniepoint MFB', '50515'], ['OPay', '999992'], ['PalmPay', '999991'], ['Polaris Bank', '076'], ['Providus Bank', '101'],
  ['Stanbic IBTC Bank', '221'], ['Standard Chartered Bank', '068'], ['Sterling Bank', '232'], ['Union Bank', '032'], ['United Bank for Africa (UBA)', '033'],
  ['Unity Bank', '215'], ['VFD Microfinance Bank', '566'], ['Wema Bank', '035'], ['Zenith Bank', '057'],
].map(([name, code]) => ({ name, code }))

const mockName = (acc: string) => ['TOLU ADEYEMI', 'CHIDI EZE', 'AMINA BELLO', 'FUNMI OJO', 'IBRAHIM MUSA'][Number(acc.slice(-1)) % 5]

/** Every call this panel makes to your server. */
const wdApi = {
  async banks(): Promise<Bank[]> {
    if (USE_MOCK) return STATIC_BANKS
    try {
      const r = await apiFetch<{ banks?: Bank[] }>('/api/withdraw/banks')
      if (r.banks && r.banks.length) return r.banks
    } catch { /* use the built-in list */ }
    return STATIC_BANKS
  },
  /** returns the verified account name, or null when it cannot be verified (the member then types it) */
  async resolve(acc: string, bankCode: string): Promise<string | null> {
    if (USE_MOCK) { await wait(700); return mockName(acc) }
    try {
      const r = await apiFetch<{ account_name?: string }>(`/api/withdraw/resolve?account_number=${acc}&bank_code=${encodeURIComponent(bankCode)}`)
      return r.account_name ? String(r.account_name) : null
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) throw e // offline
      return null
    }
  },
  /** sends the 3 face photos; returns a one-time token that unlocks the withdrawal */
  async faceCheck(frames: string[]): Promise<string> {
    if (USE_MOCK) { await wait(900); return 'demo-face-token' }
    const fd = new FormData()
    for (let i = 0; i < frames.length; i++) fd.append('frames', await (await fetch(frames[i])).blob(), `face${i}.jpg`)
    const t = getToken()
    let res: Response
    try { res = await fetch(API_URL + '/api/withdraw/face', { method: 'POST', body: fd, headers: t ? { Authorization: `Bearer ${t}` } : undefined }) }
    catch { throw new ApiError('We could not reach the server. Check your connection and try again.') }
    const data = (await res.json().catch(() => ({}))) as { error?: string; face_token?: string }
    if (!res.ok || !data.face_token) throw new ApiError(data.error || 'The face check failed. Please try again.', res.status)
    return data.face_token
  },
  async withdraw(p: { amount: number; bank: string; code: string; acc: string; name: string; pin: string; face?: string }): Promise<{ balance?: number }> {
    if (USE_MOCK) {
      await wait(400)
      if (p.pin !== '1234') throw new ApiError('Incorrect PIN. Please try again. (Demo PIN is 1234)', 403)
      return {}
    }
    return apiFetch<{ balance?: number }>('/api/withdraw', { method: 'POST', body: { amount: p.amount, bank_name: p.bank, bank_code: p.code, account_number: p.acc, account_name: p.name, pin: p.pin, face_token: p.face || undefined } })
  },
  async sendCode(email: string): Promise<string> {
    if (USE_MOCK) { await wait(500); return 'Demo mode: use the code 123456.' }
    const r = await apiFetch<{ message?: string }>('/api/withdraw/pin/code', { method: 'POST', body: { email } })
    return r.message || 'A 6-digit verification code has been sent to your email.'
  },
  async resetPin(otp: string, newPin: string): Promise<void> {
    if (USE_MOCK) { await wait(500); if (otp !== '123456') throw new ApiError('That code is not correct or has expired.', 400); return }
    await apiFetch('/api/withdraw/pin/reset', { method: 'POST', body: { otp, new_pin: newPin } })
  },
}

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 18, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="wp-modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="wp-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="wp-grab" />
        {title && <div className="wp-shead"><h3>{title}</h3><button type="button" className="wp-x" onClick={onClose} aria-label="Close">×</button></div>}
        {children}
      </div>
    </div>
  )
}

/** Row of single-digit boxes: auto-advance, backspace, arrows, paste. */
function CodeInput({ length, value, onChange, masked = false, label, autoFocus = false }: { length: number; value: string; onChange: (v: string) => void; masked?: boolean; label: string; autoFocus?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => { if (autoFocus) refs.current[0]?.focus() }, [autoFocus])
  const set = (i: number, d: string) => { const a = value.padEnd(length, ' ').split(''); a[i] = d || ' '; onChange(a.join('').replace(/ +$/, '').replace(/ /g, '')) }
  return (
    <div className="wp-code" role="group" aria-label={label}>
      {Array.from({ length }, (_, i) => (
        <input key={i} ref={el => { refs.current[i] = el }} className={value[i] ? 'on' : ''} type={masked ? 'password' : 'text'} inputMode="numeric" autoComplete={masked ? 'new-password' : 'one-time-code'} maxLength={1} aria-label={`${label} ${i + 1}`}
          value={value[i] ?? ''}
          onChange={e => { const d = e.target.value.replace(/\D/g, '').slice(-1); set(i, d); if (d && i < length - 1) refs.current[i + 1]?.focus() }}
          onKeyDown={e => {
            if (e.key === 'Backspace' && !value[i] && i > 0) { refs.current[i - 1]?.focus() }
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < length - 1) refs.current[i + 1]?.focus()
          }}
          onPaste={e => { e.preventDefault(); const p = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length); if (p) { onChange(p); refs.current[Math.min(p.length, length - 1)]?.focus() } }} />
      ))}
    </div>
  )
}

/* ═══════════════════════════ component */
/* ─────────────────────────── face check (camera → 3 quick photos) */
const FACE_STEPS = [
  { say: 'Look straight at the camera', wait: 1600 },
  { say: 'Slowly turn your head to the left', wait: 2200 },
  { say: 'Now slowly turn to the right', wait: 2200 },
]
const SNAP = 360
/** tiny grayscale thumbnail used for the light and movement checks */
function thumb(c: HTMLCanvasElement): number[] | null {
  const t = document.createElement('canvas'); t.width = 24; t.height = 24
  const g = t.getContext('2d'); if (!g) return null
  g.drawImage(c, 0, 0, 24, 24)
  const d = g.getImageData(0, 0, 24, 24).data, out: number[] = []
  for (let i = 0; i < d.length; i += 4) out.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11)
  return out
}
const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
const gap = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length

function FaceCapture({ busy, onDone, onCancel }: { busy: boolean; onDone: (frames: string[]) => void; onCancel: () => void }) {
  const vid = useRef<HTMLVideoElement>(null)
  const media = useRef<MediaStream | null>(null)
  const alive = useRef(true)
  const [cam, setCam] = useState<'starting' | 'ready' | 'denied' | 'unsupported'>('starting')
  const [say, setSay] = useState('')
  const [running, setRunning] = useState(false)
  const [note, setNote] = useState('')

  const stop = useCallback(() => { media.current?.getTracks().forEach(t => t.stop()); media.current = null }, [])
  const start = useCallback(async () => {
    setCam('starting'); setNote('')
    if (!navigator.mediaDevices?.getUserMedia) { setCam('unsupported'); return }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } }, audio: false })
      if (!alive.current) { s.getTracks().forEach(t => t.stop()); return }
      media.current = s
      if (vid.current) { vid.current.srcObject = s; await vid.current.play().catch(() => undefined) }
      setCam('ready')
    } catch { setCam('denied') }
  }, [])
  useEffect(() => { alive.current = true; void start(); return () => { alive.current = false; stop() } }, [start, stop])

  const snap = (): { url: string; px: number[] } | null => {
    const v = vid.current
    if (!v || !v.videoWidth) return null
    const c = document.createElement('canvas'); c.width = SNAP; c.height = SNAP
    const g = c.getContext('2d'); if (!g) return null
    const side = Math.min(v.videoWidth, v.videoHeight)
    g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, SNAP, SNAP)
    const px = thumb(c)
    return px ? { url: c.toDataURL('image/jpeg', 0.7), px } : null
  }

  const begin = async () => {
    if (running || busy) return
    setRunning(true); setNote('')
    const shots: { url: string; px: number[] }[] = []
    for (const st of FACE_STEPS) {
      setSay(st.say); buzz(10)
      await wait(st.wait)
      const s = snap()
      if (!s || !alive.current) { setRunning(false); setSay(''); setNote('The camera stopped. Please try again.'); return }
      shots.push(s)
    }
    setSay(''); setRunning(false)
    if (avg(shots[0].px) < 35) { setNote('It is too dark here. Move to a brighter place and try again.'); return }
    if (Math.max(gap(shots[0].px, shots[1].px), gap(shots[0].px, shots[2].px)) < 4) { setNote('We did not see you move. Follow the instructions and turn your head slowly.'); return }
    stop()
    onDone(shots.map(x => x.url))
  }

  return (
    <div className="wp-face">
      <div className={`wp-cam${running ? ' live' : ''}`}>
        <video ref={vid} muted playsInline aria-label="Camera preview" />
        {say && <span className="wp-say" role="status">{say}</span>}
      </div>
      {cam === 'starting' && <p className="wp-camnote">Starting your camera…</p>}
      {cam === 'denied' && <div className="wp-err" role="alert"><div>Camera access was blocked. Allow the camera for this site in your browser settings, then try again.</div></div>}
      {cam === 'unsupported' && <div className="wp-err" role="alert"><div>This browser cannot open the camera here. Use a recent Chrome, Safari or Edge on a secure (https) page.</div></div>}
      {note && <div className="wp-err" role="alert"><div>{note}</div></div>}
      {cam === 'ready' && !running && !note && <p className="wp-camnote">Face the camera in good light. Keep your face inside the circle.</p>}
      {cam === 'denied' || cam === 'unsupported'
        ? <button type="button" className="wp-go" onClick={() => void start()}>Try again</button>
        : <button type="button" className="wp-go" disabled={cam !== 'ready' || running || busy} onClick={() => void begin()}>{busy ? 'Checking…' : running ? 'Hold on…' : 'Start face check'}</button>}
      <button type="button" className="wp-link sm" style={{ marginTop: 6 }} onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  )
}

export default function WithdrawPanel() {
  const { toast, summary, updateBalance, refresh } = useDashboard()
  const { navigate } = useRouter()

  /* data from your PHP pages */
  const [boot, setBoot] = useState<Boot>('loading')
  const balance = summary.wallet.balance
  const [banks, setBanks] = useState<Bank[]>([])
  const [hide, setHide] = useState(() => read('fp_hide') === '1')

  /* flow */
  const [stage, setStage] = useState<Stage>('details')
  const [amountStr, setAmountStr] = useState('')
  const [bank, setBank] = useState('')
  const [acc, setAcc] = useState('')
  const [name, setName] = useState('')
  const [resolve, setResolve] = useState<Resolve>('idle')
  const [err, setErr] = useState('')
  const [noPin, setNoPin] = useState(false)
  const [bankOpen, setBankOpen] = useState(false)
  const [bankQ, setBankQ] = useState('')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [recent, setRecent] = useState<Recent[]>(() => { try { return JSON.parse(read(RECENT_KEY) || '[]') as Recent[] } catch { return [] } })
  const [busy, setBusy] = useState<null | { title: string; sub: string }>(null)

  /* PIN */
  const [pending, setPending] = useState<Pending | null>(null)
  const [pin, setPin] = useState('')
  const [pinErr, setPinErr] = useState('')
  const [shake, setShake] = useState(false)

  /* face check */
  const [faceToken, setFaceToken] = useState('')
  const [faceBusy, setFaceBusy] = useState(false)
  const [faceErr, setFaceErr] = useState('')
  const [faceTry, setFaceTry] = useState(0)

  /* done */
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [bits, setBits] = useState<Bit[]>([])
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  /* forgot PIN */
  const [fFrom, setFFrom] = useState<Stage>('details')
  const [fStep, setFStep] = useState<FStep>('email')
  const [fEmail, setFEmail] = useState('')
  const [fOtp, setFOtp] = useState('')
  const [fPin, setFPin] = useState('')
  const [fErr, setFErr] = useState('')
  const [fOk, setFOk] = useState('')
  const [fBusy, setFBusy] = useState(false)
  const [cool, setCool] = useState(0)

  const resolveSeq = useRef(0)
  const pinBusy = useRef(false)
  const receiptRef = useRef<HTMLDivElement>(null)

  const amount = parseAmt(amountStr)
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))
  const selBank = banks.find(b => b.name === bank)

  /* fonts (same pair as the other panels) */
  useEffect(() => {
    if (document.getElementById('ss-fonts')) return
    const l = document.createElement('link')
    l.id = 'ss-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(l)
  }, [])

  /* ───────── load the bank list (balance comes from the dashboard) */
  const loadDetails = useCallback(async () => {
    setBoot('loading')
    setBanks(await wdApi.banks())
    setBoot('ready')
  }, [])
  useEffect(() => { void loadDetails() }, [loadDetails])
  useEffect(() => {
    const out = () => setBoot('auth')
    window.addEventListener('auth:expired', out)
    return () => window.removeEventListener('auth:expired', out)
  }, [])

  /* ───────── automatic account-name lookup */
  useEffect(() => {
    if (acc.length !== 10 || !selBank?.code) { setResolve('idle'); return }
    const seq = ++resolveSeq.current
    setResolve('loading'); setName('')
    ;(async () => {
      try {
        const found = await wdApi.resolve(acc, selBank.code)
        if (seq !== resolveSeq.current) return
        if (found) { setName(found); setResolve('ok'); buzz(12) } else setResolve('manual')
      } catch { if (seq === resolveSeq.current) setResolve('net') }
    })()
  }, [acc, selBank?.code])

  /* ───────── step 1 → review → PIN */
  const validate = (): string => {
    if (!amount || amount < WD_MIN) return `Enter an amount of at least ${fmt(WD_MIN)}.`
    if (amount > balance) return 'That amount is more than your wallet balance.'
    if (!bank) return 'Please choose your bank.'
    if (acc.length !== 10) return 'Account number must be exactly 10 digits.'
    if (!name.trim()) return 'Please enter the account name.'
    return ''
  }
  const review = () => { const v = validate(); setErr(v); setNoPin(false); if (!v) { buzz(); setReviewOpen(true) } }

  const goPin = () => {
    setReviewOpen(false)
    setPending({ amount: fmt(amount), bank, account: acc })
    setPin(''); setPinErr(''); setFaceErr('')
    setStage(amount >= FACE_MIN && !faceToken ? 'face' : 'pin'); window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const submitFace = useCallback(async (frames: string[]) => {
    setFaceBusy(true); setFaceErr('')
    try { const tok = await wdApi.faceCheck(frames); setFaceToken(tok); setStage('pin'); buzz(20) }
    catch (e) { setFaceErr(e instanceof Error ? e.message : 'The face check failed. Please try again.'); setFaceTry(n => n + 1) }
    finally { setFaceBusy(false) }
  }, [])

  /* ───────── PIN */
  const submitPin = useCallback(async (code: string) => {
    if (pinBusy.current) return
    pinBusy.current = true
    setBusy({ title: 'Verifying your PIN…', sub: 'Securing your withdrawal request.' })
    try {
      const [r] = await Promise.all([wdApi.withdraw({ amount, bank, code: selBank?.code ?? '', acc, name: name.trim(), pin: code, face: faceToken }), wait(700)])
      const now = new Date()
      setReceipt({ amount, bank, acc, name: name.trim(), at: stamp(now) })
      updateBalance(typeof r.balance === 'number' ? r.balance : Math.max(0, Math.round((balance - amount) * 100) / 100))
      void refresh()
      const rec: Recent = { bank, acc, name: name.trim() }
      const next = [rec, ...recent.filter(x => !(x.acc === acc && x.bank === bank))].slice(0, 6)
      setRecent(next); write(RECENT_KEY, JSON.stringify(next))
      setBits(makeBits()); setStage('done'); buzz(30); window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0
      const msg = e instanceof Error ? e.message : 'Something went wrong. Please try again.'
      if (status === 412) { setFaceToken(''); setFaceErr(msg); setFaceTry(n => n + 1); setPin(''); setStage('face') }
      else if (status === 428) { setStage('details'); setErr(msg || 'You have not set a withdrawal PIN yet.'); setNoPin(true) }
      else if (status === 400 || status === 409 || status === 422) { setStage('details'); setErr(msg); setPin('') }
      else { setPinErr(msg); setPin(''); if (status === 403) { setShake(true); buzz(60); window.setTimeout(() => setShake(false), 500) } }
    } finally { setBusy(null); pinBusy.current = false }
  }, [amount, bank, selBank?.code, acc, name, recent, balance, updateBalance, refresh, faceToken])

  const pushDigit = useCallback((d: string) => { setPinErr(''); buzz(6); setPin(p => (p.length >= 4 ? p : p + d)) }, [])
  const popDigit = useCallback(() => { buzz(6); setPin(p => p.slice(0, -1)) }, [])
  useEffect(() => { if (stage === 'pin' && pin.length === 4 && !busy) { const t = window.setTimeout(() => { void submitPin(pin) }, 220); return () => window.clearTimeout(t) } }, [pin, stage, busy, submitPin])
  useEffect(() => {
    if (stage !== 'pin') return
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return
      if (/^\d$/.test(e.key)) pushDigit(e.key)
      else if (e.key === 'Backspace') popDigit()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [stage, pushDigit, popDigit])

  /* ───────── forgot / set PIN */
  const openForgot = () => {
    const known = (getUser() as { email?: string } | null)?.email
    setFFrom(stage === 'pin' ? 'pin' : 'details'); setStage('forgot'); setFErr(''); setFOk(''); setFOtp(''); setFPin(''); setFStep('email')
    if (known && !fEmail) setFEmail(known)
  }
  const sendOtp = async () => {
    const email = fEmail.trim()
    if (!/^\S+@\S+\.\S+$/.test(email)) { setFErr('Please enter a valid email address.'); return }
    setFBusy(true); setFErr(''); setFOk('')
    try {
      const m = await wdApi.sendCode(email)
      setFStep('otp'); setFOk(m); setCool(30); buzz(12)
    } catch (e) { setFErr(e instanceof Error ? e.message : 'Could not send the code. Please try again.') } finally { setFBusy(false) }
  }
  const resetPin = async () => {
    if (fOtp.length !== 6) { setFErr('Enter the 6-digit code from your email.'); return }
    if (fPin.length !== 4) { setFErr('Your new PIN must be exactly 4 digits.'); return }
    setFBusy(true); setFErr('')
    try { await wdApi.resetPin(fOtp, fPin); setFStep('done'); buzz(30) }
    catch (e) { setFErr(e instanceof Error ? e.message : 'Could not reset your PIN. Please try again.') }
    finally { setFBusy(false) }
  }
  useEffect(() => { if (cool <= 0) return; const id = window.setTimeout(() => setCool(c => c - 1), 1000); return () => window.clearTimeout(id) }, [cool])

  /* ───────── misc */
  const reset = () => {
    setStage('details'); setAmountStr(''); setBank(''); setAcc(''); setName(''); setResolve('idle'); setErr(''); setNoPin(false); setPin(''); setPinErr(''); setReceipt(null); setPending(null); setFaceToken(''); setFaceErr('')
    void loadDetails(); window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const pickRecent = (r: Recent) => { setBank(r.bank); setAcc(r.acc); setName(r.name); setResolve('ok'); setErr(''); resolveSeq.current++; buzz() }
  const toggleHide = () => { const n = !hide; setHide(n); write('fp_hide', n ? '1' : '0') }
  const filtered = useMemo(() => { const q = bankQ.trim().toLowerCase(); return q ? banks.filter(b => b.name.toLowerCase().includes(q)) : banks }, [banks, bankQ])
  const quick = QUICK.filter(q => q <= balance)

  /* receipt export */
  const fileName = (ext: string) => `TAKE_A_STEP_Withdrawal_${new Date().toISOString().slice(0, 10)}.${ext}`
  const canvasOf = async () => {
    if (!receiptRef.current) throw new Error('no receipt')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, { scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false, onclone: doc => { const el = doc.querySelector('.wp-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } } })
  }
  const shareReceipt = async () => {
    setExporting('share')
    try {
      const canvas = await canvasOf()
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png', 1))
      if (!blob) throw new Error('no image')
      const file = new File([blob], fileName('png'), { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'TAKE A STEP Withdrawal Receipt', files: [file] })
      else { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = fileName('png'); document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(u), 1500); toast('Receipt image saved.') }
    } catch (e) { if ((e as Error)?.name !== 'AbortError') toast('Could not prepare the receipt. Try again.') } finally { setExporting(null) }
  }
  const downloadReceipt = async () => {
    setExporting('pdf')
    try {
      const canvas = await canvasOf()
      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5', compress: true })
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), m = 10, ratio = canvas.width / canvas.height
      let w = pw - m * 2, h = w / ratio
      if (h > ph - m * 2) { h = ph - m * 2; w = h * ratio }
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pw - w) / 2, m, w, h, undefined, 'FAST')
      pdf.save(fileName('pdf'))
    } catch { toast('Could not create the PDF. Try again.') } finally { setExporting(null) }
  }

  /* ═════════ render */
  const stepNo = stage === 'details' ? 1 : stage === 'pin' || stage === 'face' || stage === 'forgot' ? 2 : 3
  const dots = [0, 1, 2, 3]
  const amountBad = !!amountStr && (amount < WD_MIN || amount > balance)

  return (
    <div className="wp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="wp-hero">
        <div className="wp-deco" />
        <span className="wp-tag">Main wallet</span>
        <div className="wp-lbl">
          <span>Available to withdraw</span>
          <button type="button" className="wp-eye" onClick={toggleHide} aria-label={hide ? 'Show balance' : 'Hide balance'}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="wp-big">{boot === 'loading' ? <span className="wp-skel" style={{ width: 190, height: 34 }} /> : mask(balance)}</div>
        <p>Minimum withdrawal is <b>₦{WD_MIN.toLocaleString()}</b>. Money goes to the bank account you enter. Withdrawals of <b>{fmt(FACE_MIN)}</b> and above need a quick face check.</p>
        <div className="wp-steps" aria-label="Withdrawal steps">
          {['Details', amount >= FACE_MIN ? 'Verify' : 'PIN', 'Done'].map((s, i) => (
            <span key={s} style={{ display: 'contents' }}>
              <div className={`wp-step${stepNo === i + 1 ? ' on' : stepNo > i + 1 ? ' done' : ''}`}><i>{stepNo > i + 1 ? '✓' : i + 1}</i>{s}</div>
              {i < 2 && <div className={`wp-bar${stepNo > i + 1 ? ' full' : ''}`}><b /></div>}
            </span>
          ))}
        </div>
      </section>

      {boot === 'loading' && (
        <div className="wp-card wp-stage"><span className="wp-skel" style={{ width: '45%', height: 18 }} /><span className="wp-skel" style={{ width: '100%', height: 62, marginTop: 16 }} /><span className="wp-skel" style={{ width: '100%', height: 52, marginTop: 14 }} /><span className="wp-skel" style={{ width: '100%', height: 52, marginTop: 14 }} /></div>
      )}
      {boot === 'error' && (
        <div className="wp-card wp-stage wp-center">
          <div className="wp-ico bad"><Ic size={26}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Ic></div>
          <h2>Could not load withdrawal</h2><p className="wp-sub">Check your connection and sign-in, then try again.</p>
          <button type="button" className="wp-go" onClick={() => void loadDetails()}>Try again</button>
        </div>
      )}
      {boot === 'auth' && (
        <div className="wp-card wp-stage wp-center">
          <div className="wp-ico"><Ic size={26}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Ic></div>
          <h2>Please sign in again</h2><p className="wp-sub">Your session has expired.</p>
          <button type="button" className="wp-go" onClick={() => navigate('/login')}>Go to sign in</button>
        </div>
      )}

      {/* ───────── 1 · details */}
      {boot === 'ready' && stage === 'details' && (
        <section className="wp-card wp-stage" key="details">
          <h2>Where should we send it?</h2>
          <p className="wp-sub">Enter the amount and the bank account that should receive the money.</p>

          {err && (
            <div className="wp-err" role="alert">
              <Ic size={16}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Ic>
              <div>{err}{noPin && <> <button type="button" className="wp-link" onClick={openForgot}>Set your PIN now</button></>}</div>
            </div>
          )}

          <label className="wp-lab" htmlFor="wp-amt">Amount</label>
          <div className={`wp-money${amountBad ? ' bad' : ''}`}>
            <b>₦</b>
            <input id="wp-amt" inputMode="decimal" autoComplete="off" placeholder="0.00" value={amountStr} onChange={e => { setAmountStr(groupAmount(e.target.value)); setErr('') }} />
          </div>
          <div className="wp-quick">
            {quick.map(q => <button type="button" key={q} className={amount === q ? 'on' : ''} onClick={() => { setAmountStr(groupAmount(String(q))); setErr(''); buzz() }}>₦{q.toLocaleString()}</button>)}
            {balance >= WD_MIN && <button type="button" className={amount === Math.floor(balance * 100) / 100 ? 'on' : ''} onClick={() => { setAmountStr(groupAmount((Math.floor(balance * 100) / 100).toFixed(2))); setErr(''); buzz() }}>All</button>}
          </div>
          <div className={`wp-hint${amountBad ? ' bad' : ''}`} aria-live="polite">
            {!amountStr ? '' : amount < WD_MIN ? `Minimum is ${fmt(WD_MIN)}` : amount > balance ? `That is more than your balance (${mask(balance)})` : <>Balance after: <b>{mask(balance - amount)}</b></>}
          </div>

          {recent.length > 0 && (
            <>
              <div className="wp-lab" style={{ marginTop: 16 }}>Recent accounts</div>
              <div className="wp-recent">
                {recent.map(r => (
                  <button type="button" key={r.bank + r.acc} className={r.acc === acc && r.bank === bank ? 'on' : ''} onClick={() => pickRecent(r)}>
                    <span className="wp-bdg" style={badge(r.bank)}>{initials(r.bank)}</span>
                    <span><b>{r.name.split(' ')[0]}</b><small>{maskAcc(r.acc)}</small></span>
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="wp-lab" style={{ marginTop: 16 }}>Bank</div>
          <button type="button" className={`wp-select${bank ? ' has' : ''}`} onClick={() => { setBankQ(''); setBankOpen(true) }} aria-haspopup="dialog">
            {bank ? <><span className="wp-bdg" style={badge(bank)}>{initials(bank)}</span><span className="t">{bank}</span></> : <span className="t ph">Choose your bank</span>}
            <Ic size={16} sw={2.6}><path d="m6 9 6 6 6-6" /></Ic>
          </button>

          <label className="wp-lab" htmlFor="wp-acc" style={{ marginTop: 16 }}>Account number <em>{acc.length}/10</em></label>
          <input id="wp-acc" className="wp-in" inputMode="numeric" autoComplete="off" maxLength={10} placeholder="10-digit account number" value={acc} onChange={e => { setAcc(e.target.value.replace(/\D/g, '').slice(0, 10)); setErr('') }} />

          <label className="wp-lab" htmlFor="wp-name" style={{ marginTop: 16 }}>Account name</label>
          <div className={`wp-namebox${resolve === 'ok' ? ' ok' : ''}`}>
            {resolve === 'loading'
              ? <div className="wp-verify"><span className="wp-spin sm" />Verifying account name…</div>
              : <input id="wp-name" className="wp-in" autoComplete="off" maxLength={80} placeholder="Name exactly as on the bank account" value={name} onChange={e => { setName(e.target.value); setErr('') }} readOnly={resolve === 'ok'} />}
            {resolve === 'ok' && <span className="wp-vok"><Ic size={15} sw={3}><path d="M20 6 9 17l-5-5" /></Ic>Verified</span>}
          </div>
          {resolve === 'ok' && <button type="button" className="wp-link sm" onClick={() => setResolve('manual')}>Not the right name? Edit manually</button>}
          {resolve === 'manual' && <p className="wp-note warn">We could not verify the name automatically. Please type it exactly as it appears on the account.</p>}
          {resolve === 'net' && <p className="wp-note warn">Network error while verifying. Please type the account name manually.</p>}

          <button type="button" className="wp-go" onClick={review}><Ic size={18} sw={2.4}><path d="M20 6 9 17l-5-5" /></Ic>Review details</button>
          <div className="wp-tips"><b>Before you continue:</b> check the account number and name carefully. A transfer to a wrong account may not be reversible. You will confirm with your withdrawal PIN on the next step.</div>
        </section>
      )}

      {/* ───────── 2 · PIN */}
      {/* ───────── 2a · face check (big withdrawals only) */}
      {boot === 'ready' && stage === 'face' && (
        <section className="wp-card wp-stage wp-center" key="face">
          <div className="wp-ico"><Ic size={26}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></Ic></div>
          <h2>Quick face check</h2>
          <p className="wp-sub">For your security, withdrawals of {fmt(FACE_MIN)} and above need a face check. It takes about 6 seconds.</p>
          {faceErr && <div className="wp-err" role="alert" style={{ textAlign: 'left' }}><Ic size={16}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Ic><div>{faceErr}</div></div>}
          <FaceCapture key={faceTry} busy={faceBusy} onDone={frames => void submitFace(frames)} onCancel={() => { setStage('details'); setFaceErr('') }} />
        </section>
      )}

      {boot === 'ready' && stage === 'pin' && (
        <section className="wp-card wp-stage wp-center" key="pin">
          <div className="wp-ico"><Ic size={26}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Ic></div>
          <h2>Enter transaction PIN</h2>
          <p className="wp-sub">Enter your 4-digit PIN to authorise this withdrawal.</p>
          <div className="wp-summary">
            <div><span>Amount</span><strong>{pending?.amount}</strong></div>
            <div><span>Bank</span><strong>{pending?.bank}</strong></div>
            <div><span>Account</span><strong>{pending?.account}</strong></div>
            <div><span>Name</span><strong>{name}</strong></div>
          </div>
          <div className={`wp-dots${shake ? ' shake' : ''}${pinErr ? ' bad' : ''}`} role="status" aria-label={`${pin.length} of 4 digits entered`}>
            {dots.map(i => <i key={i} className={i < pin.length ? 'on' : ''} />)}
          </div>
          <div className="wp-pinerr" aria-live="assertive">{pinErr}</div>
          <div className="wp-pad" role="group" aria-label="PIN keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => <button type="button" key={d} onClick={() => pushDigit(d)} disabled={!!busy}>{d}</button>)}
            <button type="button" className="ghost" onClick={() => { setStage('details'); setPin(''); setPinErr('') }} aria-label="Back to details"><Ic size={20} sw={2.2}><path d="M19 12H5M12 19l-7-7 7-7" /></Ic></button>
            <button type="button" onClick={() => pushDigit('0')} disabled={!!busy}>0</button>
            <button type="button" className="ghost" onClick={popDigit} aria-label="Delete" disabled={!!busy}><Ic size={22} sw={2}><path d="M21 4H8l-6 8 6 8h13a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1Z" /><path d="m18 9-6 6M12 9l6 6" /></Ic></button>
          </div>
          <button type="button" className="wp-link" onClick={openForgot}>Forgot your PIN?</button>
        </section>
      )}

      {/* ───────── 3 · done */}
      {boot === 'ready' && stage === 'done' && receipt && (
        <section className="wp-card wp-stage wp-center" key="done" style={{ position: 'relative' }}>
          <div className="wp-conf">{bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
          <div className="wp-tick"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="p" d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
          <h2>Withdrawal successful</h2>
          <div className="wp-amt">{fmt(receipt.amount)}</div>
          <p className="wp-sub">Your money has been sent to your bank account. Please wait a few seconds while it processes. You will receive an alert shortly.</p>

          <div className="wp-receipt" ref={receiptRef}>
            <div className="wp-r-brand"><img src={LOGO} alt="" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /><b>TAKE A STEP</b></div>
            <div className="wp-r-big">{fmt(receipt.amount)}</div>
            <div className="wp-r-sub">Withdrawal submitted</div>
            <div className="wp-r-row"><span>Bank</span><strong>{receipt.bank}</strong></div>
            <div className="wp-r-row"><span>Account number</span><strong>{receipt.acc}</strong></div>
            <div className="wp-r-row"><span>Account name</span><strong>{receipt.name}</strong></div>
            <div className="wp-r-row"><span>Date &amp; time</span><strong>{receipt.at}</strong></div>
            <div className="wp-r-row"><span>Status</span><strong>Processing</strong></div>
          </div>
          <div className="wp-acts">
            <button type="button" disabled={!!exporting} onClick={() => void shareReceipt()}><Ic size={17}><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic>{exporting === 'share' ? 'Preparing…' : 'Share'}</button>
            <button type="button" disabled={!!exporting} onClick={() => void downloadReceipt()}><Ic size={17}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic>{exporting === 'pdf' ? 'Preparing…' : 'Download'}</button>
          </div>
          <button type="button" className="wp-go" onClick={reset}>Done</button>
        </section>
      )}

      {/* ───────── forgot / set PIN */}
      {boot === 'ready' && stage === 'forgot' && (
        <section className="wp-card wp-stage wp-center" key="forgot">
          {fStep === 'done' ? (
            <>
              <div className="wp-tick"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="p" d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
              <h2>PIN reset successful</h2>
              <p className="wp-sub">Your withdrawal PIN has been updated. You can now withdraw using your new PIN.</p>
              <button type="button" className="wp-go" onClick={() => { setStage('details'); setNoPin(false); setErr('') }}>Back to withdraw</button>
            </>
          ) : (
            <>
              <div className="wp-ico"><Ic size={26}>{fStep === 'email' ? <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></> : <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14 9 11" /></>}</Ic></div>
              <h2>{fStep === 'email' ? 'Reset withdrawal PIN' : 'Check your email'}</h2>
              <p className="wp-sub">{fStep === 'email' ? 'Enter the email on your account. We will send a 6-digit code so you can set a new 4-digit PIN.' : <>We sent a 6-digit code to <b>{fEmail}</b>. Enter it below with your new 4-digit PIN.</>}</p>
              {fOk && fStep === 'otp' && <div className="wp-ok" role="status"><Ic size={16}><circle cx="12" cy="12" r="10" /><path d="m8 12 2.5 2.5L16 9" /></Ic><div>{fOk}</div></div>}
              {fErr && <div className="wp-err" role="alert" style={{ textAlign: 'left' }}><Ic size={16}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></Ic><div>{fErr}</div></div>}

              {fStep === 'email' ? (
                <form className="wp-form" onSubmit={e => { e.preventDefault(); void sendOtp() }}>
                  <label className="wp-lab" htmlFor="wp-email">Email address</label>
                  <input id="wp-email" className="wp-in" type="email" autoComplete="email" placeholder="you@example.com" value={fEmail} onChange={e => { setFEmail(e.target.value); setFErr('') }} autoFocus />
                  <button type="submit" className="wp-go" disabled={fBusy}>{fBusy ? 'Sending…' : 'Send verification code'}</button>
                </form>
              ) : (
                <form className="wp-form" onSubmit={e => { e.preventDefault(); void resetPin() }}>
                  <div className="wp-lab" style={{ textAlign: 'center' }}>6-digit verification code</div>
                  <CodeInput length={6} value={fOtp} onChange={v => { setFOtp(v); setFErr('') }} label="Verification code" autoFocus />
                  <div className="wp-lab" style={{ textAlign: 'center', marginTop: 20 }}>New 4-digit PIN</div>
                  <CodeInput length={4} value={fPin} onChange={v => { setFPin(v); setFErr('') }} masked label="New PIN" />
                  <button type="submit" className="wp-go" disabled={fBusy}>{fBusy ? 'Saving…' : 'Reset withdrawal PIN'}</button>
                  <button type="button" className="wp-link sm" disabled={cool > 0 || fBusy} onClick={() => void sendOtp()}>{cool > 0 ? `Resend code in ${cool}s` : "Didn't receive the code? Send again"}</button>
                </form>
              )}
              <button type="button" className="wp-link sm" style={{ marginTop: 6 }} onClick={() => { setStage(fFrom); setFErr('') }}>Cancel</button>
            </>
          )}
        </section>
      )}

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard */}
      {createPortal(
        <div className="wp-m">
          <Sheet open={bankOpen} onClose={() => setBankOpen(false)} title="Select bank">
            <div className="wp-search"><Ic size={17}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></Ic><input autoFocus placeholder="Search bank" value={bankQ} onChange={e => setBankQ(e.target.value)} aria-label="Search bank" /></div>
            <div className="wp-banks" role="listbox" aria-label="Banks">
              {filtered.length === 0 && <p className="wp-none">No bank found.</p>}
              {filtered.map(b => (
                <button type="button" role="option" aria-selected={b.name === bank} key={b.name + b.code} className={b.name === bank ? 'on' : ''} onClick={() => { setBank(b.name); setBankOpen(false); setErr(''); buzz() }}>
                  <span className="wp-bdg" style={badge(b.name)}>{initials(b.name)}</span><span className="t">{b.name}</span>{b.name === bank && <Ic size={18} sw={3}><path d="M20 6 9 17l-5-5" /></Ic>}
                </button>
              ))}
            </div>
          </Sheet>

          <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} title="Confirm your withdrawal">
            <div className="wp-rv">
              <div className="wp-rvamt">{fmt(amount)}</div>
              <div className="wp-list">
                <div className="wp-row"><span>Bank</span><strong>{bank}</strong></div>
                <div className="wp-row"><span>Account number</span><strong>{acc}</strong></div>
                <div className="wp-row"><span>Account name</span><strong>{name.trim()}</strong></div>
                <div className="wp-row"><span>Wallet balance after</span><strong>{mask(balance - amount)}</strong></div>
              </div>
              <div className="wp-btns"><button type="button" className="no" onClick={() => setReviewOpen(false)}>Edit</button><button type="button" className="yes" onClick={goPin}>Continue to PIN</button></div>
            </div>
          </Sheet>

          {busy && (
            <div className="wp-pre" role="status" aria-live="polite">
              <div className="wp-pop">
                <div className="wp-logo"><img src={LOGO} alt="" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /></div>
                <div className="wp-spin" aria-hidden="true" />
                <div className="wp-ptx">{busy.title}<small>{busy.sub}</small></div>
                <div className="wp-pbar" aria-hidden="true"><i /></div>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with wp- */
const CSS = `
.wp,.wp-m{--g:#07552f;--gd:#043d22;--gl:#0b6840;--p:#edf7f0;--y:#f4c542;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.wp{max-width:560px;margin:0 auto;padding-bottom:40px}
.wp *,.wp-m *{box-sizing:border-box}
.wp h1,.wp h2,.wp h3,.wp-m h3{margin:0}
.wp button,.wp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent;cursor:pointer}
.wp button:focus-visible,.wp-m button:focus-visible,.wp input:focus-visible,.wp a:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.wp-hero{position:relative;padding:18px 18px 18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.wp-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.wp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.wp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.wp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.wp-hero>*:not(.wp-deco){position:relative;z-index:1}
.wp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.wp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.wp-lbl{display:flex;align-items:center;gap:8px;margin-top:16px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.wp-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff}
.wp-big{margin-top:6px;min-height:40px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.wp-hero p{margin:8px 0 0;font-size:11.5px;line-height:1.55;color:#ffffffc4}
.wp-steps{display:flex;align-items:center;margin-top:18px}
.wp-step{display:flex;align-items:center;gap:7px;font:600 11.5px 'DM Sans',sans-serif;color:#ffffff99}
.wp-step i{width:23px;height:23px;border-radius:50%;display:grid;place-items:center;font:800 10.5px var(--fh);border:1.5px solid #ffffff59;font-style:normal;transition:.3s}
.wp-step.on{color:#fff}.wp-step.on i{background:var(--y);border-color:var(--y);color:#173d28}
.wp-step.done{color:#ffe08a}.wp-step.done i{background:#f4c54233;border-color:var(--y);color:#ffe08a}
.wp-bar{flex:1;height:2px;margin:0 8px;background:#ffffff38;border-radius:2px;min-width:10px}
.wp-bar b{display:block;height:100%;width:0;background:var(--y);transition:width .5s ease}
.wp-bar.full b{width:100%}

.wp-skel{display:inline-block;border-radius:10px;background:linear-gradient(90deg,#e9efeb 25%,#f5f8f6 50%,#e9efeb 75%);background-size:200% 100%;animation:wpsh 1.3s linear infinite}
.wp-hero .wp-skel{background:linear-gradient(90deg,#ffffff22 25%,#ffffff40 50%,#ffffff22 75%);background-size:200% 100%}
@keyframes wpsh{to{background-position:-200% 0}}

.wp-card{margin-top:14px;padding:20px 18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.wp-stage{animation:wpin .38s cubic-bezier(.22,1,.36,1) both}
@keyframes wpin{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.wp-center{text-align:center}
.wp-card h2{font:800 17px var(--fh);letter-spacing:-.02em}
.wp-sub{margin:6px 0 16px;color:var(--muted);font-size:12px;line-height:1.65}
.wp-ico{width:62px;height:62px;margin:2px auto 14px;display:grid;place-items:center;border-radius:50%;background:var(--p);color:var(--g);box-shadow:0 0 0 7px #07552f0f}
.wp-ico.bad{background:#fdecea;color:#b42318;box-shadow:0 0 0 7px #b423180f}
.wp-lab{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font:800 12px 'DM Sans',sans-serif;color:#334a40;text-align:left}
.wp-lab em{font-style:normal;color:var(--muted);font-weight:600;font-size:10.5px}
.wp-in{width:100%;height:54px;padding:0 16px;border:1.5px solid #dfe8e3;border-radius:15px;background:#fff;color:var(--ink);font:600 15px 'DM Sans',sans-serif;outline:none;transition:border-color .2s,box-shadow .2s}
.wp-in:focus{border-color:var(--g);box-shadow:0 0 0 4px #07552f1a}
.wp-in::placeholder{color:#a2ada5;font-weight:400}
.wp-in[readonly]{background:#f3faf5;border-color:#bfe0cc;color:#0b4a28}
.wp-money{position:relative;display:flex;align-items:center;height:70px;padding:0 18px;border:1.5px solid #dfe8e3;border-radius:18px;background:#fbfdfb;transition:border-color .2s,box-shadow .2s}
.wp-money:focus-within{border-color:var(--g);box-shadow:0 0 0 4px #07552f1a;background:#fff}
.wp-money.bad{border-color:#e5484d;box-shadow:0 0 0 4px #e5484d14}
.wp-money b{font:800 24px var(--fh);color:var(--g);margin-right:8px}
.wp-money input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;font:800 30px var(--fh);letter-spacing:-.03em;color:var(--ink)}
.wp-money input::placeholder{color:#c3ccc6}
.wp-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.wp-quick button{min-height:36px;padding:0 14px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;transition:.15s}
.wp-quick button:hover,.wp-quick button.on{background:#ffefba;border-style:solid}
.wp-hint{min-height:20px;margin-top:10px;font-size:11.5px;color:var(--muted)}
.wp-hint.bad{color:#b42318;font-weight:700}
.wp-hint b{color:var(--ink)}
.wp-recent{display:flex;gap:9px;overflow-x:auto;scrollbar-width:none;padding:2px 0 4px}
.wp-recent::-webkit-scrollbar{display:none}
.wp-recent button{flex:none;display:flex;align-items:center;gap:9px;padding:8px 14px 8px 8px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:left;transition:.15s}
.wp-recent button.on{border-color:var(--y);background:var(--yl);box-shadow:0 0 0 3px #f4c5422e}
.wp-recent b{display:block;font:800 12px 'DM Sans',sans-serif;max-width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wp-recent small{display:block;margin-top:1px;color:var(--muted);font-size:10.5px}
.wp-bdg{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:11px;color:#fff;font:800 11.5px var(--fh);letter-spacing:.02em}
.wp-select{display:flex;align-items:center;gap:11px;width:100%;height:56px;padding:0 14px;border:1.5px solid #dfe8e3;border-radius:15px;background:#fff;color:var(--muted);text-align:left;transition:border-color .2s,box-shadow .2s}
.wp-select:hover{border-color:#bcd8c6}
.wp-select.has{color:var(--ink)}
.wp-select .t{flex:1;min-width:0;font:700 14px 'DM Sans',sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wp-select .ph{font-weight:500}
.wp-select .wp-bdg{width:32px;height:32px;font-size:11px}
.wp-namebox{position:relative}
.wp-vok{position:absolute;right:12px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:99px;background:#fff;color:#167449;font:800 10.5px 'DM Sans',sans-serif;box-shadow:0 0 0 1px #bfe0cc;animation:wppop .35s cubic-bezier(.2,.9,.3,1.3)}
.wp-namebox.ok .wp-in{padding-right:96px;font-weight:800}
@keyframes wppop{from{transform:translateY(-50%) scale(.6);opacity:0}to{transform:translateY(-50%) scale(1);opacity:1}}
.wp-verify{display:flex;align-items:center;gap:10px;height:54px;padding:0 16px;border:1.5px dashed #bcd8c6;border-radius:15px;background:#f6faf7;color:var(--muted);font-size:12.5px;font-weight:600}
.wp-spin{display:block;width:36px;height:36px;margin:0 auto 14px;border-radius:50%;border:3px solid #e5eee8;border-top-color:var(--g);border-right-color:var(--y);animation:wpspin .75s linear infinite}
.wp-spin.sm{width:16px;height:16px;border-width:2px;margin:0}
@keyframes wpspin{to{transform:rotate(360deg)}}
.wp-note{margin:8px 2px 0;font-size:11.5px;line-height:1.55;color:var(--muted)}
.wp-note.warn{color:#9b6800}
.wp-link{border:0;background:none;color:var(--g);font:800 12.5px 'DM Sans',sans-serif;text-decoration:underline;padding:6px 2px}
.wp-link.sm{font-size:11.5px;font-weight:700}
.wp-link:disabled{opacity:.55;cursor:default;text-decoration:none}
.wp-err,.wp-ok{display:flex;align-items:flex-start;gap:9px;margin:0 0 16px;padding:12px 14px;border-radius:14px;font-size:12px;font-weight:600;line-height:1.55;text-align:left;animation:wpin .3s ease both}
.wp-err{border:1px solid #f6d0cb;background:#fdecea;color:#b42318}
.wp-err svg,.wp-ok svg{flex:none;margin-top:1px}
.wp-err .wp-link{color:#b42318}
.wp-ok{border:1px solid #cfe8d8;background:#e8f5ed;color:#126b3f}
.wp-face{display:flex;flex-direction:column;align-items:stretch}
@property --wa{syntax:'<angle>';inherits:false;initial-value:0deg}
@keyframes wproll{to{--wa:360deg}}
.wp-cam{position:relative;width:236px;height:236px;margin:6px auto 18px;border-radius:50%;padding:4px;background:conic-gradient(from var(--wa),#07552f,#f4c542,#ffe08a,#0b6840,#07552f);animation:wproll 4s linear infinite}
.wp-cam.live{animation-duration:1.6s}
.wp-cam video{width:100%;height:100%;object-fit:cover;border-radius:50%;background:#10231a;transform:scaleX(-1)}
.wp-say{position:absolute;left:50%;bottom:-8px;transform:translateX(-50%);width:max-content;max-width:100%;padding:8px 14px;border-radius:99px;background:#07552f;color:#fff;font:700 11.5px 'DM Sans',sans-serif;text-align:center;box-shadow:0 8px 18px -8px #07552f99}
.wp-camnote{margin:0 0 4px;color:var(--muted);font-size:12px;line-height:1.6}
@media (prefers-reduced-motion:reduce){.wp-cam{animation:none}}
.wp-go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:56px;margin-top:20px;border:0;border-radius:16px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 14.5px 'DM Sans',sans-serif;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.wp-go:hover:not(:disabled){transform:translateY(-1px)}
.wp-go:active:not(:disabled){transform:scale(.985)}
.wp-go:disabled{opacity:.55;cursor:progress;box-shadow:none}
.wp-tips{margin-top:16px;padding:13px 15px;border:1px solid #e3ece6;border-radius:15px;background:#f6f9f6;color:#55635a;font-size:11.5px;line-height:1.7;text-align:left}
.wp-tips b{color:var(--ink)}
.wp-form{text-align:left}
.wp-form .wp-link{display:block;margin:12px auto 0}

/* PIN */
.wp-summary{margin:0 0 22px;padding:6px 16px;border:1px solid var(--line);border-radius:16px;background:#f8faf8;text-align:left}
.wp-summary div{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid #eef2ee;font-size:12.5px}
.wp-summary div:last-child{border-bottom:0}
.wp-summary span{color:var(--muted)}
.wp-summary strong{text-align:right;word-break:break-word}
.wp-dots{display:flex;justify-content:center;gap:18px;margin:4px 0 8px}
.wp-dots i{width:16px;height:16px;border-radius:50%;border:2px solid #cbd8d0;background:#fff;transition:transform .18s,background .18s,border-color .18s}
.wp-dots i.on{background:var(--g);border-color:var(--g);transform:scale(1.18)}
.wp-dots.bad i{border-color:#e5484d}
.wp-dots.shake{animation:wpshake .45s ease}
@keyframes wpshake{0%,100%{transform:none}20%{transform:translateX(-10px)}40%{transform:translateX(9px)}60%{transform:translateX(-6px)}80%{transform:translateX(4px)}}
.wp-pinerr{min-height:20px;margin-bottom:10px;color:#b42318;font-size:12px;font-weight:700}
.wp-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;max-width:300px;margin:0 auto 12px}
.wp-pad button{height:62px;border:0;border-radius:20px;background:#f3f7f4;color:var(--ink);font:800 24px var(--fh);transition:transform .12s,background .15s}
.wp-pad button:hover:not(:disabled){background:var(--p)}
.wp-pad button:active:not(:disabled){transform:scale(.93);background:#e2f0e7}
.wp-pad button.ghost{background:transparent;color:var(--g);display:grid;place-items:center}
.wp-pad button:disabled{opacity:.5}

/* done */
.wp-tick{position:relative;width:88px;height:88px;margin:4px auto 16px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a;animation:wpbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.wp-tick:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:wpring 1.6s .5s ease-out 2}
.wp-tick .p{stroke-dasharray:28;stroke-dashoffset:28;animation:wpdraw .45s .25s ease forwards}
@keyframes wpbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
@keyframes wpring{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
@keyframes wpdraw{to{stroke-dashoffset:0}}
.wp-amt{margin:6px 0 4px;font:800 34px/1.1 var(--fh);letter-spacing:-.05em;color:var(--g)}
.wp-conf{position:absolute;left:50%;top:90px;width:0;height:0;pointer-events:none}
.wp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:wpconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes wpconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.wp-receipt{position:relative;margin:6px 0 0;padding:20px 16px;border:1px solid var(--line);border-radius:18px;background:#fff;text-align:left;box-shadow:0 4px 15px -5px #0001}
.wp-r-brand{display:flex;flex-direction:column;align-items:center;gap:6px;margin-bottom:12px}
.wp-r-brand img{display:block;width:54px;height:54px;object-fit:contain;border-radius:12px}
.wp-r-brand b{font:800 14px var(--fh);color:var(--g);letter-spacing:.04em}
.wp-r-big{text-align:center;font:800 26px var(--fh);color:var(--g);letter-spacing:-.03em}
.wp-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 14px}
.wp-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.wp-r-row:last-child{border-bottom:0}
.wp-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.wp-acts{display:flex;gap:10px;margin-top:14px}
.wp-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;border:1px solid #cbd5cd;border-radius:13px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;transition:.2s}
.wp-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.wp-acts button:disabled{opacity:.6;cursor:progress}

/* OTP boxes */
.wp-code{display:flex;justify-content:center;gap:9px}
.wp-code input{width:46px;height:56px;border:2px solid #dfe8e3;border-radius:14px;text-align:center;font:800 22px var(--fh);color:var(--g);outline:none;background:#fff;transition:border-color .2s,box-shadow .2s,transform .15s}
.wp-code input:focus{border-color:var(--g);box-shadow:0 0 0 4px #07552f1a;transform:translateY(-1px)}
.wp-code input.on{border-color:#9fcdb2;background:#f6faf7}

/* sheets */
.wp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.wp-sheet{width:100%;max-width:480px;max-height:88dvh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:wpsheet .3s cubic-bezier(.22,1,.36,1)}
@keyframes wpsheet{from{transform:translateY(24px) scale(.98);opacity:0}to{transform:none;opacity:1}}
.wp-grab{display:none;width:42px;height:4px;margin:10px auto 0;border-radius:4px;background:#dfe8e3}
.wp-shead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px 10px}
.wp-shead h3{font:800 17px var(--fh);letter-spacing:-.02em}
.wp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1}
.wp-search{display:flex;align-items:center;gap:10px;margin:4px 18px 8px;padding:0 14px;height:48px;border:1.5px solid #dfe8e3;border-radius:14px;color:var(--muted)}
.wp-search:focus-within{border-color:var(--g);box-shadow:0 0 0 4px #07552f1a}
.wp-search input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;font:600 14px 'DM Sans',sans-serif;color:var(--ink)}
.wp-banks{flex:1;min-height:0;overflow-y:auto;padding:4px 10px 18px}
.wp-banks button{display:flex;align-items:center;gap:12px;width:100%;padding:10px 10px;border:0;border-radius:14px;background:none;text-align:left;color:var(--ink);transition:background .15s}
.wp-banks button:hover{background:var(--p)}
.wp-banks button.on{background:var(--yl)}
.wp-banks .t{flex:1;min-width:0;font:700 13.5px 'DM Sans',sans-serif}
.wp-banks svg{color:var(--g)}
.wp-none{padding:22px;text-align:center;color:var(--muted);font-size:12.5px;margin:0}
.wp-rv{padding:6px 18px 20px}
.wp-rvamt{margin:2px 0 14px;text-align:center;font:800 32px var(--fh);letter-spacing:-.045em;color:var(--g)}
.wp-list{padding:4px 15px;border:1px solid var(--line);border-radius:16px;background:#f8faf8}
.wp-row{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px solid #eef2ee;font-size:12.5px}
.wp-row:last-child{border-bottom:0}
.wp-row span{color:var(--muted)}
.wp-row strong{text-align:right;word-break:break-word}
.wp-btns{display:flex;gap:10px;margin-top:18px}
.wp-btns button{flex:1;min-height:54px;border:0;border-radius:15px;font:800 13.5px 'DM Sans',sans-serif}
.wp-btns .no{background:#f0f3f0;color:#4f5d54}
.wp-btns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}

.wp-pre{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;padding:22px;background:#042314a8;-webkit-backdrop-filter:blur(9px);backdrop-filter:blur(9px);animation:wpfade .22s ease both}
@keyframes wpfade{from{opacity:0}to{opacity:1}}
.wp-pop{width:min(100%,330px);padding:28px 24px 25px;text-align:center;background:#fff;border:1px solid #e2eee6;border-radius:28px;box-shadow:0 28px 90px #001b0e55;animation:wpsheet .35s cubic-bezier(.2,.85,.25,1) both}
.wp-logo{width:84px;height:84px;margin:0 auto 16px;padding:8px;display:grid;place-items:center;border-radius:24px;background:#f3faf5;border:1px solid #d9eee1;animation:wppulse 1.5s ease-in-out infinite}
.wp-logo img{display:block;width:100%;height:100%;object-fit:contain;border-radius:15px}
@keyframes wppulse{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
.wp-ptx{font:800 15px var(--fh);color:var(--g);letter-spacing:-.02em}
.wp-ptx small{display:block;margin-top:6px;font:500 11px 'DM Sans',sans-serif;color:var(--muted);letter-spacing:0}
.wp-pbar{height:4px;width:100%;margin-top:18px;overflow:hidden;border-radius:99px;background:#e8f0eb}
.wp-pbar i{display:block;width:0;height:100%;border-radius:99px;background:linear-gradient(90deg,#07552f,#f4c542);animation:wpprog 1.5s ease-in-out infinite}
@keyframes wpprog{0%{width:0}65%{width:82%}100%{width:100%}}

@media(max-width:600px){
  .wp-modal{align-items:flex-end;padding:0}
  .wp-sheet{max-width:none;border-radius:26px 26px 0 0;max-height:90dvh;padding-bottom:env(safe-area-inset-bottom,0px);animation:wpslide .32s cubic-bezier(.22,1,.36,1)}
  .wp-grab{display:block}
  @keyframes wpslide{from{transform:translateY(100%)}to{transform:none}}
}
@media(max-width:420px){.wp-card{padding:18px 14px}.wp-code{gap:6px}.wp-code input{width:42px;height:52px}.wp-money input{font-size:26px}}
@media(prefers-reduced-motion:reduce){.wp *,.wp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.wp-conf{display:none}}
`
