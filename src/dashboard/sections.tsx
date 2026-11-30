import { useEffect, useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import { useRotator } from '../hooks/useRotator'
import { cash, shortDate } from '../lib/format'
import { HOT, MAIN_ACTIONS, META, VTU_ACTIONS, type PanelId } from './actions'
import { useDashboard } from './DashboardContext'
import { AnimatePresence, motion } from 'framer-motion'

const HIDE_KEY = 'tas.hideBalance'
const readHidden = () => {
  try { return localStorage.getItem(HIDE_KEY) === '1' } catch { return false }
}

function useCountUp(target: number) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target); return
    }
    let raf = 0
    const from = value
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 800)
      setValue(from + (target - from) * (1 - Math.pow(1 - t, 3)))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return value
}

export function WalletCard() {
  const { summary, openPanel } = useDashboard()
  const [hidden, setHidden] = useState(readHidden)
  const shown = useCountUp(summary.wallet.balance)

  const toggle = () => {
    setHidden((h) => {
      try { localStorage.setItem(HIDE_KEY, h ? '0' : '1') } catch {}
      return !h
    })
  }

  return (
    <article className="db-wallet" aria-label="Main wallet">
      <span className="db-wallet-rings" aria-hidden="true" />
      <div className="db-wallet-top">
        <span className="db-wallet-label"><Icon name="wallet" size={17} />Main wallet</span>
        <button type="button" className="db-eye" onClick={toggle}>
          <Icon name={hidden ? 'eyeoff' : 'eye'} size={17} />
        </button>
      </div>
      <div>
        <small className="db-wallet-sub">Available wallet balance</small>
        <div className="db-wallet-amt" aria-live="polite">
          {hidden ? '₦ ••••••' : cash(shown)}
        </div>
      </div>
      {/* Note: The Flutterwave account number div has been intentionally removed here */}
      <div className="db-wallet-actions">
        <button type="button" className="gold" onClick={() => openPanel('add-money')}><Icon name="plus" size={16} />Add money</button>
        <button type="button" onClick={() => openPanel('send-money')}><Icon name="send" size={16} />Send</button>
        <button type="button" onClick={() => openPanel('withdraw')}><Icon name="withdraw" size={16} />Withdraw</button>
        <button type="button" onClick={() => openPanel('loans')}><Icon name="loan" size={16} />Loan</button>
      </div>
    </article>
  )
}

export function RecentTransactions() {
  const { summary, openPanel } = useDashboard()
  const list = summary.transactions.slice(0, 3)
  const [i, go] = useRotator(Math.max(1, list.length), 3500)
  const t = list[i] ?? list[0]

  return (
    <article className="db-card db-tx">
      <header className="db-card-head">
        <h2>Recent transactions</h2>
        <button type="button" onClick={() => openPanel('transactions')}>View all</button>
      </header>
      {!t ? (
        <div className="db-empty">
          <span><Icon name="list" size={20} /></span>
          <p>No transactions yet.</p>
          <button type="button" onClick={() => openPanel('add-money')}>Add money to get started</button>
        </div>
      ) : (
        <>
          <div className="db-tx-stage" aria-live="off">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={t.id}
                className="db-tx-slide"
                initial={{ opacity: 0, x: -40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
              >
                <span className={`db-tx-ico${t.type === 'out' ? ' out' : ''}`}>
                  <Icon name={t.type === 'out' ? 'withdraw' : 'coin'} size={16} />
                </span>
                <span className="db-tx-info">
                  <b>{t.label}</b>
                  <small>
                    {shortDate(t.date)}
                    {t.status !== 'completed' && <em className={t.status}> · {t.status}</em>}
                  </small>
                </span>
                <span className={`db-tx-amt${t.type === 'out' ? ' out' : ''}`}>
                  {t.type === 'out' ? '-' : '+'}{cash(t.amount)}
                </span>
              </motion.div>
            </AnimatePresence>
          </div>
          {list.length > 1 && (
            <div className="db-tx-dots" role="group" aria-label="Choose a transaction">
              {list.map((x, n) => (
                <button key={x.id} type="button" className={n === i ? 'on' : ''} aria-label={`Transaction ${n + 1}`} onClick={() => go(n)} />
              ))}
            </div>
          )}
        </>
      )}
    </article>
  )
}

/** Send / Withdraw / Loan: shown on phones only, right after the transactions card. */
export function TxActions() {
  const { openPanel } = useDashboard()
  const items: { id: PanelId; label: string; icon: IconName }[] = [
    { id: 'send-money', label: 'Send', icon: 'send' },
    { id: 'withdraw', label: 'Withdraw', icon: 'withdraw' },
    { id: 'loans', label: 'Loan', icon: 'loan' },
  ]
  return (
    <div className="db-tx-actions">
      {items.map((x, n) => (
        <motion.button
          key={x.id}
          type="button"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 380, damping: 22, delay: n * 0.05 }}
          whileTap={{ scale: 0.93 }}
          onClick={() => openPanel(x.id)}
        >
          <Icon name={x.icon} size={18} />
          {x.label}
        </motion.button>
      ))}
    </div>
  )
}

