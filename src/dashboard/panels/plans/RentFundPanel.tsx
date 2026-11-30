import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Rent Fund — React panel
   Port of rent-fund.php (+ rent-auto-run.php). One plan = one rent cycle
   (what it is for, landlord, amount per deduction, how often, start date and
   a rent TARGET). Auto-save runs on each due date, stops when the target is
   reached, and has a per-plan ON/OFF switch (pause / resume). Manual
   "Add money" is always allowed. Savings are LOCKED until the plan reaches
   its target — then "Withdraw to pay" sends the full amount to the Main
   wallet and completes the plan. A plan can only be cancelled when it has no
   savings or has reached its target.
   Statistics + 6-month chart, FAQ, history → transaction details → receipt
   (share PNG / download PDF), hide-balance, language menu (EN / YO / IG / HA),
   offline banner.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. `processDue` is the same logic as rent-auto-run.php —
   in production the server cron does this, so delete it (and its two calls)
   when you wire the real endpoints into `doCreate / doDeposit / doStatus /
   doWithdraw` and `loadStore`.
   ════════════════════════════════════════════════════════════════════════ */

type Freq = 'daily' | 'weekly' | 'monthly'
type PlanStatus = 'active' | 'paused' | 'cancelled' | 'completed'
type EvType = 'created' | 'paused' | 'resumed' | 'cancelled' | 'deposit' | 'withdrawal' | 'completed' | 'missed'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Plan { id: number; name: string; landlord: string; amount: number; frequency: Freq; startDate: string; target: number; saved: number; status: PlanStatus; nextRun: string | null }
interface Hist { id: number; planId: number; type: EvType; amount: number; planName: string; at: string }
interface Stats { in: number; out: number; n: number; best: number; since: string | null }
interface Store { wallet: number; plans: Plan[]; history: Hist[]; planSeq: number; histSeq: number; st: Stats }
interface Tx { id: string; type: EvType; plan: string; amount: number; date: string }
type RowT = [string, string, ('big' | 'bad')?]
interface ConfirmState { title: string; rows: RowT[]; note?: string; danger?: boolean; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; rows: RowT[]; big?: string; badge?: string; hist?: boolean; bits: Bit[] }

const GOAL_NAME = 'Rent'
const MIN = 100
const MAX_AMOUNT = 10_000_000
const MAX_TARGET = 100_000_000
const FREQS: Freq[] = ['daily', 'weekly', 'monthly']
const PER_MONTH: Record<Freq, number> = { daily: 30, weekly: 4.345, monthly: 1 }
const QUICK = [500, 1000, 2000, 5000, 10000]
const QUICK_DEP = [1000, 5000, 10000, 20000, 50000]
const DEMO_WALLET = 100000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_rent_fund_v1'
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EV: Record<EvType, { ico: string; key: string; in: boolean }> = {
  created: { ico: '📝', key: 'ev_created', in: false },
  paused: { ico: '⏸️', key: 'ev_paused', in: false },
  resumed: { ico: '▶️', key: 'ev_resumed', in: false },
  cancelled: { ico: '⚠️', key: 'ev_cancelled', in: false },
  deposit: { ico: '💰', key: 'ev_deposit', in: true },
  withdrawal: { ico: '💸', key: 'ev_withdrawal', in: false },
  completed: { ico: '🎉', key: 'ev_completed', in: true },
  missed: { ico: '⏰', key: 'ev_missed', in: false },
}

