import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Special Plan — React panel
   Port of special-plan.php: simple savings. Type an amount, it moves from the
   Main wallet into the Special Plan (date recorded automatically) and can be
   withdrawn back to the Main wallet anytime.
   Deposit / withdraw with confirm + result popups, savings stats (donut),
   FAQ, history → transaction details → receipt (share PNG / download PDF),
   hide-balance, language menu (EN / YO / IG / HA), offline banner.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. When the Node/PHP endpoints are ready, replace the
   `doDeposit / doWithdraw` bodies and `loadStore` with fetch calls.
   ════════════════════════════════════════════════════════════════════════ */

type Lang = 'en' | 'yo' | 'ig' | 'ha'
type EvType = 'created' | 'deposit' | 'withdrawal' | 'completed' | 'closed'

interface Hist { id: number; type: EvType; amount: number; planName: string; at: string }
interface Store { wallet: number; saved: number; planId: number; deps: number; history: Hist[]; histSeq: number }
interface Tx { id: string; type: EvType; plan: string; amount: number; date: string }
type RowT = [string, string, ('big' | 'bad')?]
interface ConfirmState { title: string; rows: RowT[]; note?: string; danger?: boolean; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; rows: RowT[]; bits: Bit[] }

const PLAN_NAME = 'Special Plan'
const MIN = 100
const MAX = 100_000_000
const QUICK = [500, 1000, 2000, 5000, 10000]
const DEMO_WALLET = 25000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_special_plan_v1'
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EV: Record<EvType, { ico: string; key: string; in: boolean; sign: string }> = {
  created: { ico: '📝', key: 'ev_created', in: false, sign: '' },
  deposit: { ico: '💰', key: 'ev_deposit', in: true, sign: '+' },
  withdrawal: { ico: '💸', key: 'ev_withdrawal', in: false, sign: '−' },
  completed: { ico: '🎉', key: 'ev_completed', in: true, sign: '' },
  closed: { ico: '🔒', key: 'ev_closed', in: false, sign: '' },
}

