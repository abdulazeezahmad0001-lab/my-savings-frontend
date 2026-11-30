import { useRotator } from '../hooks/useRotator'
import { REGISTER_URL } from '../config'

const SLIDES = [
  {
    title: 'Save a little today. Use it when it counts.',
    text: 'TAKE A STEP is a savings app for students and low-income earners. Start with what you can spare, pick a plan that fits your goal, and watch it grow, in one wallet that also pays for airtime and data.',
    cta: 'Get started',
  },
  {
    title: 'Start small. Your savings grow one step at a time.',
    text: 'Choose Small Small, Fixed or Special plans and add what you can, whether it comes from your allowance, your shop or your salary. No big deposit needed to begin.',
    cta: 'Start saving today',
  },
  {
    title: 'Top up once. Save, send money and buy cheap data.',
    text: 'Keep your savings, airtime, data and bills in one wallet, so you never have to move money between apps to stay on track.',
    cta: 'Open my wallet',
  },
]

/** The brand name hops like climbing steps, in a smooth loop that never stops. */
function StepWord() {
  return (
    <p className="stepword" aria-label="TAKE A STEP">
      <span aria-hidden="true">TAKE</span>
      <span aria-hidden="true">A</span>
      <span aria-hidden="true">STEP</span>
    </p>
  )
}

export default function HeroCopy() {
  const [index, go] = useRotator(SLIDES.length, 6000)

  return (
    <div className="copy">
      <h1 className="sr-only">TAKE A STEP: savings app for students and low-income earners in Nigeria</h1>
      <StepWord />

      <div className="rotator">
        {SLIDES.map((s, i) => (
          <div key={s.title} className={`rot-item${i === index ? ' on' : ''}`} aria-hidden={i !== index}>
            <p className="h1">{s.title}</p>
            <p>{s.text}</p>
            <div className="cta-row">
              <a className="btn btn-primary" href={REGISTER_URL}>
                {s.cta}
              </a>
            </div>
          </div>
        ))}
      </div>

      <div className="dots" role="group" aria-label="Choose a message">
        {SLIDES.map((s, i) => (
          <button
            key={s.title}
            type="button"
            className={`dot${i === index ? ' on' : ''}`}
            aria-label={`Show message ${i + 1}`}
            aria-pressed={i === index}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  )
}
