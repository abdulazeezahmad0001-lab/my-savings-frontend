import { useCallback, useEffect, useRef, useState } from 'react'
import { chatStart, listMembers, memberAction } from '../api'
import type { MemberAction, MemberQuery } from '../api'
import type { PageProps } from '../StaffConsole'
import type { Member } from '../types'
import { Avatar, Drawer, Empty, Icon, Modal, Pager, Skeleton, cash, cx, dShort, num, useAction, useToast } from '../ui'

type Confirm = { title: string; text: string; danger?: boolean; ok: string; run: () => Promise<unknown>; done: string } | null

export default function MembersPage({ me, go }: PageProps) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [q, setQ] = useState<MemberQuery>({ q: '', verif: '', order: 'newest', page: 1 })
  const [text, setText] = useState('')
  const [data, setData] = useState<{ rows: Member[]; total: number; pages: number } | null>(null)
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState<Member | null>(null)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [fund, setFund] = useState<Member | null>(null)
  const [amount, setAmount] = useState('')
  const seq = useRef(0)

  const load = useCallback(async (query: MemberQuery) => {
    const my = ++seq.current
    try { const r = await listMembers(query); if (my === seq.current) setData(r) } catch (e) { toast((e as Error).message, 'err') }
  }, [toast])
  useEffect(() => { void load(q) }, [q, load])
  useEffect(() => { const id = window.setTimeout(() => setQ(p => (p.q === text ? p : { ...p, q: text, page: 1 })), 300); return () => window.clearTimeout(id) }, [text])

  const refresh = async () => { await load(q); setSel(new Set()) }
  const act = (a: MemberAction, m: Member, amt?: number) => run(`${a}${m.id}`, () => memberAction(a, m.id, amt))
  const patch = (m: Member, p: Partial<Member>) => { setData(d => d && { ...d, rows: d.rows.map(x => (x.id === m.id ? { ...x, ...p } : x)) }); setOpen(o => (o && o.id === m.id ? { ...o, ...p } : o)) }

  const askConfirm = (m: Member, a: 'force_logout' | 'activate' | 'deactivate') => setConfirm({
    title: a === 'force_logout' ? 'Force logout?' : a === 'activate' ? 'Activate this member?' : 'Suspend this member?',
    text: a === 'force_logout' ? `${m.full_name} will be signed out of every device and must log in again.` : a === 'activate' ? `${m.full_name} will be able to sign in and use the app again.` : `${m.full_name} will be blocked from signing in until you activate them again.`,
    danger: a !== 'activate', ok: a === 'force_logout' ? 'Force logout' : a === 'activate' ? 'Activate' : 'Suspend', done: a === 'force_logout' ? 'Session cleared.' : a === 'activate' ? 'Member activated.' : 'Member suspended.',
    run: async () => { await memberAction(a, m.id); patch(m, a === 'force_logout' ? { last_login: null } : { is_active: a === 'activate' }) },
  })

  const bulkVerify = async () => {
    const ids = [...sel]
    if (await run('bulk', async () => { for (const id of ids) await memberAction('verify', id) }, `${ids.length} member(s) verified.`)) await refresh()
  }
  const startChat = async (m: Member) => { if (await run(`chat${m.id}`, async () => { const id = await chatStart(m.id); go('chat', id) })) setOpen(null) }
  const doFund = async () => {
    const m = fund, n = Number(amount.replace(/,/g, ''))
    if (!m) return
    if (await run('fund', () => memberAction('topup', m.id, n), `${cash(n)} credited to ${m.full_name}.`)) { patch(m, { wallet: m.wallet + n }); setFund(null); setAmount('') }
  }
  const unverifiedSel = data ? data.rows.filter(r => sel.has(r.id) && !r.email_verified).length : 0
  const allOn = !!data && data.rows.length > 0 && data.rows.every(r => sel.has(r.id))

  return (
    <div className="sc-stack">
      <section className="sc-card pad sc-filters">
        <label className="sc-search"><Icon name="search" size={17} /><input type="search" placeholder="Search name, email, phone or username" value={text} onChange={e => setText(e.target.value)} /></label>
        <select value={q.verif} onChange={e => setQ({ ...q, verif: e.target.value as MemberQuery['verif'], page: 1 })} aria-label="Verification"><option value="">Any verification</option><option value="verified">Verified</option><option value="unverified">Unverified</option></select>
        <select value={q.order} onChange={e => setQ({ ...q, order: e.target.value as MemberQuery['order'], page: 1 })} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="last_login">Last login</option></select>
      </section>

      {sel.size > 0 && (
        <div className="sc-bulk"><b>{sel.size} selected</b><span>{unverifiedSel} unverified</span>
          <button type="button" className="sc-btn primary" disabled={busy === 'bulk' || unverifiedSel === 0} onClick={bulkVerify}><Icon name="check" size={15} />{busy === 'bulk' ? 'Verifying…' : 'Verify email'}</button>
          <button type="button" className="sc-btn ghost" onClick={() => setSel(new Set())}>Clear</button></div>
      )}

      <section className="sc-card">
        {!data ? <div className="pad"><Skeleton rows={7} /></div> : data.rows.length === 0 ? <Empty icon="users" title="No members match" hint="Try a different search or filter." /> : (
          <div className="sc-tablewrap">
            <table className="sc-table members">
              <thead><tr><th className="chk"><input type="checkbox" checked={allOn} onChange={e => setSel(e.target.checked ? new Set(data.rows.map(r => r.id)) : new Set())} aria-label="Select all" /></th><th>Member</th><th>Verified</th><th>Status</th><th>Joined</th><th>Last login</th><th /></tr></thead>
              <tbody>
                {data.rows.map(m => (
                  <tr key={m.id} className={cx(sel.has(m.id) && 'sel')}>
                    <td className="chk"><input type="checkbox" checked={sel.has(m.id)} onChange={e => setSel(s => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n })} aria-label={`Select ${m.full_name}`} /></td>
                    <td><button type="button" className="who" onClick={() => setOpen(m)}><Avatar name={m.full_name} src={m.avatar} size={40} /><span><b>{m.full_name}</b><small>{m.email || m.phone}</small></span></button></td>
                    <td data-l="Verified"><span className={cx('sc-badge', m.email_verified ? 'ok' : 'warn')}>{m.email_verified ? 'Verified' : 'Unverified'}</span></td>
                    <td data-l="Status"><span className={cx('sc-badge', m.is_active ? 'ok' : 'bad')}>{m.is_active ? 'Active' : 'Suspended'}</span></td>
                    <td data-l="Joined">{dShort(m.created_at)}</td>
                    <td data-l="Last login">{m.last_login ? dShort(m.last_login) : '—'}</td>
                    <td className="end"><button type="button" className="sc-btn ghost sm" onClick={() => setOpen(m)}><Icon name="eye" size={14} />View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={q.page} pages={data.pages} total={data.total} unit="members" onPage={p => setQ({ ...q, page: p })} />}
      </section>

      <Drawer open={!!open} onClose={() => setOpen(null)} title="Member details">
        {open && (
          <div className="sc-member">
            <div className="hero"><Avatar name={open.full_name} src={open.avatar} size={72} ring={open.is_active ? 'on' : null} />
              <div><h4>{open.full_name}</h4><p>{open.email}</p><div className="badges"><span className={cx('sc-badge', open.email_verified ? 'ok' : 'warn')}>{open.email_verified ? 'Verified' : 'Unverified'}</span><span className={cx('sc-badge', open.is_active ? 'ok' : 'bad')}>{open.is_active ? 'Active' : 'Suspended'}</span></div></div></div>
            <div className="stats"><div><small>Wallet</small><b>{cash(open.wallet)}</b></div><div><small>Saved in plans</small><b>{cash(open.saved)}</b></div><div><small>Deposits</small><b>{num(open.deposits)}</b></div><div><small>Withdrawals</small><b>{num(open.withdrawals)}</b></div></div>
            <dl><div><dt>Username</dt><dd>{open.username || '—'}</dd></div><div><dt>Phone</dt><dd>{open.phone || '—'}</dd></div><div><dt>Joined</dt><dd>{dShort(open.created_at)}</dd></div><div><dt>Last login</dt><dd>{open.last_login ? dShort(open.last_login) : '—'}</dd></div></dl>
            <div className="acts">
              <button type="button" className="sc-btn primary" disabled={busy === `chat${open.id}`} onClick={() => startChat(open)}><Icon name="chat" size={16} />Chat with member</button>
              {me.role === 'super_admin' && <button type="button" className="sc-btn gold" onClick={() => { setFund(open); setAmount('') }}><Icon name="wallet" size={16} />Fund wallet</button>}
              {!open.email_verified && <button type="button" className="sc-btn ghost" disabled={busy === `verify${open.id}`} onClick={async () => { if (await act('verify', open)) { patch(open, { email_verified: true }); toast('Email verified.') } }}><Icon name="check" size={16} />Verify email</button>}
              <button type="button" className="sc-btn ghost" onClick={() => askConfirm(open, 'force_logout')}><Icon name="logout" size={16} />Force logout</button>
              <button type="button" className={cx('sc-btn', open.is_active ? 'danger' : 'ghost')} onClick={() => askConfirm(open, open.is_active ? 'deactivate' : 'activate')}><Icon name={open.is_active ? 'lock' : 'check'} size={16} />{open.is_active ? 'Suspend member' : 'Activate member'}</button>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} foot={confirm && (<><button type="button" className="sc-btn ghost" onClick={() => setConfirm(null)}>Cancel</button><button type="button" className={cx('sc-btn', confirm.danger ? 'danger' : 'primary')} disabled={busy === 'confirm'} onClick={async () => { const c = confirm; if (await run('confirm', c.run, c.done)) setConfirm(null) }}>{busy === 'confirm' ? 'Working…' : confirm.ok}</button></>)}>
        <p className="sc-p">{confirm?.text}</p>
      </Modal>

      <Modal open={!!fund} onClose={() => setFund(null)} title="Fund wallet" foot={<><button type="button" className="sc-btn ghost" onClick={() => setFund(null)}>Cancel</button><button type="button" className="sc-btn primary" disabled={busy === 'fund' || !amount} onClick={doFund}>{busy === 'fund' ? 'Crediting…' : 'Credit wallet'}</button></>}>
        {fund && (<div className="sc-fund"><div className="who"><Avatar name={fund.full_name} src={fund.avatar} size={44} /><span><b>{fund.full_name}</b><small>Wallet now {cash(fund.wallet)}</small></span></div>
          <label className="sc-lab">Amount (₦)<input type="number" inputMode="numeric" min={100} max={10000000} step={50} value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 5000" autoFocus /></label>
          <div className="sc-quick">{[1000, 5000, 10000, 50000].map(n => <button type="button" key={n} onClick={() => setAmount(String(n))}>₦{n.toLocaleString()}</button>)}</div>
          <p className="sc-hint">Between ₦100 and ₦10,000,000. This is logged against your account.</p></div>)}
      </Modal>
    </div>
  )
}