/* ─────────────────────────── copy (EN / YO / IG / HA, straight from the PHP page) */
const RAW: Record<Lang, Record<string, string>> = {
en:{back:'Back',success:'Successful',failed:'Not successful',done:'Done',history:'History',histTitle:'Rent Fund history',close:'Close',noHist:'No history yet. Your deposits will show here.',ev_created:'Plan created',ev_deposit:'Deposit',ev_withdrawal:'Withdrawal',ev_completed:'Completed',ev_missed:'Missed (low balance)',ev_paused:'Paused',ev_resumed:'Resumed',ev_cancelled:'Cancelled',savingsWallet:'Rent savings',totalSaved:'Total saved for rent',mainWallet:'Main wallet',activePlans:'Active plans',hideBal:'Hide balance',showBal:'Show balance',anytime:'Your plan saves automatically from your Main wallet. Your rent savings stay locked until a plan reaches the target amount you set. Then tap Withdraw and the money goes straight to your Main wallet to pay your landlord.',withdraw:'Withdraw',stats:'Stats',statsTitle:'Rent Fund statistics',statsNote:'The chart shows your recent deposits.',faq:'FAQ',withdrawTitle:'Withdraw savings',wAmountQ:'How much do you want to collect?',available:'Available to collect',all:'All',wGo:'Withdraw',wTo:'Goes to',wAfter:'Left in savings',wAmount:'Withdraw amount',wNote:'The money will be added to your Main wallet.',confirmWithdraw:'Confirm withdrawal',goalQ:'What is this rent for?',landlordQ:'Landlord (optional)',amountQ:'How much each time?',freqQ:'How often?',startQ:'When should it start?',targetQ:'Rent amount you want to reach (savings stay locked until then)',create:'Start my rent plan',note:'Your plan saves automatically from your Main wallet on each due date, so keep enough balance in it. If the balance is too low, that day is skipped. Your savings are locked until you reach the target above, and auto-saving stops once you do.',sumAmt:'You will save',sumFreq:'Frequency',sumTarget:'Target',sumTime:'Time to target',f_daily:'Daily',f_weekly:'Weekly',f_monthly:'Monthly',autoOn:'Auto-save is ON',autoOff:'Auto-save is OFF',autoNext:'next deduction',autoLow:'Your Main wallet is below the next deduction. Top it up so it is not missed.',autoOffHint:'Create a rent plan below and it will save for you automatically.',addMoney:'Add money',payRent:'Withdraw to pay',lockedMsg:'Locked until you reach your target.',toGo:'to go',readyNoteTitle:'Saved up.',readyNoteBody:'Target reached. Withdraw to send it to your Main wallet and pay your rent.',autoLbl:'Auto-save',autoOnShort:'On',autoOffShort:'Off',autoPaused:'Auto-save is OFF',autoDone:'stopped, target reached',st_ready:'Ready to pay',st_active:'Active',st_paused:'Paused',goal:'target',startedOn:'Started',saved:'saved',recent:'Recent activity',noRecent:'Nothing yet',myPlans:'My rent plans',myPlansShort:'My plans',none:'No rent plan yet. Start your first one below.',cancel:'Cancel',confirm:'Confirm',cancelBtn:'Cancel',confirmCancel:'Cancel this plan?',cCancelWarn:'This stops the plan. You can start a new one any time.',cPlan:'Plan',txTitle:'Transaction Details',txType:'Transaction Type',txPlan:'Plan Name',txId:'Transaction ID',txTime:'Date & time',support:'Customer Support',supportSub:'Any Questions about this transaction?',viewReceipt:'View Receipt',receiptTitle:'Transaction Receipt',orderAmount:'Amount',paymentAmount:'Total Paid',share:'Share',download:'Download',stBalance:'Balance now',stIn:'Total deposited',stOut:'Total withdrawn',stCount:'Number of deposits',stAvg:'Average deposit',stBest:'Biggest deposit',stMonth:'Deposited this month',stSince:'Saving since',stChart:'Deposits in the last 6 months',stNone:'No deposits yet',faqTitle:'How this page works',
q1:'What is the Rent Fund?',a1:'A flexible savings plan for your rent. You choose how much and how often, and it saves automatically from your Main wallet. You can also switch auto-save off any time and top up by hand.',q2:'Is there a deadline?',a2:'No. Plans stay open until you cancel them. The target amount you set is the point where your savings unlock.',q3:'Does the plan take money automatically?',a3:'Yes, when the Auto-save switch is ON. On each due date (daily, weekly or monthly) the amount you chose is deducted from your Main wallet and added to your rent savings. If your Main wallet balance is too low, that day is skipped and shows as Missed in History. We never take a partial amount.',q4:'How do I switch auto-save off?',a4:'Tap the switch on any plan. It turns off and no further deductions happen until you turn it back on. Your saved money is never touched.',q5:'How do I switch auto-save back on?',a5:'Tap the switch again. It turns on and saving resumes from the next due date. Missed days are not back-charged.',q6:'Can I add extra money?',a6:'Yes. Tap Add money on a plan any time, whether auto-save is ON or OFF.',q7:'Can I withdraw any time?',a7:'No. Your savings stay locked until the plan reaches the target amount you set when you created it. Auto-saving stops once the target is reached.',q8:'How do I pay my landlord?',a8:'Once the target is reached, tap Withdraw. The full amount moves to your Main wallet, and you pay from there.',q9:'Can I cancel?',a9:'You can only cancel a plan that has no savings, or one that has reached its target. Otherwise, switch auto-save OFF and keep saving to your target.',
m_saved:'Done! Your rent plan is set up.',m_deposited:'Deposit successful. Money added to your rent plan.',m_paused:'Auto-save is now OFF. Your saved money stays.',m_resumed:'Auto-save is now ON. Next deduction starts from the next due date.',m_cancelled:'Plan cancelled.',m_invalid_amount:'Enter an amount from ₦100 upward.',m_invalid_date:'Choose a start date from today.',m_csrf:'Session expired. Please try again.',m_withdrawn:'Withdrawal successful. Money sent to your Main wallet.',m_insufficient:'Amount is more than your saved rent.',m_invalid_withdraw:'Enter an amount to withdraw.',m_low_balance:'Your Main wallet balance is not enough.',m_wallet_missing:'Main wallet not found. Please contact support.',m_target_missing:'That rent plan no longer exists.',m_invalid_target:'Enter the rent amount you want to reach. It must be at least your saving amount.',m_locked:'This plan is locked until it reaches its target amount.',m_locked_cancel:'You cannot cancel a plan with savings until it reaches its target amount.',m_error:'Something went wrong. Please try again.',m_none_ready:'No plan has reached its target yet. Your savings stay locked until then.',menu:'Menu',setLang:'Language',netT:'No connection',netM:'Sorry, your network connection failed. Please check your internet and try again.',netBack:'You are back online.',retry:'Retry',procT:'Processing…',procM:'Please wait a moment. Do not close this page.',
cAmount:'Amount',cFreq:'Frequency',firstDeduct:'First deduction',total:'You will save',balNow:'Main wallet now',confirmCreate:'Confirm rent plan',how:'Your plan saves automatically from your Main wallet on each due date. You can switch it off any time.',rcOk:'Withdrawal successful',rcSub:'Your money is now in your Main wallet.',rcFrom:'From',rcFromV:'Rent Fund',rcTo:'To',rcTime:'Time',rcRef:'Reference',rcBal:'Main wallet balance',rcLeft:'Left in plan',depTitle:'Add money',depFor:'For',depGo:'Deposit now',wPlanQ:'Which plan?',wFullAmount:'Full saved amount',viewHist:'View history',wFullNote:'The full saved amount is withdrawn.'},
yo:{back:'Padà',history:'Ìtàn',histTitle:'Ìtàn Owó Ilé',close:'Pa á',noHist:'Kò sí ìtàn síbẹ̀. Àwọn ìfipamọ́ rẹ yóò hàn níbí.',ev_created:'A ṣẹ̀dá ètò',ev_deposit:'Ìfipamọ́',ev_withdrawal:'Ìyọ owó',ev_completed:'Ó parí',ev_missed:'A fò ó',ev_paused:'Ó dúró',ev_resumed:'Ó tún ń lọ',ev_cancelled:'A fagilé',success:'Ó ṣàṣeyọrí',failed:'Kò ṣàṣeyọrí',done:'Ó tán',savingsWallet:'Owó ilé',totalSaved:'Àpapọ̀ owó ilé tí o ti pamọ́',mainWallet:'Àpò owó àkọ́kọ́',activePlans:'Àwọn ètò tó ń lọ',hideBal:'Fi owó pamọ́',showBal:'Fi owó hàn',anytime:'Ètò rẹ máa ń fi owó pamọ́ fúnra rẹ̀ láti àpò rẹ. Owó ilé rẹ yóò wà ní ìdí títí ètò kan yóò fi dé iye tí o fẹ́. Lẹ́yìn náà, tẹ Yọ owó, yóò sì lọ tààrà sí àpò rẹ láti san fún onílé.',withdraw:'Yọ owó',stats:'Ìṣirò',statsTitle:'Ìṣirò Owó Ilé',statsNote:'Àwòrán fi àwọn ìfipamọ́ rẹ hàn.',faq:'Àwọn ìbéèrè',withdrawTitle:'Yọ owó ìfipamọ́',wAmountQ:'Èló ni o fẹ́ gbà?',available:'Owó tí o lè gbà',all:'Gbogbo rẹ̀',wGo:'Yọ owó',wTo:'Yóò lọ sí',wAfter:'Ohun tó kù nínú ìfipamọ́',wAmount:'Iye tí a yọ',wNote:'A ó fi owó náà sí àpò rẹ.',confirmWithdraw:'Jẹ́rìí yíyọ owó',goalQ:'Kí ni owó ilé yìí fún?',landlordQ:'Onílé (àṣàyàn)',amountQ:'Èló ní ìgbà kọ̀ọ̀kan?',freqQ:'Báwo ni ó ṣe máa ṣe déédéé?',startQ:'Ìgbà wo ni yóò bẹ̀rẹ̀?',targetQ:'Iye owó ilé tí o fẹ́ dé (ìfipamọ́ yóò wà ní ìdí títí dé ìgbà yẹn)',create:'Bẹ̀rẹ̀ ètò owó ilé mi',note:'Ètò rẹ máa ń fi owó pamọ́ fúnra rẹ̀ láti àpò rẹ ní ọjọ́ kọ̀ọ̀kan, nítorí náà jẹ́ kí owó tó wà nínú rẹ̀. Tí owó bá kò tó, a ó fò ọjọ́ náà. Ìfipamọ́ rẹ yóò wà ní ìdí títí o fi dé iye tí o fẹ́, ìfipamọ́ aládàáṣe yóò sì dá dúró nígbà tí o bá dé.',sumAmt:'Ìwọ yóò fi pamọ́',sumFreq:'Ìgbà',sumTarget:'Àfojúsùn',sumTime:'Àkókò láti dé àfojúsùn',f_daily:'Lójoojúmọ́',f_weekly:'Lọ́sọ̀ọ̀sẹ̀',f_monthly:'Lóṣooṣù',autoOn:'Ìfipamọ́ aládàáṣe ń ṣiṣẹ́',autoOff:'Ìfipamọ́ aládàáṣe kò ṣiṣẹ́',autoNext:'ìyọkúrò tó kàn',autoLow:'Owó inú àpò rẹ kò tó fún ìyọkúrò tó kàn. Fi kún un kí ó má bàa fò ó.',autoOffHint:'Ṣẹ̀dá ètò owó ilé ní ìsàlẹ̀, yóò sì máa fi owó pamọ́ fún ọ fúnra rẹ̀.',addMoney:'Fi owó kún un',payRent:'Yọ owó láti san',lockedMsg:'Ó wà ní ìdí títí o fi dé àfojúsùn rẹ.',toGo:'ló kù',readyNoteTitle:'Ó ti dé.',readyNoteBody:'Àfojúsùn dé. Yọ owó láti fi ránṣẹ́ sí àpò rẹ kí o sì san owó ilé rẹ.',autoLbl:'Ìfipamọ́ aládàáṣe',autoOnShort:'Ṣiṣẹ́',autoOffShort:'Dúró',autoPaused:'Ìfipamọ́ aládàáṣe kò ṣiṣẹ́',autoDone:'ó dúró, àfojúsùn dé',st_ready:'Ṣetán láti san',st_active:'Ń ṣiṣẹ́',st_paused:'Ó dúró',goal:'àfojúsùn',startedOn:'Bẹ̀rẹ̀',saved:'tí a pamọ́',recent:'Ìgbòkègbodò àìpẹ́',noRecent:'Kò sí nǹkan síbẹ̀',myPlans:'Àwọn ètò owó ilé mi',myPlansShort:'Àwọn ètò mi',none:'Kò sí ètò owó ilé síbẹ̀. Bẹ̀rẹ̀ èyí àkọ́kọ́ rẹ nísàlẹ̀.',cancel:'Fagilé',confirm:'Jẹ́rìí',cancelBtn:'Fagilé',confirmCancel:'Fagilé ètò yìí?',cCancelWarn:'Èyí yóò dá ètò náà dúró. O lè bẹ̀rẹ̀ tuntun nígbàkigbà.',cPlan:'Ètò',txTitle:'Awọn alaye Iṣowo',txType:'Iru Iṣowo',txPlan:'Orukọ Eto',txId:'ID Iṣowo',txTime:'Ọjọ & akoko',support:'Itenile Olumulo',supportSub:'Ni ibeere eyikeyi nipa iṣowo yii?',viewReceipt:'Wo Risiti',receiptTitle:'Risiti Iṣowo',orderAmount:'Iye Eto',paymentAmount:'Lapapọ Ti San',share:'Pin',download:'Gba lati ori ẹrọ',stIn:'Àpapọ̀ tí a fi pamọ́',stOut:'Àpapọ̀ tí a yọ',stCount:'Iye ìfipamọ́',stAvg:'Ìfipamọ́ àárín',stBest:'Ìfipamọ́ tó tóbi jù',stMonth:'Tí a fi pamọ́ oṣù yìí',stSince:'Ń fi pamọ́ láti',stChart:'Ìfipamọ́ oṣù mẹ́fà tó kọjá',stNone:'Kò sí ìfipamọ́ síbẹ̀',faqTitle:'Bí ojú-ìwé yìí ṣe ń ṣiṣẹ́',
q1:'Kí ni Owó Ilé?',a1:'Ètò ìfipamọ́ tó rọrùn fún owó ilé rẹ. O yan iye tí o fẹ́ àti ìgbà mélòó, yóò sì máa fi owó pamọ́ fúnra rẹ̀ láti àpò rẹ. O tún lè dá ìfipamọ́ aládàáṣe dúró nígbàkigbà kí o sì fi owó kún un ní ọwọ́.',q2:'Ṣé ọjọ́ àkókò wà?',a2:'Rárá. Àwọn ètò máa ń wà ní ṣíṣí títí o fi fagilé wọn. Iye tí o yàn ni àfojúsùn tí ìfipamọ́ rẹ yóò ṣí.',q3:'Ṣé ètò náà máa ń yọ owó fúnra rẹ̀?',a3:'Bẹ́ẹ̀ ni, nígbà tí ìyípadà ìfipamọ́ aládàáṣe bá wà ní Ọ̀nà (ON). Ní ọjọ́ kọ̀ọ̀kan (lójoojúmọ́, lọ́sọ̀ọ̀sẹ̀ tàbí lóṣooṣù) iye tí o yàn ni a ó yọ láti àpò rẹ, a ó sì fi kún ìfipamọ́ owó ilé rẹ. Tí owó inú àpò rẹ bá kò tó, a ó fò ọjọ́ náà, yóò sì hàn bí A fò ó nínú Ìtàn. A kì í yọ owó díẹ̀.',q4:'Báwo ni mo ṣe lè dá ìfipamọ́ aládàáṣe dúró?',a4:'Tẹ ìyípadà lórí ètò kankan. Yóò dúró, kò sì sí ìyọkúrò mìíràn títí o fi tún tan-an. Owó tí o ti fi pamọ́ kì í ṣe é.',q5:'Báwo ni mo ṣe lè tún ìfipamọ́ aládàáṣe tan-an?',a5:'Tẹ ìyípadà náà lẹ́ẹ̀kan sí i. Yóò tan-an, ìfipamọ́ yóò sì tún bẹ̀rẹ̀ láti ọjọ́ tó kàn. A kì í gba owó àwọn ọjọ́ tí a fò.',q6:'Ṣé mo lè fi owó kún un?',a6:'Bẹ́ẹ̀ ni. Tẹ Fi owó kún un lórí ètò nígbàkigbà, yálà ìfipamọ́ aládàáṣe wà ní Ọ̀nà tàbí kò sí.',q7:'Ṣé mo lè yọ owó nígbàkigbà?',a7:'Rárá. Ìfipamọ́ rẹ yóò wà ní ìdí títí ètò yóò fi dé iye tí o yàn nígbà tí o ṣẹ̀dá rẹ̀. Ìfipamọ́ aládàáṣe yóò dá dúró nígbà tí àfojúsùn bá dé.',q8:'Báwo ni mo ṣe máa san fún onílé mi?',a8:'Nígbà tí àfojúsùn bá dé, tẹ Yọ owó. Àpapọ̀ yóò lọ sí àpò rẹ, kí o sì san owó láti ibẹ̀.',q9:'Ṣé mo lè fagilé?',a9:'O lè fagilé ètò tí kò ní ìfipamọ́ nìkan, tàbí èyí tí ó ti dé àfojúsùn. Bí bẹ́ẹ̀ kọ́, dá ìfipamọ́ aládàáṣe dúró kí o sì máa fi pamọ́ sí àfojúsùn rẹ.',
m_saved:'Ó ti parí! A ti ṣètò owó ilé rẹ.',m_deposited:'Ó ti wọlé. A ti fi owó kún ètò rẹ.',m_paused:'Ìfipamọ́ aládàáṣe ti dúró báyìí. Owó tí o ti fi pamọ́ wà.',m_resumed:'Ìfipamọ́ aládàáṣe ti ń ṣiṣẹ́ báyìí. Ìyọkúrò tó kàn yóò bẹ̀rẹ̀ láti ọjọ́ tó kàn.',m_cancelled:'A ti fagilé ètò náà.',m_invalid_amount:'Tẹ iye owó tó jẹ́ ₦100 tàbí jù bẹ́ẹ̀ lọ.',m_invalid_date:'Yan ọjọ́ ìbẹ̀rẹ̀ láti òní lọ.',m_csrf:'Àkókò ti parí. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',m_withdrawn:'Yíyọ owó ṣàṣeyọrí. A ti fi owó ránṣẹ́ sí àpò rẹ.',m_insufficient:'Owó tí o fẹ́ yọ pọ̀ ju owó ilé rẹ tí o fi pamọ́ lọ.',m_invalid_withdraw:'Tẹ iye owó tí o fẹ́ yọ.',m_low_balance:'Owó inú àpò rẹ kò tó.',m_wallet_missing:'A kò rí àpò rẹ. Jọ̀wọ́ kan sí ìrànlọ́wọ́.',m_target_missing:'Ètò owó ilé yẹn kò sí mọ́.',m_invalid_target:'Tẹ iye owó ilé tí o fẹ́ dé. Ó gbọdọ̀ jẹ́ ìfipamọ́ rẹ.',m_locked:'Ètò yìí wà ní ìdí títí yóò fi dé iye rẹ̀.',m_locked_cancel:'O kò lè fagilé ètò tó ní ìfipamọ́ títí yóò fi dé iye rẹ̀.',m_error:'Nǹkan kan ṣẹlẹ̀. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',menu:'Àtòjọ',setLang:'Èdè',netT:'Kò sí ìsopọ̀',netM:'Má bínú, ìsopọ̀ nẹ́tíwọ́ọ̀kì rẹ ti já. Jọ̀wọ́ ṣàyẹ̀wò íńtánẹ́ẹ̀tì rẹ kí o tún gbìyànjú.',netBack:'O ti padà sórí íńtánẹ́ẹ̀tì.',retry:'Tún gbìyànjú',procT:'À ń ṣe é…',procM:'Jọ̀wọ́ dúró díẹ̀. Má ti ojú ìwé yìí.'},
ig:{back:'Laghachi',history:'Akụkọ',histTitle:'Akụkọ Ego Ụlọ',close:'Mechie',noHist:'Enweghị akụkọ ma. Nchekwa gị ga-egosi ebe a.',ev_created:'Emepụtara atụmatụ',ev_deposit:'Nchekwa',ev_withdrawal:'Mwepụ ego',ev_completed:'Emechara',ev_missed:'Awụgharịrị',ev_paused:'Kwụsịrị',ev_resumed:'Gara n’ihu',ev_cancelled:'Kagburu',success:'Ọ gara nke ọma',failed:'Ọ gaghị nke ọma',done:'Emechara',savingsWallet:'Ego ụlọ',totalSaved:'Ngụkọta ego ụlọ ị chekwara',mainWallet:'Akpa ego isi',activePlans:'Atụmatụ na-aga',hideBal:'Zoo ego',showBal:'Gosi ego',anytime:'Atụmatụ gị na-echekwa ego na-akpaghị aka site na akpa ego gị. Ego ụlọ gị ga-anọ ruo mgbe atụmatụ ruru ego ị setịpụrụ. Mgbe ahụ pịa Wepụ, ego ahụ ga-aga ozugbo na akpa ego gị iji kwụọ onye nwe ụlọ gị ụgwọ.',withdraw:'Wepụ ego',stats:'Ọnụ ọgụgụ',statsTitle:'Ọnụ ọgụgụ Ego Ụlọ',statsNote:'Eserese a na-egosi nchekwa gị.',faq:'Ajụjụ',withdrawTitle:'Wepụ ego echekwara',wAmountQ:'Ego ole ka ị chọrọ iwepụ?',available:'Ego ị nwere ike iwepụ',all:'Ha niile',wGo:'Wepụ',wTo:'Ọ ga-aga na',wAfter:'Ego fọdụrụ',wAmount:'Ego a ga-ewepụ',wNote:'A ga-agbakwunye ego ahụ na akpa ego gị.',confirmWithdraw:'Kwenye mwepụ',goalQ:'Gịnị ka ego ụlọ a bụ maka?',landlordQ:'Onye nwe ụlọ (nhọrọ)',amountQ:'Ego ole oge ọ bụla?',freqQ:'Ugboro ole?',startQ:'Oge ole ka ọ ga-amalite?',targetQ:'Ego ụlọ ị chọrọ iru (nchekwa ga-anọ ruo mgbe ahụ)',create:'Malite atụmatụ ego ụlọ m',note:'Atụmatụ gị na-echekwa ego na-akpaghị aka site na akpa ego gị n’ụbọchị ọ bụla, yabụ debe ego zuru oke n’ime ya. Ọ bụrụ na ego adịghị ala, a ga-ahapụ ụbọchị ahụ. Nchekwa gị ga-anọ ruo mgbe ị ruru ebumnuche ahụ, nchekwa akpaghị aka ga-akwụsịkwa ozugbo ị ruru.',sumAmt:'Ị ga-echekwa',sumFreq:'Oge',sumTarget:'Ebumnuche',sumTime:'Oge iji ruo ebumnuche',f_daily:'Kwa ụbọchị',f_weekly:'Kwa izu',f_monthly:'Kwa ọnwa',autoOn:'Nchekwa akpaghị aka dị',autoOff:'Nchekwa akpaghị aka adịghị',autoNext:'mwepụ na-esote',autoLow:'Akpa ego gị erughi maka mwepụ na-esote. Tinye ego ka ọ ghara ịhapụ.',autoOffHint:'Mepụta atụmatụ ego ụlọ n’okpuru, ọ ga-echekwa maka gị na-akpaghị aka.',addMoney:'Tinye ego',payRent:'Wepụ iji kwụọ ụgwọ',lockedMsg:'Akpọchiri ruo mgbe ị ruru ebumnuche gị.',toGo:'fọdụrụ',readyNoteTitle:'Echekwara.',readyNoteBody:'Ebumnuche eruola. Wepụ iji zipu ya na akpa ego gị ma kwụọ ụgwọ ụlọ gị.',autoLbl:'Nchekwa akpaghị aka',autoOnShort:'Na-arụ ọrụ',autoOffShort:'Kwụsịrị',autoPaused:'Nchekwa akpaghị aka adịghị',autoDone:'kwụsịrị, ebumnuche eruola',st_ready:'Dị njikere ịkwụ ụgwọ',st_active:'Na-arụ ọrụ',st_paused:'Kwụsịrị',goal:'ebumnuche',startedOn:'Malitere',saved:'echekwara',recent:'Ihe na-adịbeghị anya',noRecent:'Enweghị ihe ugbu a',myPlans:'Atụmatụ ego ụlọ m',myPlansShort:'Atụmatụ m',none:'Enweghị atụmatụ ego ụlọ ugbu a. Malite nke mbụ gị n’okpuru.',cancel:'Kagbuo',confirm:'Kwenye',cancelBtn:'Kagbuo',confirmCancel:'Kagbuo atụmatụ a?',cCancelWarn:'Nke a na-akwụsị atụmatụ. Ị nwere ike ịmalite nke ọhụrụ mgbe ọ bụla.',cPlan:'Atụmatụ',txTitle:'Nkọwa Azụmahịa',txType:'Ụdị Azụmahịa',txPlan:'Aha Atụmatụ',txId:'NJ Azụmahịa',txTime:'Ụbọchị & oge',support:'Nkwado Ndị Ahịa',supportSub:'Ajụjụ ọ bụla gbasara azụmahịa a?',viewReceipt:'Lee Akwụkwọ Azụmahịa',receiptTitle:'Akwụkwọ Azụmahịa',orderAmount:'Ego Atụmatụ',paymentAmount:'Ngụkọta Akwụrụ',share:'Kesaa',download:'Budata',stIn:'Ngụkọta echekwara',stOut:'Ngụkọta e wepụrụ',stCount:'Ọnụọgụ nchekwa',stAvg:'Nchekwa ogologo',stBest:'Nchekwa kasị ukwuu',stMonth:'Echekwara n’ọnwa a',stSince:'Na-echekwa kemgbe',stChart:'Nchekwa n’ọnwa isii gara aga',stNone:'Enweghị nchekwa ma',faqTitle:'Ka ibe a si arụ ọrụ',
q1:'Gịnị bụ Ego Ụlọ?',a1:'Atụmatụ nchekwa dị mfe maka ego ụlọ gị. Ị na-ahọrọ ego na ugboro ole, ọ na-echekwa na-akpaghị aka site na akpa ego gị. Ị nwekwara ike ịkwụsị nchekwa akpaghị aka oge ọ bụla wee tinye ego aka.',q2:'Enwere oge?',a2:'Mba. Atụmatụ na-anọgide ruo mgbe ị kagburu ha. Ego ị setịpụrụ bụ ebe nchekwa gị ga-emepe.',q3:'Atụmatụ a na-ewepụ ego na-akpaghị aka?',a3:'Ee, mgbe mgba ọkụ Nchekwa akpaghị aka dị. N’ụbọchị ọ bụla (kwa ụbọchị, kwa izu ma ọ bụ kwa ọnwa), a na-ewepụ ego ị họọrọ na akpa ego gị tinye ya na nchekwa ego ụlọ gị. Ọ bụrụ na akpa ego gị erughi, a na-ahapụ ụbọchị ahụ, ọ na-apụta dị ka Awụgharịrị n’Akụkọ. Anyị anaghị ewepụ obere ego.',q4:'Kedu ka m ga-esi gbanyụọ nchekwa akpaghị aka?',a4:'Pịa mgba ọkụ na atụmatụ ọ bụla. Ọ na-agbanyụ, ọ nweghịkwa mwepụ ọzọ ruo mgbe ị gbanyere ya ọzọ. Ego ị chekwara anaghị emetụ ya aka.',q5:'Kedu ka m ga-esi gbanye nchekwa akpaghị aka ọzọ?',a5:'Pịa mgba ọkụ ahụ ọzọ. Ọ na-agbanye, nchekwa na-amalitekwa site n’ụbọchị na-esote. A naghị akwụ ụgwọ maka ụbọchị ndị a hapụrụ.',q6:'Enwere m ike itinye ego ọzọ?',a6:'Ee. Pịa Tinye ego na atụmatụ oge ọ bụla, ma nchekwa akpaghị aka dị ma ọ bụ na-adịghị.',q7:'Enwere m ike iwepụ ego oge ọ bụla?',a7:'Mba. Nchekwa gị ga-anọ ruo mgbe atụmatụ ruru ego ị setịpụrụ mgbe ị mepụtara ya. Nchekwa akpaghị aka na-akwụsị ozugbo ebumnuche ruru.',q8:'Kedu ka m ga-esi kwụọ onye nwe ụlọ m ụgwọ?',a8:'Ozugbo ebumnuche ruru, pịa Wepụ. Ngụkọta ego na-aga na akpa ego gị, ị na-akwụkwa ụgwọ site ebe ahụ.',q9:'Enwere m ike ịkagbu?',a9:'Ị nwere ike ịkagbu naanị atụmatụ na-enweghị nchekwa, ma ọ bụ nke ruru ebumnuche ya. Ma ọ bụghị ya, gbanyụọ nchekwa akpaghị aka wee nọgide na-echekwa ruo ebumnuche gị.',
m_saved:'Emechala! E setịpụla atụmatụ ego ụlọ gị.',m_deposited:'Ego abanyela n’atụmatụ gị.',m_paused:'Nchekwa akpaghị aka gbanyụrụ. Ego ị chekwara ka dị.',m_resumed:'Nchekwa akpaghị aka gbanyere. Mwepụ na-esote na-amalite site n’ụbọchị na-esote.',m_cancelled:'Akagbuola atụmatụ.',m_invalid_amount:'Tinye ego ₦100 ma ọ bụ karịa.',m_invalid_date:'Họrọ ụbọchị mmalite malite taa.',m_csrf:'Oge agafeela. Biko nwaa ọzọ.',m_withdrawn:'Mwepụ ego gara nke ọma. E zigara ego na akpa ego gị.',m_insufficient:'Ego ị chọrọ iwepụ karịrị ego ụlọ gị echekwara.',m_invalid_withdraw:'Tinye ego ị chọrọ iwepụ.',m_low_balance:'Ego dị na akpa ego gị ezughị.',m_wallet_missing:'Achọtaghị akpa ego gị. Biko kpọtụrụ nkwado.',m_target_missing:'Atụmatụ ego ụlọ ahụ adịkwaghị.',m_invalid_target:'Tinye ego ụlọ ị chọrọ iru. Ọ ga-abụrịrị ego ị na-echekwa.',m_locked:'Akpọchiri atụmatụ a ruo mgbe ọ ruru ego ya.',m_locked_cancel:'Ị nweghị ike ịkagbu atụmatụ nwere nchekwa ruo mgbe ọ ruru ego ya.',m_error:'Ihe adịghị mma mere. Biko nwaa ọzọ.',menu:'Menu',setLang:'Asụsụ',netT:'Enweghị njikọ',netM:'Ndo, njikọ netwọk gị adaala. Biko lelee ịntanetị gị ma nwaa ọzọ.',netBack:'Ị alaghachila n’ịntanetị.',retry:'Nwaa ọzọ',procT:'Na-edozi…',procM:'Biko chere obere oge. Emechila peeji a.'},
ha:{back:'Koma',history:'Tarihi',histTitle:'Tarihin Kuɗin Haya',close:'Rufe',noHist:'Babu tarihi tukuna. Ajiyarka za ta bayyana a nan.',ev_created:'An ƙirƙiri shiri',ev_deposit:'Ajiya',ev_withdrawal:'Cire kuɗi',ev_completed:'An kammala',ev_missed:'An tsallake',ev_paused:'An dakatar',ev_resumed:'An ci gaba',ev_cancelled:'An soke',success:'An yi nasara',failed:'Ba a yi nasara ba',done:'An gama',savingsWallet:'Ajiyar kuɗin haya',totalSaved:'Jimillar kuɗin hayar da ka adana',mainWallet:'Babban walat',activePlans:'Tsare-tsaren da ke gudana',hideBal:'Ɓoye kuɗi',showBal:'Nuna kuɗi',anytime:'Shirinka yana ajiye kuɗi ta atomatik daga babban walat ɗinka. Kuɗin hayarka zai tsaya a kulle har sai shirin ya kai adadin da ka saita. Sannan danna Cire, kuɗin zai tafi kai tsaye zuwa babban walat ɗinka don biyan mai gidanka.',withdraw:'Cire kuɗi',stats:'Kididdiga',statsTitle:'Kididdigar Kuɗin Haya',statsNote:'Jadawalin yana nuna ajiyarka.',faq:'Tambayoyi',withdrawTitle:'Cire kuɗin ajiya',wAmountQ:'Nawa kake so ka karɓa?',available:'Abin da za ka iya karɓa',all:'Duka',wGo:'Cire',wTo:'Zai tafi zuwa',wAfter:'Abin da ya rage a ajiya',wAmount:'Kuɗin da za a cire',wNote:'Za a ƙara kuɗin a babban walat ɗinka.',confirmWithdraw:'Tabbatar da cirewa',goalQ:'Me wannan hayar take don?',landlordQ:'Mai gida (zaɓi)',amountQ:'Nawa kowane lokaci?',freqQ:'Sau nawa?',startQ:'Yaushe zai fara?',targetQ:'Adadin hayar da kake son kaiwa (ajiye zai tsaya a kulle har sai an kai)',create:'Fara tsarin hayata',note:'Shirinka yana ajiye kuɗi ta atomatik daga babban walat ɗinka a kowace rana, don haka ka tabbatar akwai isasshen kuɗi a ciki. Idan kuɗin bai isa ba, an tsallake ranar. Ajiyarka za ta tsaya a kulle har sai ka kai adadin da ke sama, kuma ajiya ta atomatik za ta tsaya da zarar ka kai.',sumAmt:'Za ka adana',sumFreq:'Sau nawa',sumTarget:'Manufa',sumTime:'Lokaci don kaiwa manufa',f_daily:'Kullum',f_weekly:'Mako-mako',f_monthly:'Wata-wata',autoOn:'Ajiya ta atomatik tana kunne',autoOff:'Ajiya ta atomatik a kashe',autoNext:'cire na gaba',autoLow:'Babban walat ɗinka bai isa ba don cire na gaba. Ƙara kuɗi don kada a tsallake.',autoOffHint:'Ƙirƙiri tsarin hayar a ƙasa kuma zai ajiye maka ta atomatik.',addMoney:'Ƙara kuɗi',payRent:'Cire don biya',lockedMsg:'An kulle har sai ka kai manufarka.',toGo:'ya rage',readyNoteTitle:'An ajiye.',readyNoteBody:'An kai manufa. Cire don aika zuwa babban walat ɗinka kuma ka biya hayar ka.',autoLbl:'Ajiya ta atomatik',autoOnShort:'Kunne',autoOffShort:'Kashe',autoPaused:'Ajiya ta atomatik a kashe',autoDone:'ya tsaya, an kai manufa',st_ready:'A shirye don biya',st_active:'Yana aiki',st_paused:'An dakatar',goal:'manufa',startedOn:'An fara',saved:'an adana',recent:'Ayyukan kwanan nan',noRecent:'Babu komai tukuna',myPlans:'Tsare-tsaren hayata',myPlansShort:'Shirye-shiryena',none:'Babu tsarin haya tukuna. Fara naka na farko a ƙasa.',cancel:'Soke',confirm:'Tabbatar',cancelBtn:'Soke',confirmCancel:'Soke wannan shiri?',cCancelWarn:'Wannan yana dakatar da shirin. Za ka iya fara sabo kowane lokaci.',cPlan:'Shiri',txTitle:'Bayanan Ma\'amala',txType:'Nau\'in Ma\'amala',txPlan:'Sunan Shiri',txId:'ID na Ma\'amala',txTime:'Kwanan wata & Lokaci',support:'Taimakon Abokin Ciniki',supportSub:'Duk wata tambaya game da wannan ma\'amala?',viewReceipt:'Duba Rasit',receiptTitle:'Rasit ɗin Ma\'amala',orderAmount:'Adadin Shiri',paymentAmount:'Jimillar da aka biya',share:'Raba',download:'Zazzage',stIn:'Jimillar da aka ajiye',stOut:'Jimillar da aka cire',stCount:'Adadin ajiya',stAvg:'Matsakaicin ajiya',stBest:'Ajiya mafi girma',stMonth:'An ajiye a wannan watan',stSince:'Ana ajiya tun',stChart:'Ajiya a watanni 6 na ƙarshe',stNone:'Babu ajiya tukuna',faqTitle:'Yadda wannan shafin yake aiki',
q1:'Menene Kuɗin Haya?',a1:'Shiri ne mai sauƙi don kuɗin hayarka. Ka zaɓi nawa da sau nawa, kuma yana ajiye ta atomatik daga babban walat ɗinka. Za ka iya kashe ajiyar ta atomatik kowane lokaci kuma ka ƙara da hannu.',q2:'Akwai ƙayyadadden lokaci?',a2:'A\'a. Shirye-shirye suna buɗe har sai ka soke su. Adadin da ka saita shine inda ajiyarka zata buɗe.',q3:'Shirin yana ɗaukar kuɗi ta atomatik?',a3:'Eh, idan maɓallin Ajiya ta atomatik yana KUNNE. A kowace rana (kullum, mako-mako ko wata-wata) ana cire adadin da ka zaɓa daga babban walat ɗinka a ƙara zuwa ajiyar hayarka. Idan kuɗin babban walat ɗinka bai isa ba, an tsallake ranar kuma ya bayyana a matsayin An tsallake a Tarihi. Ba ma cire wani ɓangare.',q4:'Yaya zan kashe ajiyar ta atomatik?',a4:'Danna maɓallin a kowane shiri. Yana kashewa kuma babu wani cirewa har sai ka sake kunna shi. Ba a taɓa kuɗin da ka ajiye ba.',q5:'Yaya zan sake kunna ajiyar ta atomatik?',a5:'Sake danna maɓallin. Yana kunne kuma ajiya tana dawowa daga ranar da ta gabata. Ba a biyan kuɗin kwanakin da aka tsallake ba.',q6:'Zan iya ƙara kuɗi?',a6:'Eh. Danna Ƙara kuɗi a kan shiri kowane lokaci, ko ajiyar ta atomatik tana KUNNE ko a KASHE.',q7:'Zan iya cire kuɗi kowane lokaci?',a7:'A\'a. Ajiyarka za ta tsaya a kulle har sai shirin ya kai adadin da ka saita lokacin da ka ƙirƙira shi. Ajiyar ta atomatik zata tsaya da zarar an kai manufa.',q8:'Yaya zan biya mai gidana?',a8:'Da zarar an kai manufa, danna Cire. Jimillar kuɗin zai koma babban walat ɗinka, ka kuma biya daga can.',q9:'Zan iya soke?',a9:'Za ka iya soke shirin da ba shi da ajiya, ko wanda ya kai manufarsa. In ba haka ba, kashe ajiyar ta atomatik ka ci gaba da ajiya har zuwa manufarka.',
m_saved:'An gama! An saita tsarin hayarka.',m_deposited:'An saka kuɗi a tsarinka.',m_paused:'Ajiyar ta atomatik yanzu a KASHE. Kuɗin da ka ajiye yana nan.',m_resumed:'Ajiyar ta atomatik yanzu tana KUNNE. Cire na gaba zai fara daga ranar da ta gabata.',m_cancelled:'An soke shirin.',m_invalid_amount:'Shigar da kuɗi daga ₦100 zuwa sama.',m_invalid_date:'Zaɓi ranar farawa daga yau.',m_csrf:'Lokaci ya ƙare. Don Allah sake gwadawa.',m_withdrawn:'An cire kuɗi cikin nasara. An aika kuɗin zuwa babban walat ɗinka.',m_insufficient:'Kuɗin da kake so ya fi kuɗin hayar da ka ajiye.',m_invalid_withdraw:'Shigar da kuɗin da kake son cirewa.',m_low_balance:'Kuɗin babban walat ɗinka bai isa ba.',m_wallet_missing:'Ba a sami babban walat ɗinka ba. Don Allah tuntuɓi tallafi.',m_target_missing:'Wancan tsarin hayar ba ya wanzu.',m_invalid_target:'Shigar da adadin hayar da kake son kaiwa. Dole ne ya zama aƙalla ajiyarka.',m_locked:'An kulle wannan shirin har sai ya kai adadinsa.',m_locked_cancel:'Ba za ka iya soke shirin da ke da ajiya har sai ya kai adadinsa ba.',m_error:'An samu matsala. Don Allah sake gwadawa.',menu:'Menu',setLang:'Harshe',netT:'Babu haɗin intanet',netM:'Yi haƙuri, haɗin hanyar sadarwarka ya kasa. Da fatan a duba intanet ɗinka a sake gwadawa.',netBack:'Ka dawo kan intanet.',retry:'Sake gwadawa',procT:'Ana aiwatarwa…',procM:'Da fatan a jira ɗan lokaci. Kada ka rufe wannan shafin.'}
}

