import { useCallback, useEffect, useMemo, useState } from 'react'
import { listWithdrawals, withdrawalAction } from '../api'
import type { PageProps } from '../StaffConsole'
import type { WdStatus, Withdrawal } from '../types'
import { Avatar, Empty, Icon, Modal, Skeleton, Tabs, cash, cx, dTime, num, useAction, useToast } from '../ui'

type Tab = WdStatus | 'all'
const ago = (s: string) => { const m = Math.max(1, Math.round((Date.now() - +new Date(s)) / 60000)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }

export default function WithdrawalsPage({ refreshLive }: PageProps) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [all, setAll] = useState<Withdrawal[] | null>(null)
  const [tab, setTab] = useState<Tab>('pending')
  const [ask, setAsk] = useState<{ w: Withdrawal; act: 'approve' | 'reject' } | null>(null)

  const load = useCallback(async () => { try { setAll(await listWithdrawals('all')) } catch (e) { toast((e as Error).message, 'err') } }, [toast])
  useEffect(() => { void load() }, [load])

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, all: all?.length ?? 0 }
    all?.forEach(w => { c[w.status]++ })
    return c
  }, [all])
  const pendingSum = useMemo(() => (all ?? []).filter(w => w.status === 'pending').reduce((s, w) => s + w.amount, 0), [all])
  const rows = (all ?? []).filter(w => tab === 'all' || w.status === tab)

  const confirm = async () => {
    if (!ask) return
    const { w, act } = ask
    if (await run('wd', () => withdrawalAction(w.id, act), act === 'approve' ? 'Withdrawal approved.' : 'Withdrawal rejected and refunded.')) {
      setAsk(null); setAll(a => a && a.map(x => (x.id === w.id ? { ...x, status: act === 'approve' ? 'approved' : 'rejected' } : x))); refreshLive()
    }
  }
  const copy = (t: string) => { void navigator.clipboard?.writeText(t).then(() => toast('Copied', 'ok')) }

  return (
    <div className="sc-stack">
      <section className="sc-wdhero">
        <div><small>Waiting for your decision</small><strong>{cash(pendingSum)}</strong><em>{num(counts.pending)} request{counts.pending === 1 ? '' : 's'} pending</em></div>
        <Tabs<Tab> value={tab} onChange={setTab} items={[{ key: 'pending', label: 'Pending', count: counts.pending }, { key: 'approved', label: 'Approved', count: counts.approved }, { key: 'rejected', label: 'Rejected', count: counts.rejected }, { key: 'all', label: 'All', count: counts.all }]} />
      </section>

      {!all ? <div className="sc-card pad"><Skeleton rows={5} /></div> : rows.length === 0 ? <div className="sc-card"><Empty icon="wallet" title={tab === 'pending' ? 'No pending requests' : 'Nothing here'} hint={tab === 'pending' ? 'New withdrawal requests will show up here.' : undefined} /></div> : (
        <div className="sc-wdgrid">
          {rows.map(w => (
            <article key={w.id} className={cx('sc-wd', w.status)}>
              <header><Avatar name={w.full_name} src={w.avatar} size={42} /><div><b>{w.full_name}</b><small>{w.email || w.phone}</small></div><span className={cx('sc-badge', w.status === 'approved' ? 'ok' : w.status === 'rejected' ? 'bad' : 'warn')}>{w.status}</span></header>
              <div className="amt"><small>Amount</small><strong>{cash(w.amount)}</strong></div>
              <dl>
                <div><dt>Bank</dt><dd>{w.bank_name}</dd></div>
                <div><dt>Account no.</dt><dd className="mono">{w.account_number}<button type="button" onClick={() => copy(w.account_number)} aria-label="Copy account number"><Icon name="doc" size={13} /></button></dd></div>
                <div className="full"><dt>Account name</dt><dd>{w.account_name}</dd></div>
              </dl>
              {w.face && w.face.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '10px 0 2px' }}>
                  {w.face.map((f, i) => <img key={i} src={f} alt={`Face check ${i + 1}`} width={52} height={52} style={{ borderRadius: 10, objectFit: 'cover', border: '1px solid #cfd9d2' }} />)}
                  <small style={{ fontWeight: 700 }}>Face check</small>
                </div>
              )}
              <footer>
                <small title={dTime(w.created_at)}>Requested {ago(w.created_at)}</small>
                {w.status === 'pending' && (<span className="btns"><button type="button" className="sc-btn ok" onClick={() => setAsk({ w, act: 'approve' })}><Icon name="check" size={15} />Approve</button><button type="button" className="sc-btn danger" onClick={() => setAsk({ w, act: 'reject' })}><Icon name="x" size={15} />Reject</button></span>)}
              </footer>
            </article>
          ))}
        </div>
      )}

      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask?.act === 'approve' ? 'Approve withdrawal' : 'Reject withdrawal'}
        foot={ask && (<><button type="button" className="sc-btn ghost" onClick={() => setAsk(null)}>Back</button><button type="button" className={cx('sc-btn', ask.act === 'approve' ? 'ok' : 'danger')} disabled={busy === 'wd'} onClick={confirm}>{busy === 'wd' ? 'Working…' : ask.act === 'approve' ? 'Yes, approve' : 'Yes, reject & refund'}</button></>)}>
        {ask && (<div className="sc-ask">
          <div className="sum"><b>{cash(ask.w.amount)}</b><span>to {ask.w.account_name}</span><small>{ask.w.bank_name} · {ask.w.account_number}</small></div>
          {ask.w.face && ask.w.face.length > 0 && (
            <div style={{ margin: '12px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                {ask.w.face.map((f, i) => <img key={i} src={f} alt={`Face check ${i + 1}`} width={96} height={96} style={{ borderRadius: 12, objectFit: 'cover', border: '1px solid #cfd9d2' }} />)}
              </div>
              <p className="sc-p" style={{ textAlign: 'center' }}><b>Large withdrawal.</b> The member did a face check. Compare these photos with their profile before approving.</p>
            </div>
          )}
          {ask.act === 'approve'
            ? <p className="sc-p">Approving tells {ask.w.full_name.split(' ')[0]} the money is on its way to their bank. Make sure you have sent <b>{cash(ask.w.amount)}</b> to the account above first.</p>
            : <p className="sc-p">Rejecting returns <b>{cash(ask.w.amount)}</b> to {ask.w.full_name.split(' ')[0]}’s wallet and sends them a notification. This can’t be undone.</p>}
        </div>)}
      </Modal>
    </div>
  )
}
