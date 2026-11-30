import { useState, type CSSProperties } from 'react'
import { REGISTER_URL } from '../config'
import Icon, { type IconName } from './Icon'
import Reveal from './Reveal'

/**
 * Put your ad images in  public/ads/  named ad-1.jpg ... ad-4.jpg
 * (portrait, about 3:4, e.g. 900x1200). Until a file exists, sample artwork is shown.
 * If you use .png instead, change IMAGE_EXT below.
 */
const IMAGE_EXT = 'jpg'

type Card = {
  id: string
  tag: string
  title: string
  text: string
  icon: IconName
  accent: string
  art: [string, string]
  href: string
  cta: string
}

const CARDS: Card[] = [
  {
    id: 'ad-1',
    tag: 'Small Small',
    title: 'Save a little, automatically',
    text: 'Choose an amount and let TAKE A STEP set it aside for you on a schedule. A saving habit builds without you having to think about it.',
    icon: 'auto',
    accent: '#f4c542',
    art: ['#0b7a45', '#043d22'],
    href: REGISTER_URL,
    cta: 'Start saving',
  },
  {
    id: 'ad-2',
    tag: 'Goal funds',
    title: 'Fees, rent and your child’s future',
    text: 'Keep Education, Rent Fund and My Child Plan apart from everyday money, so every goal has its own balance you can track.',
    icon: 'edu',
    accent: '#2dd4bf',
    art: ['#0f766e', '#064e3b'],
    href: REGISTER_URL,
    cta: 'Set a goal',
  },
  {
    id: 'ad-3',
    tag: 'VTU',
    title: 'Airtime, data and bills',
    text: 'Top up your wallet once, then buy airtime and data, and pay electricity and cable TV in a few taps.',
    icon: 'wifi',
    accent: '#a3e635',
    art: ['#4d7c0f', '#14532d'],
    href: '#vtu',
    cta: 'See data details',
  },
  {
    id: 'ad-4',
    tag: 'Safety net',
    title: 'Emergency fund and loans',
    text: 'Build an Emergency Fund for surprises, and use the Loans page when you need extra support between paydays.',
    icon: 'shield',
    accent: '#7dd3fc',
    art: ['#0e7490', '#064e3b'],
    href: '#safety',
    cta: 'How we protect you',
  },
]

function SampleArt({ icon, colors }: { icon: IconName; colors: [string, string] }) {
  return (
    <div className="art" style={{ background: `linear-gradient(150deg, ${colors[0]}, ${colors[1]})` }}>
      <i />
      <i />
      <span className="art-icon">
        <Icon name={icon} size={56} />
      </span>
      <small>Sample image</small>
    </div>
  )
}

function FlipCard({ card, index }: { card: Card; index: number }) {
  const [flipped, setFlipped] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)

  // Mouse users flip on hover and keyboard users on focus (pure CSS).
  // Touch users flip by tapping, so only toggle state when there is no hover.
  const toggle = () => {
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    setFlipped((f) => !f)
  }

  return (
    <Reveal className={`flip-wrap${flipped ? ' is-flipped' : ''}`} delay={index * 110} style={{ '--c': card.accent } as CSSProperties}>
      <div className="flip-card">
        <div className="flip-inner">
          <button
            type="button"
            className="flip-face flip-front"
            aria-pressed={flipped}
            aria-label={`${card.title}. Flip card to read more`}
            onClick={toggle}
          >
            {imgFailed ? (
              <SampleArt icon={card.icon} colors={card.art} />
            ) : (
              <img src={`/ads/${card.id}.${IMAGE_EXT}`} alt="" loading="lazy" onError={() => setImgFailed(true)} />
            )}
            <span className="flip-turn">
              <Icon name="auto" size={17} />
            </span>
            <span className="flip-cap">
              <span className="flip-tag">{card.tag}</span>
              <strong>{card.title}</strong>
            </span>
          </button>

          <div className="flip-face flip-back" onClick={(e) => !(e.target as HTMLElement).closest('a') && toggle()}>
            <span className="flip-ico">
              <Icon name={card.icon} size={22} />
            </span>
            <div className="flip-info">
              <span className="flip-tag">{card.tag}</span>
              <h3>{card.title}</h3>
              <p>{card.text}</p>
              <a className="flip-link" href={card.href}>
                {card.cta}
              </a>
            </div>
          </div>
        </div>
      </div>
    </Reveal>
  )
}

export default function FlipCards() {
  return (
    <div className="flip-grid">
      {CARDS.map((c, i) => (
        <FlipCard key={c.id} card={c} index={i} />
      ))}
    </div>
  )
}
