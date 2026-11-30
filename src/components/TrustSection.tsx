import type { CSSProperties } from 'react'
import Icon, { type IconName } from './Icon'
import Reveal from './Reveal'

type Point = { icon: IconName; title: string; text: string }

const SAFE: Point[] = [
  {
    icon: 'receipt',
    title: 'Every naira is recorded',
    text: 'Deposits, withdrawals and transfers all appear in your transaction history. When you need proof, you can get an e-statement.',
  },
  {
    icon: 'bell',
    title: 'Alerts when money moves',
    text: 'You get a notification when money arrives in or leaves your wallet, so anything unusual stands out quickly.',
  },
  {
    icon: 'swap',
    title: 'Transfers that finish or do not happen',
    text: 'When you send money to another member, it goes through in full or not at all, and every transfer gets its own reference number.',
  },
  {
    icon: 'lock',
    title: 'Behind your own login',
    text: 'Your wallet sits behind your sign-in, and each money action is checked to make sure it really came from your own session.',
  },
]

const DATA: Point[] = [
  {
    icon: 'tag',
    title: 'Fair prices, shown before you pay',
    text: 'You see the amount before you confirm, so there are no surprises on your balance.',
  },
  {
    icon: 'wallet',
    title: 'Pay from your wallet',
    text: 'Top up once and buy in a few taps. No card details to type each time, and the purchase is recorded in your transactions.',
  },
  {
    icon: 'check',
    title: 'Always know the status',
    text: 'Each purchase shows as completed, pending or failed, so you never have to guess what happened to your money.',
  },
  {
    icon: 'users',
    title: 'Top up for family and friends',
    text: 'Enter any phone number to send airtime or data to the people who need it.',
  },
]

const SERVICES = [
  { label: 'Airtime', tone: 'gold' },
  { label: 'Data', tone: 'sky' },
  { label: 'Electricity', tone: 'coral' },
  { label: 'Cable TV', tone: 'violet' },
  { label: 'Exam pins', tone: 'mint' },
]

/** Each line gets class "rv rv-left" and its own delay, so text slides in from the left one by one. */
const d = (ms: number) => ({ '--d': ms }) as CSSProperties

function Points({ items, start }: { items: Point[]; start: number }) {
  return (
    <ul className="points">
      {items.map((p, i) => (
        <li key={p.title} className="point rv rv-left" style={d(start + i * 120)}>
          <i>
            <Icon name={p.icon} size={18} />
          </i>
          <div>
            <strong>{p.title}</strong>
            <p>{p.text}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function TrustSection() {
  return (
    <section id="safety" className="trust">
      <div className="trust-in">
        <Reveal className="trust-head">
          <h2>Keep your money safe. Spend it smartly.</h2>
          <p>
            Saving only works when you trust where your money is. Here is how TAKE A STEP keeps your savings
            clear and protected, and how the same wallet gets you cheap, reliable data and airtime.
          </p>
        </Reveal>

        <div className="trust-grid">
          <Reveal as="article" group className="tcard tcard-safe">
            <span className="tcard-ico rv rv-left" style={d(0)}>
              <Icon name="shield" size={26} />
            </span>
            <h3 className="rv rv-left" style={d(110)}>Your savings, protected and easy to follow</h3>
            <p className="tcard-lede rv rv-left" style={d(220)}>
              You should never have to wonder where your money went. Everything that happens in your wallet is
              recorded and visible to you, from the first deposit to the last transfer.
            </p>
            <Points items={SAFE} start={340} />
            <p className="tip rv rv-left" style={d(340 + SAFE.length * 120)}>
              <b>Good habit:</b> never share your password with anyone, including people who say they work for
              TAKE A STEP.
            </p>
          </Reveal>

          <Reveal as="article" group delay={150} className="tcard tcard-data" >
            <span id="vtu" className="tcard-anchor" />
            <span className="tcard-ico rv rv-left" style={d(0)}>
              <Icon name="wifi" size={26} />
            </span>
            <h3 className="rv rv-left" style={d(110)}>Cheap, reliable data and airtime</h3>
            <p className="tcard-lede rv rv-left" style={d(220)}>
              Buy airtime and data from the same wallet that holds your savings. No hunting for a vendor, no
              calling anyone, and no guessing whether your purchase worked.
            </p>
            <Points items={DATA} start={340} />
            <div className="chips rv rv-left" aria-label="Services you can pay for" style={d(340 + DATA.length * 120)}>
              {SERVICES.map((s) => (
                <span key={s.label} className={`tone-${s.tone}`}>
                  {s.label}
                </span>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
