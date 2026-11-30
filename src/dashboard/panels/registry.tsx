// src/dashboard/panels/registry.tsx
// Maps every dashboard link (PanelId in ../actions) to the screen it opens.
import { Suspense, lazy, type ComponentType, type ReactNode } from 'react'
import { META, type PanelId } from '../actions'
import NotificationsPanel from './NotificationsPanel'
import SendMoneyPanel from './SendMoneyPanel'
import { AddMoneyPanel, AllActionsPanel, ComingSoon, PlansPanel, ProfilePanel } from './SimplePanels'

/* Big screens load only when they are opened, so the dashboard itself stays fast. */
const AirtimePanel = lazy(() => import('./plans/AirtimePanel'))
const DataPanel = lazy(() => import('./plans/DataPanel'))
const CablePanel = lazy(() => import('./plans/CablePanel'))
const ElectricityPanel = lazy(() => import('./plans/ElectricityPanel'))
const ExamPanel = lazy(() => import('./plans/ExamPanel'))
const SmallSmallPanel = lazy(() => import('./plans/SmallSmallPanel'))
const FixedPlanPanel = lazy(() => import('./plans/FixedPlanPanel'))
const SpecialPlanPanel = lazy(() => import('./plans/SpecialPlanPanel'))
const BusinessPlanPanel = lazy(() => import('./plans/BusinessPlanPanel'))
const EmergencyFundPanel = lazy(() => import('./plans/EmergencyFundPanel'))
const EducationPlanPanel = lazy(() => import('./plans/EducationPlanPanel'))
const RentFundPanel = lazy(() => import('./plans/RentFundPanel'))
const ChildPlanPanel = lazy(() => import('./plans/ChildPlanPanel'))
const WithdrawPanel = lazy(() => import('./plans/WithdrawPanel'))
const SupportPanel = lazy(() => import('./plans/SupportPanel'))
const TransactionsPanel = lazy(() => import('./plans/TransactionsPanel'))
const EStatementPanel = lazy(() => import('./plans/EStatementPanel'))

function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ display: 'grid', placeItems: 'center', minHeight: 220, color: '#7b877f', font: '600 13px system-ui, sans-serif' }}>
      Loading…
    </div>
  )
}

const screen = (Panel: ComponentType) => () => (
  <Suspense fallback={<Loading />}>
    <Panel />
  </Suspense>
)

const soon = (id: PanelId) => () => <ComingSoon id={id} />

export const PANELS: Record<PanelId, () => ReactNode> = {
  // Wallet and account
  'add-money': () => <AddMoneyPanel />,
  withdraw: screen(WithdrawPanel),
  'send-money': () => <SendMoneyPanel />,
  transactions: screen(TransactionsPanel),
  'e-statement': screen(EStatementPanel),
  notifications: () => <NotificationsPanel />,
  profile: () => <ProfilePanel />,
  support: screen(SupportPanel),
  plans: () => <PlansPanel />,
  more: () => <AllActionsPanel />,

  // Airtime, data and bills
  airtime: screen(AirtimePanel),
  data: screen(DataPanel),
  cable: screen(CablePanel),
  electricity: screen(ElectricityPanel),
  exam: screen(ExamPanel),

  // Savings plans
  'small-small': screen(SmallSmallPanel),
  'fixed-plan': screen(FixedPlanPanel),
  'special-plan': screen(SpecialPlanPanel),
  'business-plan': screen(BusinessPlanPanel),
  'emergency-fund': screen(EmergencyFundPanel),
  'education-plan': screen(EducationPlanPanel),
  'rent-fund': screen(RentFundPanel),
  'child-plan': screen(ChildPlanPanel),

  // Still coming soon
  loans: soon('loans'),
  rewards: soon('rewards'),
}

export const panelTitle = (id: PanelId) => META[id].label
