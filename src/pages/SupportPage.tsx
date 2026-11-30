import Icon, { type IconName } from '../components/Icon'
import PageHero from '../components/PageHero'
import Reveal from '../components/Reveal'
import { FAQS } from '../data/faqs'
import { CONTACT_URL } from '../config'
import { Link } from '../router'
import { faqLd, useSeo } from '../seo'

const TOPICS: { icon: IconName; title: string; text: string; topic: string }[] = [
  { icon: 'user', title: 'Account and sign-in', text: 'Problems creating an account, signing in or updating your details.', topic: 'account' },
  { icon: 'wallet', title: 'Wallet and payments', text: 'Adding money, withdrawing or sending money to another member.', topic: 'wallet' },
  { icon: 'auto', title: 'Savings plans', text: 'Questions about Small Small, Fixed Plan, Special Plan and goal funds.', topic: 'plans' },
  { icon: 'wifi', title: 'Data and airtime', text: 'A purchase that is pending, failed or sent to the wrong number.', topic: 'data' },
  { icon: 'shield', title: 'Report a problem', text: 'Something looks wrong on your account or you suspect misuse.', topic: 'report' },
  { icon: 'chat', title: 'Something else', text: 'Feedback, ideas, partnerships or anything not listed here.', topic: 'other' },
]

const TIPS = [
  'Never share your password with anyone, including people who say they work for TAKE A STEP.',
  'Check the phone number and amount before you confirm any airtime or data purchase.',
  'Use the reference number from your transaction history when you contact us about a payment.',
  'Sign out when you use a shared or public phone or computer.',
]

const LD = [faqLd(FAQS)]

export default function SupportPage() {
  useSeo({
    title: 'Support & Help Centre | TAKE A STEP',
    description:
      'Get help with your TAKE A STEP account, wallet, savings plans and data purchases. Read quick answers or contact our team.',
    path: '/support',
    breadcrumb: [
      { name: 'Home', path: '/' },
      { name: 'Support', path: '/support' },
    ],
    extraLd: LD,
  })

  return (
    <main id="main" className="page">
      <PageHero
        crumb="Support"
        title="Support and help centre"
        lead="Find quick answers about your account, wallet, savings plans and purchases. If you cannot find what you need, our team is one message away."
      />

      <div className="page-body">
        <div className="page-in">
          <section className="about-block" aria-labelledby="topics-h">
            <Reveal><h2 id="topics-h" className="block-title">What do you need help with?</h2></Reveal>
            <div className="info-grid">
              {TOPICS.map((t, i) => (
                <Reveal key={t.topic} delay={(i % 3) * 100} className="info-card">
                  <i>
                    <Icon name={t.icon} size={22} />
                  </i>
                  <h3>{t.title}</h3>
                  <p>{t.text}</p>
                  <Link className="info-link" to={`${CONTACT_URL}?topic=${t.topic}`}>
                    Ask about this
                  </Link>
                </Reveal>
              ))}
            </div>
          </section>

          <section className="about-block" aria-labelledby="faq-h">
            <Reveal><h2 id="faq-h" className="block-title">Quick answers</h2></Reveal>
            <div className="faq-list">
              {FAQS.map((f, i) => (
                <Reveal key={f.q} delay={i * 50}>
                  <details className="faq-item">
                    <summary>
                      <span>{f.q}</span>
                      <i aria-hidden="true">
                        <Icon name="chev" size={18} />
                      </i>
                    </summary>
                    <p>{f.a}</p>
                  </details>
                </Reveal>
              ))}
            </div>
          </section>

          <section className="about-block" aria-labelledby="tips-h">
            <Reveal><h2 id="tips-h" className="block-title">Stay safe</h2></Reveal>
            <ul className="tips">
              {TIPS.map((t, i) => (
                <Reveal as="li" key={t} variant="left" delay={i * 90}>
                  <Icon name="check" size={18} />
                  <span>{t}</span>
                </Reveal>
              ))}
            </ul>
          </section>

          <Reveal className="cta-band">
            <div>
              <h2>Still need help?</h2>
              <p>Tell us what is happening and we will point you in the right direction.</p>
            </div>
            <Link className="btn btn-gold" to={CONTACT_URL}>
              Contact us
            </Link>
          </Reveal>
        </div>
      </div>
    </main>
  )
}