/* strings the PHP page does not define (fall back to English in every language) */
const EXTRA: Record<string, string> = {
  successful: 'Successful', st_completed: 'Completed',
  shareSaved: 'Receipt image saved. Attach it in WhatsApp or your preferred app to share.',
  shareFail: 'Unable to prepare the receipt for sharing. Please try again.',
  pdfFail: 'Could not create the PDF receipt. Please try again.',
}
/* yo / ig / ha in the PHP page do not cover every key — anything missing shows in English */
const DICT: Record<Lang, Record<string, string>> = { en: { ...EXTRA, ...RAW.en }, yo: RAW.yo, ig: RAW.ig, ha: RAW.ha }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const isReady = (p: Plan) => p.target > 0 && p.saved + 0.001 >= p.target

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, plans: [], history: [], planSeq: 0, histSeq: 0, st: { in: 0, out: 0, n: 0, best: 0, since: null } }
}

function addHist(d: Store, planId: number, type: EvType, amount: number, planName: string, at = new Date()) {
  d.histSeq += 1
  d.history.unshift({ id: d.histSeq, planId, type, amount, planName, at: at.toISOString() })
  if (d.history.length > 300) d.history.length = 300
  return d.histSeq
}
function countIn(d: Store, amt: number, at: Date) {
  d.st.in = round2(d.st.in + amt); d.st.n += 1; d.st.best = Math.max(d.st.best, amt)
  if (!d.st.since) d.st.since = at.toISOString()
}