/* ─────────────────────────── copy (EN / YO / IG / HA, straight from the PHP page) */
const RAW: Record<Lang, Record<string, string>> = {
en:{back:'Back',success:'Successful',failed:'Not successful',done:'Done',history:'History',histTitle:'Special Plan history',close:'Close',noHist:'No history yet. Your deposits will show here.',ev_created:'Plan created',ev_deposit:'Deposit',ev_withdrawal:'Withdrawal',ev_completed:'Goal reached',ev_closed:'Closed',special:'Special plan',totalSaved:'Saved in your Special Plan',mainWallet:'Main wallet',totalPlans:'Total combined',depCount:'Deposits made',hideBal:'Hide balance',showBal:'Show balance',recent:'Recent activity',noRecent:'Nothing yet',depHead:'Make a deposit',depQ:'How much do you want to deposit?',amountLbl:'Amount to deposit',dateLbl:'Date (automatic)',balNow:'Main wallet now',balAfter:'Main wallet after',total:'You will save',go:'Deposit',depNote:'Money is taken from your Main wallet right away and kept in your Special Plan. The date is set automatically.',confirmDeposit:'Confirm deposit',anytime:'You can collect your money anytime. Tap Withdraw and it goes straight to your Main wallet.',withdraw:'Withdraw',stats:'Stats',statsTitle:'Savings statistics',statsNote:'The chart shows how much of your combined money (Special Plan + Main wallet) is currently sitting in savings.',faq:'FAQ',withdrawTitle:'Withdraw savings',wAmountQ:'How much do you want to collect?',available:'Available to collect',all:'All',wGo:'Withdraw',wTo:'Goes to',wAfter:'Left in savings',wAmount:'Withdraw amount',wNote:'The money will be added to your Main wallet.',confirmWithdraw:'Confirm withdrawal',setLang:'Language',faqTitle:'How this page works',confirm:'Confirm',cancelBtn:'Cancel',txTitle:'Transaction Details',txType:'Transaction Type',txPlan:'Plan Name',txId:'Transaction ID',txTime:'Date & time',support:'Customer Support',supportSub:'Any Questions about this transaction?',viewReceipt:'View Receipt',receiptTitle:'Transaction Receipt',orderAmount:'Amount',paymentAmount:'Total Paid',share:'Share',download:'Download',
q1:'How does the Special Plan work?',a1:'Enter how much you want to deposit. The money is taken from your Main wallet right away and kept safely in your Special Plan. The date is set automatically.',q2:'Can I collect my money anytime?',a2:'Yes. Tap Withdraw, enter the amount, and it goes straight back to your Main wallet.',q3:'Is there a fixed date or limit?',a3:'No fixed date. Deposit as often as you like (from ₦100) and your money stays here until you withdraw it.',q4:'Where can I see what I have saved?',a4:'The Special Plan card at the top shows your total. Every deposit and withdrawal also appears in History.',
m_deposited:'Deposit successful. Money added to your Special Plan.',m_withdrawn:'Withdrawal successful. Money sent to your Main wallet.',m_invalid_amount:'Enter an amount of ₦100 or more.',m_invalid_withdraw:'Enter an amount to withdraw.',m_low_balance:'Your Main wallet balance is not enough.',m_insufficient:'Amount is more than your saved balance.',m_nothing:'You have nothing to withdraw yet.',m_wallet_missing:'Main wallet not found. Please contact support.',m_csrf:'Session expired. Please try again.',m_error:'Something went wrong. Please try again.',menu:'Menu',netT:'No connection',netM:'Sorry, your network connection failed. Please check your internet and try again.',netBack:'You are back online.',retry:'Retry',procT:'Processing…',procM:'Please wait a moment. Do not close this page.'},
yo:{back:'Padà',history:'Ìtàn',histTitle:'Ìtàn Ètò Pàtàkì',close:'Pa á',noHist:'Kò sí ìtàn síbẹ̀. Àwọn ìfipamọ́ rẹ yóò hàn níbí.',ev_created:'A ṣẹ̀dá ètò',ev_deposit:'Ìfipamọ́',ev_withdrawal:'Ìyọ owó',ev_completed:'A dé ibi-àfojúsùn',ev_closed:'A ti pa á',success:'Ó ṣàṣeyọrí',failed:'Kò ṣàṣeyọrí',done:'Ó tán',special:'Ètò pàtàkì',totalSaved:'Owó tí a fi pamọ́ sínú Ètò Pàtàkì rẹ',mainWallet:'Àpamọ́wọ́ pàtàkì',totalPlans:'Àpapọ̀ gbogbo',depCount:'Iye ìfipamọ́ tí a ṣe',hideBal:'Fi owó pamọ́',showBal:'Fi owó hàn',recent:'Ìgbòkègbodò àìpẹ́',noRecent:'Kò sí nǹkan síbẹ̀',depHead:'Fi owó pamọ́',depQ:'Èló ni o fẹ́ fi pamọ́?',amountLbl:'Iye owó tí a fi pamọ́',dateLbl:'Ọjọ́ (a máa fi sí fúnra rẹ̀)',balNow:'Owó inú Main wallet báyìí',balAfter:'Main wallet lẹ́yìn náà',total:'Ìwọ yóò fi pamọ́',go:'Fi owó pamọ́',depNote:'A ó yọ owó láti Main wallet rẹ lẹ́sẹ̀kẹsẹ̀, a ó sì fi pamọ́ sínú Ètò Pàtàkì rẹ. A máa fi ọjọ́ sí fúnra rẹ̀.',confirmDeposit:'Jẹ́rìí ìfipamọ́',anytime:'O lè gba owó rẹ nígbàkigbà. Tẹ Yọ owó, yóò sì lọ tààrà sí Main wallet rẹ.',withdraw:'Yọ owó',stats:'Ìṣirò',statsTitle:'Ìṣirò ìfipamọ́',statsNote:'Àwòrán fi hàn bí owó rẹ ṣe pín (Ètò Pàtàkì + Main wallet).',faq:'Àwọn ìbéèrè',withdrawTitle:'Yọ owó ìfipamọ́',wAmountQ:'Èló ni o fẹ́ gbà?',available:'Owó tí o lè gbà',all:'Gbogbo rẹ̀',wGo:'Yọ owó',wTo:'Yóò lọ sí',wAfter:'Ohun tó kù nínú ìfipamọ́',wAmount:'Iye tí a yọ',wNote:'A ó fi owó náà sí Main wallet rẹ.',confirmWithdraw:'Jẹ́rìí yíyọ owó',setLang:'Èdè',faqTitle:'Bí ojú-ìwé yìí ṣe ń ṣiṣẹ́',confirm:'Jẹ́rìí',cancelBtn:'Fagilé',txTitle:'Awọn alaye Iṣowo',txType:'Iru Iṣowo',txPlan:'Orukọ Eto',txId:'ID Iṣowo',txTime:'Ọjọ & akoko',support:'Itenile Olumulo',supportSub:'Ni ibeere eyikeyi nipa iṣowo yii?',viewReceipt:'Wo Risiti',receiptTitle:'Risiti Iṣowo',orderAmount:'Iye Eto',paymentAmount:'Lapapọ Ti San',share:'Pin',download:'Gba lati ori ẹrọ',
q1:'Báwo ni Ètò Pàtàkì ṣe ń ṣiṣẹ́?',a1:'Tẹ iye owó tí o fẹ́ fi pamọ́. A ó yọ owó náà láti Main wallet rẹ lẹ́sẹ̀kẹsẹ̀, a ó sì fi pamọ́ ní àìléwu sínú Ètò Pàtàkì rẹ. A máa fi ọjọ́ sí fúnra rẹ̀.',q2:'Ṣé mo lè gba owó mi nígbàkigbà?',a2:'Bẹ́ẹ̀ ni. Tẹ Yọ owó, tẹ iye owó, yóò sì padà tààrà sí Main wallet rẹ.',q3:'Ṣé ọjọ́ tàbí ààlà kan wà?',a3:'Kò sí ọjọ́ kan pàtó. Fi owó pamọ́ nígbàkigbà tí o bá fẹ́ (láti ₦100), owó rẹ yóò sì wà níbí títí o fi yọ ọ́.',q4:'Níbo ni mo ti lè rí ohun tí mo ti fi pamọ́?',a4:'Káàdì Ètò Pàtàkì lókè fi àpapọ̀ rẹ hàn. Gbogbo ìfipamọ́ àti yíyọ owó tún hàn nínú Ìtàn.',
m_deposited:'Ìfipamọ́ ṣàṣeyọrí. A ti fi owó kún Ètò Pàtàkì rẹ.',m_withdrawn:'Yíyọ owó ṣàṣeyọrí. A ti fi owó ránṣẹ́ sí Main wallet rẹ.',m_invalid_amount:'Tẹ iye owó tó jẹ́ ₦100 tàbí jù bẹ́ẹ̀ lọ.',m_invalid_withdraw:'Tẹ iye owó tí o fẹ́ yọ.',m_low_balance:'Owó inú Main wallet rẹ kò tó.',m_insufficient:'Owó tí o fẹ́ yọ pọ̀ ju ohun tí o ti fi pamọ́ lọ.',m_nothing:'O kò ì ní owó láti yọ síbẹ̀.',m_wallet_missing:'A kò rí Main wallet rẹ. Jọ̀wọ́ kàn sí ìrànlọ́wọ́.',m_csrf:'Àkókò ti parí. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',m_error:'Nǹkan kan ṣẹlẹ̀. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',menu:'Àtòjọ',netT:'Kò sí ìsopọ̀',netM:'Má bínú, ìsopọ̀ nẹ́tíwọ́ọ̀kì rẹ ti já. Jọ̀wọ́ ṣàyẹ̀wò íńtánẹ́ẹ̀tì rẹ kí o tún gbìyànjú.',netBack:'O ti padà sórí íńtánẹ́ẹ̀tì.',retry:'Tún gbìyànjú',procT:'À ń ṣe é…',procM:'Jọ̀wọ́ dúró díẹ̀. Má ti ojú ìwé yìí.'},
ig:{back:'Laghachi',history:'Akụkọ',histTitle:'Akụkọ Atụmatụ Pụrụ Iche',close:'Mechie',noHist:'Enweghị akụkọ ma. Nchekwa gị ga-egosi ebe a.',ev_created:'Emepụtara atụmatụ',ev_deposit:'Nchekwa',ev_withdrawal:'Mwepụ ego',ev_completed:'Ebumnuche rue',ev_closed:'Emechiri',success:'Ọ gara nke ọma',failed:'Ọ gaghị nke ọma',done:'Emechara',special:'Atụmatụ pụrụ iche',totalSaved:'Ego echekwara n’Atụmatụ Pụrụ Iche gị',mainWallet:'Akpa ego bụ isi',totalPlans:'Ngụkọta niile',depCount:'Ọnụọgụ nchekwa e mere',hideBal:'Zoo ego',showBal:'Gosi ego',recent:'Ọrụ ndị ọhụrụ',noRecent:'Enweghị ihe ma',depHead:'Chekwaa ego',depQ:'Ego ole ka ị chọrọ ichekwa?',amountLbl:'Ego a ga-echekwa',dateLbl:'Ụbọchị (a na-etinye ya n’onwe ya)',balNow:'Ego dị na Main wallet ugbu a',balAfter:'Main wallet mgbe nke ahụ gasịrị',total:'Ị ga-echekwa',go:'Chekwaa',depNote:'A ga-ewepụ ego na Main wallet gị ozugbo wee debe ya n’Atụmatụ Pụrụ Iche gị. A na-etinye ụbọchị n’onwe ya.',confirmDeposit:'Kwenye nchekwa',anytime:'Ị nwere ike iwepụta ego gị mgbe ọ bụla. Pịa Wepụ, ọ ga-aga ozugbo na Main wallet gị.',withdraw:'Wepụ',stats:'Ọnụ ọgụgụ',statsTitle:'Ọnụ ọgụgụ nchekwa',statsNote:'Eserese na-egosi ego gị niile (Atụmatụ Pụrụ Iche + Main wallet).',faq:'Ajụjụ',withdrawTitle:'Wepụ ego echekwara',wAmountQ:'Ego ole ka ị chọrọ iwepụ?',available:'Ego ị nwere ike iwepụ',all:'Ha niile',wGo:'Wepụ',wTo:'Ọ ga-aga na',wAfter:'Ego fọdụrụ n’nchekwa',wAmount:'Ego a ga-ewepụ',wNote:'A ga-agbakwunye ego ahụ na Main wallet gị.',confirmWithdraw:'Kwenye mwepụ',setLang:'Asụsụ',faqTitle:'Ka ibe a si arụ ọrụ',confirm:'Kwenye',cancelBtn:'Kagbuo',txTitle:'Nkọwa Azụmahịa',txType:'Ụdị Azụmahịa',txPlan:'Aha Atụmatụ',txId:'NJ Azụmahịa',txTime:'Ụbọchị & oge',support:'Nkwado Ndị Ahịa',supportSub:'Ajụjụ ọ bụla gbasara azụmahịa a?',viewReceipt:'Lee Akwụkwọ Azụmahịa',receiptTitle:'Akwụkwọ Azụmahịa',orderAmount:'Ego Atụmatụ',paymentAmount:'Ngụkọta Akwụrụ',share:'Kesaa',download:'Budata',
q1:'Kedu ka Atụmatụ Pụrụ Iche si arụ ọrụ?',a1:'Tinye ego ị chọrọ ichekwa. A na-ewepụ ego ahụ na Main wallet gị ozugbo wee debe ya nke ọma n’Atụmatụ Pụrụ Iche gị. A na-etinye ụbọchị n’onwe ya.',q2:'Enwere m ike iwepụta ego m mgbe ọ bụla?',a2:'Ee. Pịa Wepụ, tinye ego ahụ, ọ ga-alaghachi ozugbo na Main wallet gị.',q3:'Ọ nwere ụbọchị ma ọ bụ oke akọwapụtara?',a3:'Enweghị ụbọchị akọwapụtara. Chekwaa ego mgbe ọ bụla ị chọrọ (malite na ₦100), ego gị ga-anọ ebe a ruo mgbe ị wepụrụ ya.',q4:'Ebee ka m ga-ahụ ihe m chekwara?',a4:'Kaadị Atụmatụ Pụrụ Iche dị n’elu na-egosi ngụkọta gị. Nchekwa na mwepụ ọ bụla na-apụtakwa n’Akụkọ.',
m_deposited:'Nchekwa gara nke ọma. Etinyere ego n’Atụmatụ Pụrụ Iche gị.',m_withdrawn:'Mwepụ ego gara nke ọma. E zigara ego na Main wallet gị.',m_invalid_amount:'Tinye ego ₦100 ma ọ bụ karịa.',m_invalid_withdraw:'Tinye ego ị chọrọ iwepụ.',m_low_balance:'Ego dị na Main wallet gị ezughị.',m_insufficient:'Ego ị chọrọ iwepụ karịrị ihe ị chekwara.',m_nothing:'Ị nweghị ego ị ga-ewepụ ugbu a.',m_wallet_missing:'Achọtaghị Main wallet gị. Biko kpọtụrụ nkwado.',m_csrf:'Oge agafeela. Biko nwaa ọzọ.',m_error:'Ihe adịghị mma mere. Biko nwaa ọzọ.',menu:'Menu',netT:'Enweghị njikọ',netM:'Ndo, njikọ netwọk gị adaala. Biko lelee ịntanetị gị ma nwaa ọzọ.',netBack:'Ị alaghachila n’ịntanetị.',retry:'Nwaa ọzọ',procT:'Na-edozi…',procM:'Biko chere obere oge. Emechila peeji a.'},
ha:{back:'Koma baya',history:'Tarihi',histTitle:'Tarihin Shiri na Musamman',close:'Rufe',noHist:'Babu tarihi tukuna. Ajiyarka za ta bayyana a nan.',ev_created:'An ƙirƙiri shiri',ev_deposit:'Ajiya',ev_withdrawal:'Cire kuɗi',ev_completed:'An cimma manufa',ev_closed:'An rufe',success:'An yi nasara',failed:'Ba a yi nasara ba',done:'An gama',special:'Shiri na musamman',totalSaved:'Kuɗin da aka adana a Shiri na Musamman',mainWallet:'Babban walat',totalPlans:'Jimillar duka',depCount:'Ajiyar da aka yi',hideBal:'Ɓoye kuɗi',showBal:'Nuna kuɗi',recent:'Ayyuka na baya-bayan nan',noRecent:'Babu komai tukuna',depHead:'Yi ajiya',depQ:'Nawa kake so ka ajiye?',amountLbl:'Adadin da za a ajiye',dateLbl:'Rana (ta atomatik)',balNow:'Kuɗin Main wallet yanzu',balAfter:'Main wallet bayan haka',total:'Za ka adana',go:'Ajiye',depNote:'Za a cire kuɗi daga Main wallet ɗinka nan take a ajiye a Shiri na Musamman. Ana saita rana ta atomatik.',confirmDeposit:'Tabbatar da ajiya',anytime:'Za ka iya karɓar kuɗinka a kowane lokaci. Danna Cire, kuma zai tafi kai tsaye zuwa Main wallet ɗinka.',withdraw:'Cire',stats:'Kididdiga',statsTitle:'Kididdigar ajiya',statsNote:'Jadawalin yana nuna yadda kuɗinka suka rabu (Shiri na Musamman + Main wallet).',faq:'Tambayoyi',withdrawTitle:'Cire kuɗin ajiya',wAmountQ:'Nawa kake so ka karɓa?',available:'Abin da za ka iya karɓa',all:'Duka',wGo:'Cire',wTo:'Zai tafi zuwa',wAfter:'Abin da ya rage a ajiya',wAmount:'Kuɗin da za a cire',wNote:'Za a ƙara kuɗin a Main wallet ɗinka.',confirmWithdraw:'Tabbatar da cirewa',setLang:'Harshe',faqTitle:'Yadda wannan shafin yake aiki',confirm:'Tabbatar',cancelBtn:'Soke',txTitle:'Bayanan Ma\'amala',txType:'Nau\'in Ma\'amala',txPlan:'Sunan Shiri',txId:'ID na Ma\'amala',txTime:'Kwanan wata & Lokaci',support:'Taimakon Abokin Ciniki',supportSub:'Duk wata tambaya game da wannan ma\'amala?',viewReceipt:'Duba Rasit',receiptTitle:'Rasit ɗin Ma\'amala',orderAmount:'Adadin Shiri',paymentAmount:'Jimillar da aka biya',share:'Raba',download:'Zazzage',
q1:'Yaya Shiri na Musamman yake aiki?',a1:'Shigar da adadin da kake so ka ajiye. Ana cire kuɗin daga Main wallet ɗinka nan take a ajiye shi lafiya a Shiri na Musamman. Ana saita rana ta atomatik.',q2:'Zan iya karɓar kuɗina a kowane lokaci?',a2:'Eh. Danna Cire, shigar da adadi, kuma zai koma kai tsaye zuwa Main wallet ɗinka.',q3:'Akwai ranar da aka kayyade ko iyaka?',a3:'Babu ranar da aka kayyade. Ka ajiye kuɗi duk lokacin da kake so (daga ₦100), kuɗinka zai tsaya a nan har sai ka cire.',q4:'A ina zan ga abin da na adana?',a4:'Katin Shiri na Musamman a sama yana nuna jimillar ka. Kowace ajiya da cirewa tana bayyana a Tarihi.',
m_deposited:'An yi ajiya cikin nasara. An ƙara kuɗi a Shiri na Musamman naka.',m_withdrawn:'An cire kuɗi cikin nasara. An aika kuɗin zuwa Main wallet ɗinka.',m_invalid_amount:'Shigar da kuɗi ₦100 ko fiye.',m_invalid_withdraw:'Shigar da kuɗin da kake son cirewa.',m_low_balance:'Kuɗin Main wallet ɗinka bai isa ba.',m_insufficient:'Kuɗin da kake so ya fi abin da ka adana.',m_nothing:'Ba ka da kuɗin da za ka cire tukuna.',m_wallet_missing:'Ba a sami Main wallet ɗinka ba. Don Allah tuntuɓi tallafi.',m_csrf:'Lokaci ya ƙare. Don Allah sake gwadawa.',m_error:'An samu matsala. Don Allah sake gwadawa.',menu:'Menu',netT:'Babu haɗin intanet',netM:'Yi haƙuri, haɗin hanyar sadarwarka ya kasa. Da fatan a duba intanet ɗinka a sake gwadawa.',netBack:'Ka dawo kan intanet.',retry:'Sake gwadawa',procT:'Ana aiwatarwa…',procM:'Da fatan a jira ɗan lokaci. Kada ka rufe wannan shafin.'}
}

