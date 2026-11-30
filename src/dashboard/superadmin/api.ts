// src/dashboard/superadmin/api.ts
// Every call the staff console makes, in one place. Pages never talk to the server directly.
//
//  • Set VITE_USE_MOCK=true in .env to preview the whole console with sample data and NO backend.
//  • The URLs below are the contract your Node backend should offer. Change a path in STAFF if yours differ.
import { API_URL, ApiError, USE_MOCK, apiFetch, networkMessage } from '../../api'
import { getToken } from '../../auth'
import { normalizeRole } from '../../lib/roles'
import type {
  ChatConv, ChatCtx, ChatMsg, ChatRow, ChatSync, Me, Member, Overview, Role, StaffMember, TicketPage, TicketStatus, TxnPage, WdStatus, Withdrawal,
} from './types'

export type MemberAction = 'verify' | 'force_logout' | 'activate' | 'deactivate' | 'topup'
export interface MemberQuery { q: string; verif: '' | 'verified' | 'unverified'; order: 'newest' | 'oldest' | 'name' | 'last_login'; page: number }
export interface TxnQuery { q: string; type: '' | 'in' | 'out'; from: string; to: string; table: string; page: number }

const S = '/api/staff'
export const STAFF = {
  me: `${S}/me`, overview: `${S}/overview`, team: `${S}/team`,
  members: `${S}/members`, member: (id: number, a: MemberAction) => `${S}/members/${id}/${a}`,
  transactions: `${S}/transactions`,
  withdrawals: `${S}/withdrawals`, withdrawal: (id: number, a: 'approve' | 'reject') => `${S}/withdrawals/${id}/${a}`,
  tickets: `${S}/tickets`, ticket: (id: number) => `${S}/tickets/${id}`, ticketPoll: `${S}/tickets/poll`,
  profile: `${S}/profile`, password: `${S}/password`,
  chatQueue: `${S}/chat/queue`, chatStart: `${S}/chat/start`,
  chat: (id: number, a: string) => `${S}/chat/${id}/${a}`,
}

const qs = (o: Record<string, string | number | boolean | undefined>) => {
  const p = new URLSearchParams()
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== false) p.set(k, String(v)) })
  const s = p.toString()
  return s ? `?${s}` : ''
}

type Opts = { method?: 'GET' | 'POST'; body?: unknown }
const call = async <T>(path: string, opts: Opts = {}): Promise<T> => {
  if (USE_MOCK) { const { staffMock } = await import('./mock'); return staffMock<T>(path, opts) }
  return apiFetch<T>(path, opts)
}
const post = <T = unknown>(path: string, body: unknown = {}) => call<T>(path, { method: 'POST', body })

/** File upload (multipart), because apiFetch only sends JSON. */
async function upload<T>(path: string, form: FormData): Promise<T> {
  if (USE_MOCK) { const { staffMock } = await import('./mock'); return staffMock<T>(path, { method: 'POST', body: Object.fromEntries(form.entries()) }) }
  const token = getToken()
  let res: Response
  try { res = await fetch(API_URL + path, { method: 'POST', body: form, headers: token ? { Authorization: `Bearer ${token}` } : undefined }) } catch { throw new ApiError(networkMessage()) }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
  if (!res.ok) throw new ApiError(data.error || data.message || 'Upload failed. Please try again.', res.status)
  return data as T
}

/* ─────────── session + overview */
export async function getMe(): Promise<Me> {
  let r: { user: Me } | Me
  try {
    r = await call<{ user: Me } | Me>(STAFF.me)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new Error(`Your server has no ${STAFF.me} route yet. Turn on demo mode (VITE_USE_MOCK=true in .env) to preview the console, or add the staff routes to your backend.`)
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) throw new Error('Your session has expired, or this account is not a staff account. Please sign in again.')
    throw e
  }
  const me = ('user' in r ? r.user : r) as Me
  const role = normalizeRole(me.role)
  // accept any spelling the server uses (super_admin, superadmin, Super Admin …)
  const fixed: Role = role === 'superadmin' ? 'super_admin' : role === 'director' ? 'director' : 'agent'
  return { ...me, role: fixed }
}
export const getOverview = () => call<Overview>(STAFF.overview)
export const listStaff = async () => (await call<{ rows: StaffMember[] }>(STAFF.team)).rows

