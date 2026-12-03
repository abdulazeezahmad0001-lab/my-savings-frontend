// src/dashboard/superadmin/types.ts
// Shapes shared by the staff console. Built from exactly what the pages read, so the pages compile as they are.

export type Role = 'agent' | 'director' | 'super_admin'
export const ROLE_LABEL: Record<Role, string> = { agent: 'Agent', director: 'Director', super_admin: 'Super admin' }

/** The signed-in staff member. */
export interface Me { id: number; name: string; email: string; phone: string; role: Role; lastLogin?: string | null }

/** A person on the support team (transfer list, overview). */
export interface StaffMember { id: number; full_name: string; role: Role; avatar?: string | null; email?: string; is_active?: boolean }

/* ─────────── Overview */
export interface Overview {
  stats: { total: number; active: number; inactive: number; verified: number; wallet: number; new30: number }
  signups: { label: string; count: number }[]
  plans: { label: string; value: number }[]
  cashflow: { label: string; in: number; out: number }[]
  activity: { label: string; count: number }[]
  recentUsers: { id: number; full_name: string; avatar?: string | null; email?: string; phone?: string; is_active: boolean; created_at: string }[]
  staff: { id: number; full_name: string; avatar?: string | null; email: string; role: Role; is_active: boolean }[]
}

/* ─────────── Members */
export interface Member {
  id: number; full_name: string; email: string; phone: string; username: string; avatar?: string | null
  email_verified: boolean; is_active: boolean; created_at: string; last_login: string | null
  wallet: number; saved: number; deposits: number; withdrawals: number
}

/* ─────────── Withdrawals */
export type WdStatus = 'pending' | 'approved' | 'rejected'
export interface Withdrawal {
  id: number; full_name: string; email?: string; phone?: string; avatar?: string | null
  amount: number; bank_name: string; account_number: string; account_name: string; status: WdStatus; created_at: string
  /** face-check photos (data URLs) for large withdrawals that are still pending */
  face?: string[]
}

/* ─────────── Transactions */
export interface Txn { id: string | number; date: string; customer: string; label: string; type: string; kind: 'in' | 'out' | 'other'; amount: number; status: string; ref: string }
export interface TxnPage { rows: Txn[]; total: number; pages: number; sumIn: number; sumOut: number; sources: { key: string; label: string }[] }

/* ─────────── Complaints */
export type TicketStatus = 'open' | 'in_progress' | 'resolved'
export interface Ticket {
  id: number; code: string; issue_type: string; customer: string; avatar?: string | null; plan_label: string
  amount: number | null; message: string; admin_reply: string; status: TicketStatus; created_at: string
}
export interface TicketPage { rows: Ticket[]; total: number; pages: number; counts: { open: number; in_progress: number; resolved: number; all: number } }

/* ─────────── Live chat */
export type ChatStatus = 'waiting' | 'active' | 'ended'
export interface ChatRow {
  id: number; user_id: number; subject: string; status: ChatStatus; ticket_code: string
  agent_id: number | null; agent_name: string | null; agent_role?: string | null
  preview: string; last_ts: number; created_ts: number
  customer: string; customer_avatar: string | null; unread: number; mine: boolean; taken_by_other: boolean
}
export interface ChatConv {
  id: number; status: ChatStatus; subject: string; ticket: string; customer: string; customer_avatar: string | null; user_id: number
  agent_id: number | null; agent_name: string | null; agent_role: string | null; mine: boolean; user_typing: boolean
}
export interface ChatQuote { id: number; name: string; text: string }
export interface ChatFile { name: string; size: number; mime: string; img: boolean; url: string }
export interface ChatMsg {
  id: number; sender: 'user' | 'agent' | 'system'; name: string; role?: string; text: string; ts: number; read?: boolean
  file?: ChatFile | null; mine?: boolean; deleted?: boolean; edited?: boolean; reply?: ChatQuote | null
}
export interface ChatSync {
  typing: boolean; ended: boolean; last_id: number; mine: number[]
  meta: { id: number; deleted: boolean; edited: boolean; text: string | null; reply: ChatQuote | null }[]
}
export interface ChatCtx {
  customer: string; agent: string; ticket: string
  tickets: { code: string; issue: string; plan: string; amount: number | null; ref: string; date: string; note: string; status: TicketStatus }[]
}
