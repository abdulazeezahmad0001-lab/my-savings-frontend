import { useEffect, useMemo, useState } from 'react'
import { getOverview, listTickets, listTransactions } from '../api'
import type { PageProps } from '../StaffConsole'
import type { Overview, Ticket, Txn } from '../types'
import { ROLE_LABEL } from '../types'
import { AreaChart, Avatar, Donut, Icon, PairBars, Skeleton, Spark, cashShort, cash, cx, dShort, dTime, num, useCountUp } from '../ui'

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

function Kpi({ label, value, sub, icon, tone, spark, money = false }: { label: string; value: number; sub: string; icon: string; tone: string; spark?: number[]; money?: boolean }) {
  const v = useCountUp(value)
  return (
    <article className={cx('sc-kpi', tone)}>
      <span className="ic"><Icon name={icon} size={18} /></span>
      <small>{label}</small>
      <strong>{money ? cashShort(v) : num(Math.round(v))}</strong>
      <em>{sub}</em>
      {spark && <Spark values={spark} color="currentColor" />}
    </article>
  )
}

export default function OverviewPage({ me, go, live, openDesk }: PageProps) {
  const [data, setData] = useState<Overview | null>(null)
  const [txns, setTxns] = useState<Txn[]>([])
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    let off = false
    Promise.all([getOverview(), listTransactions({ q: '', type: '', from: '', to: '', table: '', page: 1 }), listTickets('open', 1)])
      .then(([o, t, c]) => { if (!off) { setData(o); setTxns(t.rows.slice(0, 6)); setTickets(c.rows.slice(0, 4)) } })
      .catch(e => { if (!off) setErr((e as Error).message) })
    return () => { off = true }
  }, [])

  const peak = useMemo(() => (data ? data.activity.reduce((a, b) => (b.count > a.count ? b : a), data.activity[0]) : null), [data])
  const today = new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })
  const first = me.name.split(' ')[0]

  if (err) return <div className="sc-card pad sc-err-card"><b>Couldn’t load the overview</b><p>{err}</p></div>
  if (!data) return <div className="sc-grid"><div className="sc-card pad span-12"><Skeleton rows={5} /></div></div>
  const s = data.stats
  const sig = data.signups.map(x => x.count)
  const attention = [
    { k: 'wd', n: live.pendingWd, label: 'withdrawals to review', icon: 'wallet', go: () => go('withdrawals') },
    { k: 'chat', n: live.waiting, label: 'chats waiting', icon: 'chat', go: openDesk },
    { k: 'tk', n: live.open, label: 'open complaints', icon: 'ticket', go: () => go('complaints') },
  ]

  return (
    <div className="sc-grid">
      {/* hero */}
      <section className="sc-hero span-12">
        <div className="orb a" /><div className="orb b" />
        <div className="txt">
          <span className="chip"><Icon name="shield" size={13} />{ROLE_LABEL[me.role]} · {today}</span>
          <h2>{greet()}, {first}.</h2>
          <p>{attention.some(a => a.n > 0) ? 'Here is what needs you right now.' : 'You’re all caught up — nothing is waiting on you.'}</p>
        </div>
        <div className="todo">
          {attention.map(a => (
            <button key={a.k} type="button" className={cx(a.n > 0 && 'hot')} onClick={a.go}>
              <span className="ic"><Icon name={a.icon} size={17} /></span><b>{a.n}</b><small>{a.label}</small><Icon name="right" size={14} />
            </button>
          ))}
        </div>
      </section>

      {/* KPIs */}
      <div className="sc-kpis span-12">
        <Kpi label="Members" value={s.total} sub={`+${s.new30} in 30 days`} icon="users" tone="g" spark={sig} />
        <Kpi label="Active" value={s.active} sub={`${s.inactive} suspended`} icon="check" tone="b" />
        <Kpi label="Verified" value={s.verified} sub={`${Math.round((s.verified / Math.max(1, s.total)) * 100)}% of members`} icon="shield" tone="v" />
        <Kpi label="In wallets" value={s.wallet} sub="main wallet balances" icon="wallet" tone="y" money />
      </div>

      {/* charts */}
      <section className="sc-card pad span-7">
        <header className="sc-card-h"><div><h3>New members</h3><p>Registrations over the last 6 months</p></div><span className="pill">{sig.reduce((a, b) => a + b, 0)} total</span></header>
        <AreaChart id="signups" data={data.signups.map(x => ({ label: x.label, value: x.count }))} fmt={n => `${n} new`} />
      </section>
      <section className="sc-card pad span-5">
        <header className="sc-card-h"><div><h3>Where the savings sit</h3><p>Balance by plan</p></div></header>
        {data.plans.length ? <Donut data={data.plans} centre={cashShort(data.plans.reduce((a, b) => a + b.value, 0))} sub="saved in plans" fmt={cashShort} /> : <p className="sc-muted">No plan balances yet.</p>}
      </section>
      <section className="sc-card pad span-7">
        <header className="sc-card-h"><div><h3>Money in vs out</h3><p>Monthly flow across every plan</p></div></header>
        <PairBars data={data.cashflow.map(c => ({ label: c.label, a: c.in, b: c.out }))} a={{ name: 'Money in', color: '#0b8f55' }} b={{ name: 'Money out', color: '#e0665b' }} fmt={cashShort} />
      </section>
      <section className="sc-card pad span-5">
        <header className="sc-card-h"><div><h3>Transaction pulse</h3><p>Entries per month</p></div>{peak && <span className="pill gold">Peak · {peak.label}</span>}</header>
        <AreaChart id="pulse" color="#2d7ff0" fill={false} height={170} data={data.activity.map(x => ({ label: x.label, value: x.count }))} fmt={n => `${num(n)} txns`} />
      </section>

      {/* lists */}
      <section className="sc-card span-6">
        <header className="sc-card-h pad"><div><h3>Newest members</h3><p>Latest sign-ups</p></div><button type="button" className="sc-link" onClick={() => go('members')}>All members <Icon name="right" size={14} /></button></header>
        <ul className="sc-list">
          {data.recentUsers.map(u => (
            <li key={u.id}><Avatar name={u.full_name} src={u.avatar} size={38} /><div><b>{u.full_name}</b><small>{u.email || u.phone}</small></div><span className={cx('sc-badge', u.is_active ? 'ok' : 'bad')}>{u.is_active ? 'Active' : 'Suspended'}</span><small className="when">{dShort(u.created_at)}</small></li>
          ))}
        </ul>
      </section>
      <section className="sc-card span-6">
        <header className="sc-card-h pad"><div><h3>Open complaints</h3><p>Newest first</p></div><button type="button" className="sc-link" onClick={() => go('complaints')}>Inbox <Icon name="right" size={14} /></button></header>
        {tickets.length === 0 ? <p className="sc-muted pad">Nothing open. 🎉</p> : (
          <ul className="sc-list">
            {tickets.map(t => (
              <li key={t.id}><span className="ticket-ic"><Icon name="ticket" size={16} /></span><div><b>{t.issue_type}</b><small>{t.customer} · {t.plan_label}</small></div><span className={cx('sc-badge', t.status === 'open' ? 'warn' : 'info')}>{t.status.replace('_', ' ')}</span><small className="when">{dTime(t.created_at)}</small></li>
            ))}
          </ul>
        )}
      </section>
      <section className="sc-card span-7">
        <header className="sc-card-h pad"><div><h3>Latest transactions</h3><p>Across all plans</p></div><button type="button" className="sc-link" onClick={() => go('transactions')}>See all <Icon name="right" size={14} /></button></header>
        <ul className="sc-list">
          {txns.map(t => (
            <li key={t.id}>
              <span className={cx('flow', t.kind)}><Icon name={t.kind === 'out' ? 'up' : 'down'} size={16} /></span>
              <div><b>{t.customer || 'Member'}</b><small>{t.label} · {t.type}</small></div>
              <strong className={cx('amt', t.kind)}>{t.kind === 'out' ? '−' : t.kind === 'in' ? '+' : ''}{cash(t.amount)}</strong>
              <small className="when">{dTime(t.date)}</small>
            </li>
          ))}
        </ul>
      </section>
      <section className="sc-card span-5">
        <header className="sc-card-h pad"><div><h3>Support team</h3><p>Agents &amp; directors</p></div></header>
        <ul className="sc-list">
          {data.staff.length === 0 && <li><small className="sc-muted">No agents yet.</small></li>}
          {data.staff.map(m => (
            <li key={m.id}><Avatar name={m.full_name} src={m.avatar} size={38} ring={m.is_active ? 'on' : null} /><div><b>{m.full_name}</b><small>{m.email}</small></div><span className={cx('sc-badge', m.role === 'director' ? 'info' : 'neutral')}>{ROLE_LABEL[m.role]}</span></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
