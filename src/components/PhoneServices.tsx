import Icon, { type IconName } from './Icon'
import PhoneShell from './PhoneShell'

const services: { label: string; icon: IconName; tone: string; on?: boolean }[] = [
  { label: 'Airtime', icon: 'phone', tone: 'gold' },
  { label: 'Data', icon: 'wifi', tone: 'sky', on: true },
  { label: 'Electricity', icon: 'bolt', tone: 'coral' },
  { label: 'Cable TV', icon: 'tv', tone: 'violet' },
  { label: 'Exam pins', icon: 'book', tone: 'mint' },
  { label: 'More', icon: 'grid', tone: 'grey' },
]

const networks = [
  { name: 'MTN', color: '#f4c542', on: true },
  { name: 'Airtel', color: '#e5484d' },
  { name: 'Glo', color: '#3dbb6a' },
  { name: '9mobile', color: '#9bd14b' },
]

const amounts = ['₦200', '₦500', '₦1,000', '₦2,000']

/** The bills and VTU screen: airtime, data and other services. */
export default function PhoneServices() {
  return (
    <PhoneShell>
      <div className="ui">
        <div className="ui-top">
          <div className="ub-title">Pay bills</div>
          <span className="ub-chip">
            <Icon name="wallet" size={12} /> ₦48,250
          </span>
        </div>

        <div className="ub-grid">
          {services.map((s) => (
            <span key={s.label} className={`ub-tile${s.on ? ' on' : ''}`}>
              <i className={`tone-${s.tone}`}>
                <Icon name={s.icon} size={16} />
              </i>
              {s.label}
            </span>
          ))}
        </div>

        <div className="ub-card">
          <div className="ub-card-h">Buy data</div>
          <div className="ub-nets">
            {networks.map((n) => (
              <span key={n.name} className={n.on ? 'on' : ''}>
                <i style={{ background: n.color }} />
                {n.name}
              </span>
            ))}
          </div>
          <div className="ub-amts">
            {amounts.map((a, idx) => (
              <span key={a} className={idx === 1 ? 'on' : ''}>
                {a}
              </span>
            ))}
          </div>
          <div className="ub-input">
            <Icon name="phone" size={13} /> 080 1234 5678
          </div>
          <span className="ub-pay">Pay ₦500</span>
        </div>

        <div className="ub-recent">
          <i className="tone-gold">
            <Icon name="phone" size={13} />
          </i>
          <span>
            <b>Airtime</b>
            <small>Done · Today</small>
          </span>
          <em>-₦500</em>
        </div>

        <div className="ui-nav">
          <span>
            <Icon name="home" size={15} />
            Home
          </span>
          <span className="on">
            <Icon name="phone" size={15} />
            Bills
          </span>
          <span>
            <Icon name="gift" size={15} />
            Reward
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
