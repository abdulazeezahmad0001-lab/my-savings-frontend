import { useEffect, useMemo, useState } from 'react'
import type { ChatRow, Me } from './types'
import { chatClaim } from './api'
import { Avatar, Empty, Icon, cx, useAction, waited } from './ui'

/* ════════════════════════════════════════════════════════════════════════
   LIVE DESK — the redesigned "Live Support Chats" bar.
   Slides in from the right. A load meter shows waiting / yours / with colleagues at a glance, every chat
   card has a presence ring and a wait timer that heats up (green → amber → red), and waiting chats can
   be claimed straight from the card. Replaces the old plain inbox sidebar.
   ════════════════════════════════════════════════════════════════════════ */

type Tab = 'waiting' | 'mine' | 'others' | 'ended'
const heat = (sec: number) => (sec < 120 ? 'cool' : sec < 300 ? 'warm' : 'hot')

export function Equalizer({ level, on = true }: { level: number; on?: boolean }) {
  // bars bounce faster / higher as the queue grows
  return (
    <span className={cx('sc-eq', on && 'on')} style={{ ['--lvl' as string]: Math.min(1, 0.35 + level * 0.18) }} aria-hidden="true">
      <i /><i /><i /><i /><i />
    </span>
  )
}

export function LiveDesk({ open, onClose, rows, me, onOpen, onRefresh, sound, onSound, loading }: {
  open: boolean; onClose: () => void; rows: ChatRow[]; me: Me; onOpen: (id?: number) => void; onRefresh: () => void
  sound: boolean; onSound: (v: boolean) => void; loading: boolean
}) {
  const [tab, setTab] = useState<Tab>('waiting')
  const [tick, setTick] = useState(Date.now())
  const { busy, run } = useAction()

  useEffect(() => {
    if (!open) return
    const id = window.setInterval(() => setTick(Date.now()), 1000)
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => { window.clearInterval(id); window.removeEventListener('keydown', k) }
  }, [open, onClose])

  const groups = useMemo(() => ({
    waiting: rows.filter(r => r.status === 'waiting'),
    mine: rows.filter(r => r.status === 'active' && r.mine),
    others: rows.filter(r => r.status === 'active' && !r.mine),
    ended: rows.filter(r => r.status === 'ended'),
  }), [rows])

  const total = Math.max(1, groups.waiting.length + groups.mine.length + groups.others.length)
  const list = groups[tab]
  const claim = async (r: ChatRow) => { if (await run(`c${r.id}`, () => chatClaim(r.id))) { onRefresh(); onOpen(r.id) } }

  return (
    <>
      <div className={cx('sc-desk-scrim', open && 'open')} onClick={onClose} />
      <aside className={cx('sc-desk', open && 'open')} aria-hidden={!open} aria-label="Live Desk">
        <header className="sc-desk-head">
          <div className="sc-desk-title">
            <Equalizer level={groups.waiting.length} on={open} />
            <div><b>Live Desk</b><small>{groups.waiting.length ? `${groups.waiting.length} waiting for a reply` : 'No one is waiting — nice'}</small></div>
          </div>
          <div className="sc-desk-tools">
            <button type="button" className={cx('sc-ico', sound && 'on')} onClick={() => onSound(!sound)} aria-label={sound ? 'Mute alerts' : 'Unmute alerts'} title={sound ? 'Sound on' : 'Sound off'}><Icon name={sound ? 'sound' : 'mute'} size={16} /></button>
            <button type="button" className="sc-ico" onClick={onRefresh} aria-label="Refresh"><Icon name="refresh" size={16} /></button>
            <button type="button" className="sc-ico" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
          </div>
          <div className="sc-meter" role="img" aria-label={`${groups.waiting.length} waiting, ${groups.mine.length} yours, ${groups.others.length} with colleagues`}>
            <i className="w" style={{ flexGrow: groups.waiting.length }} /><i className="m" style={{ flexGrow: groups.mine.length }} /><i className="o" style={{ flexGrow: groups.others.length }} />
            {groups.waiting.length + groups.mine.length + groups.others.length === 0 && <i className="z" style={{ flexGrow: 1 }} />}
          </div>
          <div className="sc-meter-key"><span><i className="w" />Waiting {groups.waiting.length}</span><span><i className="m" />Yours {groups.mine.length}</span><span><i className="o" />Team {groups.others.length}</span><em>{Math.round(((groups.mine.length + groups.others.length) / total) * 100)}% covered</em></div>
        </header>

        <nav className="sc-desk-tabs" role="tablist">
          {([['waiting', 'Waiting'], ['mine', 'Mine'], ['others', 'Team'], ['ended', 'Ended']] as [Tab, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{groups[k].length > 0 && <b>{groups[k].length}</b>}</button>
          ))}
        </nav>

        <div className="sc-desk-list">
          {loading && rows.length === 0 ? <div className="sc-desk-load"><i /><i /><i /></div>
            : list.length === 0 ? <Empty icon="chat" title={tab === 'waiting' ? 'Queue is clear' : tab === 'mine' ? 'No chats assigned to you' : tab === 'others' ? 'No colleague chats' : 'No ended chats'} hint={tab === 'waiting' ? 'New customers will appear here the moment they start a chat.' : undefined} />
              : list.map(r => {
                const sec = Math.max(0, Math.floor(tick / 1000 - r.last_ts))
                const h = r.status === 'waiting' ? heat(sec) : 'cool'
                return (
                  <article key={r.id} className={cx('sc-chatcard', r.status, r.unread > 0 && 'unread')}>
                    <Avatar name={r.customer} src={r.customer_avatar} size={46} ring={r.status === 'waiting' ? 'live' : r.mine ? 'on' : null} />
                    <div className="mid">
                      <div className="top"><b>{r.customer}</b><span className={cx('sc-wait', h)}>{r.status === 'ended' ? 'ended' : waited(r.last_ts, tick)}</span></div>
                      <span className="sub">{r.subject}</span>
                      <p>{r.preview || 'New chat…'}</p>
                      <div className="foot">
                        {r.status === 'active' && <small className="who">{r.mine ? 'You' : (r.agent_name || 'Colleague').split(' ')[0]} is replying</small>}
                        {r.status === 'waiting' && <small className="who">Waiting {waited(r.created_ts, tick)}</small>}
                        {r.status === 'ended' && <small className="who">{r.ticket_code}</small>}
                        <span className="act">
                          {r.status === 'waiting' && <button type="button" className="go" disabled={busy === `c${r.id}`} onClick={() => claim(r)}><Icon name="bolt" size={13} />{busy === `c${r.id}` ? 'Claiming…' : 'Claim'}</button>}
                          {r.status !== 'waiting' && <button type="button" className="ghost" onClick={() => onOpen(r.id)}>{r.mine ? 'Open' : me.role === 'agent' ? 'View' : 'Review'}</button>}
                        </span>
                      </div>
                    </div>
                    {r.unread > 0 && <span className="sc-bubble" aria-label={`${r.unread} unread`}>{r.unread}</span>}
                  </article>
                )
              })}
        </div>

        <footer className="sc-desk-foot">
          <button type="button" className="sc-btn primary full" onClick={() => onOpen()}><Icon name="chat" size={16} />Open the full chat console</button>
        </footer>
      </aside>
    </>
  )
}
