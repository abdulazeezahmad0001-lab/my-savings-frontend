// src/dashboard/actions.ts
import type { IconName } from '../components/Icon'

export type PanelId =
  | 'add-money' | 'withdraw' | 'send-money' | 'loans' | 'transactions' | 'e-statement'
  | 'notifications' | 'profile' | 'support' | 'plans' | 'more'
  | 'small-small' | 'fixed-plan' | 'special-plan' | 'business-plan'
  | 'emergency-fund' | 'education-plan' | 'rent-fund' | 'child-plan'
  | 'airtime' | 'data' | 'cable' | 'electricity' | 'exam' | 'rewards' // VTU, bills and Rewards

export type PanelMeta = { label: string; icon: IconName; blurb: string }

export const META: Record<PanelId, PanelMeta> = {
  'small-small': { label: 'Small Small', icon: 'auto', blurb: 'Save automatically in small amounts, on a schedule you choose.' },
  'fixed-plan': { label: 'Fixed Plan', icon: 'fixed', blurb: 'Lock money away for a set period and build a steady habit.' },
  'special-plan': { label: 'Special Plan', icon: 'star', blurb: 'Save towards one specific target that matters to you.' },
  'business-plan': { label: 'Business / Start-up', icon: 'biz', blurb: 'Set money aside to start or grow your business.' },
  'emergency-fund': { label: 'Emergency Fund', icon: 'shield', blurb: 'Build a safety net for the surprises life brings.' },
  'education-plan': { label: 'Education', icon: 'edu', blurb: 'Prepare for school fees, books and projects.' },
  'rent-fund': { label: 'Rent Fund', icon: 'house', blurb: 'Save a little at a time so rent day is never stressful.' },
  'child-plan': { label: 'My Child Plan', icon: 'kids', blurb: 'Plan ahead for your child\u2019s school fees and future.' },
  loans: { label: 'Loans', icon: 'loan', blurb: 'Check what you qualify for and manage your loans.' },
  transactions: { label: 'Transactions', icon: 'list', blurb: 'Every deposit, withdrawal and transfer in one place.' },
  'e-statement': { label: 'E-statement', icon: 'doc', blurb: 'Get a statement of your account activity.' },
  'add-money': { label: 'Add money', icon: 'plus', blurb: 'Fund your main wallet.' },
  withdraw: { label: 'Withdraw', icon: 'withdraw', blurb: 'Move money from your wallet to your bank account.' },
  'send-money': { label: 'Send money', icon: 'send', blurb: 'Send money to another TAKE A STEP member.' },
  notifications: { label: 'Notifications', icon: 'bell', blurb: 'Deposits, transfers and messages from the team.' },
  profile: { label: 'My account', icon: 'user', blurb: 'Your details and settings.' },
  support: { label: 'Support', icon: 'help', blurb: 'We are here to help you make every step count.' },
  plans: { label: 'My plans', icon: 'fixed', blurb: 'All your savings plans in one place.' },
  more: { label: 'All actions', icon: 'grid', blurb: 'Everything you can do.' },
  
  // NEW: VTU & Rewards
  airtime: { label: 'Buy Airtime', icon: 'plus', blurb: 'Top up any network instantly.' },
  data: { label: 'Buy Data', icon: 'auto', blurb: 'Get fast internet bundles.' },
  cable: { label: 'Cable TV', icon: 'doc', blurb: 'Renew DSTV, GOtv, and Startimes.' },
  electricity: { label: 'Electricity', icon: 'coin', blurb: 'Pay your light bill and get your token.' },
  exam: { label: 'School & Exam', icon: 'edu', blurb: 'Buy JAMB, WAEC, NECO and NABTEB PINs.' },
  rewards: { label: 'My Rewards', icon: 'star', blurb: 'Claim your tokens and refer friends.' },
}

export const VTU_ACTIONS: PanelId[] = ['airtime', 'data', 'cable', 'electricity', 'exam']
export const MAIN_ACTIONS: PanelId[] = ['small-small', 'fixed-plan', 'special-plan', 'business-plan', 'emergency-fund', 'education-plan']
export const MORE_ACTIONS: PanelId[] = ['rent-fund', 'child-plan', 'loans', 'transactions', 'e-statement', 'add-money', 'withdraw', 'send-money', 'support']
export const PLAN_PANELS: PanelId[] = [...MAIN_ACTIONS, 'rent-fund', 'child-plan']
export const HOT: PanelId = 'small-small'