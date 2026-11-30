/**
 * Saves the signed-in member. "Remember me" ticked  -> localStorage (stays after the browser closes).
 * "Remember me" unticked -> sessionStorage (cleared when the tab closes).
 * Always read the session with getToken() / getUser() so both cases work.
 */
export type SessionUser = { role?: string; [key: string]: unknown }

const TOKEN = 'token'
const USER = 'user'

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback // storage can be blocked (private mode)
  }
}

export function saveSession(token: string, user: SessionUser, remember: boolean) {
  safe(() => {
    const keep = remember ? localStorage : sessionStorage
    const drop = remember ? sessionStorage : localStorage
    keep.setItem(TOKEN, token)
    keep.setItem(USER, JSON.stringify(user))
    drop.removeItem(TOKEN)
    drop.removeItem(USER)
  }, undefined)
}

export function getToken(): string | null {
  return safe(() => localStorage.getItem(TOKEN) ?? sessionStorage.getItem(TOKEN), null)
}

export function getUser(): SessionUser | null {
  return safe(() => {
    const raw = localStorage.getItem(USER) ?? sessionStorage.getItem(USER)
    return raw ? (JSON.parse(raw) as SessionUser) : null
  }, null)
}

export function clearSession() {
  safe(() => {
    for (const s of [localStorage, sessionStorage]) {
      s.removeItem(TOKEN)
      s.removeItem(USER)
    }
  }, undefined)
}
