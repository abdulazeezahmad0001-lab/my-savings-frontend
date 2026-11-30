import { useEffect, useState } from 'react'
import { ENDPOINTS, apiFetch } from '../../api'
import Icon from '../../components/Icon'
import Preloader, { PRELOADER_MS } from '../../components/Preloader'
import { cash, initials } from '../../lib/format'
import type { Recipient, TransferResult } from '../../types'
import { useDashboard } from '../DashboardContext'

type Stage = 'pick' | 'amount' | 'confirm' | 'sending' | 'receipt'

const AMOUNT_RE = /^\d{1,12}(\.\d{1,2})?$/
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function Person({ r, onClick }: { r: Recipient; onClick?: () => void }) {
  const body = (
    <>
      <span className="pn-avatar sm">
        {r.avatar ? <img src={r.avatar} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
        {initials(r.name)}
      </span>
      <span className="pn-person-txt">
        <b>{r.name}</b>
        <small>{r.username ? `@${r.username}` : r.phone || 'Member account'}</small>
      </span>
    </>
  )
  return onClick ? (
    <button type="button" className="pn-person" onClick={onClick}>{body}</button>
  ) : (
    <div className="pn-person">{body}</div>
  )
}

export default function SendMoneyPanel() {
  const { summary, updateBalance, refresh, closePanel, toast } = useDashboard()
  const balance = summary.wallet.balance

  const [stage, setStage] = useState<Stage>('pick')
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<Recipient[]>([])
  const [searching, setSearching] = useState(false)
  const [hint, setHint] = useState('')
  const [saved, setSaved] = useState<Recipient[]>([])
  const [to, setTo] = useState<Recipient | null>(null)
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const [remember, setRemember] = useState(false)
  const [receipt, setReceipt] = useState<TransferResult | null>(null)

  /* saved beneficiaries */
  useEffect(() => {
    apiFetch<{ users: Recipient[] }>(ENDPOINTS.beneficiaries)
      .then((r) => setSaved(r.users))
      .catch(() => setSaved([]))
  }, [])

  /* search as you type (waits a moment, cancels older searches) */
  useEffect(() => {
    const q = term.trim()
    const phoneLike = /^[+0-9\s().-]+$/.test(q)
    const digitCount = q.replace(/\D/g, '').length
    if ((phoneLike && digitCount < 7) || (!phoneLike && q.length < 2)) {
      setResults([])
      setHint(q && phoneLike ? 'Enter at least 7 digits to search by phone number.' : '')
      return
    }
    setHint('')
    const ctrl = new AbortController()
    const id = window.setTimeout(async () => {
      setSearching(true)
      try {
        const r = await apiFetch<{ users: Recipient[] }>(`${ENDPOINTS.memberSearch}?term=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        setResults(r.users)
        if (r.users.length === 0) setHint('No member found. Check the name, username or number.')
      } catch (e) {
        if (!(e instanceof DOMException)) setHint(e instanceof Error ? e.message : 'Could not search right now.')
      } finally {
        setSearching(false)
      }
    }, 320)
    return () => {
      window.clearTimeout(id)
      ctrl.abort()
    }
  }, [term])

  const choose = (r: Recipient) => {
    setTo(r)
    setError('')
    setStage('amount')
  }

  const goConfirm = () => {
    const v = amount.trim()
    if (!AMOUNT_RE.test(v) || Number(v) <= 0) return setError('Enter a valid amount.')
    if (Number(v) > balance) return setError('Insufficient main wallet balance.')
    setError('')
    setStage('confirm')
  }

  const send = async () => {
    if (!to) return
    setStage('sending')
    try {
      const [res] = await Promise.all([
        apiFetch<TransferResult>(ENDPOINTS.transfer, { body: { recipient_id: to.id, amount: amount.trim() } }),
        wait(PRELOADER_MS), // lets the whole logo animation play
      ])
      updateBalance(Number(res.balance))
      setReceipt(res)
      setStage('receipt')
      void refresh()
      if (remember && !saved.some((s) => s.id === to.id)) {
        apiFetch(ENDPOINTS.beneficiaries, { body: { beneficiary_id: to.id } })
          .then(() => toast('Beneficiary saved'))
          .catch(() => undefined)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Transfer failed. No money has been moved. Please try again.')
      setStage('confirm')
    }
  }

  if (stage === 'sending') return <Preloader mode="inline" label="Sending your money..." />

  if (stage === 'receipt' && receipt)
    return (
      <div className="pn-receipt">
        <span className="pn-done"><Icon name="check" size={30} /></span>
        <h3>Money sent successfully</h3>
        <strong>{cash(receipt.amount)}</strong>
        <p>
          to <b>{receipt.recipient.name}</b>
        </p>
        <small>Reference: {receipt.reference}</small>
        <button type="button" className="pn-btn" onClick={closePanel}>Done</button>
      </div>
    )

  return (
    <div className="pn-stack">
      <div className="pn-balance">
        <small>Available main wallet balance</small>
        <strong>{cash(balance)}</strong>
      </div>

      {error && (
        <div className="pn-alert" role="alert">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      )}

      {stage === 'pick' && (
        <>
          <label className="pn-label" htmlFor="sm-search">Send to</label>
          <div className="pn-search">
            <Icon name="search" size={18} />
            <input
              id="sm-search"
              type="search"
              autoComplete="off"
              placeholder="Search name, username or phone number"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          {searching && <p className="pn-hint">Searching...</p>}
          {hint && !searching && <p className="pn-hint">{hint}</p>}
          {results.length > 0 && (
            <ul className="pn-people">
              {results.map((r) => (
                <li key={r.id}><Person r={r} onClick={() => choose(r)} /></li>
              ))}
            </ul>
          )}

          {saved.length > 0 && !term && (
            <>
              <h4 className="pn-sub">Saved beneficiaries</h4>
              <ul className="pn-people">
                {saved.map((r) => (
                  <li key={r.id}><Person r={r} onClick={() => choose(r)} /></li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {stage === 'amount' && to && (
        <>
          <Person r={to} />
          <label className="pn-label" htmlFor="sm-amount">Amount (₦)</label>
          <input
            id="sm-amount"
            className="pn-input big"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            autoFocus
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          />
          <div className="pn-chips">
            {[500, 1000, 2000, 5000].map((n) => (
              <button key={n} type="button" onClick={() => setAmount(String(n))}>{cash(n).replace('.00', '')}</button>
            ))}
          </div>
          <button type="button" className="pn-btn" onClick={goConfirm}>Continue</button>
          <button type="button" className="pn-link center" onClick={() => setStage('pick')}>Choose someone else</button>
        </>
      )}

      {stage === 'confirm' && to && (
        <>
          <h4 className="pn-sub">Check and confirm</h4>
          <dl className="pn-facts">
            <div><dt>To</dt><dd>{to.name}</dd></div>
            <div><dt>Amount</dt><dd>{cash(amount)}</dd></div>
            <div><dt>Balance after</dt><dd>{cash(balance - Number(amount))}</dd></div>
          </dl>
          <label className="pn-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Save {to.name.split(' ')[0]} as a beneficiary
          </label>
          <p className="pn-hint">Transfers between members are final, so check the name before you send.</p>
          <button type="button" className="pn-btn" onClick={() => void send()}>
            Send {cash(amount)}
            <Icon name="send" size={17} />
          </button>
          <button type="button" className="pn-link center" onClick={() => setStage('amount')}>Change amount</button>
        </>
      )}
    </div>
  )
}
