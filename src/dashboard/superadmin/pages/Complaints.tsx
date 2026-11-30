import { useCallback, useEffect, useRef, useState } from 'react'
import { listTickets, updateTicket } from '../api'
import type { PageProps } from '../StaffConsole'
import type { Ticket, TicketPage, TicketStatus } from '../types'
import { Avatar, Empty, Icon, Pager, Skeleton, Tabs, cash, cx, dTime, useAction, usePoll, useToast } from '../ui'

type Tab = TicketStatus | 'all'
const LABEL: Record<TicketStatus, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' }

function TicketCard({ t, fresh, onSaved }: { t: Ticket; fresh: boolean; onSaved: () => void }) {
  const { busy, run } = useAction()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<TicketStatus>(t.status)
  const [reply, setReply] = useState(t.admin_reply)
  useEffect(() => { setStatus(t.status); setReply(t.admin_reply) }, [t.status, t.admin_reply])
  const save = async () => { if (await run('save', () => updateTicket(t.id, status, reply.trim()), 'Ticket updated.')) { setOpen(false); onSaved() } }
  return (
    <article className={cx('sc-ticket', t.status, fresh && 'fresh')}>
      <header>
        <Avatar name={t.customer} src={t.avatar} size={42} />
        <div className="who"><h4>{t.issue_type}</h4><p><b>{t.customer}</b> · {t.code} · {t.plan_label || '—'}{t.amount != null && <> · {cash(t.amount)}</>}</p><small>{dTime(t.created_at)}</small></div>
        <span className={cx('sc-badge', t.status === 'open' ? 'warn' : t.status === 'in_progress' ? 'info' : 'ok')}>{LABEL[t.status]}</span>
      </header>
      {t.message && <blockquote><Icon name="chat" size={14} />{t.message}</blockquote>}
      {t.admin_reply && <div className="reply"><small>Staff reply</small>{t.admin_reply}</div>}
      <button type="button" className="sc-link respond" onClick={() => setOpen(o => !o)} aria-expanded={open}>{open ? 'Close' : t.status === 'resolved' ? 'Edit reply' : 'Respond'}<Icon name="chev" size={14} /></button>
      {open && (
        <div className="form">
          <div className="sc-seg" role="group" aria-label="Status">{(['open', 'in_progress', 'resolved'] as TicketStatus[]).map(s => <button key={s} type="button" className={cx(status === s && 'on', s)} onClick={() => setStatus(s)}>{LABEL[s]}</button>)}</div>
          <textarea rows={3} value={reply} onChange={e => setReply(e.target.value)} placeholder="Reply to the member (saved on the ticket)…" maxLength={1000} />
          <div className="row"><small>{reply.length}/1000</small><button type="button" className="sc-btn primary" disabled={busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving…' : 'Update ticket'}</button></div>
        </div>
      )}
    </article>
  )
}

export default function ComplaintsPage({ refreshLive }: PageProps) {
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('open')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<TicketPage | null>(null)
  const [fresh, setFresh] = useState<Set<number>>(new Set())
  const known = useRef<Set<number>>(new Set())
  const seq = useRef(0)

  const load = useCallback(async (quiet = false) => {
    const my = ++seq.current
    try {
      const r = await listTickets(tab, page)
      if (my !== seq.current) return
      if (quiet && known.current.size) { const n = r.rows.filter(x => !known.current.has(x.id)).map(x => x.id); if (n.length) setFresh(f => new Set([...f, ...n])) }
      r.rows.forEach(x => known.current.add(x.id)); setData(r)
    } catch (e) { if (!quiet) toast((e as Error).message, 'err') }
  }, [tab, page, toast])
  useEffect(() => { known.current = new Set(); setFresh(new Set()); void load() }, [tab, page]) // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(() => { if (page === 1) void load(true) }, 15000, [tab, page])

  return (
    <div className="sc-stack">
      <section className="sc-card pad tabsbar">
        <Tabs<Tab> value={tab} onChange={t => { setTab(t); setPage(1) }} items={[{ key: 'open', label: 'Open', count: data?.counts.open }, { key: 'in_progress', label: 'In progress', count: data?.counts.in_progress }, { key: 'resolved', label: 'Resolved', count: data?.counts.resolved }, { key: 'all', label: 'All', count: data?.counts.all }]} />
        <span className="sc-livedot"><i />Live · refreshes every 15s</span>
      </section>
      {!data ? <div className="sc-card pad"><Skeleton rows={6} /></div> : data.rows.length === 0 ? <div className="sc-card"><Empty icon="ticket" title="No complaints in this filter" hint="Great — nothing needs attention here." /></div> : (
        <div className="sc-tickets">{data.rows.map(t => <TicketCard key={t.id} t={t} fresh={fresh.has(t.id)} onSaved={() => { void load(); refreshLive() }} />)}</div>
      )}
      {data && <div className="sc-card"><Pager page={page} pages={data.pages} total={data.total} unit="tickets" onPage={setPage} /></div>}
    </div>
  )
}
