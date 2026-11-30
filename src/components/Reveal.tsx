import { createElement, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/**
 * Scroll reveal. One shared IntersectionObserver for the whole page.
 *  - variant: how it arrives ("up", "left", "right", "zoom")
 *  - delay:   milliseconds to wait, so items can arrive one by one
 *  - group:   when the group shows, every child with class "rv" (+ rv-left, rv-up...) animates too,
 *             each using its own --d delay. Perfect for text inside a card.
 */
let observer: IntersectionObserver | null = null
const callbacks = new WeakMap<Element, () => void>()

const getObserver = () => {
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            callbacks.get(e.target)?.()
            observer?.unobserve(e.target)
          }
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -6% 0px' },
    )
  }
  return observer
}

type Tag = 'div' | 'section' | 'article' | 'header' | 'ul' | 'li' | 'p' | 'h2' | 'h3'

type Props = {
  as?: Tag
  variant?: 'up' | 'left' | 'right' | 'zoom'
  delay?: number
  group?: boolean
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

export default function Reveal({ as = 'div', variant = 'up', delay = 0, group = false, className = '', style, children }: Props) {
  const ref = useRef<HTMLElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(true)
      return
    }
    callbacks.set(el, () => setShown(true))
    const io = getObserver()
    io.observe(el)
    return () => io.unobserve(el)
  }, [])

  const cls = ['rv', `rv-${variant}`, group ? 'rv-group' : '', shown ? 'in' : '', className].filter(Boolean).join(' ')

  return createElement(as as 'div', { ref, className: cls, style: { ...style, '--d': delay } as CSSProperties }, children)
}
