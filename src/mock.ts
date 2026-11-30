import type { Notice, Recipient, RegisterResult, Summary, Txn } from './types'

/** Sample data for VITE_USE_MOCK=true, so you can design and test without the backend. */
type Opts = { method?: 'GET' | 'POST'; body?: unknown }

const wait = (ms = 450) => new Promise((r) => setTimeout(r, ms))

const txns: Txn[] = [
  { id: 1, label: 'Wallet top-up', amount: 20000, type: 'in', status: 'completed', date: '2026-11-06' },
  { id: 2, label: 'Fixed Plan deposit', amount: 5000, type: 'out', status: 'completed', date: '2026-11-05' },
  { id: 3, label: 'Airtime purchase', amount: 500, type: 'out', status: 'completed', date: '2026-11-04' },
  { id: 4, label: 'Transfer received', amount: 3000, type: 'in', status: 'completed', date: '2026-11-02' },
  { id: 5, label: 'Withdrawal', amount: 10000, type: 'out', status: 'pending', date: '2026-10-30' },
]

let balance = 48250
const notices: Notice[] = [
  { id: 1, title: 'Deposit received', message: '₦20,000.00 has been added to your main wallet.', type: 'deposit', time: '2026-11-06', read: false },
  { id: 2, title: 'Welcome to TAKE A STEP', message: 'Start with what you can spare. Every step counts.', type: 'info', time: '2026-11-01', read: true },
]
const members: Recipient[] = [
  { id: 11, name: 'Chioma Nwosu', username: 'chioma_n', phone: '08031234567' },
  { id: 12, name: 'Tunde Adeyemi', username: 'tunde_a', phone: '08127654321' },
  { id: 13, name: 'Fatima Sani', username: 'fatima_s', phone: '07011112222' },
]
const saved: Recipient[] = [members[0]]

const summary = (): Summary => ({
  user: { id: 1, full_name: 'Amaka Okafor', username: 'amaka_o', email: 'amaka@example.com', phone: '08012345678', role: 'member' },
  wallet: { balance, virtual_account: { account_number: '9876543210', bank_name: 'Wema Bank', account_name: 'TAKE A STEP - Amaka Okafor' } },
  plans: { fixed: 85000, special: 32000, child: 15500 },
  transactions: txns,
  unread: notices.filter((n) => !n.read).length,
})

export async function mockApi<T>(path: string, opts: Opts): Promise<T> {
  await wait()
  const [route, query = ''] = path.split('?')
  const body = (opts.body ?? {}) as Record<string, string>

  if (route.endsWith('/send-code')) return { success: true, message: 'Verification code sent (use 123456)' } as T
  if (route.endsWith('/verify-code')) {
    if (body.code !== '123456') throw new Error('Invalid verification code')
    return { success: true, message: 'Email verified successfully' } as T
  }
  if (route.endsWith('/auth/register')) {
    const res: RegisterResult = {
      success: true,
      token: 'mock-token',
      user: { id: 1, full_name: body.full_name, username: body.username, email: body.email, phone: body.phone, role: 'member' },
      virtual_account: body.bvn ? { account_number: '9876543210', bank_name: 'Wema Bank' } : null,
      virtual_account_warning: body.bvn ? null : 'Add your BVN later from your profile to unlock your deposit account.',
    }
    return res as T
  }
  if (route === '/api/dashboard') return summary() as T
  if (route === '/api/notifications') return { notifications: notices, unread: notices.filter((n) => !n.read).length } as T
  if (route.includes('/notifications/') && route.endsWith('/read')) {
    const id = Number(route.split('/')[3])
    const n = notices.find((x) => x.id === id)
    if (n) n.read = true
    return { ok: true } as T
  }
  if (route === '/api/members/search') {
    const term = decodeURIComponent(new URLSearchParams(query).get('term') ?? '').toLowerCase()
    return { users: members.filter((m) => (m.name + (m.username ?? '') + (m.phone ?? '')).toLowerCase().includes(term)) } as T
  }
  if (route === '/api/beneficiaries') {
    if (opts.method === 'POST') {
      const m = members.find((x) => String(x.id) === String(body.beneficiary_id))
      if (m && !saved.some((s) => s.id === m.id)) saved.push(m)
      return { ok: true, message: 'Beneficiary saved.' } as T
    }
    return { users: saved } as T
  }
  if (route === '/api/profile/bvn') {
    if (!/^\d{11}$/.test(String(body.bvn))) throw new Error('BVN must be exactly 11 digits')
    return { ok: true } as T
  }
  if (route === '/api/transfers') {
    const amount = Number(body.amount)
    if (amount > balance) throw new Error('Insufficient main wallet balance.')
    balance -= amount
    const r = members.find((m) => String(m.id) === String(body.recipient_id)) ?? members[0]
    return {
      ok: true,
      reference: 'TAS' + Date.now().toString().slice(-10),
      amount: amount.toFixed(2),
      balance: balance.toFixed(2),
      recipient: r,
    } as T
  }
  throw new Error('Mock route not found: ' + path)
}