/* ─────────── members */
export const listMembers = (q: MemberQuery) => call<{ rows: Member[]; total: number; pages: number }>(`${STAFF.members}${qs({ ...q })}`)
export const memberAction = async (a: MemberAction, id: number, amount?: number) => { await post(STAFF.member(id, a), amount === undefined ? {} : { amount }) }

/* ─────────── transactions */
export const listTransactions = (q: TxnQuery) => call<TxnPage>(`${STAFF.transactions}${qs({ ...q })}`)

/* ─────────── withdrawals */
export const listWithdrawals = async (status: WdStatus | 'all') => (await call<{ rows: Withdrawal[] }>(`${STAFF.withdrawals}${qs({ status })}`)).rows
export const withdrawalAction = async (id: number, act: 'approve' | 'reject') => { await post(STAFF.withdrawal(id, act)) }

/* ─────────── complaints */
export const listTickets = (status: TicketStatus | 'all', page: number) => call<TicketPage>(`${STAFF.tickets}${qs({ status, page })}`)
export const updateTicket = async (id: number, status: TicketStatus, reply: string) => { await post(STAFF.ticket(id), { status, reply }) }
export const pollTickets = (after: number) => call<{ open_count: number; latest: { id: number; customer: string; issue_type: string } | null }>(`${STAFF.ticketPoll}${qs({ after })}`)

/* ─────────── settings */
export const updateProfile = async (name: string, phone: string) => { await post(STAFF.profile, { name: name.trim(), phone }) }
export const changePassword = async (current: string, password: string, confirm: string) => { await post(STAFF.password, { current, password, confirm }) }

/* ─────────── live chat */
export const chatQueue = async (includeEnded = false) => (await call<{ chats: ChatRow[] }>(`${STAFF.chatQueue}${qs({ ended: includeEnded ? 1 : '' })}`)).chats
export const chatStart = async (userId: number) => (await post<{ conv_id: number }>(STAFF.chatStart, { user_id: userId })).conv_id
export const chatClaim = async (id: number) => { await post(STAFF.chat(id, 'claim')) }
export const chatTakeover = async (id: number) => { await post(STAFF.chat(id, 'takeover')) }
export const chatTransfer = async (id: number, toUserId: number, note = '') => { await post(STAFF.chat(id, 'transfer'), { to_user_id: toUserId, note }) }
export const chatEnd = async (id: number) => { await post(STAFF.chat(id, 'end')) }
export const chatClear = async (id: number) => { await post(STAFF.chat(id, 'clear')) }
export const chatRequestRating = async (id: number) => { await post(STAFF.chat(id, 'rating')) }
export const chatMessages = (id: number, after: number) => call<{ conv: ChatConv; messages: ChatMsg[] }>(`${STAFF.chat(id, 'messages')}${qs({ after })}`)
export const chatSync = (id: number, typing: boolean) => call<ChatSync>(`${STAFF.chat(id, 'sync')}${qs({ typing: typing ? 1 : '' })}`)
export const chatCtx = (id: number) => call<ChatCtx>(STAFF.chat(id, 'context'))
export const chatReply = async (id: number, replyTo: number, message: string) => { await post(STAFF.chat(id, 'reply'), { reply_to: replyTo, message }) }
export const chatEdit = async (id: number, msgId: number, text: string) => { await post(STAFF.chat(id, 'edit'), { msg_id: msgId, text }) }
export const chatDelete = async (id: number, msgId: number) => { await post(STAFF.chat(id, 'delete'), { msg_id: msgId }) }
export async function chatSend(id: number, message: string, file?: File) {
  if (!file) { await post(STAFF.chat(id, 'send'), { message }); return }
  const f = new FormData()
  f.append('message', message)
  f.append('file', file)
  await upload(STAFF.chat(id, 'send'), f)
}
