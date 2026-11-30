import { useEffect, useState } from 'react'
import { Link, useRouter } from '../router'
import Icon from './Icon'
import { useAuthModal } from './LoginModal'

const LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Savings', to: '/#features' },
  { label: 'VTU', to: '/#vtu' },
  { label: 'Safety', to: '/#safety' },
  { label: 'About', to: '/about' },
]

export default function Nav() {
  const { loc } = useRouter()
  const { openLogin } = useAuthModal()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)
  const current = (to: string) => (to === loc.path ? ('page' as const) : undefined)

  return (
    <header className={`nav${open ? ' open' : ''}${scrolled ? ' scrolled' : ''}`}>
      <div className="nav-in">
        <Link className="brand" to="/" onClick={close} aria-label="TAKE A STEP home">
          {logoFailed ? (
            <>
              <span className="brand-mark">
                <Icon name="step" size={18} />
              </span>
              TAKE A STEP
            </>
          ) : (
            <img className="brand-logo" src="/logo.png" alt="TAKE A STEP" onError={() => setLogoFailed(true)} />
          )}
        </Link>

        <nav className="nav-links" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.label} to={l.to} aria-current={current(l.to)}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="nav-actions">
          {/* Opens the login popup. No page change. */}
          <button type="button" className="nav-login" aria-haspopup="dialog" onClick={openLogin}>
            Log in
          </button>
          <Link className="btn btn-primary btn-sm" to="/register">
            Get started
          </Link>
        </div>

        <button
          type="button"
          className={`burger${open ? ' is-open' : ''}`}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      <div className="menu" id="mobile-menu">
        <nav aria-label="Mobile">
          {LINKS.map((l) => (
            <Link key={l.label} to={l.to} onClick={close} aria-current={current(l.to)}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="menu-actions">
          <button
            type="button"
            className="btn btn-ghost"
            aria-haspopup="dialog"
            onClick={() => {
              close()
              openLogin()
            }}
          >
            Log in
          </button>
          <Link className="btn btn-primary" to="/register" onClick={close}>
            Get started
          </Link>
        </div>
      </div>
    </header>
  )
}
