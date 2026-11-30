// src/dashboard/superadmin/mock.ts
// Sample data so the whole staff console works with NO backend (set VITE_USE_MOCK=true).
// Changes you make (approve a withdrawal, reply to a ticket, send a chat message) stay until you refresh the page.
import type { ChatConv, ChatCtx, ChatMsg, ChatRow, ChatSync, Member, Overview, StaffMember, Ticket, TicketStatus, Txn, WdStatus, Withdrawal } from './types'

type Opts = { method?: string; body?: unknown }
type Body = Record<string, unknown>
const H = 3600e3, D = 24 * H
const iso = (ago: number) => new Date(Date.now() - ago).toISOString()
const ts = (ago: number) => Math.floor((Date.now() - ago) / 1000)
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

const ME = { id: 1, name: 'Ada Okafor', email: 'ada@takeastep.ng', phone: '08031234567', role: 'super_admin' as const, lastLogin: iso(2 * H) }
const NAMES = ['Tolu Adeyemi', 'Chidi Eze', 'Amina Bello', 'Funmi Ojo', 'Ibrahim Musa', 'Ngozi Obi', 'Segun Daniel', 'Zainab Yusuf', 'Emeka Nwosu', 'Halima Sani', 'Bola Fashola', 'Kemi Alade', 'David Okon', 'Grace Udo']
const PLANS = ['Small Small', 'Fixed Plan', 'Special Plan', 'Emergency Fund', 'Rent Fund', 'Child Plan']

const members: Member[] = NAMES.map((n, i) => ({
  id: 100 + i, full_name: n, email: `${n.split(' ')[0].toLowerCase()}@mail.com`, phone: `0803${String(1000000 + i * 91357).slice(0, 7)}`, username: n.split(' ')[0].toLowerCase() + i,
  avatar: null, email_verified: i % 3 !== 0, is_active: i % 7 !== 6, created_at: iso((i + 1) * 9 * D), last_login: i % 4 === 3 ? null : iso(i * 5 * H),
  wallet: 2500 + i * 7310, saved: 12000 + i * 21400, deposits: 3 + i, withdrawals: i % 4,
}))
const team: StaffMember[] = [
  { id: 1, full_name: ME.name, role: 'super_admin', email: ME.email, is_active: true },
  { id: 2, full_name: 'Bayo Lawal', role: 'director', email: 'bayo@takeastep.ng', is_active: true },
  { id: 3, full_name: 'Chioma Eke', role: 'agent', email: 'chioma@takeastep.ng', is_active: true },
  { id: 4, full_name: 'Musa Danjuma', role: 'agent', email: 'musa@takeastep.ng', is_active: true },
]
const wds: Withdrawal[] = Array.from({ length: 9 }, (_, i) => ({
  id: 500 + i, full_name: NAMES[i], email: members[i].email, phone: members[i].phone, avatar: null, amount: 5000 + i * 7500,
  bank_name: ['GTBank', 'Access Bank', 'Opay', 'Zenith Bank'][i % 4], account_number: String(2000000000 + i * 1234567), account_name: NAMES[i].toUpperCase(),
  status: (i < 5 ? 'pending' : i < 7 ? 'approved' : 'rejected') as WdStatus, created_at: iso((i + 1) * 3 * H),
}))
const ISSUES = ['Successful but not funded', 'Debited more than once', 'Still pending', 'Wrong amount credited', 'Something else']
const tickets: Ticket[] = Array.from({ length: 11 }, (_, i) => ({
  id: 900 + i, code: `TAS-${String(1200 + i).padStart(6, '0')}`, issue_type: ISSUES[i % 5], customer: NAMES[i % NAMES.length], avatar: null, plan_label: PLANS[i % 6],
  amount: i % 3 === 0 ? null : 2000 + i * 1500, message: i % 2 ? 'I paid this morning and my balance has not changed.' : '', admin_reply: i > 7 ? 'We have credited your plan. Thank you for waiting.' : '',
  status: (i < 5 ? 'open' : i < 8 ? 'in_progress' : 'resolved') as TicketStatus, created_at: iso((i + 1) * 5 * H),
}))
const txns: Txn[] = Array.from({ length: 34 }, (_, i) => ({
  id: 7000 + i, date: iso(i * 4 * H), customer: NAMES[i % NAMES.length], label: PLANS[i % 6], type: i % 3 === 0 ? 'Withdrawal' : 'Deposit', kind: i % 3 === 0 ? 'out' : 'in',
  amount: 1000 + ((i * 7919) % 40000), status: 'completed', ref: `TXN${100000 + i * 37}`,
} as Txn))

