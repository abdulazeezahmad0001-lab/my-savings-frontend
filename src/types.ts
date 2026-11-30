/** Shapes the backend sends. If your Node API uses other names, change them in ONE place: src/api.ts. */
export type Member = {
  id: number | string
  full_name: string
  username?: string
  email: string
  phone?: string
  avatar?: string
  role?: string
}

export type VirtualAccount = { account_number: string; bank_name?: string; account_name?: string }

export type Txn = {
  id: string | number
  label: string
  amount: number
  type: 'in' | 'out'
  status: 'completed' | 'pending' | 'failed'
  date: string
}

export type Summary = {
  user: Member
  wallet: { balance: number; virtual_account?: VirtualAccount | null }
  plans: { fixed: number; special: number; child: number }
  transactions: Txn[]
  unread: number
}

export type Notice = { id: number; title: string; message: string; type: string; time: string; read: boolean }

export type Recipient = { id: number; name: string; username?: string; phone?: string; avatar?: string }

export type TransferResult = {
  reference: string
  amount: string
  balance: string
  recipient: Recipient
}

export type RegisterResult = {
  success: boolean
  message?: string
  errors?: Record<string, string>
  token?: string
  user?: Member
  virtual_account?: VirtualAccount | null
  virtual_account_warning?: string | null
  needs_bvn?: boolean
}
