import { useEffect, useRef } from 'react'

/** While a popup or panel is open: lock page scroll, hide the page behind it, and give focus back afterwards. */
export function useModalLock() {
  const back = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)

  useEffect(() => {
    const html = document.documentElement
    const root = document.getElementById('root')
    const scrollbar = window.innerWidth - html.clientWidth
    html.classList.add('lm-open')
    if (scrollbar > 0) html.style.paddingRight = `${scrollbar}px`
    root?.setAttribute('inert', '')
    const target = back.current
    return () => {
      html.classList.remove('lm-open')
      html.style.paddingRight = ''
      root?.removeAttribute('inert')
      target?.focus?.()
    }
  }, [])
}