/* chat */
const cname = (i: number) => NAMES[i]
const rows: ChatRow[] = [
  { id: 1, user_id: 100, subject: 'Auto-save did not run', status: 'waiting', ticket_code: 'TAS-001200', agent_id: null, agent_name: null, preview: 'Hello, my Small Small plan was skipped', last_ts: ts(4 * 60e3), created_ts: ts(6 * 60e3), customer: cname(0), customer_avatar: null, unread: 2, mine: false, taken_by_other: false },
  { id: 2, user_id: 101, subject: 'Withdrawal question', status: 'active', ticket_code: '', agent_id: 1, agent_name: ME.name, agent_role: 'super_admin', preview: 'How long does it take?', last_ts: ts(60e3), created_ts: ts(30 * 60e3), customer: cname(1), customer_avatar: null, unread: 0, mine: true, taken_by_other: false },
  { id: 3, user_id: 102, subject: 'Wrong amount credited', status: 'active', ticket_code: 'TAS-001203', agent_id: 3, agent_name: 'Chioma Eke', agent_role: 'agent', preview: 'Thanks, checking now', last_ts: ts(9 * 60e3), created_ts: ts(50 * 60e3), customer: cname(2), customer_avatar: null, unread: 0, mine: false, taken_by_other: true },
  { id: 4, user_id: 103, subject: 'General support', status: 'ended', ticket_code: '', agent_id: 2, agent_name: 'Bayo Lawal', agent_role: 'director', preview: 'Thank you!', last_ts: ts(5 * H), created_ts: ts(6 * H), customer: cname(3), customer_avatar: null, unread: 0, mine: false, taken_by_other: false },
]
let mid = 1000
const m = (sender: ChatMsg['sender'], name: string, text: string, ago: number, mine = false): ChatMsg => ({ id: ++mid, sender, name, text, ts: ts(ago), mine, read: true, file: null })
const chats: Record<number, ChatMsg[]> = {
  1: [m('user', cname(0), 'Hello, my Small Small plan was skipped yesterday', 6 * 60e3), m('user', cname(0), 'Can someone help me?', 5 * 60e3)],
  2: [m('user', cname(1), 'Hi, I requested a withdrawal this morning', 28 * 60e3), m('agent', 'Ada', 'Hello! Let me check that for you.', 26 * 60e3, true), m('user', cname(1), 'How long does it take?', 60e3)],
  3: [m('user', cname(2), 'The amount on my plan is wrong', 48 * 60e3), m('agent', 'Chioma', 'Thanks, checking now', 9 * 60e3)],
  4: [m('user', cname(3), 'Thank you!', 5 * H)],
}
const edits = new Map<number, { text: string }>(), deleted = new Set<number>()

const page = <T,>(list: T[], p: number, per = 8) => ({ rows: list.slice((p - 1) * per, p * per), total: list.length, pages: Math.max(1, Math.ceil(list.length / per)) })
const convOf = (r: ChatRow): ChatConv => ({ id: r.id, status: r.status, subject: r.subject, ticket: r.ticket_code, customer: r.customer, customer_avatar: null, user_id: r.user_id, agent_id: r.agent_id, agent_name: r.agent_name, agent_role: r.agent_role ?? null, mine: r.mine, user_typing: false })

function overview(): Overview {
  const label = (i: number) => new Date(Date.now() - (5 - i) * 30 * D).toLocaleDateString('en-NG', { month: 'short' })
  return {
    stats: { total: members.length, active: members.filter(x => x.is_active).length, inactive: members.filter(x => !x.is_active).length, verified: members.filter(x => x.email_verified).length, wallet: members.reduce((s, x) => s + x.wallet, 0), new30: 4 },
    signups: [3, 5, 4, 8, 6, 9].map((count, i) => ({ label: label(i), count })),
    plans: PLANS.map((l, i) => ({ label: l, value: 150000 + i * 90000 })),
    cashflow: [0, 1, 2, 3, 4, 5].map(i => ({ label: label(i), in: 300000 + i * 80000, out: 120000 + i * 30000 })),
    activity: [0, 1, 2, 3, 4, 5].map(i => ({ label: label(i), count: 40 + i * 13 })),
    recentUsers: members.slice(0, 5).map(x => ({ id: x.id, full_name: x.full_name, avatar: null, email: x.email, phone: x.phone, is_active: x.is_active, created_at: x.created_at })),
    staff: team.filter(x => x.role !== 'super_admin').map(x => ({ id: x.id, full_name: x.full_name, avatar: null, email: x.email ?? '', role: x.role, is_active: true })),
  }
}