/** monthly step clamped to month length (31st → 28th/30th), same as ra_next() */
function nextStep(d: Date, f: Freq): Date {
  if (f === 'daily') return addDays(d, 1)
  if (f === 'weekly') return addDays(d, 7)
  const first = new Date(d.getFullYear(), d.getMonth() + 1, 1)
  const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), dim))
}
/** first due date strictly after today — missed days are never back-charged */
function advance(from: string, f: Freq, todayStr: string): string {
  let d = parseYmd(from)
  do { d = nextStep(d, f) } while (ymd(d) <= todayStr)
  return ymd(d)
}

/** = rent-auto-run.php. Mutates the draft. The last deposit is capped to what the target still needs. */
function processDue(d: Store, now: Date): boolean {
  const ts = ymd(now)
  let changed = false
  for (const p of d.plans) {
    if (p.status !== 'active' || !p.nextRun || p.nextRun > ts) continue
    if (p.target > 0 && p.saved >= p.target) continue
    let amount = p.amount
    if (p.target > 0) {
      const remaining = round2(p.target - p.saved)
      if (remaining <= 0) continue
      amount = Math.min(amount, remaining)
    }
    const next = advance(p.nextRun, p.frequency, ts)
    if (d.wallet + 0.001 >= amount) {
      d.wallet = round2(d.wallet - amount)
      p.saved = round2(p.saved + amount)
      addHist(d, p.id, 'deposit', amount, p.name, now)
      countIn(d, amount, now)
    } else addHist(d, p.id, 'missed', amount, p.name, now)
    p.nextRun = next
    changed = true
  }
  return changed
}

