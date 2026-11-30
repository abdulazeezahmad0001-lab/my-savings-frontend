import { useState, type FormEvent } from 'react'
import { ENDPOINTS, apiFetch } from '../../api'
import Icon from '../../components/Icon'
import { SITE, isReal } from '../../config'
import { cash, initials, shortDate } from '../../lib/format'
import { META, MAIN_ACTIONS, MORE_ACTIONS, PLAN_PANELS, type PanelId } from '../actions'
import { useDashboard } from '../DashboardContext'

/* ---------- Placeholder for screens you will supply later ---------- */
/** Replace a panel in registry.tsx with your real component when its details are ready. */
export function ComingSoon({ id }: { id: PanelId }) {
  const { closePanel } = useDashboard()
  const m = META[id]
  return (
    <div className="pn-soon">
      <span className="pn-soon-ico">
        <Icon name={m.icon} size={34} />
      </span>
      <h3>{m.label}</h3>
      <p>{m.blurb}</p>
      <div className="pn-soon-note">
        <Icon name="clock" size={18} />
        <span>This screen is being connected. It will open right here, so you never leave your dashboard.</span>
      </div>
      <button type="button" className="pn-btn ghost" onClick={closePanel}>
        Back to dashboard
      </button>
    </div>
  )
}

/* ---------- Add BVN later (unlocks the deposit account) ---------- */
function BvnCard() {
  const { refresh, toast } = useDashboard()
  const [bvn, setBvn] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{11}$/.test(bvn)) return setErr('BVN must be exactly 11 digits')
    setErr('')
    setBusy(true)
    try {
      await apiFetch(ENDPOINTS.addBvn, { body: { bvn } })
      await refresh()
      setBvn('')
      toast('BVN added. Your deposit account is being set up.')
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not add your BVN. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="pn-bvn" onSubmit={submit} noValidate>
      <h4>Unlock your deposit account</h4>
      <p>Add your BVN to get a personal account number for deposits. It is encrypted and never shared publicly. Dial <b>*565*0#</b> on your registered phone to get it.</p>
      <input
        className="pn-input"
        inputMode="numeric"
        autoComplete="off"
        placeholder="Enter 11-digit BVN"
        value={bvn}
        onChange={(e) => setBvn(e.target.value.replace(/\D/g, '').slice(0, 11))}
        aria-label="BVN"
        aria-invalid={err ? true : undefined}
      />
      {err && <p className="pn-err" role="alert">{err}</p>}
      <button type="submit" className="pn-btn" disabled={busy}>
        {busy ? 'Adding...' : 'Add BVN'}
      </button>
    </form>
  )
}

/* ---------- Add money ---------- */
export function AddMoneyPanel() {
  const { summary, toast } = useDashboard()
  const va = summary.wallet.virtual_account

  const copy = async () => {
    if (!va) return
    try {
      await navigator.clipboard.writeText(va.account_number)
      toast('Account number copied')
    } catch {
      toast('Could not copy. Please copy it by hand.', true)
    }
  }

  return (
    <div className="pn-stack">
      {va ? (
        <>
          <div className="pn-va">
            <small>Your deposit account</small>
            <strong>{va.account_number}</strong>
            <span>{va.bank_name}</span>
            {va.account_name && <em>{va.account_name}</em>}
            <button type="button" onClick={copy}>
              <Icon name="copy" size={16} />
              Copy account number
            </button>
          </div>
          <ol className="pn-steps">
            <li><b>1</b><span>Open your bank app or dial your bank&apos;s transfer code.</span></li>
            <li><b>2</b><span>Send any amount to the account number above.</span></li>
            <li><b>3</b><span>Your wallet is credited and you get a notification.</span></li>
          </ol>
        </>
      ) : (
        <BvnCard />
      )}
    </div>
  )
}

