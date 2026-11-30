import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  chatClaim, chatClear, chatCtx, chatDelete, chatEdit, chatEnd, chatMessages, chatReply, chatRequestRating, chatSend, chatSync, chatTakeover, chatTransfer, listStaff,
} from '../api'
import type { PageProps } from '../StaffConsole'
import type { ChatConv, ChatCtx, ChatMsg, ChatRow, ChatSync, StaffMember } from '../types'
import { ROLE_LABEL } from '../types'
import { Avatar, Empty, Icon, Modal, cash, clock, cx, useAction, usePoll, useToast, waited } from '../ui'

/* ════════════════════════════════════════════════════════════════════════
   LIVE CHAT
   Left: queue rail · Centre: conversation + the PULSE BAR composer · Right: customer context.
   Pulse bar = rounded capsule with a living gradient ring (it quickens and turns gold while the customer is
   typing), a lightning rail of quick replies that fill in {customer} / {agent} / {ticket}, a "/" command palette,
   a send button wrapped in a character-count ring, reply / edit banners, and an attachment chip.
   ════════════════════════════════════════════════════════════════════════ */

type Tab = 'waiting' | 'mine' | 'team' | 'ended'
const MAX = 1000
const FILE_OK = /\.(jpe?g|png|gif|webp|pdf|docx?)$/i
const CANNED: { k: string; t: string }[] = [
  { k: 'Greet', t: 'Hi {customer}, this is {agent} from TAKE A STEP. How can I help you today?' },
  { k: 'Checking', t: 'Thanks {customer}. Give me a moment while I check this for you.' },
  { k: 'Need details', t: 'Could you share the amount, the date and the plan this is about? A screenshot of the payment also helps.' },
  { k: 'Reflected', t: 'Good news — it has now reflected on your account. Please refresh and confirm.' },
  { k: 'Wallet low', t: 'The auto-save skipped because your Main wallet was below the deduction amount. Top up and it will resume on the next due date.' },
  { k: 'Withdrawal', t: 'Withdrawals are reviewed by our team and sent to your bank once approved. You will get a notification as soon as it is done.' },
  { k: 'Escalate', t: 'I have escalated this to our team lead and we will update you shortly. Your ticket is {ticket}.' },
  { k: 'Anything else', t: 'Is there anything else I can help you with today?' },
  { k: 'Close', t: 'Thank you for contacting TAKE A STEP, {customer}. Have a lovely day!' },
]
const dayLabel = (ts: number) => { const d = new Date(ts * 1000), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'short' }) }
const size = (b: number) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB')