function makeBits(): Bit[] {
  if (reduce) return []
  const cols = ['#07552f', '#f4c542', '#0b6840', '#ffe08a', '#e0a800', '#ffffff']
  return Array.from({ length: 44 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 140
    return { x: Math.cos(a) * dist, y: Math.sin(a) * dist * 0.85 + 50, r: Math.random() * 720 - 360, bg: cols[i % cols.length], delay: Math.random() * 0.15, round: i % 3 === 0 }
  })
}

function useCountUp(target: number, off: boolean) {
  const [v, setV] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    if (off || reduce) { setV(target); prev.current = target; return }
    const from = prev.current, t0 = performance.now(), dur = 750
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      setV(from + (target - from) * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(step); else prev.current = target
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, off])
  return v
}

/* ─────────────────────────── tiny UI bits */
function Ic({ size = 16, sw = 2, children }: { size?: number; sw?: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}

function Modal({ open, onClose, title, className = '', closeLabel, children }: { open: boolean; onClose?: () => void; title?: string; className?: string; closeLabel?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose() }
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="rf-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`rf-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="rf-dhead"><h3>{title}</h3>{onClose && <button type="button" className="rf-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`rf-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/* ═══════════════════════════ component */
export default function RentFundPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { toast, openPanel } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'plans' | 'stats' | 'faq' | 'history' | 'deposit' | 'withdraw' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [net, setNet] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const today = sod(new Date())
  const maxStart = useMemo(() => addDays(sod(new Date()), 60), [])

  /* create form */
  const [name, setName] = useState('')
  const [landlord, setLandlord] = useState('')
  const [amount, setAmount] = useState('')
  const [freq, setFreq] = useState<Freq>('weekly')
  const [start, setStart] = useState(ymd(today))
  const [target, setTarget] = useState('')
  const [err, setErr] = useState('')
  /* add money */
  const [dPlan, setDPlan] = useState<number | null>(null)
  const [dAmt, setDAmt] = useState('')
  const [dErr, setDErr] = useState('')
  /* withdraw */
  const [wPlan, setWPlan] = useState<number | null>(null)
  const [wErr, setWErr] = useState('')

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? DICT.en[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence + engine (stands in for the server cron while there is no backend) */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const d = clone(storeRef.current)
    if (processDue(d, new Date())) setStore(d)
  }, [])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('rf-fonts')) return
    const l = document.createElement('link')
    l.id = 'rf-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(l)
  }, [])

  /* connectivity */
  useEffect(() => {
    let timer = 0
    const off = () => setNet('off')
    const on = () => { setNet(n => (n === 'off' ? 'ok' : n)); window.clearTimeout(timer); timer = window.setTimeout(() => setNet(null), 2600) }
    window.addEventListener('offline', off); window.addEventListener('online', on)
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); window.clearTimeout(timer) }
  }, [])
  const guard = () => { if (typeof navigator !== 'undefined' && navigator.onLine === false) { setNet('off'); return false } return true }

  /* menu: close on outside click */
  useEffect(() => {
    if (!menu) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) { setMenu(false); setLangOpen(false) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menu])

  /* recent-activity strip auto-scroll (pauses while touched) */
  useEffect(() => {
    const el = stripRef.current
    if (!el || el.children.length <= 3 || reduce) return
    let hold = false
    const on = () => { hold = true }, off = () => { hold = false }
    const down = ['pointerdown', 'pointerenter', 'touchstart'], up = ['pointerup', 'pointerleave', 'touchend']
    down.forEach(e => el.addEventListener(e, on)); up.forEach(e => el.addEventListener(e, off))
    const id = window.setInterval(() => {
      if (hold) return
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) el.scrollTo({ left: 0, behavior: 'smooth' })
      else el.scrollBy({ left: (el.children[0] as HTMLElement).offsetWidth + 8, behavior: 'smooth' })
    }, 2800)
    return () => { window.clearInterval(id); down.forEach(e => el.removeEventListener(e, on)); up.forEach(e => el.removeEventListener(e, off)) }
  }, [store.history.length])

  /* derived */
  const plans = useMemo(() => store.plans.filter(p => p.status !== 'cancelled').sort((a, b) => b.id - a.id).slice(0, 30), [store.plans])
  const totalSaved = round2(store.plans.reduce((s, p) => s + p.saved, 0))
  const activeCount = store.plans.filter(p => p.status === 'active').length
  const shown = useCountUp(totalSaved, hide)
  const avg = store.st.n ? store.st.in / store.st.n : 0
  const readyPlans = store.plans.filter(p => p.saved > 0 && (p.target === 0 || p.saved + 0.001 >= p.target)).sort((a, b) => b.id - a.id)
  const wSel = readyPlans.find(p => p.id === wPlan) ?? readyPlans[0] ?? null
  const dSel = store.plans.find(p => p.id === dPlan) ?? null

  const auto = useMemo(() => {
    let next: string | null = null, amt = 0
    for (const p of store.plans) {
      if (p.status === 'active' && p.nextRun && (p.target === 0 || p.saved < p.target) && (next === null || p.nextRun < next)) { next = p.nextRun; amt = p.amount }
    }
    return { next, amt }
  }, [store.plans])

  const months = useMemo(() => {
    const now = new Date()
    const buckets: { key: string; label: string; v: number }[] = []
    for (let i = 5; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1)
      buckets.push({ key: `${m.getFullYear()}-${pad(m.getMonth() + 1)}`, label: niceDate(m, { month: 'short' }), v: 0 })
    }
    for (const h of store.history) {
      if (h.type !== 'deposit') continue
      const d = new Date(h.at), b = buckets.find(x => x.key === `${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
      if (b) b.v += h.amount
    }
    return { buckets, max: Math.max(0, ...buckets.map(b => b.v)), month: buckets[5].v }
  }, [store.history])

  /* ───────── api layer (swap these for real endpoints) */
  const finish = (r: { ok: boolean; msg: string; rows?: RowT[]; title?: string; big?: string; badge?: string; hist?: boolean; party?: boolean }) =>
    setResult({ ok: r.ok, title: r.title ?? t(r.ok ? 'success' : 'failed'), msg: r.msg, rows: r.ok ? r.rows ?? [] : [], big: r.big, badge: r.badge, hist: r.hist, bits: r.party ? makeBits() : [] })
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, msg: t('m_' + code) })

  const doCreate = (n: string, ll: string, a: number, f: Freq, s: Date, tg: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      d.planSeq += 1
      d.plans.unshift({ id: d.planSeq, name: n, landlord: ll, amount: a, frequency: f, startDate: ymd(s), target: Math.round(tg), saved: 0, status: 'active', nextRun: ymd(s) })
      addHist(d, d.planSeq, 'created', 0, n, now)
      processDue(d, now) // server cron does this once a day; run it now so a plan starting today shows up straight away
      setStore(d)
      setName(''); setLandlord(''); setAmount(''); setTarget('')
      finish({ ok: true, msg: t('m_saved'), rows: [[t('cAmount'), fmt(a), 'big'], [t('cFreq'), t('f_' + f)], [t('sumTarget'), fmt(tg)], [t('firstDeduct'), niceDate(s, LONG)]], party: true })
    } catch { fail('error') }
  }

  const doDeposit = (id: number, a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const p = d.plans.find(x => x.id === id && (x.status === 'active' || x.status === 'paused'))
      if (!p) return fail('target_missing')
      if (d.wallet + 0.001 < a) return fail('low_balance')
      d.wallet = round2(d.wallet - a)
      p.saved = round2(p.saved + a)
      addHist(d, p.id, 'deposit', a, p.name, now)
      countIn(d, a, now)
      setStore(d)
      setDAmt('')
      finish({ ok: true, msg: t('m_deposited'), rows: [[t('cAmount'), fmt(a), 'big']], party: true })
    } catch { fail('error') }
  }

  const doStatus = (id: number, act: 'pause' | 'resume' | 'cancel') => {
    const d = clone(storeRef.current), p = d.plans.find(x => x.id === id)
    const allowed = act === 'pause' ? ['active'] : act === 'resume' ? ['paused'] : ['active', 'paused']
    if (!p || !allowed.includes(p.status)) return fail('error')
    if (act === 'cancel' && p.saved > 0 && p.target > 0 && p.saved + 0.001 < p.target) return fail('locked_cancel')
    p.status = act === 'pause' ? 'paused' : act === 'resume' ? 'active' : 'cancelled'
    if (act === 'resume') { const td = ymd(new Date()); if (!p.nextRun || p.nextRun < td) p.nextRun = td } // resume from today at the earliest — no catch-up
    addHist(d, p.id, act === 'pause' ? 'paused' : act === 'resume' ? 'resumed' : 'cancelled', p.amount, p.name)
    setStore(d)
    finish({ ok: true, msg: t(act === 'pause' ? 'm_paused' : act === 'resume' ? 'm_resumed' : 'm_cancelled') })
  }

  const doWithdraw = (id: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      const p = d.plans.find(x => x.id === id)
      if (!p) return fail('target_missing')
      const amt = round2(p.saved)
      if (amt < 0.01) return fail('insufficient')
      if (p.target > 0 && amt + 0.001 < p.target) return fail('locked')
      p.saved = 0
      if (p.target > 0 && (p.status === 'active' || p.status === 'paused')) { p.status = 'completed'; p.nextRun = null }
      d.wallet = round2(d.wallet + amt)
      d.st.out = round2(d.st.out + amt)
      addHist(d, p.id, 'withdrawal', amt, p.name, now)
      setStore(d)
      const ref = 'RF' + Array.from({ length: 10 }, () => '0123456789ABCDEF'[Math.floor(Math.random() * 16)]).join('')
      const time = `${niceDate(now, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${now.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}`
      finish({
        ok: true, title: t('rcOk'), msg: t('rcSub'), big: fmt(amt), badge: `✓ ${t('rcTo')} ${t('mainWallet')}`, hist: true, party: true,
        rows: [[t('rcFrom'), t('rcFromV')], [t('txPlan'), p.name], [t('rcTo'), t('mainWallet')], [t('rcTime'), time], [t('rcRef'), ref], [t('rcBal'), fmt(d.wallet)], [t('rcLeft'), fmt(0)]],
      })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const perMonthTxt = () => {
    const a = parseFloat(amount) || 0, g = parseFloat(target) || 0
    if (!(a > 0 && g > 0)) return '—'
    const mo = g / (a * PER_MONTH[freq])
    return mo < 1 ? 'Under a month' : mo < 24 ? `About ${Math.ceil(mo)} month${Math.ceil(mo) > 1 ? 's' : ''}` : `About ${(mo / 12).toFixed(1)} years`
  }

  const onCreate = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(amount) || 0), g = round2(parseFloat(target) || 0)
    if (a < MIN || a > MAX_AMOUNT) return setErr(t('m_invalid_amount'))
    const s = parseYmd(start)
    if (isNaN(+s) || s < today || s > maxStart) return setErr(t('m_invalid_date'))
    if (g < a || g > MAX_TARGET) return setErr(t('m_invalid_target'))
    setErr('')
    const n = name.trim().slice(0, 80) || GOAL_NAME, ll = landlord.trim().slice(0, 120), f = freq
    const rows: RowT[] = [[t('cAmount'), fmt(a)], [t('cFreq'), t('f_' + f)], [t('sumTarget'), fmt(g)], [t('firstDeduct'), niceDate(s, LONG)], [t('balNow'), fmt(store.wallet)]]
    askConfirm({ title: t('confirmCreate'), rows, note: t('how'), onOk: () => runBusy(() => doCreate(n, ll, a, f, s, g)) })
  }

  const openDeposit = (p: Plan) => { setDPlan(p.id); setDAmt(''); setDErr(''); setModal('deposit') }
  const onDeposit = (e: FormEvent) => {
    e.preventDefault()
    if (!guard() || !dSel) return
    const a = round2(parseFloat(dAmt) || 0)
    if (a < MIN || a > MAX_AMOUNT) return setDErr(t('m_invalid_amount'))
    if (a > store.wallet + 0.001) return setDErr(t('m_low_balance'))
    setDErr('')
    setModal(null)
    runBusy(() => doDeposit(dSel.id, a))
  }

  const openWithdraw = (p?: Plan) => { setWPlan(p ? p.id : null); setWErr(''); setModal('withdraw') }
  const onWithdraw = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    if (!wSel) return setWErr(t('m_none_ready'))
    setWErr('')
    const p = wSel
    askConfirm({ title: t('confirmWithdraw'), rows: [[t('txPlan'), p.name], [t('wAmount'), fmt(p.saved), 'big'], [t('wTo'), t('mainWallet')]], note: t('wNote'), onOk: () => runBusy(() => doWithdraw(p.id)) })
  }

  const onToggle = (p: Plan) => { if (guard()) { setModal(null); runBusy(() => doStatus(p.id, p.status === 'active' ? 'pause' : 'resume')) } }
  const onCancel = (p: Plan) => {
    if (!guard()) return
    if (p.saved > 0 && p.target > 0 && !isReady(p)) { setModal(null); return fail('locked_cancel') }
    askConfirm({ title: t('confirmCancel'), rows: [[t('cPlan'), p.name]], note: t('cCancelWarn'), danger: true, onOk: () => runBusy(() => doStatus(p.id, 'cancel')) })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-${h.type.slice(0, 3).toUpperCase()}-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, type: h.type, plan: h.planName, amount: h.amount, date: stamp(h.at) })
    setModal('tx')
  }

  const chooseLang = (l: Lang) => { setLang(l); write('tas_lang', l); setLangOpen(false); setMenu(false) }
  const toggleHide = () => { const n = !hide; setHide(n); write('fp_hide', n ? '1' : '0') }

  /* ───────── receipt export */
  const receiptName = (ext: string) => `TAKE_A_STEP_Receipt_${(tx?.id ?? 'transaction').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`
  const receiptCanvas = async () => {
    if (!receiptRef.current) throw new Error('Receipt not found')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, {
      scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
      onclone: doc => { const el = doc.querySelector('.rf-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
    })
  }
  const saveBlob = (blob: Blob, n: string) => {
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = n; document.body.appendChild(a); a.click(); a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  const shareReceipt = async () => {
    if (!tx) return
    setExporting('share')
    try {
      const canvas = await receiptCanvas()
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png', 1))
      if (!blob) throw new Error('No image')
      const file = new File([blob], receiptName('png'), { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'TAKE A STEP Transaction Receipt', text: 'Transaction receipt from TAKE A STEP.', files: [file] })
      else { saveBlob(blob, receiptName('png')); toast(t('shareSaved')) }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast(t('shareFail'), true)
    } finally { setExporting(null) }
  }
  const downloadReceipt = async () => {
    if (!tx) return
    setExporting('pdf')
    try {
      const canvas = await receiptCanvas()
      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5', compress: true })
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), m = 10
      const ratio = canvas.width / canvas.height
      let w = pw - m * 2, h = w / ratio
      if (h > ph - m * 2) { h = ph - m * 2; w = h * ratio }
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pw - w) / 2, m, w, h, undefined, 'FAST')
      pdf.save(receiptName('pdf'))
    } catch { toast(t('pdfFail'), true) } finally { setExporting(null) }
  }

  const a = parseFloat(amount) || 0
  const g = parseFloat(target) || 0

  /* ═════════ render */
  return (
    <div className="rf">
      <style>{CSS}</style>

      {/* hero */}
      <section className="rf-hero">
        <div className="rf-deco" />
        <div className="rf-top"><span className="rf-tag">{t('savingsWallet')}</span></div>
        <div className="rf-lbl">
          <span>{t('totalSaved')}</span>
          <button type="button" className="rf-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="rf-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="rf-stats">
          <div className="rf-stat"><small>{t('mainWallet')}</small><strong>{mask(store.wallet)}</strong></div>
          <div className="rf-stat"><small>{t('activePlans')}</small><strong>{activeCount}</strong></div>
        </div>
        <div className="rf-auto">
          {auto.next
            ? <>⚡ <b>{t('autoOn')}</b> · <span>{t('autoNext')}</span> <b>{niceDate(parseYmd(auto.next), { weekday: 'short', day: 'numeric', month: 'short' })}</b> (<b>{mask(auto.amt)}</b>)
                {store.wallet + 0.001 < auto.amt && <><br />⚠️ <span>{t('autoLow')}</span></>}</>
            : <>⚡ <b>{t('autoOff')}</b> · <span>{t('autoOffHint')}</span></>}
        </div>
      </section>

      {/* withdraw / stats / faq + my rent plans */}
      <section className="rf-card rf-actions">
        <p className="rf-anytime">{t('anytime')}</p>
        <div className="rf-wbtns">
          <button type="button" className="rf-w-main" onClick={() => openWithdraw()}><Ic size={15} sw={2.2}><path d="M12 5v12M6 11l6 6 6-6M5 20h14" /></Ic><span>{t('withdraw')}</span></button>
          <button type="button" className="rf-w-sec" onClick={() => setModal('stats')}><Ic size={14}><path d="M5 20v-6M12 20V5M19 20v-10" /><path d="M3 20h18" /></Ic><span>{t('stats')}</span></button>
          <button type="button" className="rf-w-sec" onClick={() => setModal('faq')}><Ic size={14}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6M12 17.2h.01" /></Ic><span>{t('faq')}</span></button>
        </div>
        <button type="button" className="rf-plans-btn" onClick={() => setModal('plans')} aria-haspopup="dialog">
          <span className="rf-hic y"><Ic size={16} sw={2.1}><path d="M3 7h18M3 12h18M3 17h18" /></Ic></span>
          <span>{t('myPlans')}</span>
          {plans.length > 0 && <em>{plans.length}</em>}
          <span className="rf-chev"><Ic size={18}><path d="m9 18 6-6-6-6" /></Ic></span>
        </button>
      </section>

      {/* recent activity */}
      <section className="rf-recent">
        <div className="rf-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="rf-none">{t('noRecent')}</div> : (
          <div className="rf-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              return (
                <button type="button" key={h.id} className={`rf-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="rf-it-t"><span>{m.ico}</span><span>{t(m.key)}</span></div>
                  <div className="rf-it-a">{h.amount > 0 ? mask(h.amount) : '—'}</div>
                  <div className="rf-it-d">{niceDate(new Date(h.at), SHORT)}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* create form */}
      <section className="rf-card">
        <form onSubmit={onCreate} autoComplete="off">
          <div className="rf-q">{t('goalQ')}</div>
          <input className="rf-field" type="text" maxLength={80} placeholder='e.g. "Flat 3, Lekki — 2026 rent"' value={name} onChange={e => setName(e.target.value)} />
          <div className="rf-q">{t('landlordQ')}</div>
          <input className="rf-field" type="text" maxLength={120} placeholder="e.g. Mr. Okafor — 0803 000 0000" value={landlord} onChange={e => setLandlord(e.target.value)} />
          <div className="rf-q">{t('amountQ')}</div>
          <div className="rf-money"><b>₦</b><input className="rf-field" type="number" inputMode="numeric" min={MIN} max={MAX_AMOUNT} step={50} required placeholder="1000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="rf-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>
          <div className="rf-q">{t('freqQ')}</div>
          <div className="rf-chips" role="radiogroup">
            {FREQS.map(f => <button type="button" role="radio" aria-checked={freq === f} key={f} className={`rf-chip${freq === f ? ' on' : ''}`} onClick={() => setFreq(f)}>{t('f_' + f)}</button>)}
          </div>
          <div className="rf-q">{t('startQ')}</div>
          <input className="rf-field" type="date" required value={start} min={ymd(today)} max={ymd(maxStart)} onChange={e => { setStart(e.target.value); setErr('') }} />
          <div className="rf-q">{t('targetQ')}</div>
          <div className="rf-money"><b>₦</b><input className="rf-field" type="number" inputMode="numeric" min={MIN} max={MAX_TARGET} step={1} required placeholder="e.g. 800000" value={target} onChange={e => { setTarget(e.target.value); setErr('') }} /></div>

          <div className="rf-sum" aria-live="polite">
            <div className="rf-sum-row"><span>{t('sumAmt')}</span><strong>{a > 0 ? fmt(a) : '—'}</strong></div>
            <div className="rf-sum-row"><span>{t('sumFreq')}</span><strong>{t('f_' + freq)}</strong></div>
            <div className="rf-sum-row"><span>{t('sumTarget')}</span><strong>{g > 0 ? fmt(g) : '—'}</strong></div>
            <div className="rf-sum-row big"><span>{t('sumTime')}</span><strong>{perMonthTxt()}</strong></div>
          </div>
          {err && <div className="rf-err" role="alert">{err}</div>}
          <button className="rf-go" type="submit">{t('create')}</button>
          <p className="rf-note">{t('note')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="rf-m">
          <div className="rf-dd rf-dd-pin" ref={menuRef}>
            <button type="button" className={`rf-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`rf-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="rf-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="rf-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`rf-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="rf-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="rf-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          {/* my rent plans */}
          <Modal open={modal === 'plans'} onClose={() => setModal(null)} title={t('myPlans')} closeLabel={t('close')}>
            <div className="rf-dbody" style={{ paddingTop: 14 }}>
              {plans.length === 0 ? <div className="rf-empty">{t('none')}</div> : plans.map(p => {
                const ready = isReady(p)
                const st = p.status
                const badge = ready && st === 'active' ? 'ready' : st
                const locked = p.target > 0 && !ready && (st === 'active' || st === 'paused')
                const pct = p.target > 0 ? Math.min(100, Math.round((p.saved / p.target) * 100)) : 0
                const left = Math.max(0, p.target - p.saved)
                return (
                  <article key={p.id} className={`rf-plan${ready && st === 'active' ? ' ready' : ''}`}>
                    <div className="rf-plan-top">
                      <span className="rf-emo">🏠</span>
                      <div className="rf-plan-main">
                        <div className="rf-plan-name">{p.name}</div>
                        <div className="rf-plan-sub"><b>{fmt(p.amount)}</b> · <span>{t('f_' + p.frequency)}</span>{p.landlord ? ` · ${p.landlord}` : ''}</div>
                      </div>
                      <span className={`rf-st ${badge}`}>{t('st_' + badge)}</span>
                    </div>
                    <div className="rf-meta">{mask(p.saved)} <span>{t('saved')}</span>{p.target > 0 && <> · <span>{t('goal')}</span> <b>{fmt(p.target)}</b></>} · <span>{t('startedOn')}</span> <b>{niceDate(parseYmd(p.startDate), SHORT)}</b></div>
                    {st === 'active' && (
                      <div className="rf-autoline">⚡ <b>{t('autoOn')}</b> · {fmt(p.amount)} <span>{t('f_' + p.frequency)}</span>
                        {p.nextRun && !ready && <> · <span>{t('autoNext')}</span> <b>{niceDate(parseYmd(p.nextRun), SHORT)}</b></>}
                        {ready && <> · <span>{t('autoDone')}</span></>}</div>
                    )}
                    {st === 'paused' && <div className="rf-autoline off">⏸️ <b>{t('autoPaused')}</b></div>}
                    {locked && (
                      <div className="rf-lock">
                        <div className="rf-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
                        <div className="rf-lock-t">🔒 <span>{t('lockedMsg')}</span> <b>{fmt(left)}</b> <span>{t('toGo')}</span></div>
                      </div>
                    )}
                    {ready && st === 'active' && <div className="rf-ready-note"><b>✅ <span>{t('readyNoteTitle')}</span></b> <span>{t('readyNoteBody')}</span></div>}
                    {(st === 'active' || st === 'paused') && (
                      <div className="rf-acts">
                        <button type="button" className="add" onClick={() => openDeposit(p)}><span>{t('addMoney')}</span></button>
                        {ready && st === 'active' && <button type="button" className="gold" onClick={() => openWithdraw(p)}><span>{t('payRent')}</span></button>}
                        <button type="button" className={`rf-toggle${st === 'active' ? ' on' : ''}`} role="switch" aria-checked={st === 'active'} aria-label={st === 'active' ? 'Auto-save is On, tap to turn Off' : 'Auto-save is Off, tap to turn On'} onClick={() => onToggle(p)}>
                          <span className="rf-toggle-track"><span className="rf-toggle-knob" /></span>
                          <span className="rf-toggle-lbl"><span>{t('autoLbl')}</span>: <b>{t(st === 'active' ? 'autoOnShort' : 'autoOffShort')}</b></span>
                        </button>
                        <button type="button" className="warn" onClick={() => onCancel(p)}>{t('cancel')}</button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </Modal>

          {/* add money */}
          <Modal open={modal === 'deposit' && !!dSel} onClose={() => setModal('plans')} title={t('depTitle')} closeLabel={t('close')}>
            <div className="rf-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={onDeposit} autoComplete="off" noValidate>
                <div className="rf-q" style={{ marginTop: 0 }}>{t('depFor')}: <b>{dSel?.name ?? '—'}</b></div>
                <div className="rf-money"><b>₦</b><input className="rf-field" type="number" inputMode="numeric" min={MIN} max={MAX_AMOUNT} step={50} required placeholder="5000" value={dAmt} onChange={e => { setDAmt(e.target.value); setDErr('') }} /></div>
                <div className="rf-quick">{QUICK_DEP.map(q => <button type="button" key={q} className={parseFloat(dAmt) === q ? 'on' : ''} onClick={() => { setDAmt(String(q)); setDErr('') }}>₦{q.toLocaleString()}</button>)}</div>
                <div className="rf-sum"><div className="rf-sum-row"><span>{t('balNow')}</span><strong>{mask(store.wallet)}</strong></div></div>
                {dErr && <div className="rf-err" role="alert">{dErr}</div>}
                <button className="rf-go" type="submit">{t('depGo')}</button>
              </form>
            </div>
          </Modal>

          {/* withdraw (full amount of a plan that reached its target) */}
          <Modal open={modal === 'withdraw'} onClose={() => setModal(null)} title={t('withdrawTitle')} closeLabel={t('close')}>
            <div className="rf-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={onWithdraw} autoComplete="off" noValidate>
                <div className="rf-q" style={{ marginTop: 0 }}>{t('wPlanQ')}</div>
                <select className="rf-field" value={wSel?.id ?? ''} onChange={e => { setWPlan(Number(e.target.value)); setWErr('') }}>
                  {readyPlans.length === 0 && <option value="">—</option>}
                  {readyPlans.map(p => <option key={p.id} value={p.id}>{p.name} — {fmt(p.saved)}</option>)}
                </select>
                <div className="rf-sum">
                  <div className="rf-sum-row"><span>{t('wFullAmount')}</span><strong>{wSel ? fmt(wSel.saved) : '—'}</strong></div>
                  <div className="rf-sum-row"><span>{t('wTo')}</span><strong>{t('mainWallet')}</strong></div>
                </div>
                {wErr && <div className="rf-err" role="alert">{wErr}</div>}
                <button className="rf-go" type="submit">{t('wGo')}</button>
                <p className="rf-note">{t('wNote')}</p>
              </form>
            </div>
          </Modal>

          {/* stats */}
          <Modal open={modal === 'stats'} onClose={() => setModal(null)} title={t('statsTitle')} closeLabel={t('close')}>
            <div className="rf-dbody" style={{ paddingTop: 16 }}>
              <div className="rf-stgrid">
                <div className="rf-stc wide"><small>{t('stBalance')}</small><strong>{fmt(totalSaved)}</strong></div>
                <div className="rf-stc"><small>{t('stIn')}</small><strong>{fmt(store.st.in)}</strong></div>
                <div className="rf-stc"><small>{t('stOut')}</small><strong>{fmt(store.st.out)}</strong></div>
                <div className="rf-stc"><small>{t('stCount')}</small><strong>{store.st.n}</strong></div>
                <div className="rf-stc"><small>{t('stAvg')}</small><strong>{fmt(avg)}</strong></div>
                <div className="rf-stc"><small>{t('stBest')}</small><strong>{fmt(store.st.best)}</strong></div>
                <div className="rf-stc"><small>{t('stMonth')}</small><strong>{fmt(months.month)}</strong></div>
                <div className="rf-stc wide"><small>{t('stSince')}</small><strong>{store.st.since ? niceDate(new Date(store.st.since), { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</strong></div>
              </div>
              <div className="rf-q" style={{ marginTop: 18 }}>{t('stChart')}</div>
              {months.max > 0 ? (
                <div className="rf-bars">
                  {months.buckets.map(b => (
                    <div className="rf-col" key={b.key}>
                      <b>{b.v > 0 ? `${(b.v / 1000).toFixed(b.v >= 100000 ? 0 : 1)}K` : ''}</b>
                      <i style={{ height: `${Math.max(4, Math.round((b.v / months.max) * 100))}%` }} />
                      <span>{b.label}</span>
                    </div>
                  ))}
                </div>
              ) : <div className="rf-empty">{t('stNone')}</div>}
            </div>
          </Modal>

          {/* faq */}
          <Modal open={modal === 'faq'} onClose={() => setModal(null)} title={t('faqTitle')} closeLabel={t('close')}>
            <div className="rf-dbody">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <details className="rf-faq" key={n} open={n === 1}><summary>{t('q' + n)}</summary><p>{t('a' + n)}</p></details>)}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="rf-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="rf-none">{t('noHist')}</div> : store.history.slice(0, 50).map(h => {
                const m = EV[h.type]
                return (
                  <button type="button" key={h.id} className={`rf-h ${m.in ? 'in' : 'out'}`} onClick={() => openTx(h)}>
                    <span className="rf-h-ico">{m.ico}</span>
                    <div className="rf-h-main"><div className="rf-h-t">{t(m.key)}</div><div className="rf-h-s">{h.planName}</div></div>
                    <div className="rf-h-amt">{h.amount > 0 ? mask(h.amount) : ''}</div>
                    <svg className="rf-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="rf-dbody" style={{ padding: 16 }}>
                <div className="rf-dcard">
                  <div className="rf-dstatus"><span>{t('success')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="rf-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="rf-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="rf-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="rf-drow"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="rf-drow"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="rf-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="rf-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="rf-support" onClick={() => (onSupport ? onSupport() : openPanel('support'))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="rf-go rf-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="rf-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="rf-receipt" ref={receiptRef}>
                  <div className="rf-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="rf-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="rf-r-big">{fmt(tx.amount)}</div>
                  <div className="rf-r-sub">{t('success')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="rf-r-row"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="rf-r-row"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="rf-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="rf-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="rf-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="rf-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="rf-dbody">
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="rf-cnote">{confirm.note}</p>}
                <div className="rf-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t('confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="rf-res">
            <div className="rf-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="rf-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="rf-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`rf-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="rf-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3>
                {result.big && <div className="rf-ramt">{result.big}</div>}
                {result.badge && <div className="rf-rbadge">{result.badge}</div>}
                <p>{result.msg}</p>
                {result.rows.length > 0 && <div className="rf-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>}
                <div className="rf-rbtns">
                  <button type="button" className="rf-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                  {result.hist && <button type="button" className="rf-go rf-outline" onClick={() => { setResult(null); setModal('history') }}>{t('viewHist')}</button>}
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {net && (
            <div className={`rf-net${net === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="rf-net-i">{net === 'ok' ? '✅' : '📡'}</span>
              <div><b>{net === 'ok' ? t('netBack') : t('netT')}</b>{net === 'off' && <span>{t('netM')}</span>}</div>
              {net === 'off' && <button type="button" onClick={() => { if (navigator.onLine) { setNet('ok'); window.setTimeout(() => setNet(null), 2200) } }}>{t('retry')}</button>}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ═══════════════════════════ styles — green & gold, scoped with rf- */
const CSS = `
.rf,.rf-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.rf{max-width:760px;margin:0 auto;padding-bottom:100px}
.rf *,.rf-m *{box-sizing:border-box}
.rf h3,.rf h4,.rf-m h3{margin:0}
.rf button,.rf-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.rf button:focus-visible,.rf-m button:focus-visible,.rf-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.rf-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.rf-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.rf-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.rf-dd{position:relative}
.rf-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.rf-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.rf-burger i,.rf-burger i:before,.rf-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.rf-burger i{position:relative}
.rf-burger i:before,.rf-burger i:after{content:"";position:absolute;left:0}
.rf-burger i:before{top:-6px}.rf-burger i:after{top:6px}
.rf-burger.on{background:var(--yl);border-color:var(--yb)}
.rf-burger.on i{background:transparent}
.rf-burger.on i:before{top:0;transform:rotate(45deg)}
.rf-burger.on i:after{top:0;transform:rotate(-45deg)}
.rf-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.rf-hpanel.open{opacity:1;visibility:visible;transform:none}
.rf-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.rf-hitem:hover{background:var(--p)}
.rf-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.rf-hic.y{background:#fff3cf;color:#8a6200}
.rf-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.rf-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.rf-menu.open{display:grid}
.rf-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.rf-menu button:hover{background:var(--p);color:var(--g)}
.rf-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.rf-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.rf-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.rf-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.rf-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.rf-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.rf-hero>*:not(.rf-deco){position:relative;z-index:1}
.rf-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.rf-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.rf-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.rf-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.rf-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.rf-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.rf-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.rf-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.rf-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rf-stat:first-child strong{color:#ffe08a}
.rf-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.rf-next small{color:#ffffffc9;font-size:11px}
.rf-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.rf-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:rfpulse 2s ease-out infinite}
@keyframes rfpulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.rf-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.rf-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.rf-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.rf-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.rf-anytime:before{content:"💡";flex:none}
.rf-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.rf-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.rf-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.rf-w-main:hover{transform:translateY(-1px)}
.rf-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.rf-w-sec:hover{background:#e0f0e6}

.rf-recent{margin-top:16px}
.rf-rt{margin:0 4px 9px}
.rf-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.rf-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.rf-strip::-webkit-scrollbar{display:none}
.rf-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.rf-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rf-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rf-it.in .rf-it-a{color:#167449}
.rf-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.rf-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.rf-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.rf-h3+.rf-sub+.rf-q{margin-top:0}
.rf-chips{display:flex;flex-wrap:wrap;gap:8px}
.rf-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.rf-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.rf-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.rf-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.rf-money{position:relative}
.rf-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.rf-money .rf-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.rf-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.rf-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.rf-quick button:hover,.rf-quick button.on{background:#ffefba;border-style:solid}
.rf-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.rf-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.rf-sum-row+.rf-sum-row{border-top:1px dashed #e0e9e2}
.rf-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.rf-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.rf-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.rf-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.rf-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.rf-go:hover{transform:translateY(-1px)}
.rf-go.rf-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.rf-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.rf-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.rf-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.rf-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.rf-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.rf-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.rf-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.rf-plan.paused{border-left-color:#d5ddd8;background:#fff}
.rf-plan.completed{border-left-color:#7fa3de}
.rf-plan+.rf-plan{margin-top:10px}
.rf-plan-top{display:flex;align-items:center;gap:10px}
.rf-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.rf-plan-main{min-width:0;flex:1}
.rf-plan-name{font-size:13px;font-weight:800}
.rf-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.rf-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.rf-due{font-size:10px;font-weight:700;color:var(--g)}
.rf-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.rf-st.paused{background:#fff4d9;color:#9b6800}
.rf-st.completed{background:#eaf0fb;color:#2a55a0}
.rf-st.cancelled{background:#fdecea;color:#b42318}
.rf-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.rf-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.rf-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.rf-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rf-pst.gold{background:var(--yl);border-color:var(--yb)}
.rf-pst.gold strong{color:#7a5600}
.rf-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.rf-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.rf-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.rf-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.rf-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.rf-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.rf-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:rfpop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes rfpop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.rf-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.rf-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.rf-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.rf-dbody{overflow-y:auto;padding:6px 18px 20px}
.rf-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.rf-h:hover{background:#f8faf8}
.rf-h:last-child{border-bottom:0}
.rf-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.rf-h.in .rf-h-ico{background:#e8f5ed}
.rf-h-main{min-width:0;flex:1}
.rf-h-t{font-size:12.5px;font-weight:700}
.rf-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.rf-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.rf-h.in .rf-h-amt{color:#167449}
.rf-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.rf-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.rf-crow:last-child{border-bottom:0}
.rf-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.rf-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.rf-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.rf-cbtns{display:flex;gap:10px;margin-top:18px}
.rf-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.rf-cbtns .no{background:#f0f3f0;color:#4f5d54}
.rf-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.rf-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.rf-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.rf-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.rf-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.rf-csub{margin-top:5px;color:var(--muted);font-size:12px}

.rf-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.rf-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.rf-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.rf-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:rfbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.rf-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.rf-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:rfpulse2 1.6s .5s ease-out 2}
.rf-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes rfpulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.rf-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:rfdraw .45s .25s ease forwards}
@keyframes rfdraw{to{stroke-dashoffset:0}}
@keyframes rfbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.rf-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.rf-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.rf-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.rf-rbtns{width:100%}
.rf-res .rf-go{margin-top:18px}
.rf-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.rf-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:rfconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes rfconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.rf-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:rfspin .9s linear infinite}
@keyframes rfspin{to{transform:rotate(360deg)}}

.rf-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:rfnet .3s ease}
.rf-net.ok{border-color:#cfe8d8}
.rf-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.rf-net.ok .rf-net-i{background:#e8f5ed}
.rf-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.rf-net b{display:block;color:#b42318;font-size:12.5px}
.rf-net.ok b{color:#126b3f}
.rf-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes rfnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.rf-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.rf-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.rf-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.rf-stat-card.green{background:var(--p);border-color:#d6e8dc}
.rf-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.rf-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.rf-stat-card.gold strong{color:#7a5600}
.rf-stat-card.green strong{color:var(--g)}
.rf-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.rf-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.rf-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.rf-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.rf-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.rf-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.rf-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.rf-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.rf-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.rf-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.rf-chart-bar.current .rf-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.rf-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.rf-chart-bar.current .rf-chart-lbl{color:var(--g);font-weight:800}
.rf-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.rf-chart-bar:hover .rf-chart-tip,.rf-chart-bar.sel .rf-chart-tip{opacity:1}

.rf-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.rf-faq:last-child{border-bottom:0}
.rf-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.rf-faq summary::-webkit-details-marker{display:none}
.rf-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.rf-faq[open] summary:after{content:"−"}
.rf-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.rf-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.rf-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.rf-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.rf-drow span:first-child{color:#8b968f}
.rf-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.rf-drow.total strong{color:var(--g);font-size:14.5px}
.rf-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.rf-support:hover{background:#f8faf8}
.rf-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.rf-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.rf-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.rf-support>svg{color:#cbd5cd}

.rf-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.rf-receipt:before,.rf-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.rf-receipt:before{left:-6px;background-position:right 0}
.rf-receipt:after{right:-6px}
.rf-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.rf-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.rf-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.rf-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.rf-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.rf-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.rf-r-row:last-child{border-bottom:0}
.rf-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.rf-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.rf-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.rf-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.rf-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .rf-modal{padding:16px}
  .rf-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .rf-res{max-width:none}
  .rf-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .rf-card{padding:15px;border-radius:20px}
  .rf-hero{padding:16px 15px 17px;border-radius:20px}
  .rf-wbtns{grid-template-columns:1fr 1fr}
  .rf-w-main{grid-column:1/-1}
  .rf-it{flex-basis:calc((100% - 10px)/2)}
  .rf-fab span{display:none}
  .rf-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .rf-pstats{grid-template-columns:1fr 1fr}
  .rf-pstats .rf-pst:last-child{grid-column:1/-1}
  .rf-big{font-size:27px}
  .rf-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.rf *,.rf-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.rf-conf{display:none}}

/* ---- Rent Fund specifics (from rent-fund.php) ---- */
.rf-auto{margin-top:16px;padding:11px 13px;border-radius:14px;background:#ffffff14;border:1px solid #ffffff10;font-size:11.5px;font-weight:600;color:#ffffffc9;line-height:1.6}
.rf-auto b{color:var(--y)}
.rf-plans-btn{position:relative;display:flex;align-items:center;gap:11px;width:100%;min-height:52px;margin-top:10px;padding:0 12px;border:1px solid var(--line);border-radius:14px;background:#fff;color:var(--ink);font:800 12.5px 'DM Sans',sans-serif;text-align:left;cursor:pointer;box-shadow:0 4px 12px -8px #12301f66;transition:background .15s,border-color .15s}
.rf-plans-btn:hover{background:var(--p);border-color:#d6e8dc}
.rf-plans-btn .rf-hic{width:32px;height:32px;flex:none;border-radius:10px;background:#fff3cf;color:#8a6200}
.rf-plans-btn em{margin-left:auto;min-width:22px;height:22px;display:grid;place-items:center;padding:0 7px;border-radius:99px;background:var(--y);color:#173d28;font:800 11px 'DM Sans',sans-serif;font-style:normal}
.rf-plans-btn .rf-chev{flex:none;color:#cbd5cd;margin-left:auto}
.rf-plans-btn em+.rf-chev{margin-left:0}
.rf-meta{margin-top:10px;font-size:10.5px;color:#66756b;line-height:1.6}
.rf-lock{margin-top:10px;padding:10px 12px;border-radius:10px;background:#f6f9f6;border:1px solid #e3ece6}
.rf-lock-t{margin-top:8px;color:#4f5d54;font-size:11px;line-height:1.5}
.rf-ready-note{margin-top:10px;padding:10px 12px;border-radius:10px;background:#fff8e6;color:#7a5600;font-size:11px;line-height:1.55;border:1px solid #f0e0b0}
.rf-autoline{margin-top:10px;padding:8px 11px;border-radius:10px;background:#fff8e6;border:1px solid #f0e0b0;color:#7a5600;font-size:10.5px;line-height:1.5}
.rf-autoline.off{background:#f4f5f4;border-color:#e3e7e4;color:#66756b}
.rf-acts button.rf-toggle{min-height:0}
.rf-toggle{display:inline-flex;align-items:center;gap:9px;padding:6px 12px 6px 6px;border:1px solid var(--line);border-radius:12px;background:#fff;color:#55635a;font:700 11.5px 'DM Sans',sans-serif;cursor:pointer;transition:.15s}
.rf-acts button.rf-toggle{background:#fff;color:#55635a;padding:6px 12px 6px 6px;border-radius:12px;font:700 11.5px 'DM Sans',sans-serif}
.rf-toggle:hover{background:#f6f9f6}
.rf-toggle-track{position:relative;display:inline-block;width:38px;height:22px;border-radius:99px;background:#d5ddd8;transition:background .2s}
.rf-toggle-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0002;transition:left .2s}
.rf-toggle.on,.rf-acts button.rf-toggle.on{border-color:#0b6a3c;background:#e8f5ed;color:#0b6a3c}
.rf-toggle.on .rf-toggle-track{background:var(--g)}
.rf-toggle.on .rf-toggle-knob{left:18px}
.rf-toggle-lbl b{font-weight:800}
.rf-ramt{margin-top:8px;font:800 30px 'Plus Jakarta Sans','DM Sans',sans-serif;letter-spacing:-.04em;color:var(--g)}
.rf-rbadge{display:inline-block;margin-top:8px;padding:5px 12px;border-radius:99px;background:#e8f5ed;color:#126b3f;font-size:11px;font-weight:800}
.rf-stgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}
.rf-stc{padding:12px;border:1px solid var(--line);border-radius:14px;background:#f6f9f6;min-width:0}
.rf-stc small{display:block;font-size:10px;color:var(--muted)}
.rf-stc strong{display:block;margin-top:4px;font:800 14px 'Plus Jakarta Sans','DM Sans',sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rf-stc.wide{grid-column:1/-1}
.rf-col{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:5px;min-width:0}
.rf-col i{display:block;width:100%;max-width:36px;border-radius:7px 7px 3px 3px;background:linear-gradient(180deg,#0b6840,#07552f);min-height:3px}
.rf-col span{font-size:9.5px;color:var(--muted);font-weight:600}
.rf-col b{font-size:8.5px;color:var(--ink);font-weight:700;white-space:nowrap}
.rf-confetti{position:fixed;inset:0;z-index:500;pointer-events:none;overflow:hidden}
.rf-confetti i{position:absolute;top:-14px;width:8px;height:12px;border-radius:2px;opacity:.95;animation:rfconf linear forwards}
@media(prefers-reduced-motion:reduce){.rf *,.rf-modal *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.rf-confetti{display:none}}
.rf-bars{display:flex;align-items:flex-end;gap:8px;height:120px;margin-top:10px;padding-top:6px}
.rf-faq p{white-space:pre-line}
select.rf-field{appearance:auto}
`