/* ---------- Transactions ---------- */
export function TransactionsPanel() {
  const { summary } = useDashboard()
  const [tab, setTab] = useState<'all' | 'in' | 'out'>('all')
  const list = summary.transactions.filter((t) => tab === 'all' || t.type === tab)

  return (
    <div className="pn-stack">
      <div className="pn-tabs" role="tablist" aria-label="Filter transactions">
        {(['all', 'in', 'out'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'all' ? 'All' : t === 'in' ? 'Money in' : 'Money out'}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="pn-empty">Nothing here yet.</p>
      ) : (
        <ul className="pn-list">
          {list.map((t) => (
            <li key={t.id}>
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
                {t.type === 'out' ? '-' : '+'}
                {cash(t.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------- Account hub ---------- */
export function ProfilePanel() {
  const { summary, openPanel, logout } = useDashboard()
  const { user } = summary
  const items: PanelId[] = ['add-money', 'plans', 'loans', 'notifications', 'e-statement', 'support']

  return (
    <div className="pn-stack">
      <div className="pn-me">
        <span className="pn-avatar">
          {user.avatar ? <img src={user.avatar} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
          {initials(user.full_name)}
        </span>
        <div>
          <strong>{user.full_name}</strong>
          {user.username && <small>@{user.username}</small>}
        </div>
      </div>

      <dl className="pn-facts">
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        {user.phone && <div><dt>Phone</dt><dd>{user.phone}</dd></div>}
        <div><dt>Wallet balance</dt><dd>{cash(summary.wallet.balance)}</dd></div>
      </dl>

      {!summary.wallet.virtual_account && <BvnCard />}

      <ul className="pn-menu">
        {items.map((id) => (
          <li key={id}>
            <button type="button" onClick={() => openPanel(id)}>
              <i><Icon name={META[id].icon} size={18} /></i>
              <span>{META[id].label}</span>
              {id === 'notifications' && summary.unread > 0 && <em>{summary.unread}</em>}
              <Icon name="right" size={16} />
            </button>
          </li>
        ))}
      </ul>

      <button type="button" className="pn-btn danger" onClick={logout}>
        <Icon name="logout" size={18} />
        Sign out
      </button>
    </div>
  )
}

/* ---------- My plans ---------- */
export function PlansPanel() {
  const { summary, openPanel } = useDashboard()
  const { plans } = summary
  const total = plans.fixed + plans.special + plans.child
  return (
    <div className="pn-stack">
      <div className="pn-total">
        <small>Total saved across plans</small>
        <strong>{cash(total)}</strong>
      </div>
      <ul className="pn-menu">
        {PLAN_PANELS.map((id) => (
          <li key={id}>
            <button type="button" onClick={() => openPanel(id)}>
              <i><Icon name={META[id].icon} size={18} /></i>
              <span>
                {META[id].label}
                <small>{META[id].blurb}</small>
              </span>
              <Icon name="right" size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------- See all actions ---------- */
export function AllActionsPanel() {
  const { openPanel } = useDashboard()
  return (
    <div className="pn-grid">
      {[...MAIN_ACTIONS, ...MORE_ACTIONS].map((id) => (
        <button key={id} type="button" className="db-action" onClick={() => openPanel(id)}>
          <i><Icon name={META[id].icon} size={22} /></i>
          <span>{META[id].label}</span>
        </button>
      ))}
    </div>
  )
}

/* ---------- Support ---------- */
export function SupportPanel() {
  const rows = [
    { icon: 'mail' as const, label: 'Email', value: SITE.email, href: isReal(SITE.email) ? `mailto:${SITE.email}` : '' },
    { icon: 'phone' as const, label: 'Phone', value: SITE.phone, href: isReal(SITE.phone) ? `tel:${SITE.phone.replace(/\s+/g, '')}` : '' },
    { icon: 'clock' as const, label: 'Support hours', value: SITE.hours, href: '' },
  ]
  return (
    <div className="pn-stack">
      <p className="pn-lead">We are here to help you make every step count. Reach us any time.</p>
      <ul className="pn-menu static">
        {rows.map((r) => (
          <li key={r.label}>
            <div>
              <i><Icon name={r.icon} size={18} /></i>
              <span>
                <small>{r.label}</small>
                {r.href ? <a href={r.href}>{r.value}</a> : <b>{r.value}</b>}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <a className="pn-btn" href="/contact" target="_blank" rel="noopener">
        Send us a message
        <Icon name="arrowr" size={18} />
      </a>
    </div>
  )
}
