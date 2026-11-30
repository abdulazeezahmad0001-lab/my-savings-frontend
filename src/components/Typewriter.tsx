import { useEffect, useState } from 'react'

type Props = { phrases: readonly string[] }

/** Types a phrase, holds it, deletes it, then moves to the next. Static for reduced-motion users. */
export default function Typewriter({ phrases }: Props) {
  const [text, setText] = useState('')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setText(phrases[0])
      return
    }
    let i = 0
    let len = 0
    let deleting = false
    let timer = 0

    const step = () => {
      const full = phrases[i]
      if (!deleting) {
        len += 1
        setText(full.slice(0, len))
        if (len === full.length) {
          deleting = true
          timer = window.setTimeout(step, 1900)
          return
        }
        timer = window.setTimeout(step, 48)
      } else {
        len -= 1
        setText(full.slice(0, len))
        if (len === 0) {
          deleting = false
          i = (i + 1) % phrases.length
          timer = window.setTimeout(step, 350)
          return
        }
        timer = window.setTimeout(step, 24)
      }
    }

    timer = window.setTimeout(step, 400)
    return () => window.clearTimeout(timer)
  }, [phrases])

  return (
    <span className="typed" aria-hidden="true">
      {text}
      <i className="caret" />
    </span>
  )
}
