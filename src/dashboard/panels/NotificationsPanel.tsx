import { useCallback, useEffect, useState } from 'react'
import { ENDPOINTS, apiFetch } from '../../api'
import Icon, { type IconName } from '../../components/Icon'
import Preloader from '../../components/Preloader'
import { shortDate } from '../../lib/format'
import type { Notice } from '../../types'
import { useDashboard } from '../DashboardContext'

const iconFor = (type: string): IconName => {
  const t = type.toLowerCase()
  if (t.includes('deposit') || t.includes('credit')) return 'coin'
  if (t.includes('transfer') || t.includes('send')) return 'send'
  if (t.includes('withdraw') || t.includes('debit')) return 'withdraw'
  if (t.includes('alert') || t.includes('security')) return 'shield'
  return 'bell'
}

export default function NotificationsPanel() {
  const { setUnread } = useDashboard()
  const [items, setItems] = useState<Notice[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Notice | null>(null)

  const load = useCallback(async () => {
    setError('')
    try {
      const res = await apiFetch<{ notifications: Notice[]; unread: number }>(ENDPOINTS.notifications)
      setItems(res.notifications)
      setUnread(res.unread)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Notifications are temporarily unavailable.')
    }
  }, [setUnread])

  useEffect(() => {
    void load()
  }, [load])

  const read = async (n: Notice) => {
    setOpen(n)
    if (n.read) return
    setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null)
    setUnread(Math.max(0, (items?.filter((x) => !x.read).length ?? 1) - 1))
    try {
      await apiFetch(ENDPOINTS.notificationRead(n.id), { method: 'POST', body: {} })
    } catch {
      /* it will show as unread again next time */
    }
  }

  if (error)
    return (
      <div className="pn-soon">
        <span className="pn-soon-ico"><Icon name="alert" size={30} /></span>
        <p>{error}</p>
        <button type="button" className="pn-btn" onClick={() => void load()}>Try again</button>
      </div>
    )
  if (!items) return <Preloader mode="inline" label="Loading your notifications..." />

  if (open)
    return (
      <div className="pn-stack">
        <button type="button" className="pn-link" onClick={() => setOpen(null)}>
          <Icon name="arrowl" size={16} /> All notifications
        </button>
        <article className="pn-notice-detail">
          <span><Icon name={iconFor(open.type)} size={22} /></span>
          <small>{shortDate(open.time)}</small>
          <h3>{open.title}</h3>
          <p>{open.message}</p>
        </article>
      </div>
    )

  if (items.length === 0) return <p className="pn-empty">You have no notifications yet.</p>

  return (
    <ul className="pn-list notices">
      {items.map((n) => (
        <li key={n.id}>
          <button type="button" className={n.read ? '' : 'unread'} onClick={() => void read(n)}>
            <span className="ico"><Icon name={iconFor(n.type)} size={18} /></span>
            <span className="txt">
              <b>{n.title}</b>
              <small>{n.message}</small>
            </span>
            <span className="when">{shortDate(n.time)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
