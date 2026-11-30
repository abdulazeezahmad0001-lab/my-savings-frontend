import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Emergency Fund — React panel
   Port of emergency-fund.php: a rainy-day / safety-net account. Deposit from
   the Main wallet now, or set an automatic deduction (daily / weekly /
   monthly), see statistics, and withdraw back to the Main wallet anytime.
   Auto deductions run when the panel opens (the PHP also runs them by cron).
   Pause / resume / cancel, statistics + 6-month chart, FAQ, history →
   transaction details → receipt (share PNG / download PDF), hide-balance,
   language menu (EN / YO / IG / HA), offline banner.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. When the Node/PHP endpoints are ready, replace the
   `doDeposit / doAuto / doStatus / doWithdraw` bodies and `loadStore` with
   fetch calls (and let the server run the deductions).
   ════════════════════════════════════════════════════════════════════════ */

type Freq = 'daily' | 'weekly' | 'monthly'
type AutoStatus = 'active' | 'paused' | 'cancelled'
type EvType = 'deposit' | 'auto' | 'withdrawal' | 'missed' | 'created' | 'paused' | 'resumed' | 'cancelled'
type Lang = 'en' | 'yo' | 'ig' | 'ha'

interface Auto { id: number; amount: number; frequency: Freq; startDate: string; nextRun: string; lastRun: string | null; totalDeducted: number; status: AutoStatus }
interface Hist { id: number; planId: number; type: EvType; amount: number; at: string }
interface Stats { in: number; out: number; n: number; best: number; since: string | null }
interface Store { wallet: number; saved: number; autos: Auto[]; history: Hist[]; autoSeq: number; histSeq: number; st: Stats }
interface Tx { id: string; type: EvType; amount: number; date: string }
type RowT = [string, string, ('big' | 'bad')?]
interface ConfirmState { title: string; rows: RowT[]; note?: string; danger?: boolean; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; rows: RowT[]; bits: Bit[] }

const MIN = 100
const MAX_DEPOSIT = 100_000_000
const MAX_AUTO = 10_000_000
const MAX_PLANS = 10
const FREQS: Freq[] = ['daily', 'weekly', 'monthly']
const QUICK = [1000, 5000, 10000, 20000, 50000]
const DEMO_WALLET = 30000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_emergency_fund_v1'
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EV: Record<EvType, { ico: string; key: string; in: boolean }> = {
  deposit: { ico: '💰', key: 'ev_deposit', in: true },
  auto: { ico: '🔁', key: 'ev_auto', in: true },
  withdrawal: { ico: '💸', key: 'ev_withdrawal', in: false },
  missed: { ico: '⚠️', key: 'ev_missed', in: false },
  created: { ico: '📝', key: 'ev_created', in: false },
  paused: { ico: '⏸️', key: 'ev_paused', in: false },
  resumed: { ico: '▶️', key: 'ev_resumed', in: false },
  cancelled: { ico: '⚠️', key: 'ev_cancelled', in: false },
}

