import { useRotator } from '../hooks/useRotator'
import { REGISTER_URL } from '../config'
import Reveal from './Reveal'
import Typewriter from './Typewriter'

const TITLES = [
  'Save, plan and pay from one wallet',
  'Small deposits, big goals',
  'Cheap data without leaving your savings',
  'Every goal gets its own plan',
]

const PHRASES = [
  'Create your account in minutes.',
  'Set your first savings goal today.',
  'Top up and buy data in a few taps.',
] as const

export default function FeaturesHead() {
  const [index] = useRotator(TITLES.length, 4500)

  return (
    <Reveal className="features-head">
      <h2 className="sr-only">{TITLES[0]}</h2>
      <div className="h2-rot" aria-hidden="true">
        {TITLES.map((t, i) => (
          <p key={t} className={`h2-like${i === index ? ' on' : ''}`}>
            {t}
          </p>
        ))}
      </div>
      <a className="typed-cta" href={REGISTER_URL} aria-label="Get started">
        <Typewriter phrases={PHRASES} />
      </a>
    </Reveal>
  )
}
