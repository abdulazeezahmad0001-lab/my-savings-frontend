import { SITE, isReal } from '../config'
import Icon, { type IconName } from './Icon'

type Row = { icon: IconName; label: string; value: string; href?: string }

/** Address, email, phone and hours. Edit the values in src/config.ts. */
export default function ContactDetails() {
  const rows: Row[] = [
    { icon: 'pin', label: 'Address', value: SITE.address },
    { icon: 'mail', label: 'Email', value: SITE.email, href: isReal(SITE.email) ? `mailto:${SITE.email}` : undefined },
    { icon: 'phone', label: 'Phone', value: SITE.phone, href: isReal(SITE.phone) ? `tel:${SITE.phone.replace(/\s+/g, '')}` : undefined },
    { icon: 'clock', label: 'Support hours', value: SITE.hours },
  ]

  return (
    <address className="addr-card">
      <h2>Find and reach us</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.label}>
            <i>
              <Icon name={r.icon} size={18} />
            </i>
            <span>
              <small>{r.label}</small>
              {r.href ? <a href={r.href}>{r.value}</a> : <b>{r.value}</b>}
            </span>
          </li>
        ))}
      </ul>
    </address>
  )
}