const SERVICE_ACTIONS: PanelId[] = [...VTU_ACTIONS, ...MAIN_ACTIONS]

/** VTU + savings plans joined into one section with a single "See all". */
export function Services() {
  const { openPanel } = useDashboard()
  return (
    <section aria-labelledby="svc-h">
      <div className="db-sec-head">
        <div>
          <h2 id="svc-h">Services</h2>
          <p>Airtime, data, cable and savings plans.</p>
        </div>
      </div>
      <div className="db-quick db-svc-grid">
        {SERVICE_ACTIONS.map((id, n) => (
          <motion.button
            key={id}
            type="button"
            className={`db-action db-svc${id === HOT ? ' hot' : ''}`}
            initial={{ opacity: 0, scale: 0.7, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 22, delay: n * 0.04 }}
            whileHover={{ y: -3, scale: 1.04 }}
            whileTap={{ scale: 0.93 }}
            onClick={() => openPanel(id)}
          >
            <i><Icon name={META[id].icon} size={20} /></i>
            <span>{META[id].label}</span>
          </motion.button>
        ))}
      </div>
      <motion.button
        type="button"
        className="db-see-more"
        style={{ marginTop: '12px' }}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 22, delay: SERVICE_ACTIONS.length * 0.04 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => openPanel('more')}
      >
        See all <Icon name="chev" size={16} />
      </motion.button>
    </section>
  )
}

const PLAN_CARDS: { key: 'fixed' | 'special' | 'child'; id: PanelId; note: string; tone: string }[] = [
  { key: 'fixed', id: 'fixed-plan', note: 'Build a steady habit', tone: 'gold' },
  { key: 'special', id: 'special-plan', note: 'Save for what matters', tone: 'teal' },
  { key: 'child', id: 'child-plan', note: 'Plan ahead for their future', tone: 'lime' },
]

export function PlanCards() {
  const { summary, openPanel } = useDashboard()
  const { plans } = summary
  const total = plans.fixed + plans.special + plans.child

  return (
    <section className="db-card db-plans" aria-labelledby="pl-h">
      <header className="db-card-head">
        <div>
          <h2 id="pl-h">Your plans</h2>
          <p>Total saved: <b>{cash(total)}</b></p>
        </div>
        <button type="button" onClick={() => openPanel('plans')}>Overview</button>
      </header>
      {total > 0 && (
        <div className="db-share" role="img" aria-label="Share of savings by plan">
          {PLAN_CARDS.map((p) => (
            <i key={p.key} className={`tone-${p.tone}`} style={{ width: `${(plans[p.key] / total) * 100}%` }} />
          ))}
        </div>
      )}
      <div className="db-plan-grid">
        {PLAN_CARDS.map((p) => (
          <button key={p.key} type="button" className={`db-plan tone-${p.tone}`} onClick={() => openPanel(p.id)}>
            <span className="db-plan-ico"><Icon name={META[p.id].icon} size={18} /></span>
            <small>{META[p.id].label}</small>
            <strong>{cash(plans[p.key])}</strong>
            <em>{total > 0 ? `${Math.round((plans[p.key] / total) * 100)}% of savings` : p.note}</em>
          </button>
        ))}
      </div>
    </section>
  )
}

// Keeping the Promo section as is from your original code...
const SLIDES: { icon: IconName; tag: string; title: string; text: string; image: string }[] = [
  { icon: 'edu', tag: 'For students', title: 'Save from your allowance', text: 'Set aside small amounts through the term and have money ready for school fees, books and projects.', image: '/images/slide-student.jpg' },
  { icon: 'biz', tag: 'For low-income earners', title: 'Every naira counts', text: 'Start with what you can afford. Auto and Fixed plans help you build a saving habit that lasts.', image: '/images/slide-earner.jpg' },
  { icon: 'kids', tag: 'For parents', title: 'Plan for your child', text: 'Use My Child Plan and Education to prepare for school fees and your child\u2019s future, one step at a time.', image: '/images/slide-parent.jpg' },
  { icon: 'shield', tag: 'For everyone', title: 'Save today, use it later', text: 'Emergency and Rent funds keep you covered when it matters. Your money stays safe and easy to track.', image: '/images/slide-everyone.jpg' },
]

export function Promo() {
  const [i, go] = useRotator(SLIDES.length, 6500)
  return (
    <article className="db-promo" aria-label="About TAKE A STEP">
      <div className="db-promo-stack">
        {SLIDES.map((s, n) => (
          <div key={s.tag} className={`db-slide${n === i ? ' on' : ''}`} aria-hidden={n !== i}>
            <div className="db-slide-art">
              <img src={s.image} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />
              <span><Icon name={s.icon} size={34} /></span>
            </div>
            <div className="db-slide-text">
              <em>{s.tag}</em>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="db-dots" role="group" aria-label="Choose a message">
        {SLIDES.map((s, n) => (
          <button key={s.tag} type="button" className={n === i ? 'on' : ''} onClick={() => go(n)} />
        ))}
      </div>
    </article>
  )
}