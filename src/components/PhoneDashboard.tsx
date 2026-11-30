import { useEffect, useState } from 'react'
import Icon, { type IconName } from './Icon'
import PhoneShell from './PhoneShell'

const quick: { label: string; icon: IconName; hot?: boolean }[] = [
  { label: 'Small Small', icon: 'auto', hot: true },
  { label: 'Fixed Plan', icon: 'fixed' },
  { label: 'Special Plan', icon: 'star' },
  { label: 'Business / Start-up', icon: 'biz' },
  { label: 'Emergency Fund', icon: 'shield' },
  { label: 'Education', icon: 'edu' },
]

const txns = [
  { title: 'Wallet top-up', date: '2 Nov 2026', amount: '₦20,000.00', out: false },
  { title: 'Fixed Plan deposit', date: '1 Nov 2026', amount: '-₦5,000.00', out: true },
  { title: 'Small Small auto-save', date: '31 Oct 2026', amount: '-₦1,000.00', out: true },
]

/** The member dashboard, redrawn as a phone screen. */
export default function PhoneDashboard() {
  const [i, setI] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => setI((n) => (n + 1) % txns.length), 3200)
    return () => window.clearInterval(id)
  }, [])

  const tx = txns[i]

  return (
    <PhoneShell>
      <div className="ui">
        <div className="ui-top">
          <div className="ui-user">
            <span className="ui-avatar">A</span>
            <span>
              <b>Amaka</b>
              <small>Good morning</small>
            </span>
          </div>
          <span className="ui-ibtn">
            <Icon name="bell" size={14} />
            <em className="ui-badge" />
          </span>
        </div>

        <div className="ui-wallet">
          <div className="ui-wallet-label">
            <Icon name="wallet" size={13} /> Main wallet
          </div>
          <div>
            <div className="ui-wallet-sub">
              Available wallet balance <Icon name="eye" size={11} />
            </div>
            <div className="ui-wallet-amt">₦48,250.00</div>
          </div>
          <span className="ui-add">
            <Icon name="plus" size={12} /> Add money
          </span>
        </div>

        <div className="ui-side">
          {(
            [
              ['Withdraw', 'withdraw'],
              ['Send Money', 'send'],
              ['Loan', 'loan'],
            ] as [string, IconName][]
          ).map(([label, icon]) => (
            <span key={label} className="ui-side-btn">
              <i>
                <Icon name={icon} size={13} />
              </i>
              {label}
            </span>
          ))}
        </div>

        <div className="ui-tx" key={i}>
          <span className={`ui-tx-ico${tx.out ? ' out' : ''}`}>
            <Icon name={tx.out ? 'withdraw' : 'plus'} size={13} />
          </span>
          <span className="ui-tx-info">
            <b>{tx.title}</b>
            <small>{tx.date}</small>
          </span>
          <span className={`ui-tx-amt${tx.out ? ' out' : ''}`}>{tx.amount}</span>
        </div>

        <div className="ui-h">Quick actions</div>
        <div className="ui-quick">
          {quick.map((q) => (
            <span key={q.label} className="ui-q">
              {q.hot && <em className="ui-hot" />}
              <i>
                <Icon name={q.icon} size={15} />
              </i>
              {q.label}
            </span>
          ))}
        </div>

        <div className="ui-nav">
          <span className="on">
            <Icon name="home" size={15} />
            Home
          </span>
          <span>
            <Icon name="gift" size={15} />
            Reward
          </span>
          <span>
            <Icon name="loan" size={15} />
            Loans
          </span>
          <span>
            <Icon name="user" size={15} />
            Me
          </span>
        </div>
      </div>
    </PhoneShell>
  )
}
