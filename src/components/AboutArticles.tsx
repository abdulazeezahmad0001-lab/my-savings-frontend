import { useEffect, useRef, useState } from 'react'

const articles = [
  {
    title: 'Made for small amounts',
    body: 'Most savings apps expect big deposits. TAKE A STEP is built for students and low-income earners, so you can begin with whatever you can spare from your allowance or pay. Small, steady deposits add up, and every naira you save stays easy to see and track.',
  },
  {
    title: 'A plan for every goal',
    body: 'Pick Small Small to save automatically, Fixed Plan to build a steady habit, or Special Plan for something specific. Set money aside for school fees, rent, an emergency or your child’s future, and keep each goal separate so you always know what the money is for.',
  },
  {
    title: 'One wallet for everyday bills',
    body: 'Your wallet does more than hold savings. Top it up once, then buy airtime and data, pay for electricity and cable TV, and send money to other members without leaving the app. Saving and spending stay in one place.',
  },
]

/**
 * Three articles that change by themselves. Each fill bar is a CSS animation;
 * when it finishes, the next article opens. Hovering pauses it, and pressing
 * a title opens that article and restarts the timer. The timer only runs
 * while the section is on screen.
 */
export default function AboutArticles() {
  const [index, setIndex] = useState(0)
  const [visible, setVisible] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.5 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={rootRef} className={`articles${visible ? ' running' : ''}`}>
      {articles.map((a, i) => {
        const open = i === index
        return (
          <div key={a.title} className={`article${open ? ' open' : ''}`}>
            <span className="article-track" aria-hidden="true">
              {open && (
                <span
                  key={`${index}-fill`}
                  className="article-fill"
                  onAnimationEnd={() => setIndex((n) => (n + 1) % articles.length)}
                />
              )}
            </span>
            <button
              type="button"
              className="article-title"
              aria-expanded={open}
              aria-controls={`article-body-${i}`}
              onClick={() => setIndex(i)}
            >
              {a.title}
            </button>
            <div className="article-body" id={`article-body-${i}`}>
              <p>{a.body}</p>
            </div>
          </div>
        )
      })}
    </div>
  )
}
