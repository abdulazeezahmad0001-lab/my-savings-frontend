import ContactDetails from '../components/ContactDetails'
import Icon, { type IconName } from '../components/Icon'
import PageHero from '../components/PageHero'
import Reveal from '../components/Reveal'
import { CONTACT_URL, REGISTER_URL, SITE } from '../config'
import { Link } from '../router'
import { useSeo } from '../seo'

const OFFER: { icon: IconName; title: string; text: string }[] = [
  { icon: 'auto', title: 'Small Small', text: 'Save automatically in small amounts, so a saving habit builds without effort.' },
  { icon: 'fixed', title: 'Fixed and Special plans', text: 'Lock money away for a set period, or save towards one specific target.' },
  { icon: 'edu', title: 'Goal funds', text: 'Separate balances for Education, Rent, My Child Plan, Business or Start-up and your Emergency Fund.' },
  { icon: 'wallet', title: 'One wallet', text: 'Add money, withdraw, and send money to other members from a single main wallet.' },
  { icon: 'wifi', title: 'Airtime, data and bills', text: 'Buy airtime and data, and pay for services such as electricity, cable TV and exam pins.' },
  { icon: 'receipt', title: 'Clear records', text: 'Every deposit, transfer and purchase is recorded, with notifications and e-statements.' },
]

const STEPS = [
  ['Create your account', 'Sign up in a few minutes and open your dashboard.'],
  ['Fund your wallet', 'Add money to your main wallet.'],
  ['Choose a plan or goal', 'Pick Small Small, Fixed, Special or a goal fund.'],
  ['Save and spend smartly', 'Keep saving, and use the same wallet for data, airtime and bills.'],
]

export default function AboutPage() {
  useSeo({
    title: 'About TAKE A STEP | Savings for Students & Low-Income Earners',
    description:
      'Learn who TAKE A STEP is, what we offer and why we exist: simple savings plans, cheap data and everyday bills in one wallet for students and low-income earners in Nigeria.',
    path: '/about',
    type: 'AboutPage',
    breadcrumb: [
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
    ],
  })

  return (
    <main id="main" className="page">
      <PageHero
        crumb="About"
        title="About TAKE A STEP"
        lead="TAKE A STEP is a savings and payments platform for students and low-income earners in Nigeria. We help people save in small amounts, reach goals like school fees and rent, and pay for everyday needs like airtime and data from one wallet."
      />

      <div className="page-body">
        <div className="page-in">
          {/* Who we are + quick facts */}
          <div className="about-top">
            <Reveal variant="left" className="prose">
              <h2>Who we are</h2>
              <p>
                {SITE.name} started from a simple idea: saving should not be reserved for people with large
                incomes. A student with a small allowance, a trader with uneven sales or a driver paid day by day
                can still build savings, as long as the tools fit the way they earn.
              </p>
              <p>
                So we built a wallet where small amounts count. You can save a little at a time, keep each goal
                in its own plan, and use the same wallet to pay for the things you need every day.
              </p>
              <h2>Our mission</h2>
              <p>
                To make saving simple, safe and possible for everyone who earns a little at a time, and to help
                every member take one more step towards their goals.
              </p>
            </Reveal>

            <Reveal variant="right" as="div" className="facts">
              <h2>Quick facts</h2>
              <dl>
                <div><dt>Name</dt><dd>{SITE.name}</dd></div>
                <div><dt>What it is</dt><dd>Savings and payments platform</dd></div>
                <div><dt>Who it is for</dt><dd>Students and low-income earners</dd></div>
                <div><dt>Country</dt><dd>Nigeria</dd></div>
                <div><dt>Currency</dt><dd>Nigerian naira (₦)</dd></div>
                <div><dt>Main services</dt><dd>Savings plans, wallet, airtime and data</dd></div>
              </dl>
            </Reveal>
          </div>

          {/* What we offer */}
          <section className="about-block" aria-labelledby="offer-h">
            <Reveal><h2 id="offer-h" className="block-title">What you can do with TAKE A STEP</h2></Reveal>
            <div className="info-grid">
              {OFFER.map((o, i) => (
                <Reveal key={o.title} delay={(i % 3) * 100} className="info-card">
                  <i>
                    <Icon name={o.icon} size={22} />
                  </i>
                  <h3>{o.title}</h3>
                  <p>{o.text}</p>
                </Reveal>
              ))}
            </div>
          </section>

          {/* How it works */}
          <section className="about-block" aria-labelledby="how-h">
            <Reveal><h2 id="how-h" className="block-title">How it works</h2></Reveal>
            <ol className="steps-ol">
              {STEPS.map(([t, d], i) => (
                <Reveal as="li" key={t} delay={i * 110}>
                  <span>{i + 1}</span>
                  <div>
                    <h3>{t}</h3>
                    <p>{d}</p>
                  </div>
                </Reveal>
              ))}
            </ol>
          </section>

          {/* Address + contact */}
          <section className="about-block about-find" aria-label="Where to find us">
            <Reveal variant="left">
              <ContactDetails />
            </Reveal>
            <Reveal variant="right" className="prose find-note">
              <h2>Need to talk to someone?</h2>
              <p>
                Our team can help with your account, your wallet, your savings plans and your airtime and data
                purchases. Send us a message and tell us what you need.
              </p>
              <p>
                <Link className="btn btn-primary btn-sm" to={CONTACT_URL}>
                  Contact us
                </Link>
              </p>
            </Reveal>
          </section>

          <Reveal className="cta-band">
            <div>
              <h2>Ready to take a step?</h2>
              <p>Open your account and start saving with whatever you can spare today.</p>
            </div>
            <a className="btn btn-gold" href={REGISTER_URL}>
              Get started
            </a>
          </Reveal>
        </div>
      </div>
    </main>
  )
}