/* ─────────────────────────── copy (EN / YO / IG / HA, straight from the PHP page) */
const RAW: Record<Lang, Record<string, string>> = {
en:{back:'Back',history:'History',histTitle:'Emergency fund history',close:'Close',noHist:'No history yet. Your deposits will show here.',ev_deposit:'Deposit',ev_auto:'Auto deduction',ev_withdrawal:'Withdrawal',ev_missed:'Missed (low wallet)',ev_created:'Auto plan set',ev_paused:'Paused',ev_resumed:'Resumed',ev_cancelled:'Cancelled',success:'Successful',failed:'Not successful',done:'Done',tagEmergency:'Emergency fund',totalSaved:'Saved for emergencies',mainWallet:'Main wallet',activePlans:'Auto plans',hideBal:'Hide balance',showBal:'Show balance',anytime:'You can move your emergency money back to your Main wallet anytime. Tap Withdraw.',withdraw:'Withdraw',stats:'Stats',statsTitle:'Emergency fund statistics',statsNote:'The chart shows how much of your combined money (Emergency fund + Main wallet) is currently sitting in savings.',faq:'FAQ',withdrawTitle:'Withdraw to Main wallet',wAmountQ:'How much do you want to withdraw?',available:'Available in emergency fund',all:'All',wGo:'Withdraw',wTo:'Goes to',wAfter:'Left in emergency fund',wAmount:'Withdraw amount',wNote:'The money will be added to your Main wallet.',confirmWithdraw:'Confirm withdrawal',depHead:'Add money to your emergency fund',depNote:'Money is taken from your Main wallet right away and kept in your Emergency fund. The date is set automatically.',modeNow:'Deposit now',modeAuto:'Auto deduct',depQ:'How much do you want to deposit?',eachQ:'How much each time?',freqQ:'How often?',startQ:'Start date',f_daily:'Daily',f_weekly:'Weekly',f_monthly:'Monthly',amountLbl:'Amount',dateLbl:'Date (automatic)',firstDeduct:'First deduction',cFreq:'Frequency',balNow:'Main wallet now',balAfter:'Main wallet after',total:'You will save',totalEach:'You will save each time',goNow:'Deposit now',goAuto:'Start auto deduct',noteNow:'Money is taken from your Main wallet right away and kept in your Emergency fund. The date is set automatically.',noteAuto:'Money is taken from your Main wallet on each date until you pause or cancel. Keep your wallet funded.',confirmDeposit:'Confirm deposit',confirmAuto:'Confirm auto deduction',myPlans:'My auto deductions',myPlansShort:'My plans',none:'No auto deduction yet. Set one below.',deducted:'deducted so far',nextRun:'Next deduction',pause:'Pause',resume:'Resume',cancel:'Cancel',st_active:'Active',st_paused:'Paused',confirmCancel:'Cancel this auto deduction?',cCancelWarn:'This stops future deductions. Money already saved stays in your Emergency fund.',cPlan:'Plan',recent:'Recent activity',noRecent:'Nothing yet',stBalance:'Balance now',stIn:'Total deposited',stOut:'Total withdrawn',stCount:'Number of deposits',stAvg:'Average deposit',stBest:'Biggest deposit',stMonth:'Deposited this month',stSince:'Saving since',stChart:'Deposits in the last 6 months',stNone:'No deposits yet',faqTitle:'How this page works',q1:'What is the Emergency fund?',a1:'It is a protected savings space for life\'s surprises — job loss, illness, repairs, or any sudden expense. You deposit money from your Main wallet once, or set an automatic deduction (daily, weekly or monthly), and it stays here, untouched by everyday spending.',q2:'Why should I keep an emergency fund?',a2:'• A sudden expense no longer forces you to borrow or sell assets.\n• It protects your goals and your business money from shocks.\n• It gives you peace of mind and financial confidence.\n• A clear record proves you are disciplined and credit-ready.\n• Your money is not locked: withdraw to your Main wallet anytime.\n• Auto deduction builds the habit even on busy days.',q3:'How much should I keep?',a3:'Many people aim for 3 to 6 months of essential expenses. Start small — even ₦1,000 a day becomes ₦30,000 in a month — and build towards your personal target.',q4:'How does auto deduction work?',a4:'Choose the amount, how often and a start date. On each date the amount is taken from your Main wallet into your Emergency fund. If your wallet does not have enough on a date, that deduction is skipped and shown as Missed in History; it tries again on the next date. You can pause or cancel anytime.',q5:'Can I collect my money anytime?',a5:'Yes. Tap Withdraw, enter the amount, and it goes straight back to your Main wallet.',q6:'Where can I see my progress?',a6:'The card at the top shows your total. Tap Statistics for totals and a 6-month chart, and History for every deposit and withdrawal.',confirm:'Confirm',cancelBtn:'Cancel',m_deposited:'Deposit successful. Money added to your Emergency fund.',m_auto_created:'Done! Your auto deduction is set.',m_withdrawn:'Withdrawal successful. Money sent to your Main wallet.',m_paused:'Auto deduction paused.',m_resumed:'Auto deduction resumed.',m_cancelled:'Auto deduction cancelled.',m_invalid_amount:'Enter an amount of ₦100 or more.',m_invalid_date:'Choose a start date from today.',m_invalid_withdraw:'Enter an amount to withdraw.',m_low_balance:'Your Main wallet balance is not enough.',m_insufficient:'Amount is more than your emergency fund balance.',m_nothing:'You have nothing to withdraw yet.',m_wallet_missing:'Main wallet not found. Please contact support.',m_too_many:'You can have up to 10 active auto deductions.',m_csrf:'Session expired. Please try again.',m_error:'Something went wrong. Please try again.',menu:'Menu',setLang:'Language',netT:'No connection',netM:'Sorry, your network connection failed. Please check your internet and try again.',netBack:'You are back online.',retry:'Retry',procT:'Processing…',procM:'Please wait a moment. Do not close this page.',
txTitle:'Transaction Details',txType:'Transaction Type',txPlan:'Plan Name',txId:'Transaction ID',txTime:'Date & time',support:'Customer Support',supportSub:'Any Questions about this transaction?',viewReceipt:'View Receipt',receiptTitle:'Transaction Receipt',orderAmount:'Amount',paymentAmount:'Total Paid',share:'Share',download:'Download'},
yo:{back:'Padà',history:'Ìtàn',histTitle:'Ìtàn àpamọ́ pajawiri',close:'Pa á',noHist:'Kò sí ìtàn síbẹ̀. Àwọn ìfipamọ́ rẹ yóò hàn níbí.',ev_deposit:'Ìfipamọ́',ev_auto:'Ìyọkúrò aládàáṣe',ev_withdrawal:'Ìyọ owó',ev_missed:'A fò ó (owó kò tó)',ev_created:'A ṣètò aládàáṣe',ev_paused:'Ó dúró',ev_resumed:'Ó tún ń lọ',ev_cancelled:'A fagilé',success:'Ó ṣàṣeyọrí',failed:'Kò ṣàṣeyọrí',done:'Ó tán',tagEmergency:'Àpamọ́ pajawiri',totalSaved:'Owó tí a fi pamọ́ fún àwọn pajawiri',mainWallet:'Àpamọ́wọ́ pàtàkì',activePlans:'Àwọn ètò aládàáṣe',hideBal:'Fi owó pamọ́',showBal:'Fi owó hàn',anytime:'O lè gbé owó àpamọ́ pajawiri rẹ padà sí Main wallet rẹ nígbàkigbà. Tẹ Yọ owó.',withdraw:'Yọ owó',stats:'Ìṣirò',faq:'Àwọn ìbéèrè',withdrawTitle:'Yọ owó sí Main wallet',wAmountQ:'Èló ni o fẹ́ yọ?',available:'Owó tó wà nínú àpamọ́ pajawiri',all:'Gbogbo rẹ̀',wGo:'Yọ owó',wTo:'Yóò lọ sí',wAfter:'Ohun tó kù nínú àpamọ́ pajawiri',wAmount:'Iye tí a yọ',wNote:'A ó fi owó náà sí Main wallet rẹ.',confirmWithdraw:'Jẹ́rìí yíyọ owó',depHead:'Fi owó kún àpamọ́ pajawiri rẹ',depNote:'A ó yọ owó láti Main wallet rẹ lẹ́sẹ̀kẹsẹ̀, a ó sì fi pamọ́ sínú àpamọ́ pajawiri rẹ. A máa fi ọjọ́ sí fúnra rẹ̀.',modeNow:'Fi pamọ́ báyìí',modeAuto:'Yọ lọ́nà aládàáṣe',depQ:'Èló ni o fẹ́ fi pamọ́?',eachQ:'Èló ni ìgbà kọ̀ọ̀kan?',freqQ:'Ìgbà mélòó?',startQ:'Ọjọ́ ìbẹ̀rẹ̀',f_daily:'Lójoojúmọ́',f_weekly:'Lọ́sọ̀ọ̀sẹ̀',f_monthly:'Lóṣooṣù',amountLbl:'Iye owó',dateLbl:'Ọjọ́ (a máa fi sí fúnra rẹ̀)',firstDeduct:'Ìyọkúrò àkọ́kọ́',cFreq:'Ìgbà',balNow:'Owó inú Main wallet báyìí',balAfter:'Main wallet lẹ́yìn náà',total:'Ìwọ yóò fi pamọ́',totalEach:'Ìwọ yóò fi pamọ́ ní ìgbà kọ̀ọ̀kan',goNow:'Fi pamọ́ báyìí',goAuto:'Bẹ̀rẹ̀ ìyọkúrò aládàáṣe',noteNow:'A ó yọ owó láti Main wallet rẹ lẹ́sẹ̀kẹsẹ̀, a ó sì fi pamọ́ sínú àpamọ́ pajawiri rẹ. A máa fi ọjọ́ sí fúnra rẹ̀.',noteAuto:'A ó yọ owó láti Main wallet rẹ ní ọjọ́ kọ̀ọ̀kan títí o fi dá a dúró tàbí fagilé. Rí i dájú pé owó wà nínú rẹ̀.',confirmDeposit:'Jẹ́rìí ìfipamọ́',confirmAuto:'Jẹ́rìí ìyọkúrò aládàáṣe',myPlans:'Àwọn ìyọkúrò aládàáṣe mi',myPlansShort:'Àwọn ètò mi',none:'Kò sí ìyọkúrò aládàáṣe síbẹ̀. Ṣètò ọ̀kan nísàlẹ̀.',deducted:'tí a ti yọ títí di báyìí',nextRun:'Ìyọkúrò tó kàn',pause:'Dúró díẹ̀',resume:'Tẹ̀síwájú',cancel:'Fagilé',st_active:'Ń ṣiṣẹ́',st_paused:'Ó dúró',confirmCancel:'Ṣé o fẹ́ fagilé ìyọkúrò aládàáṣe yìí?',cCancelWarn:'Èyí yóò dá àwọn ìyọkúrò tó ń bọ̀ dúró. Owó tí o ti fi pamọ́ yóò wà nínú àpamọ́ pajawiri rẹ.',cPlan:'Ètò',recent:'Ìgbòkègbodò àìpẹ́',noRecent:'Kò sí nǹkan síbẹ̀',stBalance:'Owó tó wà báyìí',stIn:'Àpapọ̀ tí a fi pamọ́',stOut:'Àpapọ̀ tí a yọ',stCount:'Iye ìfipamọ́',stAvg:'Ìfipamọ́ àárín',stBest:'Ìfipamọ́ tó tóbi jù',stMonth:'Tí a fi pamọ́ oṣù yìí',stSince:'Ń fi pamọ́ láti',stChart:'Ìfipamọ́ oṣù mẹ́fà tó kọjá',stNone:'Kò sí ìfipamọ́ síbẹ̀',statsTitle:'Ìṣirò àpamọ́ pajawiri',faqTitle:'Bí ojú-ìwé yìí ṣe ń ṣiṣẹ́',q1:'Kí ni àpamọ́ pajawiri?',a1:'Ó jẹ́ ibi ìfipamọ́ tó ní ààbò fún àwọn ìṣẹ̀lẹ̀ ojijì — pàdánù iṣẹ́, àìsàn, àtúnṣe, tàbí ìnáwó ojijì. O lè fi owó láti Main wallet rẹ pamọ́ lẹ́ẹ̀kan, tàbí kí o ṣètò ìyọkúrò aládàáṣe (lójoojúmọ́, lọ́sọ̀ọ̀sẹ̀ tàbí lóṣooṣù), owó náà yóò sì wà níbí, láìsí ìnáwó ojoojúmọ́ kàn.',q2:'Kí ló fà á tí mo fi gbọdọ̀ ní àpamọ́ pajawiri?',a2:'• Ìnáwó ojijì kò ní fipá mú ọ yá owó tàbí tà ohun-ìní mọ́.\n• Ó ń dáàbò bo àwọn èròǹgbà rẹ àti owó iṣẹ́ òwò rẹ lọ́wọ́ ìpalára.\n• Ó ń fún ọ ní ìbàlẹ̀ ọkàn àti ìgbẹ́kẹ̀lé owó.\n• Àkọsílẹ̀ tó yé kedere fi hàn pé o ní ìwà ìfaradà, ó sì mú ọ yẹ fún gbèsè.\n• A kò tì owó rẹ: o lè yọ ọ́ sí Main wallet rẹ nígbàkigbà.\n• Ìyọkúrò aládàáṣe ń kọ́ ọ ní àṣà ìfipamọ́ kódà ní ọjọ́ tí o bá ń ṣiṣẹ́.',q3:'Èló ni kí n tọ́jú?',a3:'Ọ̀pọ̀ ènìyàn ń gbìyànjú fún oṣù 3 sí 6 ti ìnáwó pàtàkì. Bẹ̀rẹ̀ ní kékeré — kódà ₦1,000 lójoojúmọ́ di ₦30,000 láàrin oṣù kan — kí o sì tẹ̀síwájú sí àfojúsùn rẹ.',q4:'Báwo ni ìyọkúrò aládàáṣe ṣe ń ṣiṣẹ́?',a4:'Yan iye owó, ìgbà mélòó àti ọjọ́ ìbẹ̀rẹ̀. Ní ọjọ́ kọ̀ọ̀kan, a ó yọ owó náà láti Main wallet rẹ sínú àpamọ́ pajawiri rẹ. Tí owó inú àpamọ́wọ́ rẹ kò bá tó ní ọjọ́ kan, a ó fò ìyọkúrò yẹn, yóò sì hàn bí "A fò ó" nínú Ìtàn; a ó tún gbìyànjú ní ọjọ́ tó kàn. O lè dá a dúró tàbí fagilé nígbàkigbà.',q5:'Ṣé mo lè gba owó mi nígbàkigbà?',a5:'Bẹ́ẹ̀ ni. Tẹ Yọ owó, tẹ iye owó, yóò sì padà tààrà sí Main wallet rẹ.',q6:'Níbo ni mo ti lè rí ìlọsíwájú mi?',a6:'Káàdì lókè fi àpapọ̀ rẹ hàn. Tẹ Ìṣirò fún àpapọ̀ àti àwòrán oṣù mẹ́fà, àti Ìtàn fún gbogbo ìfipamọ́ àti yíyọ owó.',confirm:'Jẹ́rìí',cancelBtn:'Fagilé',m_deposited:'Ìfipamọ́ ṣàṣeyọrí. A ti fi owó kún àpamọ́ pajawiri rẹ.',m_auto_created:'Ó parí! A ti ṣètò ìyọkúrò aládàáṣe rẹ.',m_withdrawn:'Yíyọ owó ṣàṣeyọrí. A ti fi owó ránṣẹ́ sí Main wallet rẹ.',m_paused:'A ti dá ìyọkúrò aládàáṣe dúró.',m_resumed:'Ìyọkúrò aládàáṣe tún ń lọ.',m_cancelled:'A ti fagilé ìyọkúrò aládàáṣe.',m_invalid_amount:'Tẹ iye owó tó jẹ́ ₦100 tàbí jù bẹ́ẹ̀ lọ.',m_invalid_date:'Yan ọjọ́ ìbẹ̀rẹ̀ láti òní lọ.',m_invalid_withdraw:'Tẹ iye owó tí o fẹ́ yọ.',m_low_balance:'Owó inú Main wallet rẹ kò tó.',m_insufficient:'Owó náà pọ̀ ju èyí tó wà nínú àpamọ́ pajawiri rẹ lọ.',m_nothing:'O kò ì ní owó láti yọ síbẹ̀.',m_wallet_missing:'A kò rí Main wallet rẹ. Jọ̀wọ́ kan sí ìrànlọ́wọ́.',m_too_many:'O lè ní ìyọkúrò aládàáṣe tó ń ṣiṣẹ́ tó 10.',m_csrf:'Àkókò ti parí. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',m_error:'Nǹkan kan ṣẹlẹ̀. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',menu:'Àtòjọ',setLang:'Èdè',netT:'Kò sí ìsopọ̀',netM:'Má bínú, ìsopọ̀ nẹ́tíwọ́ọ̀kì rẹ ti já. Jọ̀wọ́ ṣàyẹ̀wò íńtánẹ́ẹ̀tì rẹ kí o tún gbìyànjú.',netBack:'O ti padà sórí íńtánẹ́ẹ̀tì.',retry:'Tún gbìyànjú',procT:'À ń ṣe é…',procM:'Jọ̀wọ́ dúró díẹ̀. Má ti ojú ìwé yìí.',txTitle:'Awọn alaye Iṣowo',txType:'Iru Iṣowo',txPlan:'Orukọ Eto',txId:'ID Iṣowo',txTime:'Ọjọ & akoko',support:'Itenile Olumulo',supportSub:'Ni ibeere eyikeyi nipa iṣowo yii?',viewReceipt:'Wo Risiti',receiptTitle:'Risiti Iṣowo',orderAmount:'Iye Eto',paymentAmount:'Lapapọ Ti San',share:'Pin',download:'Gba lati ori ẹrọ'},
ig:{back:'Laghachi',history:'Akụkọ',histTitle:'Akụkọ ego mberede',close:'Mechie',noHist:'Enweghị akụkọ ma. Nchekwa gị ga-egosi ebe a.',ev_deposit:'Nchekwa',ev_auto:'Mwepụ akpaaka',ev_withdrawal:'Mwepụ ego',ev_missed:'Awụgharịrị (ego ezughị)',ev_created:'E setịrị akpaaka',ev_paused:'Kwụsịrị nwa oge',ev_resumed:'Gara n’ihu',ev_cancelled:'Kagburu',success:'Ọ gara nke ọma',failed:'Ọ gaghị nke ọma',done:'Emechara',tagEmergency:'Ego mberede',totalSaved:'Echekwara maka ihe mberede',mainWallet:'Akpa ego bụ isi',activePlans:'Atụmatụ akpaaka',hideBal:'Zoo ego',showBal:'Gosi ego',anytime:'Ị nwere ike ịtụghachi ego mberede gị na Main wallet gị mgbe ọ bụla. Pịa Wepụ.',withdraw:'Wepụ',stats:'Ọnụ ọgụgụ',faq:'Ajụjụ',withdrawTitle:'Wepụ gaa Main wallet',wAmountQ:'Ego ole ka ị chọrọ iwepụ?',available:'Ego dị n’ego mberede',all:'Ha niile',wGo:'Wepụ',wTo:'Ọ ga-aga na',wAfter:'Ego fọdụrụ n’ego mberede',wAmount:'Ego a ga-ewepụ',wNote:'A ga-agbakwunye ego ahụ na Main wallet gị.',confirmWithdraw:'Kwenye mwepụ',depHead:'Tinye ego n’ego mberede gị',depNote:'A ga-ewepụ ego na Main wallet gị ozugbo wee debe ya n’ego mberede gị. A na-etinye ụbọchị n’onwe ya.',modeNow:'Chekwaa ugbu a',modeAuto:'Wepụ akpaaka',depQ:'Ego ole ka ị chọrọ ichekwa?',eachQ:'Ego ole oge ọ bụla?',freqQ:'Oge ole?',startQ:'Ụbọchị mmalite',f_daily:'Kwa ụbọchị',f_weekly:'Kwa izu',f_monthly:'Kwa ọnwa',amountLbl:'Ego',dateLbl:'Ụbọchị (a na-etinye ya n’onwe ya)',firstDeduct:'Mwepụ mbụ',cFreq:'Oge',balNow:'Ego dị na Main wallet ugbu a',balAfter:'Main wallet mgbe nke ahụ gasịrị',total:'Ị ga-echekwa',totalEach:'Ị ga-echekwa oge ọ bụla',goNow:'Chekwaa ugbu a',goAuto:'Malite mwepụ akpaaka',noteNow:'A ga-ewepụ ego na Main wallet gị ozugbo wee debe ya n’ego mberede gị. A na-etinye ụbọchị n’onwe ya.',noteAuto:'A ga-ewepụ ego site na Main wallet gị n’ụbọchị ọ bụla ruo mgbe ị kwụsịrị ma ọ bụ kagbuo. Debe ego n’ime ya.',confirmDeposit:'Kwenye nchekwa',confirmAuto:'Kwenye mwepụ akpaaka',myPlans:'Mwepụ akpaaka m',myPlansShort:'Atụmatụ m',none:'Enweghị mwepụ akpaaka ma. Setịa otu n’okpuru.',deducted:'ewepụrụ ruo ugbu a',nextRun:'Mwepụ na-esote',pause:'Kwụsị nwa oge',resume:'Gaa n’ihu',cancel:'Kagbuo',st_active:'Na-arụ ọrụ',st_paused:'Kwụsịrị nwa oge',confirmCancel:'Kagbuo mwepụ akpaaka a?',cCancelWarn:'Nke a na-akwụsị mwepụ ndị ga-abịa. Ego ị chekwara ga-anọgide n’ego mberede gị.',cPlan:'Atụmatụ',recent:'Ọrụ ndị ọhụrụ',noRecent:'Enweghị ihe ma',stBalance:'Ego dị ugbu a',stIn:'Ngụkọta echekwara',stOut:'Ngụkọta e wepụrụ',stCount:'Ọnụọgụ nchekwa',stAvg:'Nchekwa ogologo',stBest:'Nchekwa kasị ukwuu',stMonth:'Echekwara n’ọnwa a',stSince:'Na-echekwa kemgbe',stChart:'Nchekwa n’ọnwa isii gara aga',stNone:'Enweghị nchekwa ma',statsTitle:'Ọnụ ọgụgụ ego mberede',faqTitle:'Ka ibe a si arụ ọrụ',q1:'Gịnị bụ ego mberede?',a1:'Ọ bụ ebe nchekwa nwere nchebe maka ihe ndị na-atụghị anya — mfu ọrụ, ọrịa, nrụzi, ma ọ bụ mmefu mberede. Ị nwere ike ichekwa ego site na Main wallet gị otu oge, ma ọ bụ setịa mwepụ akpaaka (kwa ụbọchị, kwa izu ma ọ bụ kwa ọnwa), ego ahụ ga-anọ ebe a, n’enweghị mmefu kwa ụbọchị metụtara ya.',q2:'Gịnị kpatara m ji chọọ ego mberede?',a2:'• Mmefu mberede agaghịzi amanye gị ịgbazinye ego ma ọ bụ ree ihe.\n• Ọ na-echebe ebumnobi gị na ego azụmahịa gị pụọ na nsogbu.\n• Ọ na-enye gị obi iru ala na ntụkwasị obi ego.\n• Ndekọ doro anya na-egosi na i nwere ịdị n’usoro ma dị njikere maka kredit.\n• A kpọchighị ego gị: ị nwere ike iwepụ ya gaa Main wallet gị mgbe ọ bụla.\n• Mwepụ akpaaka na-ewulite omume nchekwa ọbụna n’ụbọchị ị na-arụsi ọrụ ike.',q3:'Ego ole ka m kwesịrị idebe?',a3:'Ọtụtụ ndị na-achọ ọnwa 3 ruo 6 nke mmefu dị mkpa. Malite na obere — ọbụna ₦1,000 kwa ụbọchị na-aghọ ₦30,000 n’ọnwa — wee ruo ebumnobi gị.',q4:'Kedu ka mwepụ akpaaka si arụ ọrụ?',a4:'Họrọ ego, oge ole na ụbọchị mmalite. N’ụbọchị ọ bụla, a na-ewepụ ego site na Main wallet gị gaa n’ego mberede gị. Ọ bụrụ na ego dị n’akpa ego gị ezughị n’otu ụbọchị, a na-awụghari mwepụ ahụ, ọ ga-apụta dị ka "Awụgharịrị" n’Akụkọ; a ga-anwale ọzọ n’ụbọchị na-esote. Ị nwere ike ịkwụsị ma ọ bụ kagbuo mgbe ọ bụla.',q5:'Enwere m ike iwepụta ego m mgbe ọ bụla?',a5:'Ee. Pịa Wepụ, tinye ego ahụ, ọ ga-alaghachi ozugbo na Main wallet gị.',q6:'Ebee ka m ga-ahụ ọganihu m?',a6:'Kaadị dị n’elu na-egosi ngụkọta gị. Pịa Ọnụ ọgụgụ maka ngụkọta na eserese ọnwa isii, na Akụkọ maka nchekwa na mwepụ ọ bụla.',confirm:'Kwenye',cancelBtn:'Kagbuo',m_deposited:'Nchekwa gara nke ọma. Etinyere ego n’ego mberede gị.',m_auto_created:'Emeela! E setịrị mwepụ akpaaka gị.',m_withdrawn:'Mwepụ ego gara nke ọma. E zigara ego na Main wallet gị.',m_paused:'Mwepụ akpaaka kwụsịrị nwa oge.',m_resumed:'Mwepụ akpaaka ka na-aga n’ihu.',m_cancelled:'Akagbuola mwepụ akpaaka.',m_invalid_amount:'Tinye ego ₦100 ma ọ bụ karịa.',m_invalid_date:'Họrọ ụbọchị mmalite malite taa.',m_invalid_withdraw:'Tinye ego ị chọrọ iwepụ.',m_low_balance:'Ego dị na Main wallet gị ezughị.',m_insufficient:'Ego ahụ karịrị nke dị n’ego mberede gị.',m_nothing:'Ị nweghị ego ị ga-ewepụ ugbu a.',m_wallet_missing:'Achọtaghị Main wallet gị. Biko kpọtụrụ nkwado.',m_too_many:'Ị nwere ike inwe mwepụ akpaaka na-arụ ọrụ ruo 10.',m_csrf:'Oge agafeela. Biko nwaa ọzọ.',m_error:'Ihe adịghị mma mere. Biko nwaa ọzọ.',menu:'Menu',setLang:'Asụsụ',netT:'Enweghị njikọ',netM:'Ndo, njikọ netwọk gị adaala. Biko lelee ịntanetị gị ma nwaa ọzọ.',netBack:'Ị alaghachila n’ịntanetị.',retry:'Nwaa ọzọ',procT:'Na-edozi…',procM:'Biko chere obere oge. Emechila peeji a.',txTitle:'Nkọwa Azụmahịa',txType:'Ụdị Azụmahịa',txPlan:'Aha Atụmatụ',txId:'NJ Azụmahịa',txTime:'Ụbọchị & oge',support:'Nkwado Ndị Ahịa',supportSub:'Ajụjụ ọ bụla gbasara azụmahịa a?',viewReceipt:'Lee Akwụkwọ Azụmahịa',receiptTitle:'Akwụkwọ Azụmahịa',orderAmount:'Ego Atụmatụ',paymentAmount:'Ngụkọta Akwụrụ',share:'Kesaa',download:'Budata'},
ha:{back:'Koma baya',history:'Tarihi',histTitle:'Tarihin kuɗin gaggawa',close:'Rufe',noHist:'Babu tarihi tukuna. Ajiyarka za ta bayyana a nan.',ev_deposit:'Ajiya',ev_auto:'Cirewa ta atomatik',ev_withdrawal:'Cire kuɗi',ev_missed:'An tsallake (walat bai isa ba)',ev_created:'An saita atomatik',ev_paused:'An dakatar',ev_resumed:'An ci gaba',ev_cancelled:'An soke',success:'An yi nasara',failed:'Ba a yi nasara ba',done:'An gama',tagEmergency:'Kuɗin gaggawa',totalSaved:'An adana don gaggawa',mainWallet:'Babban walat',activePlans:'Shirye-shirye na atomatik',hideBal:'Ɓoye kuɗi',showBal:'Nuna kuɗi',anytime:'Za ka iya mayar da kuɗin gaggawa zuwa Main wallet a kowane lokaci. Danna Cire.',withdraw:'Cire',stats:'Kididdiga',faq:'Tambayoyi',withdrawTitle:'Cire zuwa Main wallet',wAmountQ:'Nawa kake so ka cire?',available:'Abin da ke kuɗin gaggawa',all:'Duka',wGo:'Cire',wTo:'Zai tafi zuwa',wAfter:'Abin da ya rage a kuɗin gaggawa',wAmount:'Kuɗin da za a cire',wNote:'Za a ƙara kuɗin a Main wallet ɗinka.',confirmWithdraw:'Tabbatar da cirewa',depHead:'Ƙara kuɗi a kuɗin gaggawa',depNote:'Za a cire kuɗi daga Main wallet ɗinka nan take a ajiye a kuɗin gaggawa. Ana saita rana ta atomatik.',modeNow:'Ajiye yanzu',modeAuto:'Cirewa ta atomatik',depQ:'Nawa kake so ka ajiye?',eachQ:'Nawa a kowane lokaci?',freqQ:'Sau nawa?',startQ:'Ranar farawa',f_daily:'Kullum',f_weekly:'Mako-mako',f_monthly:'Wata-wata',amountLbl:'Adadi',dateLbl:'Rana (ta atomatik)',firstDeduct:'Cire na farko',cFreq:'Sau nawa',balNow:'Kuɗin Main wallet yanzu',balAfter:'Main wallet bayan haka',total:'Za ka adana',totalEach:'Za ka adana a kowane lokaci',goNow:'Ajiye yanzu',goAuto:'Fara cirewa ta atomatik',noteNow:'Za a cire kuɗi daga Main wallet ɗinka nan take a ajiye a kuɗin gaggawa. Ana saita rana ta atomatik.',noteAuto:'Za a cire kuɗi daga Main wallet ɗinka a kowace rana har sai ka dakatar ko ka soke. Ka tabbatar akwai kuɗi a ciki.',confirmDeposit:'Tabbatar da ajiya',confirmAuto:'Tabbatar da cirewa ta atomatik',myPlans:'Cirewata ta atomatik',myPlansShort:'Shirye-shiryena',none:'Babu cirewa ta atomatik tukuna. Saita ɗaya a ƙasa.',deducted:'an cire har yanzu',nextRun:'Cire na gaba',pause:'Dakatar',resume:'Ci gaba',cancel:'Soke',st_active:'Yana aiki',st_paused:'An dakatar',confirmCancel:'Ka soke wannan cirewa ta atomatik?',cCancelWarn:'Wannan zai dakatar da cirewa na gaba. Kuɗin da ka riga ka adana zai tsaya a kuɗin gaggawa.',cPlan:'Shiri',recent:'Ayyuka na baya-bayan nan',noRecent:'Babu komai tukuna',stBalance:'Kuɗin da ke yanzu',stIn:'Jimillar da aka ajiye',stOut:'Jimillar da aka cire',stCount:'Adadin ajiya',stAvg:'Matsakaicin ajiya',stBest:'Ajiya mafi girma',stMonth:'An ajiye a wannan watan',stSince:'Ana ajiya tun',stChart:'Ajiya a watanni 6 na ƙarshe',stNone:'Babu ajiya tukuna',statsTitle:'Kididdigar kuɗin gaggawa',faqTitle:'Yadda wannan shafin yake aiki',q1:'Menene kuɗin gaggawa?',a1:'Wuri ne na ajiya mai kariya don abubuwan da ba a zata ba — asarar aiki, rashin lafiya, gyare-gyare, ko kuɗin gaggawa. Za ka iya ajiye kuɗi daga Main wallet sau ɗaya, ko ka saita cirewa ta atomatik (kullum, mako-mako ko wata-wata), kuma kuɗin zai tsaya a nan, ba tare da kuɗin kashewa na yau da kullum ya shafe shi ba.',q2:'Me ya sa zan riƙe kuɗin gaggawa?',a2:'• Kuɗin gaggawa ba zai ƙara tilasta ka rance ko sayar da dukiya ba.\n• Yana kare manufofinka da kuɗin kasuwancinka daga shagwaba.\n• Yana ba ka kwanciyar hankali da amincewar kuɗi.\n• Bayyananne tarihi yana tabbatar da kana da horo kuma kana shirye don bashi.\n• Ba a kulle kuɗinka ba: za ka iya cire shi zuwa Main wallet a kowane lokaci.\n• Cirewa ta atomatik tana gina maka al’ada ko da a kwanakin aiki.',q3:'Nawa ya kamata in ajiye?',a3:'Mutane da yawa suna neman watanni 3 zuwa 6 na muhimman kuɗaɗe. Fara da kaɗan — ko ₦1,000 a rana ya zama ₦30,000 a wata — ka kuma gina har zuwa manufarka.',q4:'Yaya cirewa ta atomatik take aiki?',a4:'Zaɓi adadi, sau nawa da ranar farawa. A kowace rana ana cire adadin daga Main wallet ɗinka zuwa kuɗin gaggawa. Idan kuɗin walat ɗinka bai isa a wata rana ba, ana tsallake wannan cirewa kuma ya bayyana a matsayin "An tsallake" a Tarihi; za a sake gwadawa a rana ta gaba. Za ka iya dakatarwa ko soke a kowane lokaci.',q5:'Zan iya karɓar kuɗina a kowane lokaci?',a5:'Eh. Danna Cire, shigar da adadi, kuma zai koma kai tsaye zuwa Main wallet ɗinka.',q6:'A ina zan ga ci gabana?',a6:'Katin da ke sama yana nuna jimillar ka. Danna Kididdiga don jimilla da zane na watanni 6, da Tarihi don kowace ajiya da cirewa.',confirm:'Tabbatar',cancelBtn:'Soke',m_deposited:'An yi ajiya cikin nasara. An ƙara kuɗi a kuɗin gaggawa.',m_auto_created:'An gama! An saita cirewarka ta atomatik.',m_withdrawn:'An cire kuɗi cikin nasara. An aika kuɗin zuwa Main wallet ɗinka.',m_paused:'An dakatar da cirewa ta atomatik.',m_resumed:'An ci gaba da cirewa ta atomatik.',m_cancelled:'An soke cirewa ta atomatik.',m_invalid_amount:'Shigar da kuɗi ₦100 ko fiye.',m_invalid_date:'Zaɓi ranar farawa daga yau.',m_invalid_withdraw:'Shigar da kuɗin da kake son cirewa.',m_low_balance:'Kuɗin Main wallet ɗinka bai isa ba.',m_insufficient:'Kuɗin ya fi abin da ke kuɗin gaggawa.',m_nothing:'Ba ka da kuɗin da za ka cire tukuna.',m_wallet_missing:'Ba a sami Main wallet ɗinka ba. Don Allah tuntuɓi tallafi.',m_too_many:'Za ka iya samun cirewa ta atomatik masu aiki har 10.',m_csrf:'Lokaci ya ƙare. Don Allah sake gwadawa.',m_error:'An samu matsala. Don Allah sake gwadawa.',menu:'Menu',setLang:'Harshe',netT:'Babu haɗin intanet',netM:'Yi haƙuri, haɗin hanyar sadarwarka ya kasa. Da fatan a duba intanet ɗinka a sake gwadawa.',netBack:'Ka dawo kan intanet.',retry:'Sake gwadawa',procT:'Ana aiwatarwa…',procM:'Da fatan a jira ɗan lokaci. Kada ka rufe wannan shafin.',txTitle:'Bayanan Ma\'amala',txType:'Nau\'in Ma\'amala',txPlan:'Sunan Shiri',txId:'ID na Ma\'amala',txTime:'Kwanan wata & Lokaci',support:'Taimakon Abokin Ciniki',supportSub:'Duk wata tambaya game da wannan ma\'amala?',viewReceipt:'Duba Rasit',receiptTitle:'Rasit ɗin Ma\'amala',orderAmount:'Adadin Shiri',paymentAmount:'Jimillar da aka biya',share:'Raba',download:'Zazzage'}
}

