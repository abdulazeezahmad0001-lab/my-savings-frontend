import { clearSession, getToken } from './auth'

/**
 * Backend address. Set VITE_API_URL in a .env file for production
 * (for example VITE_API_URL=https://api.yourdomain.com). Development falls back to your local Node server.
 *
 * Set VITE_USE_MOCK=true to try the whole dashboard with sample data and no backend.
 */
const raw = import.meta.env.VITE_API_URL as string | undefined

// undefined  -> use your local Node server on port 5000
// empty ("VITE_API_URL=") -> same address as the website (use with the Vite proxy, no CORS problems)
export const API_URL = (raw === undefined ? 'http://localhost:5000' : raw.trim()).replace(/\/+$/, '')
export const LOGIN_ENDPOINT = `${API_URL}/api/auth/login`
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

/** Every backend path in one place. Change a path here if your Node routes are named differently. */
export const ENDPOINTS = {
  sendCode: '/api/auth/send-code',
  verifyCode: '/api/auth/verify-code',
  register: '/api/auth/register',
  google: '/api/auth/google',
  summary: '/api/dashboard',
  notifications: '/api/notifications',
  notificationRead: (id: number) => `/api/notifications/${id}/read`,
  memberSearch: '/api/members/search',
  beneficiaries: '/api/beneficiaries',
  transfer: '/api/transfers',
  addBvn: '/api/profile/bvn',
}

/** What to show when the backend cannot be reached. While developing it names the address, so you can see what is wrong. */
export const networkMessage = () =>
  import.meta.env.DEV
    ? `We could not reach the server${API_URL ? ` at ${API_URL}` : ''}. Make sure your backend is running, then try again.`
    : 'We could not reach the server. Check your connection and try again.'

export class ApiError extends Error {
  status: number
  fields?: Record<string, string>
  constructor(message: string, status = 0, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

type Opts = { method?: 'GET' | 'POST'; body?: unknown; auth?: boolean; signal?: AbortSignal }
type Reply = { error?: string; message?: string; errors?: Record<string, string>; success?: boolean; ok?: boolean }

/** JSON request with the member's token. Throws ApiError with a message that is safe to show. */
export async function apiFetch<T>(path: string, opts: Opts = {}): Promise<T> {
  if (USE_MOCK) {
    const { mockApi } = await import('./mock')
    return mockApi<T>(path, opts)
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(API_URL + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(networkMessage())
  }

  // 502 / 503 / 504 means the proxy or gateway could not reach your backend
  if (res.status >= 502 && res.status <= 504) throw new ApiError(networkMessage(), res.status)

  const data = (await res.json().catch(() => ({}))) as Reply

  if (res.status === 401 && opts.auth !== false) {
    clearSession()
    window.dispatchEvent(new Event('auth:expired'))
  }
  if (!res.ok || data.success === false || data.ok === false) {
    throw new ApiError(data.error || data.message || 'Something went wrong. Please try again.', res.status, data.errors)
  }
  return data as T
}