/* ─────────────────────────── one open conversation */
function Conversation({ id, me, row, mobileBack, onChanged, go }: { id: number; me: PageProps['me']; row?: ChatRow; mobileBack: () => void; onChanged: () => void; go: PageProps['go'] }) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [conv, setConv] = useState<ChatConv | null>(null)
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [meta, setMeta] = useState<ChatSync | null>(null)
  const [ctx, setCtx] = useState<ChatCtx | null>(null)
  const [info, setInfo] = useState(() => window.innerWidth > 1180)
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null)
  const [editing, setEditing] = useState<ChatMsg | null>(null)
  const [sending, setSending] = useState(false)
  const [focus, setFocus] = useState(false)
  const [pal, setPal] = useState(0)
  const [actFor, setActFor] = useState<number | null>(null)
  const [delAsk, setDelAsk] = useState<number | null>(null)
  const [modal, setModal] = useState<null | 'transfer' | 'end' | 'clear'>(null)
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [note, setNote] = useState('')
  const [stick, setStick] = useState(true)
  const [fresh, setFresh] = useState(0)
  const last = useRef(0), lastKey = useRef(0), scroller = useRef<HTMLDivElement>(null), taRef = useRef<HTMLTextAreaElement>(null), fileRef = useRef<HTMLInputElement>(null)
  const isLead = me.role !== 'agent'

  const load = useCallback(async () => {
    try {
      const r = await chatMessages(id, last.current)
      setConv(r.conv)
      if (r.messages.length) {
        last.current = Math.max(last.current, ...r.messages.map(m => m.id))
        setMsgs(p => { const add = r.messages.filter(m => !p.some(x => x.id === m.id)); if (add.length && p.length) setFresh(f => f + add.filter(m => m.sender === 'user').length); return add.length ? [...p, ...add] : p })
      }
    } catch (e) { toast((e as Error).message, 'err') }
  }, [id, toast])
  const sync = useCallback(async () => { try { setMeta(await chatSync(id, Date.now() - lastKey.current < 3000)) } catch { /* ignore */ } }, [id])
  usePoll(() => { void load() }, 2500, [id])
  usePoll(() => { void sync() }, 2500, [id])
  useEffect(() => { chatCtx(id).then(setCtx).catch(() => undefined) }, [id])

  /* merge edits / deletes / replies / "mine" from sync */
  const view = useMemo(() => msgs.map(m => {
    const mt = meta?.meta.find(x => x.id === m.id)
    const mine = !!m.mine || !!meta?.mine.includes(m.id)
    return { ...m, mine, deleted: mt?.deleted || m.deleted, edited: mt?.edited || m.edited, text: mt?.deleted ? '' : mt?.text ?? m.text, reply: mt?.reply ?? m.reply ?? null }
  }), [msgs, meta])

  /* stay pinned to the bottom unless the agent scrolled up */
  useEffect(() => { const el = scroller.current; if (el && stick) { el.scrollTop = el.scrollHeight; setFresh(0) } }, [view.length, meta?.typing, stick])
  const onScroll = () => { const el = scroller.current; if (!el) return; const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90; setStick(near); if (near) setFresh(0) }
  const toBottom = () => { const el = scroller.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); setFresh(0) }

  const status = conv?.status ?? row?.status ?? 'active'
  const mine = conv?.mine ?? row?.mine ?? false
  const ended = status === 'ended' || !!meta?.ended
  const canWrite = !ended && status === 'active' && mine
  const customerFirst = (ctx?.customer || conv?.customer || 'there').split(' ')[0]
  const fill = (t: string) => t.replace(/\{customer\}/g, customerFirst).replace(/\{agent\}/g, me.name.split(' ')[0]).replace(/\{ticket\}/g, conv?.ticket || ctx?.ticket || '')

  /* "/" command palette */
  const slash = text.startsWith('/') ? text.slice(1).toLowerCase() : null
  const palette = slash !== null ? CANNED.filter(c => c.k.toLowerCase().includes(slash) || c.t.toLowerCase().includes(slash)).slice(0, 5) : []
  const pickCanned = (t: string) => { setText(fill(t)); setPal(0); taRef.current?.focus() }
  const addQuick = (t: string) => { setText(p => (p.trim() ? p.replace(/\s*$/, ' ') : '') + fill(t)); taRef.current?.focus() }

  useEffect(() => { const el = taRef.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight) + 'px' } }, [text])
  const startEdit = (m: ChatMsg) => { setEditing(m); setReplyTo(null); setText(m.text); setActFor(null); taRef.current?.focus() }
  const cancelCtx = () => { setReplyTo(null); setEditing(null); setText(''); setFile(null) }

  const pickFile = (f: File | undefined) => {
    if (!f) return
    if (!FILE_OK.test(f.name)) return toast('Only images, PDF and Word files are allowed.', 'err')
    if (f.size > 5 * 1024 * 1024) return toast('That file is too large. Maximum is 5 MB.', 'err')
    setFile(f)
  }

  const send = async () => {
    const body = text.trim()
    if (sending || (!body && !file)) return
    setSending(true)
    try {
      if (editing) await chatEdit(id, editing.id, body)
      else if (replyTo) await chatReply(id, replyTo.id, body)
      else await chatSend(id, body, file ?? undefined)
      setText(''); setFile(null); setReplyTo(null); setEditing(null); setStick(true)
      await Promise.all([load(), sync()]); onChanged()
    } catch (e) { toast((e as Error).message, 'err') } finally { setSending(false); taRef.current?.focus() }
  }
  const onKey = (e: { key: string; shiftKey: boolean; preventDefault: () => void }) => {
    if (palette.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setPal(p => (p + (e.key === 'ArrowDown' ? 1 : palette.length - 1)) % palette.length); return }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (palette.length) pickCanned(palette[pal % palette.length].t); else void send() }
    if (e.key === 'Escape') { if (editing || replyTo || file) cancelCtx(); else setText('') }
  }

  const act = (k: string, fn: () => Promise<unknown>, ok?: string) => run(k, async () => { await fn(); await Promise.all([load(), sync()]); onChanged() }, ok)
  const doDelete = async (m: ChatMsg) => { setDelAsk(null); await act('del', () => chatDelete(id, m.id), 'Message deleted.') }
  const openTransfer = async () => { setModal('transfer'); setNote(''); try { setStaff((await listStaff()).filter(s => s.id !== me.id)) } catch (e) { toast((e as Error).message, 'err') } }
  const copy = (t: string) => { void navigator.clipboard?.writeText(t).then(() => toast('Copied')); setActFor(null) }

  const ratio = Math.min(1, text.length / MAX), C = 2 * Math.PI * 15
  const typing = !!meta?.typing || !!conv?.user_typing
  const ready = (text.trim().length > 0 || !!file) && !sending

  let lastDay = ''
  return (
    <>
      <section className="sc-conv">
        <header className="sc-conv-h">
          <button type="button" className="sc-ico back" onClick={mobileBack} aria-label="Back to chats"><Icon name="left" size={18} /></button>
          <Avatar name={conv?.customer || row?.customer || '…'} src={conv?.customer_avatar} size={44} ring={typing ? 'live' : mine && !ended ? 'on' : null} />
          <div className="who"><b>{conv?.customer || row?.customer || 'Loading…'}</b><small>{typing ? <span className="typing-txt">typing…</span> : conv?.subject || row?.subject}</small></div>
          <span className={cx('sc-badge', ended ? 'neutral' : status === 'waiting' ? 'warn' : 'ok')}>{ended ? 'Ended' : status === 'waiting' ? 'Waiting' : mine ? 'Yours' : (conv?.agent_name || 'Team').split(' ')[0]}</span>
          <div className="tools">
            {!ended && status === 'waiting' && <button type="button" className="sc-btn primary sm" disabled={busy === 'claim'} onClick={() => act('claim', () => chatClaim(id), 'Chat claimed.')}><Icon name="bolt" size={14} />Claim</button>}
            {!ended && status === 'active' && !mine && isLead && <button type="button" className="sc-btn gold sm" disabled={busy === 'take'} onClick={() => act('take', () => chatTakeover(id), 'You took over this chat.')}><Icon name="swap" size={14} />Take over</button>}
            <button type="button" className={cx('sc-ico', info && 'on')} onClick={() => setInfo(i => !i)} aria-label="Customer details" aria-pressed={info}><Icon name="user" size={17} /></button>
          </div>
        </header>

        <div className="sc-msgs" ref={scroller} onScroll={onScroll} onClick={() => setActFor(null)}>
          {view.length === 0 && <Empty icon="chat" title="No messages yet" />}
          {view.map((m, i) => {
            const dl = dayLabel(m.ts), sep = dl !== lastDay; lastDay = dl
            const prev = view[i - 1], head = !prev || prev.sender !== m.sender || m.ts - prev.ts > 180 || sep
            if (m.sender === 'system') {
              const rate = /rated this chat (\d)/.exec(m.text)
              return (
                <div key={m.id}>
                  {sep && <div className="sc-day"><span>{dl}</span></div>}
                  <div className={cx('sc-sys', m.text === 'RATE_REQUEST' && 'rate', rate && 'stars')}>
                    {m.text === 'RATE_REQUEST' ? <><Icon name="star" size={13} />Rating requested from the customer</>
                      : rate ? <><span className="st">{'★'.repeat(+rate[1])}{'☆'.repeat(5 - +rate[1])}</span>{m.text.replace(/^Customer rated this chat \d star\(s\)\.?\s*/, '') || 'Customer rated this chat'}</> : m.text}
                  </div>
                </div>
              )
            }
            const own = m.mine
            const canEdit = own && !m.deleted && !!m.text && !m.file && Date.now() / 1000 - m.ts < 900 && !ended
            return (
              <div key={m.id}>
                {sep && <div className="sc-day"><span>{dl}</span></div>}
                <div className={cx('sc-row', own ? 'me' : 'them', head && 'head')}>
                  {!own && <span className="av">{head ? <Avatar name={conv?.customer || 'M'} size={30} /> : null}</span>}
                  <div className={cx('sc-bub', m.deleted && 'del', actFor === m.id && 'sel')} onClick={e => { e.stopPropagation(); setActFor(a => (a === m.id ? null : m.id)) }}>
                    {head && !own && <small className="nm">{conv?.customer?.split(' ')[0] || 'Customer'}</small>}
                    {m.reply && <div className="quote"><b>{m.reply.name}</b><span>{m.reply.text}</span></div>}
                    {m.deleted ? <em>Message deleted</em> : (<>
                      {m.file && (m.file.img
                        ? <a className="img" href={m.file.url} target="_blank" rel="noreferrer"><img src={m.file.url} alt={m.file.name} loading="lazy" /></a>
                        : <a className="file" href={m.file.url} target="_blank" rel="noreferrer"><span><Icon name="doc" size={18} /></span><div><b>{m.file.name}</b><small>{size(m.file.size)}</small></div><Icon name="download" size={15} /></a>)}
                      {m.text && <p>{m.text}</p>}
                    </>)}
                    <span className="meta">{m.edited && !m.deleted && <i>edited</i>}{clock(m.ts)}{own && <Icon name="check" size={12} sw={2.6} />}</span>
                    {actFor === m.id && !m.deleted && (
                      <div className="sc-acts" onClick={e => e.stopPropagation()}>
                        {canWrite && <button type="button" onClick={() => { setReplyTo(m); setEditing(null); setActFor(null); taRef.current?.focus() }}><Icon name="reply" size={14} />Reply</button>}
                        {m.text && <button type="button" onClick={() => copy(m.text)}><Icon name="doc" size={14} />Copy</button>}
                        {canEdit && <button type="button" onClick={() => startEdit(m)}><Icon name="edit" size={14} />Edit</button>}
                        {own && !ended && (delAsk === m.id ? <button type="button" className="danger" onClick={() => doDelete(m)}>Sure?</button> : <button type="button" className="danger" onClick={() => setDelAsk(m.id)}><Icon name="trash" size={14} /></button>)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
          {typing && <div className="sc-row them head"><span className="av"><Avatar name={conv?.customer || 'M'} size={30} /></span><div className="sc-bub typing"><i /><i /><i /></div></div>}
        </div>
        {fresh > 0 && !stick && <button type="button" className="sc-newmsg" onClick={toBottom}><Icon name="down" size={13} />{fresh} new message{fresh > 1 ? 's' : ''}</button>}

        {/* ───────── the Pulse bar */}
        {canWrite ? (
          <div className={cx('sc-pulse', focus && 'focus', typing && 'typing', ready && 'ready', (editing || replyTo) && 'ctx')}>
            {(replyTo || editing) && (
              <div className="banner">
                <Icon name={editing ? 'edit' : 'reply'} size={15} />
                <div><b>{editing ? 'Editing your message' : `Replying to ${replyTo?.mine ? 'yourself' : customerFirst}`}</b><span>{(editing ?? replyTo)?.text || '📎 Attachment'}</span></div>
                <button type="button" onClick={cancelCtx} aria-label="Cancel"><Icon name="x" size={14} /></button>
              </div>
            )}
            {palette.length > 0 && (
              <ul className="palette" role="listbox" aria-label="Quick replies">
                {palette.map((c, i) => <li key={c.k} role="option" aria-selected={i === pal % palette.length} className={i === pal % palette.length ? 'on' : ''} onMouseEnter={() => setPal(i)} onClick={() => pickCanned(c.t)}><b><Icon name="bolt" size={12} />{c.k}</b><span>{fill(c.t)}</span></li>)}
              </ul>
            )}
            {!editing && !text && !file && (
              <div className="rail" aria-label="Quick replies"><span className="bolt"><Icon name="bolt" size={13} /></span>{CANNED.map(c => <button key={c.k} type="button" onClick={() => addQuick(c.t)}>{c.k}</button>)}</div>
            )}
            {file && <div className="attach"><Icon name={file.type.startsWith('image/') ? 'eye' : 'doc'} size={15} /><b>{file.name}</b><small>{size(file.size)}</small><button type="button" onClick={() => setFile(null)} aria-label="Remove file"><Icon name="x" size={13} /></button></div>}
            <div className="capsule">
              <i className="ring" aria-hidden="true" />
              <button type="button" className="clip" onClick={() => fileRef.current?.click()} disabled={!!editing || !!replyTo} aria-label="Attach a file" title="Attach image, PDF or Word file"><Icon name="clip" size={19} /></button>
              <input ref={fileRef} type="file" hidden accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
              <textarea ref={taRef} rows={1} value={text} maxLength={MAX} placeholder={editing ? 'Edit your message…' : 'Message — type / for quick replies'} aria-label="Message"
                onChange={e => { setText(e.target.value); lastKey.current = Date.now(); setPal(0) }} onKeyDown={onKey} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} />
              <button type="button" className="send" onClick={() => void send()} disabled={!ready} aria-label={editing ? 'Save edit' : 'Send message'}>
                <svg className="cring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" className="t" /><circle cx="18" cy="18" r="15" className="p" strokeDasharray={`${C * ratio} ${C}`} style={{ stroke: ratio > 0.9 ? '#e0665b' : undefined }} /></svg>
                <Icon name={editing ? 'check' : 'send'} size={18} sw={2.2} />
              </button>
            </div>
            <div className="hints"><span><kbd>Enter</kbd> send</span><span><kbd>Shift</kbd>+<kbd>Enter</kbd> new line</span><span><kbd>/</kbd> quick replies</span>{text.length > MAX * 0.8 && <em>{MAX - text.length} left</em>}</div>
          </div>
        ) : (
          <div className="sc-lock">
            {ended ? <><Icon name="lock" size={18} /><div><b>This chat has ended</b><small>The conversation is read-only.</small></div></>
              : status === 'waiting' ? <><Icon name="bolt" size={18} /><div><b>Claim this chat to reply</b><small>Waiting {row ? waited(row.created_ts) : ''} — the customer is ready.</small></div><button type="button" className="sc-btn primary" disabled={busy === 'claim'} onClick={() => act('claim', () => chatClaim(id), 'Chat claimed.')}>Claim chat</button></>
                : <><Icon name="lock" size={18} /><div><b>{conv?.agent_name || 'A colleague'} is handling this chat</b><small>{isLead ? 'As a lead you can take it over.' : 'You can read along but not reply.'}</small></div>{isLead && <button type="button" className="sc-btn gold" disabled={busy === 'take'} onClick={() => act('take', () => chatTakeover(id), 'You took over this chat.')}>Take over</button>}</>}
          </div>
        )}
      </section>

      {info && (
        <aside className="sc-ctx">
          <div className="id"><Avatar name={conv?.customer || row?.customer || '…'} size={64} ring={mine && !ended ? 'on' : null} /><b>{conv?.customer || row?.customer}</b><small>{conv?.ticket || ctx?.ticket}</small></div>
          <div className="kv"><div><small>Status</small><b>{ended ? 'Ended' : status === 'waiting' ? 'Waiting' : 'Active'}</b></div><div><small>Handled by</small><b>{conv?.agent_name ? `${conv.agent_name.split(' ')[0]}${conv.agent_role ? ` · ${ROLE_LABEL[conv.agent_role as keyof typeof ROLE_LABEL] ?? ''}` : ''}` : '—'}</b></div></div>
          <h5>Member’s tickets</h5>
          {!ctx ? <p className="sc-muted">Loading…</p> : ctx.tickets.length === 0 ? <p className="sc-muted">No tickets from this member.</p> : (
            <ul className="tk">{ctx.tickets.map(t => <li key={t.code}><div><b>{t.issue}</b><span className={cx('sc-badge sm', t.status === 'open' ? 'warn' : t.status === 'in_progress' ? 'info' : 'ok')}>{t.status.replace('_', ' ')}</span></div><small>{t.code} · {t.plan}{t.amount != null && ` · ${cash(t.amount)}`}</small>{t.note && <p>{t.note}</p>}</li>)}</ul>
          )}
          {!ended && (
            <div className="ops">
              <h5>Actions</h5>
              <button type="button" onClick={() => go('members')}><Icon name="users" size={15} />Open members</button>
              <button type="button" disabled={!mine && !isLead} onClick={() => void openTransfer()}><Icon name="swap" size={15} />Transfer chat</button>
              <button type="button" disabled={!mine && !isLead} onClick={() => act('rate', () => chatRequestRating(id), 'Rating request sent.')}><Icon name="star" size={15} />Request rating</button>
              <button type="button" disabled={!mine && !isLead} onClick={() => setModal('clear')}><Icon name="trash" size={15} />Clear member’s history</button>
              <button type="button" className="danger" disabled={!mine && !isLead} onClick={() => setModal('end')}><Icon name="x" size={15} />End chat</button>
            </div>
          )}
        </aside>
      )}

      <Modal open={modal === 'transfer'} onClose={() => setModal(null)} title="Transfer chat">
        {staff.length === 0 ? <p className="sc-muted">No other staff are available right now.</p> : (<>
          <label className="sc-lab">Handoff note for your colleague (the member cannot see it)<textarea rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="What has been done, what is left, anything to watch for…" /></label>
          <ul className="sc-pick">{staff.map(s => <li key={s.id}><Avatar name={s.full_name} src={s.avatar} size={38} /><div><b>{s.full_name}</b><small>{ROLE_LABEL[s.role]}</small></div><button type="button" className="sc-btn primary sm" disabled={busy === `t${s.id}`} onClick={async () => { if (await act(`t${s.id}`, () => chatTransfer(id, s.id, note.trim()), `Transferred to ${s.full_name.split(' ')[0]}.`)) setModal(null) }}>Transfer</button></li>)}</ul>
        </>)}
      </Modal>
      <Modal open={modal === 'end'} onClose={() => setModal(null)} title="End this chat?" foot={<><button type="button" className="sc-btn ghost" onClick={() => setModal(null)}>Keep open</button><button type="button" className="sc-btn danger" disabled={busy === 'end'} onClick={async () => { if (await act('end', () => chatEnd(id), 'Chat ended.')) setModal(null) }}>End chat</button></>}>
        <p className="sc-p">The conversation closes for both of you. {customerFirst} can start a new chat any time.</p>
      </Modal>
      <Modal open={modal === 'clear'} onClose={() => setModal(null)} title="Clear history for the member?" foot={<><button type="button" className="sc-btn ghost" onClick={() => setModal(null)}>Cancel</button><button type="button" className="sc-btn danger" disabled={busy === 'clear'} onClick={async () => { if (await act('clear', () => chatClear(id), 'History cleared for the member.')) setModal(null) }}>Clear history</button></>}>
        <p className="sc-p">{customerFirst} will no longer see earlier messages. Staff can still read the full record.</p>
      </Modal>
    </>
  )
}

/* ─────────────────────────── page: queue rail + conversation */
export default function LiveChatPage({ me, arg, queue, refreshLive, go }: PageProps & { queue: ChatRow[] }) {
  const [sel, setSel] = useState<number | null>(typeof arg === 'number' ? arg : null)
  const [tab, setTab] = useState<Tab>('mine')
  const [q, setQ] = useState('')
  const [pane, setPane] = useState<'list' | 'chat'>(typeof arg === 'number' ? 'chat' : 'list')
  const [tick, setTick] = useState(Date.now())
  useEffect(() => { const id = window.setInterval(() => setTick(Date.now()), 1000); return () => window.clearInterval(id) }, [])

  const groups = useMemo(() => ({
    waiting: queue.filter(r => r.status === 'waiting'), mine: queue.filter(r => r.status === 'active' && r.mine),
    team: queue.filter(r => r.status === 'active' && !r.mine), ended: queue.filter(r => r.status === 'ended'),
  }), [queue])
  useEffect(() => { if (sel == null && queue.length) { const f = groups.waiting[0] ?? groups.mine[0] ?? groups.team[0]; if (f) { setSel(f.id); setTab(f.status === 'waiting' ? 'waiting' : f.mine ? 'mine' : 'team') } } }, [queue.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (typeof arg === 'number') { const r = queue.find(x => x.id === arg); if (r) setTab(r.status === 'waiting' ? 'waiting' : r.status === 'ended' ? 'ended' : r.mine ? 'mine' : 'team') } }, [arg, queue.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = groups[tab].filter(r => !q || `${r.customer} ${r.subject} ${r.preview}`.toLowerCase().includes(q.toLowerCase()))
  const row = queue.find(r => r.id === sel)

  return (
    <div className={cx('sc-chat', pane === 'chat' && 'show-chat')}>
      <aside className="sc-rail">
        <div className="head">
          <label className="sc-search"><Icon name="search" size={16} /><input type="search" placeholder="Search chats" value={q} onChange={e => setQ(e.target.value)} /></label>
          <div className="sc-tabs mini" role="tablist">
            {([['waiting', 'Waiting'], ['mine', 'Mine'], ['team', 'Team'], ['ended', 'Ended']] as [Tab, string][]).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={cx(tab === k && 'on', k === 'waiting' && groups.waiting.length > 0 && 'alert')} onClick={() => setTab(k)}>{l}{groups[k].length > 0 && <b>{groups[k].length}</b>}</button>
            ))}
          </div>
        </div>
        <div className="list">
          {list.length === 0 ? <Empty icon="chat" title={q ? 'No chats match' : 'Nothing here'} hint={tab === 'waiting' ? 'The queue is clear.' : undefined} /> : list.map(r => (
            <button key={r.id} type="button" className={cx('sc-qi', r.id === sel && 'on', r.unread > 0 && 'unread', r.status)} onClick={() => { setSel(r.id); setPane('chat') }}>
              <Avatar name={r.customer} src={r.customer_avatar} size={44} ring={r.status === 'waiting' ? 'live' : r.mine ? 'on' : null} />
              <span className="m"><span className="t"><b>{r.customer}</b><small>{waited(r.last_ts, tick)}</small></span><span className="s">{r.subject}</span><span className="p">{r.preview || 'New chat…'}</span></span>
              {r.unread > 0 && <i className="sc-bubble">{r.unread}</i>}
            </button>
          ))}
        </div>
      </aside>
      {sel != null ? <Conversation key={sel} id={sel} me={me} row={row} mobileBack={() => setPane('list')} onChanged={refreshLive} go={go} />
        : <section className="sc-conv empty"><Empty icon="chat" title="Pick a conversation" hint="Choose a chat from the left, or claim one from the waiting tab." /></section>}
    </div>
  )
}
