import { useCallback, useEffect, useRef, useState } from 'react'
import { listTransactions } from '../api'
import type { TxnQuery } from '../api'
import type { PageProps } from '../StaffConsole'
import type { TxnPage } from '../types'
import { Empty, Icon, Pager, Skeleton, cash, cx, dTime, num, useToast } from '../ui'

export default function TransactionsPage({ me }: PageProps) {
  const toast = useToast()
  const [q, setQ] = useState<TxnQuery>({ q: '', type: '', from: '', to: '', table: '', page: 1 })
  const [text, setText] = useState('')
  const [data, setData] = useState<TxnPage | null>(null)
  const seq = useRef(0)
  const isSuper = me.role === 'super_admin'

  const load = useCallback(async (query: TxnQuery) => {
    const my = ++seq.current
    try { const r = await listTransactions(query); if (my === seq.current) setData(r) } catch (e) { toast((e as Error).message, 'err') }
  }, [toast])
  useEffect(() => { void load(q) }, [q, load])
  useEffect(() => { const id = window.setTimeout(() => setQ(p => (p.q === text ? p : { ...p, q: text, page: 1 })), 300); return () => window.clearTimeout(id) }, [text])

  const set = (p: Partial<TxnQuery>) => setQ(prev => ({ ...prev, ...p, page: 1 }))
  const on = !!(q.q || q.type || q.from || q.to || q.table)
  const reset = () => { setText(''); setQ({ q: '', type: '', from: '', to: '', table: '', page: 1 }) }

  const csv = () => {
    if (!data) return
    const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`
    const lines = [['Date', 'Customer', 'Source', 'Type', 'Direction', 'Amount (NGN)', 'Status', 'Reference'], ...data.rows.map(t => [t.date, t.customer, t.label, t.type, t.kind, t.amount.toFixed(2), t.status, t.ref])]
    const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = `transactions-page-${q.page}.csv`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast(`Exported ${data.rows.length} rows (this page).`)
  }

  return (
    <div className="sc-stack">
      {isSuper && data && (
        <section className="sc-flowcards">
          <div className="in"><span><Icon name="down" size={18} /></span><small>Money in</small><strong>{cash(data.sumIn)}</strong></div>
          <div className="out"><span><Icon name="up" size={18} /></span><small>Money out</small><strong>{cash(data.sumOut)}</strong></div>
          <div className="net"><span><Icon name="wallet" size={18} /></span><small>Net</small><strong>{cash(data.sumIn - data.sumOut)}</strong></div>
        </section>
      )}

      <section className="sc-card pad sc-filters wide">
        <label className="sc-search"><Icon name="search" size={17} /><input type="search" placeholder="Search source, type, customer or reference" value={text} onChange={e => setText(e.target.value)} /></label>
        <div className="sc-seg" role="group" aria-label="Direction">
          {([['', 'All'], ['in', 'In'], ['out', 'Out']] as const).map(([k, l]) => <button key={k} type="button" className={cx(q.type === k && 'on')} onClick={() => set({ type: k })}>{l}</button>)}
        </div>
        <label className="sc-date">From<input type="date" value={q.from} onChange={e => set({ from: e.target.value })} /></label>
        <label className="sc-date">To<input type="date" value={q.to} onChange={e => set({ to: e.target.value })} /></label>
        <select value={q.table} onChange={e => set({ table: e.target.value })} aria-label="Source"><option value="">All sources</option>{data?.sources.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        {on && <button type="button" className="sc-btn ghost" onClick={reset}>Reset</button>}
        <button type="button" className="sc-btn ghost" onClick={csv} disabled={!data || data.rows.length === 0}><Icon name="download" size={15} />CSV</button>
      </section>

      <section className="sc-card">
        {!data ? <div className="pad"><Skeleton rows={8} /></div> : data.rows.length === 0 ? <Empty icon="list" title="No transactions found" hint="Adjust the filters or the date range." /> : (
          <div className="sc-tablewrap">
            <table className="sc-table txns">
              <thead><tr><th>Date</th><th>Customer</th><th>Source</th><th>Type</th><th>Reference</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {data.rows.map(t => (
                  <tr key={t.id}>
                    <td data-l="Date">{dTime(t.date)}</td>
                    <td data-l="Customer"><b>{t.customer || '—'}</b></td>
                    <td data-l="Source"><span className="sc-pill">{t.label}</span></td>
                    <td data-l="Type"><span className={cx('flowtag', t.kind)}><Icon name={t.kind === 'out' ? 'up' : t.kind === 'in' ? 'down' : 'doc'} size={12} />{t.type || '—'}</span></td>
                    <td data-l="Reference" className="mono">{t.ref || '—'}</td>
                    <td data-l="Amount" className={cx('r amt', t.kind)}>{t.kind === 'out' ? '−' : t.kind === 'in' ? '+' : ''}{cash(t.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={q.page} pages={data.pages} total={data.total} unit="transactions" onPage={p => setQ({ ...q, page: p })} />}
      </section>
      <p className="sc-hint center">{num(data?.total ?? 0)} entries match · newest first</p>
    </div>
  )
}