/* strings the PHP page does not define (fall back to English in every language) */
const EXTRA: Record<string, string> = {
  successful: 'Successful',
  shareSaved: 'Receipt image saved. Attach it in WhatsApp or your preferred app to share.',
  shareFail: 'Unable to prepare the receipt for sharing. Please try again.',
  pdfFail: 'Could not create the PDF receipt. Please try again.',
}
const DICT: Record<Lang, Record<string, string>> = { en: { ...EXTRA, ...RAW.en }, yo: RAW.yo, ig: RAW.ig, ha: RAW.ha }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, saved: 0, autos: [], history: [], autoSeq: 0, histSeq: 0, st: { in: 0, out: 0, n: 0, best: 0, since: null } }
}

function addHist(d: Store, planId: number, type: EvType, amount: number, at = new Date()) {
  d.histSeq += 1
  d.history.unshift({ id: d.histSeq, planId, type, amount, at: at.toISOString() })
  if (d.history.length > 200) d.history.length = 200
  return d.histSeq
}
function countIn(d: Store, amt: number, at: Date) {
  d.st.in = round2(d.st.in + amt); d.st.n += 1; d.st.best = Math.max(d.st.best, amt)
  if (!d.st.since) d.st.since = at.toISOString()
}

/** next scheduled date strictly after today (bp_advance) */
function advance(from: string, freq: Freq, todayStr: string): string {
  let d = parseYmd(from)
  do {
    d = freq === 'daily' ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
      : freq === 'weekly' ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)
      : new Date(d.getFullYear(), d.getMonth() + 1, d.getDate())
  } while (ymd(d) <= todayStr)
  return ymd(d)
}

