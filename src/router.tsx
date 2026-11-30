import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { PRELOADER_MS } from './components/Preloader'

/** Pages that live inside this site. Anything else (like /register) is a normal page load. */
export const ROUTES = [
  '/',
  '/about',
  '/support',
  '/contact',
  '/privacy-policy',
  '/terms-and-conditions',
  '/login',
  '/register',
  '/forgot-password',
  '/dashboard',
  '/superadmin-dashboard',
] as const

type Loc = { path: string; search: string; hash: string }
/** Pages that show the preloader GIF for a moment before they open. */
const PRELOAD_ROUTES: string[] = ['/register']
const PRELOAD_MS = PRELOADER_MS

type Ctx = { loc: Loc; navigate: (to: string) => void; loading: boolean }

const clean = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p) || '/'
const read = (): Loc => ({ path: clean(window.location.pathname), search: window.location.search, hash: window.location.hash })

const RouterContext = createContext<Ctx | null>(null)

export const isInternal = (to: string) => {
  if (!to.startsWith('/') || to.startsWith('//')) return false
  const path = clean(to.split(/[?#]/)[0] || '/')
  return (ROUTES as readonly string[]).includes(path)
}

function scrollToHash(hash: string, smooth: boolean): boolean {
  if (!hash || hash === '#') return false
  const el = document.getElementById(decodeURIComponent(hash.slice(1)))
  if (!el) return false
  el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  return true
}

/** A tiny router: real URLs, back/forward buttons work, and pages change without a reload. */
export function Router({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState<Loc>(read)
  const first = useRef(true)
  const [loading, setLoading] = useState(false)
  const timer = useRef(0)

  useEffect(() => {
    const onPop = () => setLoc(read())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin)
    const next: Loc = { path: clean(url.pathname), search: url.search, hash: url.hash }
    const cur = read()
    const href = url.pathname + url.search + url.hash

    if (next.path === cur.path && next.search === cur.search) {
      // same page: just move to the section (or the top)
      if (next.hash !== cur.hash) window.history.pushState(null, '', href)
      if (!scrollToHash(next.hash, true)) window.scrollTo({ top: 0, behavior: 'smooth' })
      setLoc(next)
      return
    }
    const go = () => {
      window.history.pushState(null, '', href)
      setLoc(next)
      setLoading(false)
    }
    if (PRELOAD_ROUTES.includes(next.path)) {
      setLoading(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(go, PRELOAD_MS)
    } else {
      go()
    }
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // When the PAGE changes: open at the top, or at the section named in the link
  useEffect(() => {
    if (first.current) {
      first.current = false
      if (!loc.hash) return
    }
    const id = requestAnimationFrame(() => {
      if (!scrollToHash(loc.hash, false)) window.scrollTo(0, 0)
    })
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.path, loc.search])

  const value = useMemo(() => ({ loc, navigate, loading }), [loc, navigate, loading])
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export function useRouter() {
  const ctx = useContext(RouterContext)
  if (!ctx) throw new Error('useRouter must be used inside <Router>')
  return ctx
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: string }

/** Use instead of <a> for pages inside this site. Keeps the real href (good for SEO) but skips the reload. */
export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const { navigate } = useRouter()

  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (rest.target === '_blank' || !isInternal(to)) return
    e.preventDefault()
    navigate(to)
  }

  return (
    <a href={to} onClick={handle} {...rest}>
      {children}
    </a>
  )
}
