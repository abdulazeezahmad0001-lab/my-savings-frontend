import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ENDPOINTS, apiFetch } from '../api'
import { clearSession } from '../auth'
import { useRouter } from '../router'
import type { Summary } from '../types'
import type { PanelId } from './actions'

type Ctx = {
  summary: Summary
  updateBalance: (balance: number) => void
  setUnread: (n: number) => void
  refresh: () => Promise<void>
  panel: PanelId | null
  openPanel: (id: PanelId) => void
  closePanel: () => void
  toast: (message: string, isError?: boolean) => void
  logout: () => void
}

const DashboardContext = createContext<Ctx | null>(null)

export function useDashboard() {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard must be used inside <DashboardProvider>')
  return ctx
}

export function DashboardProvider({ initial, children }: { initial: Summary; children: ReactNode }) {
  const { navigate } = useRouter()
  const [summary, setSummary] = useState<Summary>(initial)
  const [panel, setPanel] = useState<PanelId | null>(null)
  const [note, setNote] = useState<{ text: string; error: boolean; key: number } | null>(null)
  const pushed = useRef(false) // did opening a panel add a history entry (so Back closes it)?

  /* ---- panels: opening adds one history entry so the phone's Back button closes the panel ---- */
  const openPanel = useCallback((id: PanelId) => {
    if (pushed.current) window.history.replaceState({ panel: id }, '')
    else {
      window.history.pushState({ panel: id }, '')
      pushed.current = true
    }
    setPanel(id)
  }, [])

  const closePanel = useCallback(() => {
    if (pushed.current) window.history.back() // popstate below does the rest
    else setPanel(null)
  }, [])

  useEffect(() => {
    const onPop = () => {
      pushed.current = false
      setPanel(null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  /* ---- data ---- */
  const updateBalance = useCallback((balance: number) => setSummary((s) => ({ ...s, wallet: { ...s.wallet, balance } })), [])
  const setUnread = useCallback((n: number) => setSummary((s) => ({ ...s, unread: n })), [])
  const refresh = useCallback(async () => {
    try {
      setSummary(await apiFetch<Summary>(ENDPOINTS.summary))
    } catch {
      /* keep what we have */
    }
  }, [])

  /* ---- toast ---- */
  const toast = useCallback((text: string, error = false) => setNote({ text, error, key: Date.now() }), [])
  useEffect(() => {
    if (!note) return
    const id = window.setTimeout(() => setNote(null), 3200)
    return () => window.clearTimeout(id)
  }, [note])

  const logout = useCallback(() => {
    clearSession()
    navigate('/')
  }, [navigate])

  const value = useMemo(
    () => ({ summary, updateBalance, setUnread, refresh, panel, openPanel, closePanel, toast, logout }),
    [summary, updateBalance, setUnread, refresh, panel, openPanel, closePanel, toast, logout],
  )

  return (
    <DashboardContext.Provider value={value}>
      {children}
      {note && (
        <div key={note.key} className={`db-toast${note.error ? ' is-error' : ''}`} role="status" aria-live="polite">
          {note.text}
        </div>
      )}
    </DashboardContext.Provider>
  )
}