const EXTRA: Record<string, string> = {
  supportSoon: 'Support opens from the dashboard menu.',
  shareSaved: 'Receipt image saved. Attach it in WhatsApp or your preferred app to share.',
  shareFail: 'Unable to prepare the receipt for sharing. Please try again.',
  pdfFail: 'Could not create the PDF receipt. Please try again.',
  menu: 'Menu',
}
const DICT: Record<Lang, Record<string, string>> = { en: { ...EXTRA, ...RAW.en }, yo: RAW.yo, ig: RAW.ig, ha: RAW.ha }
const LANG_NAMES: Record<Lang, string> = { en: 'English', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' }

/* ─────────────────────────── helpers */
const pad = (n: number, l = 2) => String(n).padStart(l, '0')
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, saved: 0, planId: 0, deps: 0, history: [], histSeq: 0 }
}

function addHist(d: Store, type: EvType, amount: number, at = new Date()) {
  d.histSeq += 1
  d.history.unshift({ id: d.histSeq, type, amount, planName: PLAN_NAME, at: at.toISOString() })
  if (d.history.length > 200) d.history.length = 200
  return d.histSeq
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
    <div className="sp-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`sp-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="sp-dhead"><h3>{title}</h3>{onClose && <button type="button" className="sp-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`sp-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/* ═══════════════════════════ component */
export default function SpecialPlanPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { toast, openPanel } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'stats' | 'faq' | 'history' | 'withdraw' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [net, setNet] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const [amount, setAmount] = useState('')
  const [err, setErr] = useState('')
  const [wAmount, setWAmount] = useState('')
  const [wErr, setWErr] = useState('')

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? DICT.en[k] ?? k
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))

  /* persistence */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('sp-fonts')) return
    const l = document.createElement('link')
    l.id = 'sp-fonts'; l.rel = 'stylesheet'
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
  const grand = round2(store.saved + store.wallet)
  const pct = grand > 0 ? Math.round((store.saved / grand) * 100) : 0
  const shown = useCountUp(store.saved, hide)
  const todayLong = useMemo(() => niceDate(new Date(), LONG), [])
  const todayShort = useMemo(() => niceDate(new Date(), { day: 'numeric', month: 'short', year: 'numeric' }), [])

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
      if (!d.planId) { d.planId = 1; addHist(d, 'created', 0, now) }
      d.wallet = round2(d.wallet - a)
      d.saved = round2(d.saved + a)
      d.deps += 1
      addHist(d, 'deposit', a, now)
      setStore(d)
      setAmount('')
      finish({ ok: true, title: t('success'), msg: t('m_deposited'), rows: [[t('amountLbl'), fmt(a), 'big'], [t('dateLbl'), niceDate(now, LONG)]], party: true })
    } catch { fail('error') }
  }

  const doWithdraw = (a: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      if (a > round2(d.saved)) return fail('insufficient')
      d.saved = round2(d.saved - a)
      d.wallet = round2(d.wallet + a)
      addHist(d, 'withdrawal', a, now)
      setStore(d)
      finish({ ok: true, title: t('success'), msg: t('m_withdrawn'), rows: [[t('wAmount'), fmt(a), 'big']], party: true })
    } catch { fail('error') }
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onDeposit = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(amount) || 0)
    if (a < MIN || a > MAX) return setErr(t('m_invalid_amount'))
    if (a > store.wallet + 0.001) return setErr(t('m_low_balance'))
    setErr('')
    askConfirm({
      title: t('confirmDeposit'),
      rows: [[t('amountLbl'), fmt(a), 'big'], [t('dateLbl'), todayLong], [t('balAfter'), fmt(store.wallet - a)]],
      note: t('depNote'), onOk: () => runBusy(() => doDeposit(a)),
    })
  }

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
      onclone: doc => { const el = doc.querySelector('.sp-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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

  const a = parseFloat(amount) || 0

  /* ═════════ render */
  return (
    <div className="sp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="sp-hero">
        <div className="sp-deco" />
        <div className="sp-top"><span className="sp-tag">{t('special')}</span></div>
        <div className="sp-lbl">
          <span>{t('totalSaved')}</span>
          <button type="button" className="sp-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="sp-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="sp-stats">
          <div className="sp-stat"><small>{t('mainWallet')}</small><strong>{mask(store.wallet)}</strong></div>
          <div className="sp-stat"><small>{t('depCount')}</small><strong>{store.deps}</strong></div>
        </div>
      </section>

      {/* actions */}
      <section className="sp-card">
        <p className="sp-anytime">{t('anytime')}</p>
        <div className="sp-wbtns">
          <button type="button" className="sp-w-main" onClick={openWithdraw}><Ic size={15} sw={2.2}><path d="M12 5v12M6 11l6 6 6-6M5 20h14" /></Ic><span>{t('withdraw')}</span></button>
          <button type="button" className="sp-w-sec" onClick={() => setModal('stats')}><Ic size={14}><path d="M3 20h18" /><path d="M12 20V10" /><path d="M18 20V4" /><path d="M6 20v-4" /></Ic><span>{t('stats')}</span></button>
          <button type="button" className="sp-w-sec" onClick={() => setModal('faq')}><Ic size={14}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6M12 17.2h.01" /></Ic><span>{t('faq')}</span></button>
        </div>
      </section>

      {/* deposit form */}
      <section className="sp-card">
        <h3 className="sp-h3" style={{ marginBottom: 6 }}>⚡ <span>{t('depHead')}</span></h3>
        <p className="sp-sub" style={{ marginTop: 0 }}>{t('depNote')}</p>
        <form onSubmit={onDeposit} autoComplete="off">
          <div className="sp-q">{t('depQ')}</div>
          <div className="sp-money"><b>₦</b><input className="sp-field" type="number" inputMode="numeric" min={MIN} max={MAX} step={50} required placeholder="1000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="sp-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>

          <div className="sp-sum" aria-live="polite">
            <div className="sp-sum-row"><span>{t('amountLbl')}</span><strong>{a > 0 ? fmt(a) : '—'}</strong></div>
            <div className="sp-sum-row"><span>{t('dateLbl')}</span><strong>{todayShort}</strong></div>
            <div className="sp-sum-row"><span>{t('balNow')}</span><strong>{mask(store.wallet)}</strong></div>
            <div className="sp-sum-row big"><span>{t('total')}</span><strong>{fmt(a)}</strong></div>
          </div>
          {err && <div className="sp-err" role="alert">{err}</div>}
          <button className="sp-go" type="submit">{t('go')}</button>
        </form>
      </section>

      {/* recent activity */}
      <section className="sp-recent">
        <div className="sp-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="sp-none">{t('noRecent')}</div> : (
          <div className="sp-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              return (
                <button type="button" key={h.id} className={`sp-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="sp-it-t"><span>{m.ico}</span><span>{t(m.key)}</span></div>
                  <div className="sp-it-a">{h.amount > 0 ? mask(h.amount) : '—'}</div>
                  <div className="sp-it-d">{niceDate(new Date(h.at), { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="sp-m">
          <div className="sp-dd sp-dd-pin" ref={menuRef}>
            <button type="button" className={`sp-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`sp-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="sp-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="sp-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`sp-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="sp-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="sp-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>

          {/* stats */}
          <Modal open={modal === 'stats'} onClose={() => setModal(null)} title={t('statsTitle')} closeLabel={t('close')}>
            <div className="sp-dbody" style={{ paddingTop: 16 }}>
              <div className="sp-stat-grid">
                <div className="sp-stat-card gold"><small>{t('totalSaved')}</small><strong>{fmt(store.saved)}</strong></div>
                <div className="sp-stat-card green"><small>{t('mainWallet')}</small><strong>{fmt(store.wallet)}</strong></div>
                <div className="sp-stat-card"><small>{t('depCount')}</small><strong>{store.deps}</strong></div>
                <div className="sp-stat-card"><small>{t('totalPlans')}</small><strong>{fmt(grand)}</strong></div>
              </div>
              <div className="sp-chart-wrap">
                <div className="sp-donut" style={{ '--pct': `${pct}%` } as CSSProperties}><span className="sp-donut-label">{pct}%</span></div>
                <div className="sp-chart-leg">
                  <div className="sp-leg-item"><span><i style={{ background: 'var(--g)' }} /> {PLAN_NAME}</span> <b>{fmt(store.saved)}</b></div>
                  <div className="sp-leg-item"><span><i style={{ background: '#f0f3f0' }} /> {t('mainWallet')}</span> <b>{fmt(store.wallet)}</b></div>
                </div>
              </div>
              <p className="sp-stat-note">{t('statsNote')}</p>
            </div>
          </Modal>

          {/* faq */}
          <Modal open={modal === 'faq'} onClose={() => setModal(null)} title={t('faqTitle')} closeLabel={t('close')}>
            <div className="sp-dbody">
              {[1, 2, 3, 4].map(n => <details className="sp-faq" key={n} open={n === 1}><summary>{t('q' + n)}</summary><p>{t('a' + n)}</p></details>)}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="sp-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="sp-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => {
                const m = EV[h.type]
                return (
                  <button type="button" key={h.id} className={`sp-h ${m.in ? 'in' : 'out'}`} onClick={() => openTx(h)}>
                    <span className="sp-h-ico">{m.ico}</span>
                    <div className="sp-h-main"><div className="sp-h-t">{t(m.key)}</div><div className="sp-h-s">{h.planName} · {niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                    <div className="sp-h-amt">{h.amount > 0 ? `${m.sign}${mask(h.amount)}` : ''}</div>
                    <svg className="sp-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="sp-dbody" style={{ padding: 16 }}>
                <div className="sp-dcard">
                  <div className="sp-dstatus"><span>{t('success')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="sp-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="sp-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                </div>
                <div className="sp-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="sp-drow"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="sp-drow"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="sp-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="sp-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="sp-support" onClick={() => (onSupport ? onSupport() : openPanel('support'))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="sp-go sp-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="sp-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="sp-receipt" ref={receiptRef}>
                  <div className="sp-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="sp-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="sp-r-big">{fmt(tx.amount)}</div>
                  <div className="sp-r-sub">{t('success')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="sp-r-row"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="sp-r-row"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="sp-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  <div className="sp-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="sp-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="sp-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* withdraw */}
          <Modal open={modal === 'withdraw'} onClose={() => setModal(null)} title={t('withdrawTitle')} closeLabel={t('close')}>
            <div className="sp-dbody" style={{ paddingTop: 16 }}>
              <form onSubmit={onWithdraw} autoComplete="off">
                <div className="sp-q" style={{ marginTop: 0 }}>{t('wAmountQ')}</div>
                <div className="sp-money"><b>₦</b><input className="sp-field" type="number" inputMode="decimal" min={1} step={0.01} max={store.saved > 0 ? store.saved : undefined} required placeholder="0.00" value={wAmount} onChange={e => { setWAmount(e.target.value); setWErr('') }} /></div>
                <div className="sp-quick">
                  <button type="button" onClick={() => { setWAmount(store.saved > 0 ? store.saved.toFixed(2) : ''); setWErr('') }}>{t('all')}</button>
                </div>
                <div className="sp-sum">
                  <div className="sp-sum-row"><span>{t('available')}</span><strong>{fmt(store.saved)}</strong></div>
                  <div className="sp-sum-row"><span>{t('wTo')}</span><strong>{t('mainWallet')}</strong></div>
                </div>
                {wErr && <div className="sp-err" role="alert">{wErr}</div>}
                <button className="sp-go" type="submit">{t('wGo')}</button>
              </form>
            </div>
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="sp-dbody">
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="sp-cnote">{confirm.note}</p>}
                <div className="sp-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t('confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="sp-res">
            <div className="sp-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="sp-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="sp-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`sp-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="sp-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.rows.length > 0 && <div className="sp-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>}
                <div className="sp-rbtns">
                  <button type="button" className="sp-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {net && (
            <div className={`sp-net${net === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="sp-net-i">{net === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with sp- */
const CSS = `
.sp,.sp-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.sp{max-width:760px;margin:0 auto;padding-bottom:100px}
.sp *,.sp-m *{box-sizing:border-box}
.sp h3,.sp h4,.sp-m h3{margin:0}
.sp button,.sp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.sp button:focus-visible,.sp-m button:focus-visible,.sp-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.sp-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.sp-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.sp-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.sp-dd{position:relative}
.sp-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.sp-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.sp-burger i,.sp-burger i:before,.sp-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.sp-burger i{position:relative}
.sp-burger i:before,.sp-burger i:after{content:"";position:absolute;left:0}
.sp-burger i:before{top:-6px}.sp-burger i:after{top:6px}
.sp-burger.on{background:var(--yl);border-color:var(--yb)}
.sp-burger.on i{background:transparent}
.sp-burger.on i:before{top:0;transform:rotate(45deg)}
.sp-burger.on i:after{top:0;transform:rotate(-45deg)}
.sp-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.sp-hpanel.open{opacity:1;visibility:visible;transform:none}
.sp-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.sp-hitem:hover{background:var(--p)}
.sp-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.sp-hic.y{background:#fff3cf;color:#8a6200}
.sp-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.sp-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.sp-menu.open{display:grid}
.sp-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.sp-menu button:hover{background:var(--p);color:var(--g)}
.sp-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.sp-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.sp-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.sp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.sp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.sp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.sp-hero>*:not(.sp-deco){position:relative;z-index:1}
.sp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.sp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.sp-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.sp-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.sp-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.sp-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.sp-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.sp-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.sp-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-stat:first-child strong{color:#ffe08a}
.sp-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.sp-next small{color:#ffffffc9;font-size:11px}
.sp-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.sp-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:sppulse 2s ease-out infinite}
@keyframes sppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.sp-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.sp-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.sp-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.sp-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.sp-anytime:before{content:"💡";flex:none}
.sp-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.sp-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.sp-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.sp-w-main:hover{transform:translateY(-1px)}
.sp-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.sp-w-sec:hover{background:#e0f0e6}

.sp-recent{margin-top:16px}
.sp-rt{margin:0 4px 9px}
.sp-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.sp-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.sp-strip::-webkit-scrollbar{display:none}
.sp-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.sp-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-it.in .sp-it-a{color:#167449}
.sp-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.sp-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.sp-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.sp-h3+.sp-sub+.sp-q{margin-top:0}
.sp-chips{display:flex;flex-wrap:wrap;gap:8px}
.sp-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.sp-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.sp-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.sp-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.sp-money{position:relative}
.sp-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.sp-money .sp-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.sp-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.sp-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.sp-quick button:hover,.sp-quick button.on{background:#ffefba;border-style:solid}
.sp-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.sp-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.sp-sum-row+.sp-sum-row{border-top:1px dashed #e0e9e2}
.sp-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.sp-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.sp-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.sp-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.sp-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.sp-go:hover{transform:translateY(-1px)}
.sp-go.sp-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.sp-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.sp-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.sp-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.sp-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.sp-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.sp-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.sp-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.sp-plan.paused{border-left-color:#d5ddd8;background:#fff}
.sp-plan.completed{border-left-color:#7fa3de}
.sp-plan+.sp-plan{margin-top:10px}
.sp-plan-top{display:flex;align-items:center;gap:10px}
.sp-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.sp-plan-main{min-width:0;flex:1}
.sp-plan-name{font-size:13px;font-weight:800}
.sp-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.sp-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.sp-due{font-size:10px;font-weight:700;color:var(--g)}
.sp-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.sp-st.paused{background:#fff4d9;color:#9b6800}
.sp-st.completed{background:#eaf0fb;color:#2a55a0}
.sp-st.cancelled{background:#fdecea;color:#b42318}
.sp-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.sp-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.sp-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.sp-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-pst.gold{background:var(--yl);border-color:var(--yb)}
.sp-pst.gold strong{color:#7a5600}
.sp-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.sp-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.sp-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.sp-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.sp-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.sp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.sp-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:sppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes sppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.sp-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.sp-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.sp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.sp-dbody{overflow-y:auto;padding:6px 18px 20px}
.sp-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.sp-h:hover{background:#f8faf8}
.sp-h:last-child{border-bottom:0}
.sp-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.sp-h.in .sp-h-ico{background:#e8f5ed}
.sp-h-main{min-width:0;flex:1}
.sp-h-t{font-size:12.5px;font-weight:700}
.sp-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.sp-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.sp-h.in .sp-h-amt{color:#167449}
.sp-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.sp-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.sp-crow:last-child{border-bottom:0}
.sp-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.sp-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.sp-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.sp-cbtns{display:flex;gap:10px;margin-top:18px}
.sp-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.sp-cbtns .no{background:#f0f3f0;color:#4f5d54}
.sp-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.sp-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.sp-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.sp-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.sp-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.sp-csub{margin-top:5px;color:var(--muted);font-size:12px}

.sp-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.sp-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.sp-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.sp-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:spbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.sp-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.sp-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:sppulse2 1.6s .5s ease-out 2}
.sp-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes sppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.sp-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:spdraw .45s .25s ease forwards}
@keyframes spdraw{to{stroke-dashoffset:0}}
@keyframes spbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.sp-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.sp-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.sp-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.sp-rbtns{width:100%}
.sp-res .sp-go{margin-top:18px}
.sp-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.sp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:spconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes spconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.sp-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:spspin .9s linear infinite}
@keyframes spspin{to{transform:rotate(360deg)}}

.sp-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:spnet .3s ease}
.sp-net.ok{border-color:#cfe8d8}
.sp-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.sp-net.ok .sp-net-i{background:#e8f5ed}
.sp-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.sp-net b{display:block;color:#b42318;font-size:12.5px}
.sp-net.ok b{color:#126b3f}
.sp-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes spnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.sp-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.sp-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.sp-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.sp-stat-card.green{background:var(--p);border-color:#d6e8dc}
.sp-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.sp-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.sp-stat-card.gold strong{color:#7a5600}
.sp-stat-card.green strong{color:var(--g)}
.sp-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.sp-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.sp-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.sp-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.sp-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.sp-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.sp-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.sp-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.sp-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.sp-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.sp-chart-bar.current .sp-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.sp-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.sp-chart-bar.current .sp-chart-lbl{color:var(--g);font-weight:800}
.sp-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.sp-chart-bar:hover .sp-chart-tip,.sp-chart-bar.sel .sp-chart-tip{opacity:1}

.sp-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.sp-faq:last-child{border-bottom:0}
.sp-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.sp-faq summary::-webkit-details-marker{display:none}
.sp-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.sp-faq[open] summary:after{content:"−"}
.sp-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.sp-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.sp-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.sp-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.sp-drow span:first-child{color:#8b968f}
.sp-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.sp-drow.total strong{color:var(--g);font-size:14.5px}
.sp-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.sp-support:hover{background:#f8faf8}
.sp-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.sp-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.sp-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.sp-support>svg{color:#cbd5cd}

.sp-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.sp-receipt:before,.sp-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.sp-receipt:before{left:-6px;background-position:right 0}
.sp-receipt:after{right:-6px}
.sp-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.sp-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.sp-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.sp-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.sp-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.sp-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.sp-r-row:last-child{border-bottom:0}
.sp-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.sp-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.sp-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.sp-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.sp-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .sp-modal{padding:16px}
  .sp-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .sp-res{max-width:none}
  .sp-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .sp-card{padding:15px;border-radius:20px}
  .sp-hero{padding:16px 15px 17px;border-radius:20px}
  .sp-wbtns{grid-template-columns:1fr 1fr}
  .sp-w-main{grid-column:1/-1}
  .sp-it{flex-basis:calc((100% - 10px)/2)}
  .sp-fab span{display:none}
  .sp-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .sp-pstats{grid-template-columns:1fr 1fr}
  .sp-pstats .sp-pst:last-child{grid-column:1/-1}
  .sp-big{font-size:27px}
  .sp-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.sp *,.sp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.sp-conf{display:none}}

/* ---- Special Plan specifics: donut stats ---- */
.sp-chart-wrap{margin-top:20px;border-top:1px solid var(--line);padding-top:18px;display:flex;align-items:center;gap:20px}
.sp-donut{position:relative;width:90px;height:90px;border-radius:50%;background:conic-gradient(var(--g) 0% var(--pct),#f0f3f0 var(--pct) 100%);flex:none;display:grid;place-items:center}
.sp-donut:before{content:"";position:absolute;inset:10px;border-radius:50%;background:#fff;box-shadow:inset 0 2px 6px #0001}
.sp-donut-label{position:relative;z-index:1;font:800 18px var(--fh);color:var(--g);letter-spacing:-.03em}
.sp-chart-leg{flex:1;display:flex;flex-direction:column;gap:8px}
.sp-leg-item{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:11.5px;font-weight:600;color:#66756b}
.sp-leg-item span{display:flex;align-items:center;gap:6px}
.sp-leg-item i{width:8px;height:8px;border-radius:50%;display:inline-block}
.sp-leg-item b{color:var(--ink);font-size:12px}
.sp-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.sp-chart-wrap .sp-chart-title{display:none}
@media(max-width:520px){.sp-stat-grid{grid-template-columns:1fr}.sp-chart-wrap{flex-direction:column;gap:12px}}
`