/** run every auto deduction that is due (one per plan per run; missed dates are skipped, never stacked). Mutates draft. */
function processDue(d: Store, now: Date): boolean {
  const ts = ymd(now)
  let changed = false
  for (const p of d.autos) {
    if (p.status !== 'active' || p.nextRun > ts) continue
    const next = advance(p.nextRun, p.frequency, ts)
    if (d.wallet + 0.001 >= p.amount) {
      d.wallet = round2(d.wallet - p.amount)
      d.saved = round2(d.saved + p.amount)
      p.lastRun = ts
      p.totalDeducted = round2(p.totalDeducted + p.amount)
      addHist(d, p.id, 'auto', p.amount, now)
      countIn(d, p.amount, now)
    } else addHist(d, p.id, 'missed', p.amount, now)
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
    <div className="ef-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`ef-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="ef-dhead"><h3>{title}</h3>{onClose && <button type="button" className="ef-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`ef-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/* ═══════════════════════════ component */
export default function EmergencyFundPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { toast, openPanel } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'plans' | 'stats' | 'faq' | 'history' | 'withdraw' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [net, setNet] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const today = sod(new Date())
  const maxStart = useMemo(() => { const d = sod(new Date()); d.setDate(d.getDate() + 60); return d }, [])
  const [mode, setMode] = useState<'now' | 'auto'>('now')
  const [amount, setAmount] = useState('')
  const [freq, setFreq] = useState<Freq>('weekly')
  const [start, setStart] = useState(ymd(today))
  const [err, setErr] = useState('')
  const [wAmount, setWAmount] = useState('')
  const [wErr, setWErr] = useState('')

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? DICT.en[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))
  const auto = mode === 'auto'

  /* persistence + engine (runs due deductions when the panel opens) */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const d = clone(storeRef.current)
    if (processDue(d, new Date())) setStore(d)
  }, [])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('ef-fonts')) return
    const l = document.createElement('link')
    l.id = 'ef-fonts'; l.rel = 'stylesheet'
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
  const plans = useMemo(() => store.autos.filter(p => p.status !== 'cancelled').sort((a, b) => b.id - a.id).slice(0, 20), [store.autos])
  const activeCount = store.autos.filter(p => p.status === 'active').length
  const shown = useCountUp(store.saved, hide)
  const avg = store.st.n ? store.st.in / store.st.n : 0

  const months = useMemo(() => {
    const now = new Date()
    const buckets: { key: string; label: string; v: number }[] = []
    for (let i = 5; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1)
      buckets.push({ key: `${m.getFullYear()}-${pad(m.getMonth() + 1)}`, label: niceDate(m, { month: 'short' }), v: 0 })
    }
    for (const h of store.history) {
      if (h.type !== 'deposit' && h.type !== 'auto') continue
      const d = new Date(h.at), b = buckets.find(x => x.key === `${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
      if (b) b.v += h.amount
    }
    return { buckets, max: Math.max(0, ...buckets.map(b => b.v)), month: buckets[5].v }
  }, [store.history])

  /* ───────── api layer (swap these for real endpoints) */
  const finish = (r: Omit<ResultState, 'bits'> & { party?: boolean }) => {
    const { party, ...rest } = r
    setResult({ ...rest, bits: party ? makeBits() : [] })
  }
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, title: t('failed'), msg: t('m_' + code), rows: [] })

  const doDeposit = (a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      if (d.wallet + 0.001 < a) return fail('low_balance')
      d.wallet = round2(d.wallet - a)
      d.saved = round2(d.saved + a)
      addHist(d, 0, 'deposit', a, now)
      countIn(d, a, now)
      setStore(d)
      setAmount('')
      finish({ ok: true, title: t('success'), msg: t('m_deposited'), rows: [[t('amountLbl'), fmt(a), 'big'], [t('dateLbl'), niceDate(now, LONG)]], party: true })
    } catch { fail('error') }
  }

  const doAuto = (a: number, f: Freq, s: Date) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      if (d.autos.filter(p => p.status === 'active' || p.status === 'paused').length >= MAX_PLANS) return fail('too_many')
      d.autoSeq += 1
      d.autos.unshift({ id: d.autoSeq, amount: a, frequency: f, startDate: ymd(s), nextRun: ymd(s), lastRun: null, totalDeducted: 0, status: 'active' })
      addHist(d, d.autoSeq, 'created', a, now)
      processDue(d, now) // the PHP reloads the page after saving, which runs anything due today
      setStore(d)
      setAmount('')
      finish({ ok: true, title: t('success'), msg: t('m_auto_created'), rows: [[t('amountLbl'), fmt(a), 'big'], [t('cFreq'), t('f_' + f)], [t('firstDeduct'), niceDate(s, LONG)]], party: true })
    } catch { fail('error') }
  }

  const doStatus = (id: number, act: 'pause' | 'resume' | 'cancel') => {
    const d = clone(storeRef.current), p = d.autos.find(x => x.id === id)
    const allowed = act === 'pause' ? ['active'] : act === 'resume' ? ['paused'] : ['active', 'paused']
    if (!p || !allowed.includes(p.status)) return fail('error')
    p.status = act === 'pause' ? 'paused' : act === 'resume' ? 'active' : 'cancelled'
    if (act === 'resume' && p.nextRun <= ymd(new Date())) p.nextRun = advance(p.nextRun, p.frequency, ymd(new Date()))
    addHist(d, p.id, act === 'pause' ? 'paused' : act === 'resume' ? 'resumed' : 'cancelled', p.amount)
    setStore(d)
    finish({ ok: true, title: t('success'), msg: t(act === 'pause' ? 'm_paused' : act === 'resume' ? 'm_resumed' : 'm_cancelled'), rows: [] })
  }

  const doWithdraw = (a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      if (a > round2(d.saved)) return fail('insufficient')
      d.saved = round2(d.saved - a)
      d.wallet = round2(d.wallet + a)
      d.st.out = round2(d.st.out + a)
      addHist(d, 0, 'withdrawal', a, now)
      setStore(d)
      finish({ ok: true, title: t('success'), msg: t('m_withdrawn'), rows: [[t('wAmount'), fmt(a), 'big']], party: true })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(amount) || 0)
    if (!auto) {
      if (a < MIN || a > MAX_DEPOSIT) return setErr(t('m_invalid_amount'))
      if (a > store.wallet + 0.001) return setErr(t('m_low_balance'))
      setErr('')
      return askConfirm({ title: t('confirmDeposit'), rows: [[t('amountLbl'), fmt(a), 'big'], [t('dateLbl'), niceDate(new Date(), LONG)]], note: t('noteNow'), onOk: () => runBusy(() => doDeposit(a)) })
    }
    const s = parseYmd(start)
    if (a < MIN || a > MAX_AUTO) return setErr(t('m_invalid_amount'))
    if (isNaN(+s) || s < today || s > maxStart) return setErr(t('m_invalid_date'))
    setErr('')
    const f = freq
    askConfirm({ title: t('confirmAuto'), rows: [[t('amountLbl'), fmt(a), 'big'], [t('cFreq'), t('f_' + f)], [t('firstDeduct'), niceDate(s, LONG)]], note: t('noteAuto'), onOk: () => runBusy(() => doAuto(a, f, s)) })
  }

  const onCancelPlan = (p: Auto) => {
    if (!guard()) return
    askConfirm({ title: t('confirmCancel'), rows: [[t('cPlan'), fmt(p.amount)]], note: t('cCancelWarn'), danger: true, onOk: () => runBusy(() => doStatus(p.id, 'cancel')) })
  }
  const onToggle = (p: Auto) => { if (guard()) { setModal(null); runBusy(() => doStatus(p.id, p.status === 'active' ? 'pause' : 'resume')) } }

  const openWithdraw = () => { setWAmount(''); setWErr(''); setModal('withdraw') }
  const onWithdraw = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(wAmount) || 0)
    if (store.saved <= 0) return setWErr(t('m_nothing'))
    if (a < 1) return setWErr(t('m_invalid_withdraw'))
    if (a > store.saved + 0.001) return setWErr(t('m_insufficient'))
    setWErr('')
    askConfirm({
      title: t('confirmWithdraw'),
      rows: [[t('wAmount'), fmt(a), 'big'], [t('wAfter'), fmt(Math.max(store.saved - a, 0))], [t('wTo'), t('mainWallet')]],
      note: t('wNote'), onOk: () => runBusy(() => doWithdraw(a)),
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-${h.type.slice(0, 3).toUpperCase()}-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, type: h.type, amount: h.amount, date: stamp(h.at) })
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
      onclone: doc => { const el = doc.querySelector('.ef-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
    })
  }
  const saveBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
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

  /* ───────── form preview */
  const a = parseFloat(amount) || 0
  const startD = parseYmd(start)
  const startOk = !isNaN(+startD)

  /* ═════════ render */
  return (
    <div className="ef">
      <style>{CSS}</style>

      {/* hero */}
      <section className="ef-hero">
        <div className="ef-deco" />
        <div className="ef-top"><span className="ef-tag">{t('tagEmergency')}</span></div>
        <div className="ef-lbl">
          <span>{t('totalSaved')}</span>
          <button type="button" className="ef-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="ef-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="ef-stats">
          <div className="ef-stat"><small>{t('mainWallet')}</small><strong>{mask(store.wallet)}</strong></div>
          <div className="ef-stat"><small>{t('activePlans')}</small><strong>{activeCount}</strong></div>
        </div>
      </section>

      {/* actions */}
      <section className="ef-card">
        <p className="ef-anytime">{t('anytime')}</p>
        <div className="ef-wbtns">
          <button type="button" className="ef-w-main" onClick={openWithdraw}><Ic size={15} sw={2.2}><path d="M12 5v12M6 11l6 6 6-6M5 20h14" /></Ic><span>{t('withdraw')}</span></button>
          <button type="button" className="ef-w-sec" onClick={() => setModal('stats')}><Ic size={14}><path d="M5 20v-6M12 20V5M19 20v-10" /><path d="M3 20h18" /></Ic><span>{t('stats')}</span></button>
          <button type="button" className="ef-w-sec" onClick={() => setModal('faq')}><Ic size={14}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6M12 17.2h.01" /></Ic><span>{t('faq')}</span></button>
        </div>
        <button type="button" className="ef-plans-btn" onClick={() => setModal('plans')} aria-haspopup="dialog">
          <span className="ef-hic y"><Ic size={16} sw={2.1}><path d="M3 7h18M3 12h18M3 17h18" /></Ic></span>
          <span>{t('myPlans')}</span>
          {activeCount > 0 && <em>{activeCount}</em>}
          <span className="ef-chev"><Ic size={18}><path d="m9 18 6-6-6-6" /></Ic></span>
        </button>
      </section>

      {/* deposit / auto form */}
      <section className="ef-card">
        <h3 className="ef-h3" style={{ marginBottom: 6 }}>⚡ <span>{t('depHead')}</span></h3>
        <p className="ef-sub" style={{ marginTop: 0 }}>{t('depNote')}</p>
        <form onSubmit={onSubmit} autoComplete="off">
          <div className="ef-chips" role="radiogroup">
            <button type="button" role="radio" aria-checked={!auto} className={`ef-chip${!auto ? ' on' : ''}`} onClick={() => { setMode('now'); setErr('') }}>{t('modeNow')}</button>
            <button type="button" role="radio" aria-checked={auto} className={`ef-chip${auto ? ' on' : ''}`} onClick={() => { setMode('auto'); setErr('') }}>{t('modeAuto')}</button>
          </div>

          <div className="ef-q">{t(auto ? 'eachQ' : 'depQ')}</div>
          <div className="ef-money"><b>₦</b><input className="ef-field" type="number" inputMode="numeric" min={MIN} max={auto ? MAX_AUTO : MAX_DEPOSIT} step={50} required placeholder="5000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="ef-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>

          {auto && (
            <div>
              <div className="ef-q">{t('freqQ')}</div>
              <div className="ef-chips" role="radiogroup">
                {FREQS.map(f => <button type="button" role="radio" aria-checked={freq === f} key={f} className={`ef-chip${freq === f ? ' on' : ''}`} onClick={() => setFreq(f)}>{t('f_' + f)}</button>)}
              </div>
              <div className="ef-q">{t('startQ')}</div>
              <input className="ef-field" type="date" required value={start} min={ymd(today)} max={ymd(maxStart)} onChange={e => { setStart(e.target.value); setErr('') }} />
            </div>
          )}

          <div className="ef-sum" aria-live="polite">
            <div className="ef-sum-row"><span>{t('amountLbl')}</span><strong>{a > 0 ? fmt(a) : '—'}</strong></div>
            {auto && <div className="ef-sum-row"><span>{t('cFreq')}</span><strong>{t('f_' + freq)}</strong></div>}
            <div className="ef-sum-row"><span>{t(auto ? 'firstDeduct' : 'dateLbl')}</span><strong>{auto ? (startOk ? niceDate(startD, SHORT) : '—') : niceDate(today, SHORT)}</strong></div>
            <div className="ef-sum-row"><span>{t('balNow')}</span><strong>{mask(store.wallet)}</strong></div>
            <div className="ef-sum-row big"><span>{t(auto ? 'totalEach' : 'total')}</span><strong>{auto ? `${fmt(a)} · ${t('f_' + freq)}` : fmt(a)}</strong></div>
          </div>
          {err && <div className="ef-err" role="alert">{err}</div>}
          <button className="ef-go" type="submit">{t(auto ? 'goAuto' : 'goNow')}</button>
          <p className="ef-note">{t(auto ? 'noteAuto' : 'noteNow')}</p>
        </form>
      </section>

      {/* recent activity */}
      <section className="ef-recent">
        <div className="ef-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="ef-none">{t('noRecent')}</div> : (
          <div className="ef-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              return (
                <button type="button" key={h.id} className={`ef-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="ef-it-t"><span>{m.ico}</span><span>{t(m.key)}</span></div>
                  <div className="ef-it-a">{h.amount > 0 ? mask(h.amount) : '—'}</div>
                  <div className="ef-it-d">{niceDate(new Date(h.at), SHORT)}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="ef-m">
          <div className="ef-dd ef-dd-pin" ref={menuRef}>
            <button type="button" className={`ef-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`ef-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="ef-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="ef-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`ef-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="ef-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="ef-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          {/* my auto deductions */}
          <Modal open={modal === 'plans'} onClose={() => setModal(null)} title={t('myPlans')} closeLabel={t('close')}>
            <div className="ef-dbody" style={{ paddingTop: 14 }}>
              {plans.length === 0 ? <div className="ef-empty">{t('none')}</div> : plans.map(p => (
                <article key={p.id} className={`ef-plan ${p.status}`}>
                  <div className="ef-plan-top">
                    <span className="ef-emo">🔁</span>
                    <div className="ef-plan-main"><div className="ef-plan-name">{fmt(p.amount)} · {t('f_' + p.frequency)}</div><div className="ef-plan-sub"><b>{mask(p.totalDeducted)}</b> {t('deducted')}</div></div>
                    <span className={`ef-st ${p.status}`}>{t('st_' + p.status)}</span>
                  </div>
                  <div className="ef-meta">{t('nextRun')} <b>{niceDate(parseYmd(p.nextRun), SHORT)}</b></div>
                  <div className="ef-acts">
                    <button type="button" className={p.status === 'active' ? 'neutral' : ''} onClick={() => onToggle(p)}>{t(p.status === 'active' ? 'pause' : 'resume')}</button>
                    <button type="button" className="warn" onClick={() => onCancelPlan(p)}>{t('cancel')}</button>
                  </div>
                </article>
              ))}
            </div>
          </Modal>

          {/* stats */}
          <Modal open={modal === 'stats'} onClose={() => setModal(null)} title={t('statsTitle')} closeLabel={t('close')}>
            <div className="ef-dbody" style={{ paddingTop: 16 }}>
              <div className="ef-stgrid">
                <div className="ef-stc wide"><small>{t('stBalance')}</small><strong>{fmt(store.saved)}</strong></div>
                <div className="ef-stc"><small>{t('stIn')}</small><strong>{fmt(store.st.in)}</strong></div>
                <div className="ef-stc"><small>{t('stOut')}</small><strong>{fmt(store.st.out)}</strong></div>
                <div className="ef-stc"><small>{t('stCount')}</small><strong>{store.st.n}</strong></div>
                <div className="ef-stc"><small>{t('stAvg')}</small><strong>{fmt(avg)}</strong></div>
                <div className="ef-stc"><small>{t('stBest')}</small><strong>{fmt(store.st.best)}</strong></div>
                <div className="ef-stc"><small>{t('stMonth')}</small><strong>{fmt(months.month)}</strong></div>
                <div className="ef-stc wide"><small>{t('stSince')}</small><strong>{store.st.since ? niceDate(new Date(store.st.since), { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</strong></div>
              </div>
              <div className="ef-q" style={{ marginTop: 18 }}>{t('stChart')}</div>
              {months.max > 0 ? (
                <div className="ef-bars">
                  {months.buckets.map(b => (
                    <div className="ef-col" key={b.key}>
                      <b>{b.v > 0 ? `${(b.v / 1000).toFixed(b.v >= 100000 ? 0 : 1)}K` : ''}</b>
                      <i style={{ height: `${Math.max(4, Math.round((b.v / months.max) * 100))}%` }} />
                      <span>{b.label}</span>
                    </div>
                  ))}
                </div>
              ) : <div className="ef-empty">{t('stNone')}</div>}
            </div>
          </Modal>

          {/* faq */}
          <Modal open={modal === 'faq'} onClose={() => setModal(null)} title={t('faqTitle')} closeLabel={t('close')}>
            <div className="ef-dbody">
              {[1, 2, 3, 4, 5, 6].map(n => <details className="ef-faq" key={n} open={n === 1}><summary>{t('q' + n)}</summary><p>{t('a' + n)}</p></details>)}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="ef-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="ef-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => {
                const m = EV[h.type]
                return (
                  <button type="button" key={h.id} className={`ef-h ${m.in ? 'in' : 'out'}`} onClick={() => openTx(h)}>
                    <span className="ef-h-ico">{m.ico}</span>
                    <div className="ef-h-main"><div className="ef-h-t">{t(m.key)}</div><div className="ef-h-s">{stamp(h.at)}</div></div>
                    <div className="ef-h-amt">{h.amount > 0 ? mask(h.amount) : ''}</div>
                    <svg className="ef-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ef-dbody" style={{ padding: 16 }}>
                <div className="ef-dcard">
                  <div className="ef-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="ef-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ef-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="ef-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="ef-drow"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="ef-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ef-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="ef-support" onClick={() => (onSupport ? onSupport() : openPanel('support'))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="ef-go ef-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="ef-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="ef-receipt" ref={receiptRef}>
                  <div className="ef-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="ef-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="ef-r-big">{fmt(tx.amount)}</div>
                  <div className="ef-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="ef-r-row"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="ef-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="ef-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="ef-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="ef-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* withdraw */}
          <Modal open={modal === 'withdraw'} onClose={() => setModal(null)} title={t('withdrawTitle')} closeLabel={t('close')}>
            <div className="ef-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={onWithdraw} autoComplete="off">
                <div className="ef-q" style={{ marginTop: 0 }}>{t('wAmountQ')}</div>
                <div className="ef-money"><b>₦</b><input className="ef-field" type="number" inputMode="decimal" min={1} step={0.01} max={store.saved > 0 ? store.saved : undefined} required placeholder="0" value={wAmount} onChange={e => { setWAmount(e.target.value); setWErr('') }} /></div>
                <div className="ef-quick">
                  <button type="button" onClick={() => { setWAmount(store.saved > 0 ? store.saved.toFixed(2) : ''); setWErr('') }}>{t('all')}</button>
                </div>
                <div className="ef-sum"><div className="ef-sum-row"><span>{t('available')}</span><strong>{fmt(store.saved)}</strong></div></div>
                {wErr && <div className="ef-err" role="alert">{wErr}</div>}
                <button className="ef-go" type="submit">{t('wGo')}</button>
                <p className="ef-note">{t('wNote')}</p>
              </form>
            </div>
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="ef-dbody">
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="ef-cnote">{confirm.note}</p>}
                <div className="ef-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t('confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="ef-res">
            <div className="ef-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="ef-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="ef-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`ef-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="ef-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.rows.length > 0 && <div className="ef-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>}
                <div className="ef-rbtns">
                  <button type="button" className="ef-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {net && (
            <div className={`ef-net${net === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="ef-net-i">{net === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with ef- */
const CSS = `
.ef,.ef-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.ef{max-width:760px;margin:0 auto;padding-bottom:100px}
.ef *,.ef-m *{box-sizing:border-box}
.ef h3,.ef h4,.ef-m h3{margin:0}
.ef button,.ef-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ef button:focus-visible,.ef-m button:focus-visible,.ef-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.ef-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.ef-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.ef-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.ef-dd{position:relative}
.ef-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.ef-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.ef-burger i,.ef-burger i:before,.ef-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.ef-burger i{position:relative}
.ef-burger i:before,.ef-burger i:after{content:"";position:absolute;left:0}
.ef-burger i:before{top:-6px}.ef-burger i:after{top:6px}
.ef-burger.on{background:var(--yl);border-color:var(--yb)}
.ef-burger.on i{background:transparent}
.ef-burger.on i:before{top:0;transform:rotate(45deg)}
.ef-burger.on i:after{top:0;transform:rotate(-45deg)}
.ef-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.ef-hpanel.open{opacity:1;visibility:visible;transform:none}
.ef-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.ef-hitem:hover{background:var(--p)}
.ef-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.ef-hic.y{background:#fff3cf;color:#8a6200}
.ef-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.ef-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.ef-menu.open{display:grid}
.ef-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.ef-menu button:hover{background:var(--p);color:var(--g)}
.ef-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.ef-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.ef-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.ef-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ef-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.ef-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.ef-hero>*:not(.ef-deco){position:relative;z-index:1}
.ef-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ef-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.ef-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.ef-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.ef-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.ef-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.ef-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.ef-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.ef-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ef-stat:first-child strong{color:#ffe08a}
.ef-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.ef-next small{color:#ffffffc9;font-size:11px}
.ef-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.ef-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:efpulse 2s ease-out infinite}
@keyframes efpulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.ef-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.ef-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.ef-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.ef-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.ef-anytime:before{content:"💡";flex:none}
.ef-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.ef-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.ef-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.ef-w-main:hover{transform:translateY(-1px)}
.ef-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.ef-w-sec:hover{background:#e0f0e6}

.ef-recent{margin-top:16px}
.ef-rt{margin:0 4px 9px}
.ef-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.ef-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.ef-strip::-webkit-scrollbar{display:none}
.ef-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.ef-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ef-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ef-it.in .ef-it-a{color:#167449}
.ef-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.ef-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.ef-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.ef-h3+.ef-sub+.ef-q{margin-top:0}
.ef-chips{display:flex;flex-wrap:wrap;gap:8px}
.ef-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.ef-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.ef-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.ef-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.ef-money{position:relative}
.ef-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.ef-money .ef-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.ef-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ef-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.ef-quick button:hover,.ef-quick button.on{background:#ffefba;border-style:solid}
.ef-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.ef-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.ef-sum-row+.ef-sum-row{border-top:1px dashed #e0e9e2}
.ef-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.ef-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.ef-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ef-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.ef-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.ef-go:hover{transform:translateY(-1px)}
.ef-go.ef-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.ef-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.ef-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.ef-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.ef-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.ef-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.ef-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.ef-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.ef-plan.paused{border-left-color:#d5ddd8;background:#fff}
.ef-plan.completed{border-left-color:#7fa3de}
.ef-plan+.ef-plan{margin-top:10px}
.ef-plan-top{display:flex;align-items:center;gap:10px}
.ef-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.ef-plan-main{min-width:0;flex:1}
.ef-plan-name{font-size:13px;font-weight:800}
.ef-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.ef-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.ef-due{font-size:10px;font-weight:700;color:var(--g)}
.ef-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.ef-st.paused{background:#fff4d9;color:#9b6800}
.ef-st.completed{background:#eaf0fb;color:#2a55a0}
.ef-st.cancelled{background:#fdecea;color:#b42318}
.ef-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.ef-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.ef-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.ef-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ef-pst.gold{background:var(--yl);border-color:var(--yb)}
.ef-pst.gold strong{color:#7a5600}
.ef-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.ef-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.ef-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.ef-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.ef-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.ef-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.ef-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:efpop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes efpop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.ef-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.ef-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.ef-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.ef-dbody{overflow-y:auto;padding:6px 18px 20px}
.ef-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.ef-h:hover{background:#f8faf8}
.ef-h:last-child{border-bottom:0}
.ef-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.ef-h.in .ef-h-ico{background:#e8f5ed}
.ef-h-main{min-width:0;flex:1}
.ef-h-t{font-size:12.5px;font-weight:700}
.ef-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.ef-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.ef-h.in .ef-h-amt{color:#167449}
.ef-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.ef-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.ef-crow:last-child{border-bottom:0}
.ef-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.ef-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.ef-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.ef-cbtns{display:flex;gap:10px;margin-top:18px}
.ef-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.ef-cbtns .no{background:#f0f3f0;color:#4f5d54}
.ef-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.ef-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.ef-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.ef-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.ef-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.ef-csub{margin-top:5px;color:var(--muted);font-size:12px}

.ef-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.ef-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.ef-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.ef-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:efbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.ef-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.ef-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:efpulse2 1.6s .5s ease-out 2}
.ef-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes efpulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.ef-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:efdraw .45s .25s ease forwards}
@keyframes efdraw{to{stroke-dashoffset:0}}
@keyframes efbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.ef-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.ef-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.ef-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.ef-rbtns{width:100%}
.ef-res .ef-go{margin-top:18px}
.ef-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.ef-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:efconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes efconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.ef-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:efspin .9s linear infinite}
@keyframes efspin{to{transform:rotate(360deg)}}

.ef-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:efnet .3s ease}
.ef-net.ok{border-color:#cfe8d8}
.ef-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.ef-net.ok .ef-net-i{background:#e8f5ed}
.ef-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.ef-net b{display:block;color:#b42318;font-size:12.5px}
.ef-net.ok b{color:#126b3f}
.ef-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes efnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.ef-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.ef-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.ef-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.ef-stat-card.green{background:var(--p);border-color:#d6e8dc}
.ef-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.ef-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.ef-stat-card.gold strong{color:#7a5600}
.ef-stat-card.green strong{color:var(--g)}
.ef-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.ef-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.ef-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.ef-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.ef-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.ef-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.ef-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.ef-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.ef-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.ef-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.ef-chart-bar.current .ef-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.ef-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.ef-chart-bar.current .ef-chart-lbl{color:var(--g);font-weight:800}
.ef-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.ef-chart-bar:hover .ef-chart-tip,.ef-chart-bar.sel .ef-chart-tip{opacity:1}

.ef-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.ef-faq:last-child{border-bottom:0}
.ef-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.ef-faq summary::-webkit-details-marker{display:none}
.ef-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.ef-faq[open] summary:after{content:"−"}
.ef-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.ef-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.ef-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.ef-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.ef-drow span:first-child{color:#8b968f}
.ef-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.ef-drow.total strong{color:var(--g);font-size:14.5px}
.ef-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.ef-support:hover{background:#f8faf8}
.ef-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.ef-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.ef-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.ef-support>svg{color:#cbd5cd}

.ef-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.ef-receipt:before,.ef-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.ef-receipt:before{left:-6px;background-position:right 0}
.ef-receipt:after{right:-6px}
.ef-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.ef-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.ef-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.ef-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.ef-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.ef-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.ef-r-row:last-child{border-bottom:0}
.ef-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.ef-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.ef-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.ef-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.ef-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .ef-modal{padding:16px}
  .ef-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .ef-res{max-width:none}
  .ef-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .ef-card{padding:15px;border-radius:20px}
  .ef-hero{padding:16px 15px 17px;border-radius:20px}
  .ef-wbtns{grid-template-columns:1fr 1fr}
  .ef-w-main{grid-column:1/-1}
  .ef-it{flex-basis:calc((100% - 10px)/2)}
  .ef-fab span{display:none}
  .ef-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .ef-pstats{grid-template-columns:1fr 1fr}
  .ef-pstats .ef-pst:last-child{grid-column:1/-1}
  .ef-big{font-size:27px}
  .ef-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.ef *,.ef-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.ef-conf{display:none}}

/* ---- Emergency Fund specifics ---- */
.ef-plans-btn{position:relative;display:flex;align-items:center;gap:11px;width:100%;min-height:52px;margin-top:10px;padding:0 12px;border:1px solid var(--line);border-radius:14px;background:#fff;color:var(--ink);font:800 12.5px 'DM Sans',sans-serif;text-align:left;cursor:pointer;box-shadow:0 4px 12px -8px #12301f66;transition:background .15s,border-color .15s}
.ef-plans-btn:hover{background:var(--p);border-color:#d6e8dc}
.ef-plans-btn .ef-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:#fff3cf;color:#8a6200}
.ef-plans-btn em{margin-left:auto;min-width:22px;height:22px;display:grid;place-items:center;padding:0 7px;border-radius:99px;background:var(--y);color:#173d28;font:800 11px 'DM Sans',sans-serif;font-style:normal}
.ef-plans-btn .ef-chev{flex:none;color:#cbd5cd;margin-left:auto}
.ef-plans-btn em+.ef-chev{margin-left:0}
.ef-plan.paused{border-left-color:#d5ddd8;background:#fff}
.ef-meta{margin-top:10px;font-size:10.5px;color:#66756b;line-height:1.6}
.ef-meta b,.ef-plan-sub b{color:var(--ink)}
.ef-faq p{white-space:pre-line}
.ef-drow strong.bad,.ef-r-row strong.bad{color:#b42318}
.ef-stgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ef-stc{padding:12px;border:1px solid var(--line);border-radius:14px;background:#f6f9f6;min-width:0}
.ef-stc small{display:block;font-size:10px;color:var(--muted)}
.ef-stc strong{display:block;margin-top:4px;font:800 14px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ef-stc.wide{grid-column:1/-1}
.ef-bars{display:flex;align-items:flex-end;gap:8px;height:120px;margin-top:10px;padding-top:6px}
.ef-col{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:5px;min-width:0}
.ef-col i{display:block;width:100%;max-width:36px;border-radius:7px 7px 3px 3px;background:linear-gradient(180deg,#0b6840,#07552f);min-height:3px}
.ef-col span{font-size:9.5px;color:var(--muted);font-weight:600}
.ef-col b{font-size:8.5px;color:var(--ink);font-weight:700;white-space:nowrap}
`
