import { useEffect, useRef } from 'react'

/** Same breakpoint as the CSS: at 900px wide or less the phones become the section background. */
const MOBILE_QUERY = '(max-width: 900px)'
const PHONE_H = 604

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/**
 * The phones live in a sticky layer, so they follow you down the page.
 * While the "about" section scrolls into view, the services phone moves from
 * behind the dashboard phone to the front and covers it.
 *
 * Only 3 elements get inline styles per frame (no CSS-variable inheritance
 * through the phone UI), which keeps scrolling cheap.
 */
export function useScrollStage() {
  const aboutRef = useRef<HTMLElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const phonesRef = useRef<HTMLDivElement>(null)
  const slotARef = useRef<HTMLDivElement>(null)
  const slotBRef = useRef<HTMLDivElement>(null)
  const haloRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const about = aboutRef.current
    const rail = railRef.current
    const phones = phonesRef.current
    const slotA = slotARef.current
    const slotB = slotBRef.current
    const halo = haloRef.current
    if (!about || !rail || !phones || !slotA || !slotB || !halo) return

    const mq = window.matchMedia(MOBILE_QUERY)
    let vh = window.innerHeight
    let peek = 96
    let front = false
    let raf = 0

    const apply = () => {
      raf = 0

      const p = clamp((vh - about.getBoundingClientRect().top) / (vh * 0.9))
      const t = smooth(0.05, 0.9, p)

      slotA.style.transform = `translate3d(0,${(t * 30).toFixed(1)}px,0) rotate(${(-t * 3).toFixed(2)}deg) scale(${(1 - t * 0.06).toFixed(3)})`
      slotA.style.opacity = String(1 - smooth(0.8, 1, t))

      slotB.style.transform = `translate3d(${((1 - t) * peek).toFixed(1)}px,${(-(1 - t) * 38).toFixed(1)}px,0) rotate(${((1 - t) * 8).toFixed(2)}deg) scale(${(0.86 + t * 0.17).toFixed(3)})`
      slotB.style.opacity = String((0.55 + t * 0.45).toFixed(3))

      halo.style.opacity = String(smooth(0.55, 1, t).toFixed(3))

      const f = t > 0.6
      if (f !== front) {
        front = f
        rail.classList.toggle('is-front', f)
      }
    }

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply)
    }

    const measure = () => {
      vh = window.innerHeight
      const mobile = mq.matches
      // Desktop: a smaller phone. Mobile: a large phone used as the section background.
      const scale = mobile ? clamp((vh * 0.8) / PHONE_H, 0.4, 1.2) : clamp((vh - 200) / PHONE_H, 0.3, 0.78)
      peek = mobile ? 44 : 90
      phones.style.transform = `scale(${scale.toFixed(3)})`
      schedule()
    }

    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', measure)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return { aboutRef, railRef, phonesRef, slotARef, slotBRef, haloRef }
}
