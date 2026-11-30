import type { CSSProperties } from 'react'
import Reveal from './Reveal'

type Review = { name: string; role: string; stars: number; text: string }

/** SAMPLE testimonials. Replace with real ones from your members before launch. */
const REVIEWS: Review[] = [
  {
    name: 'Amaka Okafor',
    role: '300L student, UNN',
    stars: 5,
    text: 'I save a little from my allowance every week, and by the end of the semester my school fees were ready. I hardly felt it leave.',
  },
  {
    name: 'Tunde Adeyemi',
    role: 'Keke rider, Ibadan',
    stars: 5,
    text: 'Small Small does the saving for me. Even on slow days something goes in, and I can see it on my dashboard.',
  },
  {
    name: 'Blessing Eze',
    role: 'Provision store owner',
    stars: 5,
    text: 'I buy airtime and data for my shop from the same wallet where I keep my savings. Everything is in one place.',
  },
  {
    name: 'Ibrahim Musa',
    role: 'NYSC member, Kaduna',
    stars: 4,
    text: 'My allowance is small, but I started a Fixed Plan anyway. Watching it grow each month keeps me going.',
  },
  {
    name: 'Chioma Nwosu',
    role: 'Mother of two, Enugu',
    stars: 5,
    text: 'My Child Plan gives me peace of mind. I add a little every week for school fees, and it is set apart from my daily money.',
  },
  {
    name: 'Emeka Udo',
    role: 'Barber, Uyo',
    stars: 5,
    text: 'Data here is fairly priced and it always arrives. I also like that I get a message whenever money moves.',
  },
  {
    name: 'Fatima Sani',
    role: '200L student, ABU Zaria',
    stars: 4,
    text: 'I used to spend my allowance before the month ended. Now I move part of it to savings the day it arrives.',
  },
  {
    name: 'Segun Kolawole',
    role: 'Bus driver, Lagos',
    stars: 5,
    text: 'My Emergency Fund helped when my bus broke down. I did not have to borrow from anyone.',
  },
]

function Stars({ count }: { count: number }) {
  return (
    <span className="stars" role="img" aria-label={`${count} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24" width="16" height="16" className={i < count ? 'on' : ''} aria-hidden="true">
          <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
        </svg>
      ))}
    </span>
  )
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)

export default function Testimonials() {
  return (
    <section id="reviews" className="reviews">
      <div className="reviews-in">
        <Reveal className="reviews-head">
          <h2>What members say</h2>
          <p>Students, traders and parents saving one step at a time.</p>
        </Reveal>

        <ul className="t-grid">
          {REVIEWS.map((r, i) => (
            <Reveal as="li" key={r.name} className="t-item" delay={(i % 4) * 110} style={{ '--i': i } as CSSProperties}>
              <figure className="t-card">
                <blockquote className="t-bubble">
                  <Stars count={r.stars} />
                  <p className="t-text">{r.text}</p>
                </blockquote>
                <figcaption className="t-person">
                  <span className="t-avatar" aria-hidden="true">
                    {initials(r.name)}
                  </span>
                  <span>
                    <strong>{r.name}</strong>
                    <small>{r.role}</small>
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
