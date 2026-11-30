import { useState, type FormEvent } from 'react'
import ContactDetails from '../components/ContactDetails'
import Icon from '../components/Icon'
import PageHero from '../components/PageHero'
import Reveal from '../components/Reveal'
import { CONTACT_ENDPOINT, SITE, isReal } from '../config'
import { useRouter } from '../router'
import { useSeo } from '../seo'

const TOPICS = [
  ['account', 'Account and sign-in'],
  ['wallet', 'Wallet and payments'],
  ['plans', 'Savings plans'],
  ['data', 'Data and airtime'],
  ['report', 'Report a problem'],
  ['other', 'Something else'],
] as const

const PROCESS = [
  ['You send your message', 'Tell us what happened and the best way to reach you.'],
  ['We review it', 'Your message goes to the right team, such as accounts, payments or data.'],
  ['We reply', 'You get an answer by email or phone. For a money problem, include the transaction reference.'],
]

type Status = 'idle' | 'sending' | 'sent' | 'mail' | 'error' | 'unset'

export default function ContactPage() {
  const { loc } = useRouter()
  const wanted = new URLSearchParams(loc.search).get('topic')
  const initialTopic = TOPICS.some(([k]) => k === wanted) ? wanted! : 'account'
  const [status, setStatus] = useState<Status>('idle')

  useSeo({
    title: 'Contact TAKE A STEP | Get Help With Your Account',
    description:
      'Contact the TAKE A STEP team about your account, wallet, savings plans or data purchases. Send a message and we will reply by email or phone.',
    path: '/contact',
    type: 'ContactPage',
    breadcrumb: [
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ],
  })

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>
    if (data.website) return // spam trap: real people never fill this hidden field

    if (CONTACT_ENDPOINT) {
      setStatus('sending')
      try {
        const res = await fetch(CONTACT_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
        if (!res.ok) throw new Error('Request failed')
        setStatus('sent')
        form.reset()
      } catch {
        setStatus('error')
      }
      return
    }

    if (isReal(SITE.email)) {
      const label = TOPICS.find(([k]) => k === data.topic)?.[1] ?? 'Message'
      const body = `Name: ${data.name}\nEmail: ${data.email}\nPhone: ${data.phone || '-'}\n\n${data.message}`
      window.location.href = `mailto:${SITE.email}?subject=${encodeURIComponent(`[${label}] from ${data.name}`)}&body=${encodeURIComponent(body)}`
      setStatus('mail')
      return
    }
    setStatus('unset')
  }

  return (
    <main id="main" className="page">
      <PageHero
        crumb="Contact"
        title="Contact us"
        lead="Tell us what you need and we will get back to you. Choose a topic so your message reaches the right team."
      />

      <div className="page-body">
        <div className="page-in contact-grid">
          <Reveal variant="left" className="form-card">
            <h2>Send us a message</h2>

            {status === 'sent' ? (
              <div className="form-done" role="status">
                <i>
                  <Icon name="check" size={26} />
                </i>
                <h3>Message received</h3>
                <p>Thank you. Our team will review it and reply by email or phone.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setStatus('idle')}>
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={onSubmit} noValidate={false}>
                <div className="field-row">
                  <label className="field">
                    <span>Full name</span>
                    <input name="name" type="text" autoComplete="name" required maxLength={80} />
                  </label>
                  <label className="field">
                    <span>Email</span>
                    <input name="email" type="email" autoComplete="email" required maxLength={120} />
                  </label>
                </div>
                <div className="field-row">
                  <label className="field">
                    <span>Phone (optional)</span>
                    <input name="phone" type="tel" autoComplete="tel" maxLength={20} />
                  </label>
                  <label className="field">
                    <span>Topic</span>
                    <select name="topic" defaultValue={initialTopic} key={initialTopic}>
                      {TOPICS.map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span>Your message</span>
                  <textarea name="message" rows={6} required minLength={10} maxLength={2000} />
                </label>
                {/* hidden spam trap */}
                <input className="hp" name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" />

                <button className="btn btn-primary" type="submit" disabled={status === 'sending'}>
                  {status === 'sending' ? 'Sending...' : 'Send message'}
                </button>

                <p className="form-note" role="status" aria-live="polite">
                  {status === 'mail' && 'Your email app should open with your message ready to send.'}
                  {status === 'error' && 'Sorry, your message could not be sent. Please try again in a moment.'}
                  {status === 'unset' && 'The contact form is not connected yet. Add CONTACT_ENDPOINT or SITE.email in src/config.ts.'}
                </p>
              </form>
            )}
          </Reveal>

          <div className="contact-side">
            <Reveal variant="right">
              <ContactDetails />
            </Reveal>

            <Reveal variant="right" delay={120} className="process-card">
              <h2>How we handle your message</h2>
              <ol>
                {PROCESS.map(([t, d], i) => (
                  <li key={t}>
                    <span>{i + 1}</span>
                    <div>
                      <strong>{t}</strong>
                      <p>{d}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </div>
      </div>
    </main>
  )
}