export async function staffMock<T>(path: string, opts: Opts = {}): Promise<T> {
  await wait(160)
  const u = new URL(path, 'http://mock'), p = u.pathname.replace('/api/staff', ''), q = u.searchParams
  const b = (opts.body ?? {}) as Body
  const out = (v: unknown) => v as T
  let r: RegExpMatchArray | null

  if (p === '/me') return out({ user: ME })
  if (p === '/overview') return out(overview())
  if (p === '/team') return out({ rows: team })

  if (p === '/members') {
    const s = (q.get('q') ?? '').toLowerCase(), v = q.get('verif'), o = q.get('order')
    let l = members.filter(x => (!s || `${x.full_name} ${x.email} ${x.phone} ${x.username}`.toLowerCase().includes(s)) && (!v || (v === 'verified') === x.email_verified))
    if (o === 'oldest') l = [...l].reverse(); else if (o === 'name') l = [...l].sort((a, c) => a.full_name.localeCompare(c.full_name)); else if (o === 'last_login') l = [...l].sort((a, c) => (c.last_login ?? '').localeCompare(a.last_login ?? ''))
    return out(page(l, Number(q.get('page') ?? 1)))
  }
  if ((r = p.match(/^\/members\/(\d+)\/(\w+)$/))) {
    const x = members.find(y => y.id === Number(r![1])); if (!x) throw new Error('Member not found.')
    const a = r[2]
    if (a === 'verify') x.email_verified = true; else if (a === 'activate') x.is_active = true; else if (a === 'deactivate') x.is_active = false
    else if (a === 'force_logout') x.last_login = null; else if (a === 'topup') x.wallet += Number(b.amount) || 0
    return out({ ok: true })
  }

  if (p === '/transactions') {
    const s = (q.get('q') ?? '').toLowerCase(), t = q.get('type'), tb = q.get('table'), fr = q.get('from'), to = q.get('to')
    const l = txns.filter(x => (!s || `${x.customer} ${x.label} ${x.type} ${x.ref}`.toLowerCase().includes(s)) && (!t || x.kind === t) && (!tb || x.label === tb) && (!fr || x.date.slice(0, 10) >= fr) && (!to || x.date.slice(0, 10) <= to))
    return out({ ...page(l, Number(q.get('page') ?? 1), 10), sumIn: l.filter(x => x.kind === 'in').reduce((s, x) => s + x.amount, 0), sumOut: l.filter(x => x.kind === 'out').reduce((s, x) => s + x.amount, 0), sources: PLANS.map(k => ({ key: k, label: k })) })
  }

  if (p === '/withdrawals') { const s = q.get('status'); return out({ rows: wds.filter(x => !s || s === 'all' || x.status === s) }) }
  if ((r = p.match(/^\/withdrawals\/(\d+)\/(approve|reject)$/))) { const x = wds.find(y => y.id === Number(r![1])); if (x) x.status = r[2] === 'approve' ? 'approved' : 'rejected'; return out({ ok: true }) }

  if (p === '/tickets/poll') {
    const open = tickets.filter(x => x.status === 'open')
    return out({ open_count: open.length, latest: open[0] ? { id: Math.max(...tickets.map(x => x.id)), customer: open[0].customer, issue_type: open[0].issue_type } : null })
  }
  if (p === '/tickets') {
    const s = q.get('status') ?? 'open', l = tickets.filter(x => s === 'all' || x.status === s)
    const counts = { open: 0, in_progress: 0, resolved: 0, all: tickets.length }; tickets.forEach(x => { counts[x.status]++ })
    return out({ ...page(l, Number(q.get('page') ?? 1), 6), counts })
  }
  if ((r = p.match(/^\/tickets\/(\d+)$/))) { const x = tickets.find(y => y.id === Number(r![1])); if (x) { x.status = b.status as TicketStatus; x.admin_reply = String(b.reply ?? '') } return out({ ok: true }) }

  if (p === '/profile') { ME.name = String(b.name ?? ME.name); ME.phone = String(b.phone ?? ME.phone); return out({ ok: true }) }
  if (p === '/password') { if (String(b.password ?? '').length < 8) throw new Error('Use at least 8 characters.'); return out({ ok: true }) }

  /* ───── chat */
  if (p === '/chat/queue') return out({ chats: rows.filter(x => q.get('ended') || x.status !== 'ended') })
  if (p === '/chat/start') {
    const uid = Number(b.user_id), mem = members.find(x => x.id === uid)
    const ex = rows.find(x => x.user_id === uid && x.status !== 'ended'); if (ex) return out({ conv_id: ex.id })
    const id = Math.max(...rows.map(x => x.id)) + 1
    rows.unshift({ id, user_id: uid, subject: 'Agent started chat', status: 'active', ticket_code: '', agent_id: ME.id, agent_name: ME.name, agent_role: ME.role, preview: '', last_ts: ts(0), created_ts: ts(0), customer: mem?.full_name ?? 'Member', customer_avatar: null, unread: 0, mine: true, taken_by_other: false })
    chats[id] = []; return out({ conv_id: id })
  }
  if ((r = p.match(/^\/chat\/(\d+)\/(\w+)$/))) {
    const id = Number(r[1]), a = r[2], row = rows.find(x => x.id === id); if (!row) throw new Error('Chat not found.')
    const list = chats[id] ?? (chats[id] = [])
    switch (a) {
      case 'claim': case 'takeover': Object.assign(row, { status: 'active', agent_id: ME.id, agent_name: ME.name, agent_role: ME.role, mine: true, taken_by_other: false }); list.push({ ...m('system', '', `${ME.name} joined the chat.`, 0) }); return out({ ok: true })
      case 'transfer': { const t = team.find(x => x.id === Number(b.to_user_id)); if (t) Object.assign(row, { agent_id: t.id, agent_name: t.full_name, agent_role: t.role, mine: false, taken_by_other: true }); return out({ ok: true }) }
      case 'end': row.status = 'ended'; row.mine = false; list.push(m('system', '', `This chat was ended by ${ME.name}.`, 0)); return out({ ok: true })
      case 'clear': list.push(m('system', '', 'Chat history was cleared for the member.', 0)); return out({ ok: true })
      case 'rating': list.push(m('system', '', 'RATE_REQUEST', 0)); return out({ ok: true })
      case 'messages': { const after = Number(q.get('after') ?? 0); row.unread = 0; return out({ conv: convOf(row), messages: list.filter(x => x.id > after && x.text !== 'RATE_REQUEST').map(x => ({ ...x, mine: x.sender === 'agent' && x.mine })) }) }
      case 'sync': {
        const meta: ChatSync['meta'] = []
        list.forEach(x => { if (deleted.has(x.id)) meta.push({ id: x.id, deleted: true, edited: false, text: null, reply: null }); else if (edits.has(x.id)) meta.push({ id: x.id, deleted: false, edited: true, text: edits.get(x.id)!.text, reply: null }) })
        return out({ typing: false, ended: row.status === 'ended', last_id: list.length ? Math.max(...list.map(x => x.id)) : 0, mine: list.filter(x => x.sender === 'agent' && x.mine).map(x => x.id), meta } satisfies ChatSync)
      }
      case 'context': return out({ customer: row.customer, agent: ME.name.split(' ')[0], ticket: row.ticket_code, tickets: tickets.filter(x => x.customer === row.customer).slice(0, 3).map(x => ({ code: x.code, issue: x.issue_type, plan: x.plan_label, amount: x.amount, ref: String(x.id), date: x.created_at.slice(0, 10), note: x.message, status: x.status })) } satisfies ChatCtx)
      case 'send': { const text = String(b.message ?? '').trim(); const f = b.file as File | undefined; const msg = m('agent', ME.name.split(' ')[0], text, 0, true); if (f) msg.file = { name: f.name, size: f.size, mime: f.type || 'application/octet-stream', img: (f.type || '').startsWith('image/'), url: '#' }; list.push(msg); row.preview = text || f?.name || ''; row.last_ts = ts(0); return out({ ok: true }) }
      case 'reply': { const t = list.find(x => x.id === Number(b.reply_to)); const msg = m('agent', ME.name.split(' ')[0], String(b.message ?? ''), 0, true); if (t) msg.reply = { id: t.id, name: t.sender === 'agent' ? 'You' : t.name, text: t.text.slice(0, 80) }; list.push(msg); return out({ ok: true }) }
      case 'edit': edits.set(Number(b.msg_id), { text: String(b.text ?? '') }); return out({ ok: true })
      case 'delete': deleted.add(Number(b.msg_id)); return out({ ok: true })
    }
  }
  throw new Error('Demo data has no answer for this request.')
}

export type { Member }
