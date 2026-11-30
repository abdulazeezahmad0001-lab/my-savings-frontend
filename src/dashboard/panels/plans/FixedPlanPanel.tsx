import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDashboard } from '../../DashboardContext'

/* ════════════════════════════════════════════════════════════════════════
   TAKE A STEP · Fixed Plan ("Lock It") — React panel
   Port of fixed-plan.php: lock money from the Main wallet for 1 / 3 / 6 / 12
   months, collect at maturity, or withdraw early with a 5% charge.
   History → transaction details → receipt (share PNG / download PDF),
   hide-balance, language menu (EN / YO / IG / HA), offline banner.

   Needs:  npm i html2canvas jspdf        (both are loaded lazily on export)
   Logo:   /public/images/logo.jpg        (used on the receipt)

   DATA LAYER: everything below `api layer` persists to localStorage so the
   panel works today. When the Node/PHP endpoints are ready, replace the
   `doCreate / doWithdraw / doEarly` bodies and `loadStore` with fetch calls.
   ════════════════════════════════════════════════════════════════════════ */

type Lang = 'en' | 'yo' | 'ig' | 'ha'
type EvType = 'locked' | 'paid' | 'early'

interface Plan { id: number; name: string; principal: number; months: number; rate: number; startDate: string; maturityDate: string; expectedReturn: number }
interface Hist { id: number; planId: number; type: EvType; amount: number; fee: number; planName: string; at: string }
interface Store { wallet: number; plans: Plan[]; history: Hist[]; planSeq: number; histSeq: number }
interface Tx { id: string; type: EvType; plan: string; amount: number; fee: number; date: string }
interface ConfirmState { title: string; rows: [string, string, ('big' | 'bad')?][]; note?: string; danger?: boolean; okKey?: string; onOk: () => void }
interface Bit { x: number; y: number; r: number; bg: string; delay: number; round: boolean }
interface ResultState { ok: boolean; title: string; msg: string; rows: [string, string][]; bits: Bit[] }

const MONTH_OPTS = [1, 3, 6, 12]
const RATES: Record<number, number> = { 1: 0, 3: 0, 6: 0, 12: 0 } // % return per term (same as $rates in the PHP)
const FEE_PCT = 5 // early-withdrawal charge (FP_EARLY_FEE_PCT)
const MIN = 1000
const MAX = 50_000_000
const QUICK = [5000, 10000, 20000, 50000, 100000]
const DEMO_WALLET = 100000 // starting Main wallet for local mode — remove when wired to the real wallet
const STORE_KEY = 'tas_fixed_plan_v1'
const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EV: Record<EvType, { ico: string; key: string; in: boolean; sign: string }> = {
  locked: { ico: '🔒', key: 'ev_locked', in: false, sign: '−' },
  paid: { ico: '💸', key: 'ev_paid', in: true, sign: '+' },
  early: { ico: '⚠️', key: 'ev_early', in: true, sign: '+' },
}

/* ─────────────────────────── copy (EN / YO / IG / HA, straight from the PHP page) */
const RAW: Record<Lang, Record<string, string>> = {
en:{back:'Back',success:'Successful',failed:'Not successful',done:'Done',m_duplicate:'This was already submitted. Check your plans below.',history:'History',histTitle:'Plan history',close:'Close',noHist:'No history yet. Your locked and paid plans will show here.',ev_locked:'Money locked',ev_paid:'Paid to wallet',ev_early:'Closed early',totalFixed:'Total in Fixed Plan',mainWallet:'Main wallet',grandTotal:'Total (Fixed + Main)',hideBal:'Hide balance',showBal:'Show balance',recent:'Recent activity',noRecent:'Nothing yet',amountQ:'How much do you want to lock?',durQ:'Lock it for how long?',month:'month',months:'months',lockSum:'You lock',matures:'You can collect it on',retAdded:'Return added',balAfter:'Main wallet balance after',payout:'You get back',go:'Lock my money',earlyNote:'Need your money before this date? Emergency withdrawal attracts a {fee}% charge.',myPlans:'My Fixed Plans',myPlansShort:'My plans',none:'No fixed plan yet. Lock your first one above.',st_locked:'Locked',st_matured:'Matured',st_paid:'Paid',st_closed:'Closed early',until:'You can collect it on',daysLeft:'days left',withdraw:'Withdraw to wallet',emergency:'Emergency withdraw',chargeWord:'Charge',walletNow:'Main wallet balance now:',confirmLock:'Confirm your lock',cAmount:'Amount',cDur:'Duration',confirm:'Confirm',cancelBtn:'Cancel',confirmEarly:'Emergency withdrawal',cLocked:'Amount locked',cFee:'Charge ({fee}%)',cReceive:'You receive',earlyWarn:'This closes the plan now and no return is paid.',lockNote:'Your money moves from the Main wallet into the Fixed Plan when you confirm.',menu:'Menu',setLang:'Language',netT:'No connection',netM:'Sorry, your network connection failed. Please check your internet and try again.',netBack:'You are back online.',retry:'Retry',procT:'Processing…',procM:'Please wait a moment. Do not close this page.',
txTitle:'Transaction Details',txType:'Transaction Type',txPlan:'Plan Name',txId:'Transaction ID',txTime:'Date & time',support:'Customer Support',supportSub:'Any Questions about this transaction?',viewReceipt:'View Receipt',receiptTitle:'Transaction Receipt',orderAmount:'Plan Amount',paymentAmount:'Total Paid',share:'Share',download:'Download',
m_created:'Done! Your money is locked.',m_paid:'Paid into your wallet.',m_early:'Plan closed early. Money paid into your wallet after the charge.',m_funds:'Not enough money in your wallet.',m_invalid_amount:'Enter at least ₦1,000.',m_invalid_term:'Choose how long to lock it.',m_not_matured:'This plan has not matured yet.',m_no_wallet:'Wallet is not connected yet. Please contact support.',m_csrf:'Session expired. Please try again.',m_error:'Something went wrong. Please try again.'},
yo:{back:'Padà',success:'Ó ṣàṣeyọrí',failed:'Kò ṣàṣeyọrí',done:'Ó tán',m_duplicate:'A ti fi èyí ránṣẹ́ tẹ́lẹ̀. Wo àwọn ètò rẹ ní ìsàlẹ̀.',history:'Ìtàn',histTitle:'Ìtàn àwọn ètò',close:'Pa á',noHist:'Kò sí ìtàn síbẹ̀. Àwọn ètò tí o tì àti èyí tí a san yóò hàn níbí.',ev_locked:'A tì owó pa',ev_paid:'A san án sí àpamọ́wọ́',ev_early:'A pa á ṣáájú',totalFixed:'Àpapọ̀ owó nínú Ètò Ìdúró',mainWallet:'Àpamọ́wọ́ pàtàkì',grandTotal:'Àpapọ̀ (Ìdúró + Pàtàkì)',hideBal:'Fi owó pamọ́',showBal:'Fi owó hàn',recent:'Ìgbòkègbodò àìpẹ́',noRecent:'Kò sí nǹkan síbẹ̀',amountQ:'Èló ni o fẹ́ tì pa?',durQ:'Fún ìgbà wo ni o fẹ́ tì í?',month:'oṣù',months:'oṣù',lockSum:'O tì',matures:'O lè gbà á ní',retAdded:'Èrè tí a fi kún',balAfter:'Owó tó kù nínú Main wallet',payout:'O máa gbà padà',go:'Tì owó mi',earlyNote:'Tí o bá nílò owó rẹ ṣáájú ọjọ́ yìí, ìyọkúrò pàjáwìrì ní owó ìdíyelé {fee}%.',myPlans:'Àwọn Ètò Ìdúró mi',myPlansShort:'Àwọn ètò mi',none:'Kò sí ètò ìdúró síbẹ̀. Tì àkọ́kọ́ rẹ lókè.',st_locked:'Ti tì',st_matured:'Ó ti pé',st_paid:'A ti san',st_closed:'A pa á ṣáájú',until:'O lè gbà á ní',daysLeft:'ọjọ́ ló kù',withdraw:'Yọ owó sí àpamọ́wọ́',emergency:'Yọ owó pàjáwìrì',chargeWord:'Owó ìdíyelé',walletNow:'Owó inú Main wallet báyìí:',confirmLock:'Jẹ́rìí ìtìpa rẹ',cAmount:'Iye',cDur:'Ìgbà',confirm:'Jẹ́rìí',cancelBtn:'Fagilé',confirmEarly:'Ìyọkúrò pàjáwìrì',cLocked:'Iye tí a tì',cFee:'Owó ìdíyelé ({fee}%)',cReceive:'O máa gbà',earlyWarn:'Èyí yóò pa ètò náà báyìí, a kò sì ní san èrè kankan.',lockNote:'Owó rẹ yóò kúrò nínú Main wallet lọ sí Ètò Ìdúró nígbà tí o bá jẹ́rìí sí i.',menu:'Àtòjọ',setLang:'Èdè',netT:'Kò sí ìsopọ̀',netM:'Má bínú, ìsopọ̀ nẹ́tíwọ́ọ̀kì rẹ ti já. Jọ̀wọ́ ṣàyẹ̀wò íńtánẹ́ẹ̀tì rẹ kí o tún gbìyànjú.',netBack:'O ti padà sórí íńtánẹ́ẹ̀tì.',retry:'Tún gbìyànjú',procT:'À ń ṣe é…',procM:'Jọ̀wọ́ dúró díẹ̀. Má ti ojú ìwé yìí.',
txTitle:'Awọn alaye Iṣowo',txType:'Iru Iṣowo',txPlan:'Orukọ Eto',txId:'ID Iṣowo',txTime:'Ọjọ & akoko',support:'Itenile Olumulo',supportSub:'Ni ibeere eyikeyi nipa iṣowo yii?',viewReceipt:'Wo Risiti',receiptTitle:'Risiti Iṣowo',orderAmount:'Iye Eto',paymentAmount:'Lapapọ Ti San',share:'Pin',download:'Gba lati ori ẹrọ',
m_created:'Ó parí! A ti tì owó rẹ.',m_paid:'A ti san án sínú àpamọ́wọ́ rẹ.',m_early:'A ti pa ètò náà ṣáájú. A san owó sínú àpamọ́wọ́ rẹ lẹ́yìn ìdíyelé.',m_funds:'Owó inú àpamọ́wọ́ rẹ kò tó.',m_invalid_amount:'Tẹ ₦1,000 tàbí jù bẹ́ẹ̀ lọ.',m_invalid_term:'Yan ìgbà tí o fẹ́ tì í.',m_not_matured:'Ètò yìí kò tíì pé.',m_no_wallet:'A kò tíì so àpamọ́wọ́ mọ́ ọ. Jọ̀wọ́ kàn sí ìrànlọ́wọ́.',m_csrf:'Àkókò ti parí. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.',m_error:'Nǹkan kan ṣẹlẹ̀. Jọ̀wọ́ gbìyànjú lẹ́ẹ̀kan sí i.'},
ig:{back:'Laghachi',success:'Ọ gara nke ọma',failed:'Ọ gaghị nke ọma',done:'Emechara',m_duplicate:'E zigara nke a ugbu a. Lelee atụmatụ gị n’okpuru.',history:'Akụkọ',histTitle:'Akụkọ atụmatụ',close:'Mechie',noHist:'Enweghị akụkọ ma. Atụmatụ ị kpọchiri na nke e kwụrụ ga-egosi ebe a.',ev_locked:'E kpọchiri ego',ev_paid:'E kwụrụ n’akpa ego',ev_early:'Emechiri n’oge',totalFixed:'Ngụkọta ego n’Atụmatụ Kwụ ọtọ',mainWallet:'Akpa ego bụ isi',grandTotal:'Ngụkọta (Kwụ ọtọ + Isi)',hideBal:'Zoo ego',showBal:'Gosi ego',recent:'Ọrụ ndị ọhụrụ',noRecent:'Enweghị ihe ma',amountQ:'Ego ole ka ị chọrọ ikpọchi?',durQ:'Ruo ogologo oge ole ka ị chọrọ ikpọchi ya?',month:'ọnwa',months:'ọnwa',lockSum:'Ị kpọchiri',matures:'Ị nwere ike iwere ya na',retAdded:'Uru agbakwunyere',balAfter:'Ego fọdụrụ na Main wallet',payout:'Ị ga-anata',go:'Kpọchie ego m',earlyNote:'Ị chọrọ ego gị tupu ụbọchị a? Iwepụ n’ihe mberede nwere ụgwọ {fee}%.',myPlans:'Atụmatụ Kwụ ọtọ m',myPlansShort:'Atụmatụ m',none:'Enweghị atụmatụ kwụ ọtọ ma. Kpọchie nke mbụ gị n’elu.',st_locked:'Kpọchiri',st_matured:'Eruola',st_paid:'E kwụọla',st_closed:'Emechiri n’oge',until:'Ị nwere ike iwere ya na',daysLeft:'ụbọchị fọdụrụ',withdraw:'Wepụta n’akpa ego',emergency:'Wepụta n’ihe mberede',chargeWord:'Ụgwọ',walletNow:'Ego dị na Main wallet ugbu a:',confirmLock:'Kwenye mkpọchi gị',cAmount:'Ego',cDur:'Oge',confirm:'Kwenye',cancelBtn:'Kagbuo',confirmEarly:'Iwepụ n’ihe mberede',cLocked:'Ego e kpọchiri',cFee:'Ụgwọ ({fee}%)',cReceive:'Ị ga-anata',earlyWarn:'Nke a ga-emechi atụmatụ ugbu a, a gaghị akwụ uru ọ bụla.',lockNote:'Ego gị ga-esi na Main wallet pụọ banye n’Atụmatụ Kwụ ọtọ mgbe ị kwenyere.',menu:'Menu',setLang:'Asụsụ',netT:'Enweghị njikọ',netM:'Ndo, njikọ netwọk gị adaala. Biko lelee ịntanetị gị ma nwaa ọzọ.',netBack:'Ị alaghachila n’ịntanetị.',retry:'Nwaa ọzọ',procT:'Na-edozi…',procM:'Biko chere obere oge. Emechila peeji a.',
txTitle:'Nkọwa Azụmahịa',txType:'Ụdị Azụmahịa',txPlan:'Aha Atụmatụ',txId:'NJ Azụmahịa',txTime:'Ụbọchị & oge',support:'Nkwado Ndị Ahịa',supportSub:'Ajụjụ ọ bụla gbasara azụmahịa a?',viewReceipt:'Lee Akwụkwọ Azụmahịa',receiptTitle:'Akwụkwọ Azụmahịa',orderAmount:'Ego Atụmatụ',paymentAmount:'Ngụkọta Akwụrụ',share:'Kesaa',download:'Budata',
m_created:'Emela! E kpọchiri ego gị.',m_paid:'E kwụọla ya n’akpa ego gị.',m_early:'Emechiri atụmatụ n’oge. E kwụrụ ego n’akpa ego gị mgbe e wepụsịrị ụgwọ.',m_funds:'Ego dị n’akpa ego gị ezughị.',m_invalid_amount:'Tinye opekata mpe ₦1,000.',m_invalid_term:'Họrọ ogologo oge ị chọrọ ikpọchi ya.',m_not_matured:'Atụmatụ a erubeghị.',m_no_wallet:'Akpa ego ejikọtabeghị. Biko kpọtụrụ nkwado.',m_csrf:'Oge agafeela. Biko nwaa ọzọ.',m_error:'Ihe adịghị mma mere. Biko nwaa ọzọ.'},
ha:{back:'Koma baya',success:'An yi nasara',failed:'Ba a yi nasara ba',done:'An gama',m_duplicate:'An riga an aika wannan. Duba shirye-shiryenka a ƙasa.',history:'Tarihi',histTitle:'Tarihin shirye-shirye',close:'Rufe',noHist:'Babu tarihi tukuna. Shirye-shiryen da ka kulle da waɗanda aka biya za su bayyana a nan.',ev_locked:'An kulle kuɗi',ev_paid:'An biya cikin walat',ev_early:'An rufe da wuri',totalFixed:'Jimillar kuɗi a Tsayayyen Shiri',mainWallet:'Babban walat',grandTotal:'Jimilla (Tsayayye + Babba)',hideBal:'Ɓoye kuɗi',showBal:'Nuna kuɗi',recent:'Ayyuka na baya-bayan nan',noRecent:'Babu komai tukuna',amountQ:'Nawa kake son kullewa?',durQ:'Har tsawon wane lokaci za ka kulle shi?',month:'wata',months:'watanni',lockSum:'Ka kulle',matures:'Za ka iya karɓa a',retAdded:'Ribar da aka ƙara',balAfter:'Kuɗin da zai rage a Main wallet',payout:'Za ka karɓa',go:'Kulle kuɗina',earlyNote:'Kana buƙatar kuɗinka kafin wannan rana? Cirewar gaggawa tana da cajin {fee}%.',myPlans:'Tsayayyun Shirye-shiryena',myPlansShort:'Shirye-shiryena',none:'Babu tsayayyen shiri tukuna. Kulle na farko a sama.',st_locked:'A kulle',st_matured:'Ya cika',st_paid:'An biya',st_closed:'An rufe da wuri',until:'Za ka iya karɓa a',daysLeft:'kwanaki suka rage',withdraw:'Cire zuwa walat',emergency:'Cire na gaggawa',chargeWord:'Caji',walletNow:'Kuɗin Main wallet yanzu:',confirmLock:'Tabbatar da kullewa',cAmount:'Adadi',cDur:'Tsawon lokaci',confirm:'Tabbatar',cancelBtn:'Soke',confirmEarly:'Cirewar gaggawa',cLocked:'Kuɗin da aka kulle',cFee:'Caji ({fee}%)',cReceive:'Za ka karɓa',earlyWarn:'Wannan zai rufe shirin yanzu kuma ba a biyan riba.',lockNote:'Kuɗinka zai tashi daga Main wallet zuwa Tsayayyen Shiri idan ka tabbatar.',menu:'Menu',setLang:'Harshe',netT:'Babu haɗin intanet',netM:'Yi haƙuri, haɗin hanyar sadarwarka ya kasa. Da fatan a duba intanet ɗinka a sake gwadawa.',netBack:'Ka dawo kan intanet.',retry:'Sake gwadawa',procT:'Ana aiwatarwa…',procM:'Da fatan a jira ɗan lokaci. Kada ka rufe wannan shafin.',
txTitle:'Bayanan Ma\'amala',txType:'Nau\'in Ma\'amala',txPlan:'Sunan Shiri',txId:'ID na Ma\'amala',txTime:'Kwanan wata & Lokaci',support:'Taimakon Abokin Ciniki',supportSub:'Duk wata tambaya game da wannan ma\'amala?',viewReceipt:'Duba Rasit',receiptTitle:'Rasit ɗin Ma\'amala',orderAmount:'Adadin Shiri',paymentAmount:'Jimillar da aka biya',share:'Raba',download:'Zazzage',
m_created:'An gama! An kulle kuɗinka.',m_paid:'An biya cikin walat ɗinka.',m_early:'An rufe shirin da wuri. An biya kuɗi a walat ɗinka bayan caji.',m_funds:'Kuɗin da ke cikin walat ɗinka bai isa ba.',m_invalid_amount:'Shigar da aƙalla ₦1,000.',m_invalid_term:'Zaɓi tsawon lokacin kullewa.',m_not_matured:'Wannan shirin bai cika ba tukuna.',m_no_wallet:'Ba a haɗa walat ba tukuna. Don Allah tuntuɓi taimako.',m_csrf:'Lokaci ya ƙare. Don Allah sake gwadawa.',m_error:'An samu matsala. Don Allah sake gwadawa.'}
}

const EXTRA: Record<string, string> = {
  successful: 'Successful', supportSoon: 'Support opens from the dashboard menu.',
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
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addMonths = (d: Date, m: number) => new Date(d.getFullYear(), d.getMonth() + m, d.getDate())
const daysBetween = (a: Date, b: Date) => Math.round((+sod(b) - +sod(a)) / 864e5)
const yymmdd = (d: Date) => `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
const niceDate = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-NG', o)
const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
const stamp = (iso: string) => new Date(iso).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const isMatured = (p: Plan, today: Date) => p.maturityDate <= ymd(today)
const earlyFee = (p: Plan) => round2((p.principal * FEE_PCT) / 100)

function loadStore(): Store {
  try {
    const raw = read(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* fall through */ }
  return { wallet: DEMO_WALLET, plans: [], history: [], planSeq: 0, histSeq: 0 }
}

function addHist(d: Store, planId: number, type: EvType, amount: number, fee: number, planName: string, at = new Date()) {
  d.histSeq += 1
  d.history.unshift({ id: d.histSeq, planId, type, amount, fee, planName, at: at.toISOString() })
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
    <div className="fp-modal" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose() }}>
      <div className={`fp-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {title !== undefined && (
          <div className="fp-dhead"><h3>{title}</h3>{onClose && <button type="button" className="fp-x" onClick={onClose} aria-label={closeLabel}>×</button>}</div>
        )}
        {children}
      </div>
    </div>
  )
}

const Row = ({ a, b, cls }: { a: string; b: string; cls?: 'big' | 'bad' }) => (
  <div className={`fp-crow${cls === 'big' ? ' big' : ''}`}><span>{a}</span><strong className={cls === 'bad' ? 'bad' : ''}>{b}</strong></div>
)

/* ═══════════════════════════ component */
export default function FixedPlanPanel({ onSupport }: { onSupport?: () => void } = {}) {
  const { toast, openPanel } = useDashboard()

  /* state */
  const [store, setStore] = useState<Store>(loadStore)
  const storeRef = useRef(store)
  storeRef.current = store
  const [lang, setLang] = useState<Lang>(() => { const l = read('tas_lang') as Lang | null; return l && DICT[l] ? l : 'en' })
  const [hide, setHide] = useState(() => read('fp_hide') === '1')
  const [menu, setMenu] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [modal, setModal] = useState<null | 'plans' | 'history' | 'tx' | 'receipt'>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResultState | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [net, setNet] = useState<null | 'off' | 'ok'>(null)
  const [exporting, setExporting] = useState<null | 'share' | 'pdf'>(null)

  const today = sod(new Date())
  const [amount, setAmount] = useState('')
  const [months, setMonths] = useState(3)
  const [err, setErr] = useState('')

  const stripRef = useRef<HTMLDivElement>(null)
  const receiptRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const t = (k: string) => DICT[lang][k] ?? DICT.en[k] ?? k
  const feeTxt = (k: string) => t(k).replace(/\{fee\}/g, String(FEE_PCT))
  const plural = (n: number) => `${n} ${t(n === 1 ? 'month' : 'months')}`
  const mask = (n: number) => (hide ? '₦ ••••••' : fmt(n))
  const matDate = (m: number) => niceDate(addMonths(today, m), LONG)

  /* persistence */
  useEffect(() => { write(STORE_KEY, JSON.stringify(store)) }, [store])

  /* fonts (same pair as the PHP page) */
  useEffect(() => {
    if (document.getElementById('fp-fonts')) return
    const l = document.createElement('link')
    l.id = 'fp-fonts'; l.rel = 'stylesheet'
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
  const plans = useMemo(() => [...store.plans].sort((a, b) => (a.maturityDate < b.maturityDate ? -1 : a.maturityDate > b.maturityDate ? 1 : b.id - a.id)), [store.plans])
  const totalFixed = round2(store.plans.reduce((s, p) => s + p.principal, 0))
  const grand = round2(totalFixed + store.wallet)
  const shown = useCountUp(totalFixed, hide)

  /* ───────── api layer (swap these for real endpoints) */
  const finish = (r: Omit<ResultState, 'bits'> & { party?: boolean }) => {
    const { party, ...rest } = r
    setResult({ ...rest, bits: party ? makeBits() : [] })
  }
  const runBusy = (work: () => void) => { setBusy(true); window.setTimeout(() => { try { work() } finally { setBusy(false) } }, 900) }
  const fail = (code: string) => finish({ ok: false, title: t('failed'), msg: t('m_' + code), rows: [] })
  const walletNowLabel = () => t('walletNow').replace(/:$/, '')

  const doCreate = (a: number, m: number) => {
    try {
      const d = clone(storeRef.current), now = new Date()
      if (d.wallet < a) return fail('funds')
      const mat = addMonths(sod(now), m), rate = RATES[m] ?? 0, ret = round2((a * rate) / 100)
      const name = `Fixed Plan · ${m}M`
      d.wallet = round2(d.wallet - a)
      d.planSeq += 1
      d.plans.unshift({ id: d.planSeq, name, principal: a, months: m, rate, startDate: ymd(now), maturityDate: ymd(mat), expectedReturn: ret })
      addHist(d, d.planSeq, 'locked', a, 0, name, now)
      setStore(d)
      setAmount('')
      finish({ ok: true, title: t('success'), msg: t('m_created'), rows: [[t('cAmount'), fmt(a)], [t('matures'), niceDate(mat, LONG)], [walletNowLabel(), fmt(d.wallet)]], party: true })
    } catch { fail('error') }
  }

  const doWithdraw = (id: number) => {
    const d = clone(storeRef.current), now = new Date()
    const p = d.plans.find(x => x.id === id)
    if (!p) return fail('error')
    if (!isMatured(p, sod(now))) return fail('not_matured')
    const pay = round2(p.principal + p.expectedReturn)
    d.wallet = round2(d.wallet + pay)
    d.plans = d.plans.filter(x => x.id !== id)
    addHist(d, p.id, 'paid', pay, 0, p.name, now)
    setStore(d)
    finish({ ok: true, title: t('success'), msg: t('m_paid'), rows: [[t('cReceive'), fmt(pay)], [walletNowLabel(), fmt(d.wallet)]], party: true })
  }

  const doEarly = (id: number) => {
    const d = clone(storeRef.current), now = new Date()
    const p = d.plans.find(x => x.id === id)
    if (!p || isMatured(p, sod(now))) return fail('error')
    const fee = earlyFee(p), pay = round2(p.principal - fee)
    d.wallet = round2(d.wallet + pay)
    d.plans = d.plans.filter(x => x.id !== id)
    addHist(d, p.id, 'early', pay, fee, p.name, now)
    setStore(d)
    finish({ ok: true, title: t('success'), msg: t('m_early'), rows: [[t('cReceive'), fmt(pay)], [walletNowLabel(), fmt(d.wallet)]] })
  }

  /* ───────── handlers */
  const askConfirm = (c: ConfirmState) => { setModal(null); setConfirm(c) }

  const onCreate = (e: FormEvent) => {
    e.preventDefault()
    if (!guard()) return
    const a = round2(parseFloat(amount) || 0), m = months
    if (a < MIN || a > MAX) return setErr(t('m_invalid_amount'))
    if (a > store.wallet) return setErr(t('m_funds'))
    setErr('')
    const rate = RATES[m] ?? 0, ret = round2((a * rate) / 100)
    const rows: ConfirmState['rows'] = [[t('cAmount'), fmt(a)], [t('cDur'), plural(m)], [t('matures'), matDate(m)]]
    if (rate > 0) rows.push([t('retAdded'), fmt(ret)])
    rows.push([t('payout'), fmt(a + ret), 'big'], [t('balAfter'), fmt(store.wallet - a)])
    askConfirm({ title: t('confirmLock'), rows, note: feeTxt('earlyNote'), onOk: () => runBusy(() => doCreate(a, m)) })
  }

  const onCollect = (p: Plan) => { if (guard()) { setModal(null); runBusy(() => doWithdraw(p.id)) } }

  const onEarly = (p: Plan) => {
    if (!guard()) return
    const fee = earlyFee(p)
    askConfirm({
      title: t('confirmEarly'),
      rows: [[p.name, ''], [t('cLocked'), fmt(p.principal)], [feeTxt('cFee'), '−' + fmt(fee), 'bad'], [t('cReceive'), fmt(p.principal - fee), 'big']],
      note: t('earlyWarn'), danger: true, onOk: () => runBusy(() => doEarly(p.id)),
    })
  }

  const openTx = (h: Hist) => {
    setTx({ id: `TAS-${h.type.slice(0, 3).toUpperCase()}-${yymmdd(new Date(h.at))}-${pad(h.id, 5)}`, type: h.type, plan: h.planName, amount: h.amount, fee: h.fee, date: stamp(h.at) })
    setModal('tx')
  }

  const chooseLang = (l: Lang) => { setLang(l); write('tas_lang', l); setLangOpen(false); setMenu(false) }
  const toggleHide = () => { const n = !hide; setHide(n); write('fp_hide', n ? '1' : '0') }

  /* ───────── receipt export */
  const txTotal = tx ? (tx.type === 'locked' ? tx.amount : tx.amount + tx.fee) : 0
  const receiptName = (ext: string) => `TAKE_A_STEP_Receipt_${(tx?.id ?? 'transaction').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`
  const receiptCanvas = async () => {
    if (!receiptRef.current) throw new Error('Receipt not found')
    const { default: html2canvas } = await import('html2canvas')
    return html2canvas(receiptRef.current, {
      scale: 3, backgroundColor: '#ffffff', useCORS: true, logging: false,
      onclone: doc => { const el = doc.querySelector('.fp-receipt') as HTMLElement | null; if (el) { el.style.boxShadow = 'none'; el.style.margin = '0' } },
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
  const rate = RATES[months] ?? 0
  const ret = round2((a * rate) / 100)
  const balAfter = store.wallet - a

  /* ═════════ render */
  return (
    <div className="fp">
      <style>{CSS}</style>

      {/* hero */}
      <section className="fp-hero">
        <div className="fp-deco" />
        <div className="fp-top"><span className="fp-tag">FIXED PLAN</span></div>
        <div className="fp-lbl">
          <span>{t('totalFixed')}</span>
          <button type="button" className="fp-eye" onClick={toggleHide} aria-label={hide ? t('showBal') : t('hideBal')}>
            {hide
              ? <Ic size={14} sw={1.8}><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.8-.8" /></Ic>
              : <Ic size={14} sw={1.8}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Ic>}
          </button>
        </div>
        <div className="fp-big">{hide ? '₦ ••••••' : fmt(shown)}</div>
        <div className="fp-stats">
          <div className="fp-stat"><small>{t('mainWallet')}</small><strong>{mask(store.wallet)}</strong></div>
          <div className="fp-stat"><small>{t('grandTotal')}</small><strong>{mask(grand)}</strong></div>
        </div>
      </section>

      {/* recent activity */}
      <section className="fp-recent">
        <div className="fp-rt"><h4>{t('recent')}</h4></div>
        {store.history.length === 0 ? <div className="fp-none">{t('noRecent')}</div> : (
          <div className="fp-strip" ref={stripRef}>
            {store.history.slice(0, 9).map(h => {
              const m = EV[h.type]
              return (
                <button type="button" key={h.id} className={`fp-it${m.in ? ' in' : ''}`} onClick={() => openTx(h)}>
                  <div className="fp-it-t"><span>{m.ico}</span><span>{t(m.key)}</span></div>
                  <div className="fp-it-a">{m.sign}{mask(h.amount)}</div>
                  <div className="fp-it-d">{niceDate(new Date(h.at), { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* lock form */}
      <section className="fp-card">
        <form onSubmit={onCreate} autoComplete="off">
          <h3 className="fp-h3" style={{ marginBottom: 6 }}>🔒 <span>{t('lockSum')}</span></h3>
          <p className="fp-sub" style={{ marginTop: 0 }}>{t('lockNote')}</p>

          <div className="fp-q">{t('amountQ')}</div>
          <div className="fp-money"><b>₦</b><input className="fp-field" type="number" inputMode="numeric" min={MIN} max={MAX} step={100} required placeholder="10000" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></div>
          <div className="fp-quick">{QUICK.map(q => <button type="button" key={q} className={a === q ? 'on' : ''} onClick={() => { setAmount(String(q)); setErr('') }}>₦{q.toLocaleString()}</button>)}</div>

          <div className="fp-q">{t('durQ')}</div>
          <div className="fp-chips" role="radiogroup">
            {MONTH_OPTS.map(m => <button type="button" role="radio" aria-checked={months === m} key={m} className={`fp-chip${months === m ? ' on' : ''}`} onClick={() => { setMonths(m); setErr('') }}>{plural(m)}</button>)}
          </div>

          <div className="fp-sum" aria-live="polite">
            <div className="fp-sum-row"><span>{t('lockSum')}</span><strong>{fmt(a)}</strong></div>
            <div className="fp-sum-row"><span>{t('matures')}</span><strong>{matDate(months)}</strong></div>
            {rate > 0 && <div className="fp-sum-row"><span>{t('retAdded')}</span><strong>{fmt(ret)}</strong></div>}
            <div className="fp-sum-row"><span>{t('balAfter')}</span><strong className={balAfter < 0 ? 'bad' : ''}>{hide ? '₦ ••••••' : fmt(balAfter)}</strong></div>
            <div className="fp-sum-row big"><span>{t('payout')}</span><strong>{fmt(a + ret)}</strong></div>
          </div>
          {err && <div className="fp-err" role="alert">{err}</div>}
          <button className="fp-go" type="submit">{t('go')}</button>
          <p className="fp-note">{feeTxt('earlyNote')}</p>
        </form>
      </section>

      {/* ───── everything below renders in a portal so it can never be clipped by the dashboard sheet */}
      {createPortal(
        <div className="fp-m">
          <div className="fp-dd fp-dd-pin" ref={menuRef}>
            <button type="button" className={`fp-burger${menu ? ' on' : ''}`} aria-haspopup="true" aria-expanded={menu} aria-label={t('menu')} onClick={() => { setMenu(m => !m); setLangOpen(false) }}><i /></button>
            <div className={`fp-hpanel${menu ? ' open' : ''}`} role="menu">
              <button type="button" className="fp-hitem" role="menuitem" aria-expanded={langOpen} onClick={() => setLangOpen(o => !o)}>
                <span className="fp-hic"><Ic><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Ic></span>
                <span>{t('setLang')}</span><em>{lang.toUpperCase()}</em>
              </button>
              <div className={`fp-menu${langOpen ? ' open' : ''}`}>
                {(Object.keys(LANG_NAMES) as Lang[]).map(l => <button type="button" key={l} className={l === lang ? 'on' : ''} onClick={() => chooseLang(l)}>{LANG_NAMES[l]}</button>)}
              </div>
              <button type="button" className="fp-hitem" role="menuitem" onClick={() => { setMenu(false); setModal('history') }}>
                <span className="fp-hic y"><Ic><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></Ic></span><span>{t('history')}</span>
              </button>
            </div>
          </div>
          <button type="button" className="fp-fab" onClick={() => setModal('plans')} aria-haspopup="dialog" aria-label={t('myPlans')}>
            <i><Ic size={16} sw={2.1}><path d="M3 7h18M3 12h18M3 17h18" /></Ic></i><span>{t('myPlansShort')}</span>
            {plans.length > 0 && <em>{plans.length}</em>}
          </button>

          {/* my plans */}
          <Modal open={modal === 'plans'} onClose={() => setModal(null)} title={t('myPlans')} closeLabel={t('close')}>
            <div className="fp-dbody" style={{ paddingTop: 14 }}>
              {plans.length === 0 ? <div className="fp-empty">{t('none')}</div> : plans.map(p => {
                const matured = isMatured(p, today)
                const state = matured ? 'matured' : 'locked'
                const sd = parseYmd(p.startDate), md = parseYmd(p.maturityDate)
                const total = Math.max(1, daysBetween(sd, md))
                const pct = matured ? 100 : Math.max(0, Math.min(100, Math.round((daysBetween(sd, today) / total) * 100)))
                const left = Math.max(0, daysBetween(today, md))
                return (
                  <article key={p.id} className={`fp-plan ${state}`}>
                    <div className="fp-plan-top">
                      <span className="fp-emo">{matured ? '🎉' : '🔒'}</span>
                      <div className="fp-plan-main"><div className="fp-plan-name">{p.name}</div><div className="fp-plan-sub"><b>{mask(p.principal)}</b> · {plural(p.months)}</div></div>
                      <span className={`fp-st ${state}`}>{t(matured ? 'st_matured' : 'st_locked')}</span>
                    </div>
                    <div className="fp-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
                    <div className="fp-meta">
                      {matured
                        ? <>{t('payout')} <b>{mask(p.principal + p.expectedReturn)}</b></>
                        : <>{t('until')} <b>{niceDate(md, { day: 'numeric', month: 'short', year: 'numeric' })}</b> · {left} {t('daysLeft')}</>}
                    </div>
                    <div className="fp-acts">
                      {matured
                        ? <button type="button" onClick={() => onCollect(p)}>{t('withdraw')}</button>
                        : <button type="button" className="warn" onClick={() => onEarly(p)}>{t('emergency')}</button>}
                    </div>
                  </article>
                )
              })}
            </div>
          </Modal>

          {/* history */}
          <Modal open={modal === 'history'} onClose={() => setModal(null)} title={t('histTitle')} closeLabel={t('close')}>
            <div className="fp-dbody" style={{ padding: '10px 14px' }}>
              {store.history.length === 0 ? <div className="fp-empty">{t('noHist')}</div> : store.history.slice(0, 50).map(h => {
                const m = EV[h.type]
                return (
                  <button type="button" key={h.id} className={`fp-h ${m.in ? 'in' : 'out'}`} onClick={() => openTx(h)}>
                    <span className="fp-h-ico">{m.ico}</span>
                    <div className="fp-h-main"><div className="fp-h-t">{t(m.key)}</div><div className="fp-h-s">{h.planName} · {niceDate(new Date(h.at), { day: 'numeric', month: 'short' })}</div></div>
                    <div className="fp-h-amt">{m.sign}{mask(h.amount)}</div>
                    <svg className="fp-h-arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                )
              })}
            </div>
          </Modal>

          {/* transaction details */}
          <Modal open={modal === 'tx' && !!tx} onClose={() => setModal('history')} title={t('txTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="fp-dbody" style={{ padding: 16 }}>
                <div className="fp-dcard">
                  <div className="fp-dstatus"><span>{t('successful')}</span><Ic sw={2.5}><path d="M20 6 9 17l-5-5" /></Ic></div>
                  <div className="fp-drow"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  {tx.fee > 0 && <div className="fp-drow"><span>{t('chargeWord')}</span><strong className="bad">-{fmt(tx.fee)}</strong></div>}
                  <div className="fp-drow total"><span>{t('paymentAmount')}</span><strong>{fmt(txTotal)}</strong></div>
                </div>
                <div className="fp-dcard" style={{ background: '#fff', border: '1px solid var(--line)' }}>
                  <div className="fp-drow"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="fp-drow"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="fp-drow"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="fp-drow"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <button type="button" className="fp-support" onClick={() => (onSupport ? onSupport() : openPanel('support'))}>
                  <i><Ic size={20}><path d="M3 11h18M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></Ic></i>
                  <div>{t('support')}<small>{t('supportSub')}</small></div>
                  <Ic size={18}><path d="m9 18 6-6-6-6" /></Ic>
                </button>
                <button type="button" className="fp-go fp-outline" onClick={() => setModal('receipt')}>{t('viewReceipt')}</button>
              </div>
            )}
          </Modal>

          {/* receipt */}
          <Modal open={modal === 'receipt' && !!tx} onClose={() => setModal('tx')} title={t('receiptTitle')} closeLabel={t('close')}>
            {tx && (
              <div className="fp-dbody" style={{ padding: 16, background: '#f7f9f7' }}>
                <div className="fp-receipt" ref={receiptRef}>
                  <div className="fp-r-brand">
                    <img src="/images/logo.jpg" alt="TAKE A STEP logo" crossOrigin="anonymous" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                    <div className="fp-r-logo">TAKE A STEP</div>
                    <small style={{ color: 'var(--muted)', fontSize: 10 }}>Student &amp; Low-Income Earner Savings</small>
                  </div>
                  <div className="fp-r-big">{fmt(txTotal)}</div>
                  <div className="fp-r-sub">{t('successful')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginBottom: 20 }}>{tx.date}</div>
                  <div className="fp-r-row"><span>{t('txType')}</span><strong>{t(EV[tx.type].key)}</strong></div>
                  <div className="fp-r-row"><span>{t('txPlan')}</span><strong>{tx.plan}</strong></div>
                  <div className="fp-r-row"><span>{t('orderAmount')}</span><strong>{fmt(tx.amount)}</strong></div>
                  {tx.fee > 0 && <div className="fp-r-row"><span>{t('chargeWord')}</span><strong className="bad">-{fmt(tx.fee)}</strong></div>}
                  <div className="fp-r-row"><span>{t('txId')}</span><strong>{tx.id}</strong></div>
                  <div className="fp-r-row"><span>{t('txTime')}</span><strong>{tx.date}</strong></div>
                </div>
                <div className="fp-r-acts">
                  <button type="button" disabled={!!exporting} onClick={shareReceipt}><Ic><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" x2="12" y1="2" y2="15" /></Ic><span>{t('share')}</span></button>
                  <button type="button" disabled={!!exporting} onClick={downloadReceipt}><Ic><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" /></Ic><span>{t('download')}</span></button>
                </div>
              </div>
            )}
          </Modal>

          {/* confirm */}
          <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ''} closeLabel={t('close')}>
            {confirm && (
              <div className="fp-dbody">
                <div>{confirm.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} cls={r[2]} />)}</div>
                {confirm.note && <p className="fp-cnote">{confirm.note}</p>}
                <div className="fp-cbtns">
                  <button type="button" className="no" onClick={() => setConfirm(null)}>{t('cancelBtn')}</button>
                  <button type="button" className={`yes${confirm.danger ? ' danger' : ''}`} onClick={() => { if (!guard()) return; const ok = confirm.onOk; setConfirm(null); ok() }}>{t(confirm.okKey ?? 'confirm')}</button>
                </div>
              </div>
            )}
          </Modal>

          {/* processing */}
          <Modal open={busy} className="fp-res">
            <div className="fp-spin" /><h3>{t('procT')}</h3><p>{t('procM')}</p>
          </Modal>

          {/* result */}
          <Modal open={!!result} className="fp-res" onClose={() => setResult(null)} title={undefined}>
            {result && (
              <>
                <div className="fp-conf">{result.bits.map((c, i) => <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, background: c.bg, animationDelay: `${c.delay}s`, ...(c.round ? { borderRadius: '50%', width: 8, height: 8 } : {}) } as CSSProperties} />)}</div>
                <div className={`fp-res-ico ${result.ok ? 'ok' : 'bad'}`}>
                  {result.ok
                    ? <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="fp-tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>}
                </div>
                <h3>{result.title}</h3><p>{result.msg}</p>
                {result.rows.length > 0 && <div className="fp-rrows">{result.rows.map((r, i) => <Row key={i} a={r[0]} b={r[1]} />)}</div>}
                <div className="fp-rbtns">
                  <button type="button" className="fp-go" autoFocus onClick={() => setResult(null)}>{t('done')}</button>
                </div>
              </>
            )}
          </Modal>

          {/* network banner */}
          {net && (
            <div className={`fp-net${net === 'ok' ? ' ok' : ''}`} role="alert">
              <span className="fp-net-i">{net === 'ok' ? '✅' : '📡'}</span>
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

/* ═══════════════════════════ styles — green & gold, scoped with fp- */
const CSS = `
.fp,.fp-m{--g:#07552f;--gd:#043d22;--p:#edf7f0;--y:#f4c542;--yd:#e0a800;--yl:#fff8e6;--yb:#f0e0b0;--ink:#17251e;--muted:#7b877f;--line:#e8eee9;--fh:'Plus Jakarta Sans','DM Sans',sans-serif;font-family:'DM Sans',Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.fp{max-width:760px;margin:0 auto;padding-bottom:100px}
.fp *,.fp-m *{box-sizing:border-box}
.fp h3,.fp h4,.fp-m h3{margin:0}
.fp button,.fp-m button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.fp button:focus-visible,.fp-m button:focus-visible,.fp-field:focus-visible{outline:3px solid #a8d8ba;outline-offset:2px}

.fp-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.fp-ttl{display:flex;align-items:center;gap:10px;margin-right:auto;font:800 16px var(--fh);letter-spacing:-.02em}
.fp-ttl i{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;color:#fff;background:linear-gradient(135deg,#0b6840,#043d22);box-shadow:0 0 0 3px #f4c54233}
.fp-dd{position:relative}
.fp-dd-pin{position:fixed;top:calc(env(safe-area-inset-top,0px) + var(--ss-menu-top,13px));right:var(--ss-menu-right,16px);z-index:1200}
.fp-burger{position:relative;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--line);border-radius:14px;background:#fff;cursor:pointer;box-shadow:0 4px 12px -6px #12301f55;transition:background .2s,border-color .2s}
.fp-burger i,.fp-burger i:before,.fp-burger i:after{display:block;width:18px;height:2.2px;border-radius:3px;background:var(--g);transition:transform .22s,background .22s}
.fp-burger i{position:relative}
.fp-burger i:before,.fp-burger i:after{content:"";position:absolute;left:0}
.fp-burger i:before{top:-6px}.fp-burger i:after{top:6px}
.fp-burger.on{background:var(--yl);border-color:var(--yb)}
.fp-burger.on i{background:transparent}
.fp-burger.on i:before{top:0;transform:rotate(45deg)}
.fp-burger.on i:after{top:0;transform:rotate(-45deg)}
.fp-hpanel{position:absolute;right:0;top:calc(100% + 10px);width:min(256px,calc(100vw - 28px));padding:8px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 44px #12301f38;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.97);transform-origin:top right;transition:opacity .18s,transform .18s,visibility .18s;z-index:60}
.fp-hpanel.open{opacity:1;visibility:visible;transform:none}
.fp-hitem{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:0 10px;border:0;border-radius:12px;background:none;color:var(--ink);font:700 13px 'DM Sans',sans-serif;text-align:left;cursor:pointer}
.fp-hitem:hover{background:var(--p)}
.fp-hic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--p);color:var(--g)}
.fp-hic.y{background:#fff3cf;color:#8a6200}
.fp-hitem em{margin-left:auto;font-style:normal;color:var(--g);font-weight:800;font-size:11px;padding:3px 8px;border-radius:99px;background:var(--p)}
.fp-menu{display:none;grid-template-columns:1fr 1fr;gap:6px;padding:6px 4px 8px}
.fp-menu.open{display:grid}
.fp-menu button{padding:10px 8px;border:1px solid var(--line);border-radius:10px;background:#fff;color:#4f5d54;font:600 12px 'DM Sans',sans-serif;cursor:pointer}
.fp-menu button:hover{background:var(--p);color:var(--g)}
.fp-menu button.on{background:var(--yl);border-color:var(--yb);color:#7a5600;font-weight:800}

.fp-hero{position:relative;padding:18px;border-radius:22px;background:linear-gradient(115deg,#064328,#07552f 58%,#0b6840);color:#fff;box-shadow:0 14px 30px #07552f26}
.fp-hero:after{content:"";position:absolute;left:18px;right:18px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:linear-gradient(90deg,var(--y),#ffe08a 50%,var(--y))}
.fp-deco{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.fp-deco:before{content:"";position:absolute;right:-90px;top:-130px;width:250px;height:250px;border:1px solid #f4c54266;border-radius:50%;box-shadow:0 0 0 20px #f4c5420d,0 0 0 45px #f4c5420a}
.fp-deco:after{content:"";position:absolute;left:-60px;bottom:-90px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,#f4c54229,transparent 70%)}
.fp-hero>*:not(.fp-deco){position:relative;z-index:1}
.fp-tag{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;background:#ffffff1f;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.fp-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--y);box-shadow:0 0 0 3px #f4c54240}
.fp-lbl{display:flex;align-items:center;gap:8px;margin-top:18px;color:#ffffffc9;font-size:11.5px;font-weight:600}
.fp-eye{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:#ffffff1c;color:#fff;cursor:pointer}
.fp-big{margin-top:6px;font:800 clamp(28px,8vw,38px)/1.1 var(--fh);letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.fp-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.fp-stat{padding:11px 13px;border-radius:14px;background:#ffffff17;border:1px solid #ffffff14;min-width:0}
.fp-stat small{display:block;color:#ffffffb8;font-size:10.5px}
.fp-stat strong{display:block;margin-top:4px;font:800 15px var(--fh);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fp-stat:first-child strong{color:#ffe08a}
.fp-next{display:flex;align-items:center;gap:9px;margin-top:10px;padding:10px 13px;border-radius:14px;background:#f4c5421f;border:1px solid #f4c54240;font-size:11.5px}
.fp-next small{color:#ffffffc9;font-size:11px}
.fp-next strong{margin-left:auto;color:#ffe08a;font:800 12.5px var(--fh);white-space:nowrap}
.fp-pulse{width:8px;height:8px;flex:none;border-radius:50%;background:var(--y);box-shadow:0 0 0 0 #f4c54299;animation:fppulse 2s ease-out infinite}
@keyframes fppulse{0%{box-shadow:0 0 0 0 #f4c54299}80%,100%{box-shadow:0 0 0 8px #f4c54200}}

.fp-card{position:relative;margin-top:14px;padding:18px;border:1px solid var(--line);border-radius:22px;background:#fff;box-shadow:0 10px 26px -20px #12301f66}
.fp-h3{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:800 15px var(--fh);letter-spacing:-.02em}
.fp-sub{margin:-8px 0 16px;color:var(--muted);font-size:11.5px;line-height:1.6}
.fp-anytime{display:flex;gap:10px;margin:0;padding:12px 14px;border-radius:14px;background:var(--yl);border:1px solid var(--yb);color:#6b5200;font-size:11.5px;line-height:1.6}
.fp-anytime:before{content:"💡";flex:none}
.fp-wbtns{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:12px}
.fp-wbtns button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:48px;padding:0 10px;border:0;border-radius:14px;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.fp-w-main{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -10px #e0a800}
.fp-w-main:hover{transform:translateY(-1px)}
.fp-w-sec{background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc}
.fp-w-sec:hover{background:#e0f0e6}

.fp-recent{margin-top:16px}
.fp-rt{margin:0 4px 9px}
.fp-rt h4{font:800 13px var(--fh);letter-spacing:-.01em}
.fp-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 6px}
.fp-strip::-webkit-scrollbar{display:none}
.fp-it{flex:0 0 calc((100% - 20px)/3);scroll-snap-align:start;min-width:112px;padding:12px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 6px 16px -14px #12301f88;text-align:left;cursor:pointer;color:inherit}
.fp-it-t{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fp-it-a{margin-top:8px;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fp-it.in .fp-it-a{color:#167449}
.fp-it-d{margin-top:3px;color:var(--muted);font-size:9.5px}
.fp-none{padding:16px;border:1px dashed #cfe0d4;border-radius:16px;background:#fff;color:var(--muted);font-size:11.5px;text-align:center}

.fp-q{margin:18px 0 9px;font-size:12px;font-weight:800}
.fp-h3+.fp-sub+.fp-q{margin-top:0}
.fp-chips{display:flex;flex-wrap:wrap;gap:8px}
.fp-chip{min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:13px;background:#fff;font-size:12px;font-weight:700;color:#55635a;cursor:pointer;transition:.15s}
.fp-chip.on{border-color:var(--y);background:var(--yl);color:#6b5200;box-shadow:0 0 0 3px #f4c5422e}
.fp-field{width:100%;min-height:48px;padding:0 14px;border:1px solid #dbe6de;border-radius:14px;background:#fff;color:var(--ink);font:600 14px 'DM Sans',sans-serif}
.fp-field:focus{outline:3px solid #a8d8ba;outline-offset:1px;border-color:var(--g)}
.fp-money{position:relative}
.fp-money b{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--g);font-size:16px}
.fp-money .fp-field{padding-left:32px;font:800 19px var(--fh);letter-spacing:-.02em}
.fp-quick{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.fp-quick button{min-height:36px;padding:0 13px;border:1px dashed #e0c872;border-radius:99px;background:var(--yl);color:#7a5600;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
.fp-quick button:hover,.fp-quick button.on{background:#ffefba;border-style:solid}
.fp-sum{margin-top:18px;padding:14px 16px;border-radius:16px;background:#f6f9f6;border:1px solid #e3ece6}
.fp-sum-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:12px;color:#66756b}
.fp-sum-row+.fp-sum-row{border-top:1px dashed #e0e9e2}
.fp-sum-row strong{color:var(--ink);font-size:12.5px;text-align:right}
.fp-sum-row.big strong{color:var(--g);font:800 19px var(--fh);letter-spacing:-.03em}
.fp-hint{margin-top:12px;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.fp-err{margin-top:12px;padding:11px 13px;border-radius:12px;background:#fdecea;color:#b42318;font-size:12px;font-weight:700}
.fp-go{width:100%;min-height:52px;margin-top:16px;border:0;border-radius:15px;background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;font:800 13.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 12px 22px -12px #e0a800;transition:transform .15s,box-shadow .15s}
.fp-go:hover{transform:translateY(-1px)}
.fp-go.fp-outline{background:#fff;color:var(--g);border:1px solid #cbd5cd;box-shadow:none;margin-top:14px}
.fp-ghost{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:14px;background:var(--p);color:var(--g);box-shadow:inset 0 0 0 1px #d6e8dc;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer}
.fp-note{margin:12px 2px 0;color:var(--muted);font-size:11px;line-height:1.65}

.fp-fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + var(--ss-fab-bottom,18px));z-index:1200;display:inline-flex;align-items:center;gap:9px;height:56px;padding:0 18px 0 14px;border:0;border-radius:99px;background:linear-gradient(135deg,#0b6840,#043d22);color:#fff;font:800 12.5px 'DM Sans',sans-serif;cursor:pointer;box-shadow:0 16px 32px -12px #043d22cc,0 0 0 4px #f4c54233;transition:transform .18s,box-shadow .18s}
.fp-fab:hover{transform:translateY(-2px);box-shadow:0 20px 38px -12px #043d22cc,0 0 0 4px #f4c54255}
.fp-fab i{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f4c542;color:#173d28;font-style:normal}
.fp-fab em{font-style:normal;position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;display:grid;place-items:center;padding:0 5px;border-radius:99px;background:#f4c542;color:#173d28;font:800 10px 'DM Sans',sans-serif;box-shadow:0 0 0 2px #fff}

.fp-plan{position:relative;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--y);border-radius:16px;background:linear-gradient(180deg,#fffef9,#fff);box-shadow:0 4px 12px -10px #12301f66}
.fp-plan.paused{border-left-color:#d5ddd8;background:#fff}
.fp-plan.completed{border-left-color:#7fa3de}
.fp-plan+.fp-plan{margin-top:10px}
.fp-plan-top{display:flex;align-items:center;gap:10px}
.fp-emo{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:18px}
.fp-plan-main{min-width:0;flex:1}
.fp-plan-name{font-size:13px;font-weight:800}
.fp-plan-sub{display:flex;align-items:center;gap:6px;margin-top:3px;color:var(--muted);font-size:10.5px;flex-wrap:wrap}
.fp-freq{display:inline-flex;padding:1px 7px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:9.5px;font-weight:800}
.fp-due{font-size:10px;font-weight:700;color:var(--g)}
.fp-st{flex:none;padding:3px 8px;border-radius:99px;font-size:9.5px;font-weight:800;background:#e8f5ed;color:#167449}
.fp-st.paused{background:#fff4d9;color:#9b6800}
.fp-st.completed{background:#eaf0fb;color:#2a55a0}
.fp-st.cancelled{background:#fdecea;color:#b42318}
.fp-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.fp-pst{padding:6px 8px;border-radius:10px;background:#f6f9f6;border:1px solid #e9f0ea;min-width:0}
.fp-pst small{display:block;color:var(--muted);font-size:9px;font-weight:600}
.fp-pst strong{display:block;margin-top:2px;font:800 11.5px var(--fh);letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fp-pst.gold{background:var(--yl);border-color:var(--yb)}
.fp-pst.gold strong{color:#7a5600}
.fp-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.fp-acts button{min-height:34px;padding:0 14px;border:0;border-radius:9px;background:var(--g);color:#fff;font:800 11px 'DM Sans',sans-serif;cursor:pointer}
.fp-acts button.warn{background:#fff;color:#b42318;box-shadow:inset 0 0 0 1px #f1d2cd}
.fp-acts button.neutral{background:#fff;color:var(--g);box-shadow:inset 0 0 0 1px #dbe6de}
.fp-empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:12px;line-height:1.7}

.fp-modal{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:18px;background:#0b1f14a6;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.fp-dialog{position:relative;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#fff;border-radius:26px;box-shadow:0 24px 70px #0005;animation:fppop .26s cubic-bezier(.2,.9,.3,1.1)}
@keyframes fppop{from{transform:translateY(16px) scale(.96);opacity:0}to{transform:none;opacity:1}}
.fp-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px;border-bottom:1px solid var(--line)}
.fp-dhead h3{font:800 16px var(--fh);letter-spacing:-.02em}
.fp-x{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:11px;background:#fff;color:#55635a;font-size:19px;line-height:1;cursor:pointer}
.fp-dbody{overflow-y:auto;padding:6px 18px 20px}
.fp-h{display:flex;align-items:center;gap:12px;width:100%;padding:14px 10px;border:0;border-bottom:1px solid #f0f3f0;border-radius:12px;background:none;text-align:left;color:inherit;cursor:pointer;transition:background .2s}
.fp-h:hover{background:#f8faf8}
.fp-h:last-child{border-bottom:0}
.fp-h-ico{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;font-size:17px;background:#f0f3f0}
.fp-h.in .fp-h-ico{background:#e8f5ed}
.fp-h-main{min-width:0;flex:1}
.fp-h-t{font-size:12.5px;font-weight:700}
.fp-h-s{margin-top:3px;color:var(--muted);font-size:10.5px}
.fp-h-amt{flex:none;font:800 13.5px var(--fh);letter-spacing:-.02em;color:#7a5600}
.fp-h.in .fp-h-amt{color:#167449}
.fp-h-arr{color:#cbd5cd;margin-left:4px;flex:none}
.fp-crow{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px dashed #e3ebe5;font-size:12.5px;color:#66756b}
.fp-crow:last-child{border-bottom:0}
.fp-crow strong{color:var(--ink);text-align:right;word-break:break-word}
.fp-crow.big strong{color:var(--g);font:800 16px var(--fh)}
.fp-cnote{margin:12px 0 0;padding:11px 13px;border-radius:12px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11.5px;line-height:1.6}
.fp-cbtns{display:flex;gap:10px;margin-top:18px}
.fp-cbtns button{flex:1;min-height:50px;border:0;border-radius:14px;font:800 13px 'DM Sans',sans-serif;cursor:pointer}
.fp-cbtns .no{background:#f0f3f0;color:#4f5d54}
.fp-cbtns .yes{background:linear-gradient(135deg,#ffd75e,var(--y));color:#173d28;box-shadow:0 10px 20px -12px #e0a800}
.fp-cbtns .yes.danger{background:#b42318;color:#fff;box-shadow:none}
.fp-chero{display:flex;flex-direction:column;align-items:center;padding:8px 0 6px;text-align:center}
.fp-cico{width:60px;height:60px;display:grid;place-items:center;border-radius:20px;background:linear-gradient(135deg,#fff3cf,#ffe58f);font-size:28px;box-shadow:0 0 0 7px #f4c54224}
.fp-cbig{margin-top:12px;font:800 32px/1.1 var(--fh);letter-spacing:-.045em}
.fp-csub{margin-top:5px;color:var(--muted);font-size:12px}

.fp-res{align-items:center;text-align:center;padding:30px 22px 22px;max-width:420px;overflow-y:auto}
.fp-res h3{margin-top:2px;font:800 20px var(--fh);letter-spacing:-.03em}
.fp-res p{margin:8px 0 4px;color:#66756b;font-size:12.5px;line-height:1.6}
.fp-res-ico{position:relative;width:88px;height:88px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:fpbounce .55s cubic-bezier(.2,.9,.3,1.3)}
.fp-res-ico.ok{background:linear-gradient(135deg,#0b6840,#07552f);box-shadow:0 0 0 10px #07552f1a}
.fp-res-ico.ok:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid var(--y);opacity:0;animation:fppulse2 1.6s .5s ease-out 2}
.fp-res-ico.bad{background:#b42318;box-shadow:0 0 0 10px #b423181a}
@keyframes fppulse2{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.35);opacity:0}}
.fp-tick{stroke-dasharray:28;stroke-dashoffset:28;animation:fpdraw .45s .25s ease forwards}
@keyframes fpdraw{to{stroke-dashoffset:0}}
@keyframes fpbounce{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
.fp-rcamt{margin:10px 0 0;font:800 36px/1.1 var(--fh);letter-spacing:-.05em}
.fp-rcbadge{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 13px;border-radius:99px;background:var(--yl);border:1px solid var(--yb);color:#7a5600;font-size:11px;font-weight:800}
.fp-rrows{width:100%;margin-top:16px;padding:4px 14px;text-align:left;background:#fbfdfb;border:1px dashed #cfe0d4;border-radius:16px}
.fp-rbtns{width:100%}
.fp-res .fp-go{margin-top:18px}
.fp-conf{position:absolute;left:50%;top:84px;width:0;height:0;pointer-events:none}
.fp-conf span{position:absolute;left:0;top:0;width:9px;height:14px;border-radius:2px;opacity:0;animation:fpconf 1.9s cubic-bezier(.15,.8,.3,1) forwards}
@keyframes fpconf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
.fp-spin{width:64px;height:64px;margin:6px auto 14px;border-radius:50%;border:5px solid #e3ece6;border-top-color:var(--g);border-right-color:var(--y);animation:fpspin .9s linear infinite}
@keyframes fpspin{to{transform:rotate(360deg)}}

.fp-net{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2200;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#fff;border:1px solid #f6d0cb;box-shadow:0 18px 40px #0003;animation:fpnet .3s ease}
.fp-net.ok{border-color:#cfe8d8}
.fp-net-i{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:#fdecea;font-size:18px}
.fp-net.ok .fp-net-i{background:#e8f5ed}
.fp-net div{min-width:0;flex:1;font-size:11.5px;line-height:1.5;color:#66756b}
.fp-net b{display:block;color:#b42318;font-size:12.5px}
.fp-net.ok b{color:#126b3f}
.fp-net button{flex:none;min-height:38px;padding:0 14px;border:0;border-radius:11px;background:var(--y);color:#173d28;font:800 11.5px 'DM Sans',sans-serif;cursor:pointer}
@keyframes fpnet{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}

.fp-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px}
.fp-stat-card{padding:14px;border-radius:16px;background:#f6f9f6;border:1px solid #e9f0ea}
.fp-stat-card.gold{background:var(--yl);border-color:var(--yb)}
.fp-stat-card.green{background:var(--p);border-color:#d6e8dc}
.fp-stat-card small{display:block;color:var(--muted);font-size:10.5px;font-weight:600}
.fp-stat-card strong{display:block;margin-top:6px;font:800 18px var(--fh);letter-spacing:-.03em}
.fp-stat-card.gold strong{color:#7a5600}
.fp-stat-card.green strong{color:var(--g)}
.fp-bar2{height:10px;border-radius:99px;background:#e3ece6;overflow:hidden;margin-top:14px}
.fp-bar2 span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--y),var(--yd));transition:width .6s ease-out}
.fp-stat-note{margin-top:14px;color:var(--muted);font-size:11.5px;line-height:1.7}
.fp-chart-wrap{margin-top:18px;border-top:1px solid var(--line);padding-top:16px}
.fp-chart-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.fp-chart-title h4{font:800 12px var(--fh);letter-spacing:-.01em}
.fp-chart-title small{font-size:10.5px;color:var(--muted);font-weight:600}
.fp-chart{display:flex;align-items:flex-end;gap:4px;height:80px;padding-bottom:16px}
.fp-chart-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;position:relative;padding:0;border:0;background:none;cursor:pointer}
.fp-chart-fill{width:100%;max-width:14px;background:linear-gradient(180deg,var(--y),#ffe08a);border-radius:4px 4px 0 0;min-height:2px;transition:height .4s ease-out}
.fp-chart-bar.current .fp-chart-fill{background:linear-gradient(180deg,#0b6840,var(--g))}
.fp-chart-lbl{position:absolute;bottom:-16px;font-size:8.5px;color:var(--muted);font-weight:700}
.fp-chart-bar.current .fp-chart-lbl{color:var(--g);font-weight:800}
.fp-chart-tip{position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;font:700 9.5px 'DM Sans',sans-serif;padding:3px 6px;border-radius:4px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
.fp-chart-bar:hover .fp-chart-tip,.fp-chart-bar.sel .fp-chart-tip{opacity:1}

.fp-faq{padding:14px 0;border-bottom:1px solid #f0f3f0}
.fp-faq:last-child{border-bottom:0}
.fp-faq summary{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}
.fp-faq summary::-webkit-details-marker{display:none}
.fp-faq summary:after{content:"+";flex:none;color:#8a6200;font-size:19px;line-height:1}
.fp-faq[open] summary:after{content:"−"}
.fp-faq p{margin:8px 0 0;color:#66756b;font-size:12px;line-height:1.7}

.fp-dcard{background:#f6f9f6;border-radius:16px;padding:16px;margin-bottom:12px}
.fp-dstatus{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:#167449;margin-bottom:12px}
.fp-drow{display:flex;justify-content:space-between;gap:14px;padding:8px 0;font-size:13px;color:#66756b}
.fp-drow span:first-child{color:#8b968f}
.fp-drow strong{color:var(--ink);text-align:right;word-break:break-word}
.fp-drow.total strong{color:var(--g);font-size:14.5px}
.fp-support{display:flex;align-items:center;gap:10px;width:100%;padding:14px;border:1px solid #e3ebe5;border-radius:14px;background:#fff;text-align:left;color:var(--ink);cursor:pointer}
.fp-support:hover{background:#f8faf8}
.fp-support i{color:#b42318;background:#fdecea;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;font-style:normal}
.fp-support div{flex:1;font-size:12.5px;line-height:1.4;font-weight:700}
.fp-support small{display:block;color:var(--muted);font-size:10.5px;font-weight:500;margin-top:2px}
.fp-support>svg{color:#cbd5cd}

.fp-receipt{margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px 16px;box-shadow:0 4px 15px -5px #0001;position:relative}
.fp-receipt:before,.fp-receipt:after{content:'';position:absolute;top:0;bottom:0;width:12px;background-image:radial-gradient(circle,#f7f9f7 5px,transparent 5.5px);background-size:12px 12px}
.fp-receipt:before{left:-6px;background-position:right 0}
.fp-receipt:after{right:-6px}
.fp-r-brand{display:flex;flex-direction:column;align-items:center;gap:7px;margin-bottom:14px;text-align:center}
.fp-r-brand img{display:block;width:58px;height:58px;object-fit:contain;border-radius:12px;background:#fff}
.fp-r-logo{font:800 15px var(--fh);color:var(--g);letter-spacing:.04em}
.fp-r-big{text-align:center;font:800 28px var(--fh);color:var(--g);letter-spacing:-.03em}
.fp-r-sub{text-align:center;font-size:11.5px;color:var(--muted);margin:4px 0 16px}
.fp-r-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #e3ebe5;font-size:11.5px;color:#66756b}
.fp-r-row:last-child{border-bottom:0}
.fp-r-row strong{color:var(--ink);text-align:right;word-break:break-word}
.fp-r-acts{display:flex;justify-content:space-between;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);gap:10px}
.fp-r-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid #cbd5cd;border-radius:10px;background:#fff;color:#4f5d54;font:700 12.5px 'DM Sans',sans-serif;cursor:pointer;transition:.2s}
.fp-r-acts button:hover:not(:disabled){background:#f8faf8;color:var(--g);border-color:var(--g)}
.fp-r-acts button:disabled{opacity:.6;cursor:progress}

@media(max-width:600px){
  .fp-modal{padding:16px}
  .fp-dialog{max-width:none;max-height:90vh;border-radius:20px}
  .fp-res{max-width:none}
  .fp-dbody{padding:6px 14px 16px}
}
@media(max-width:520px){
  .fp-card{padding:15px;border-radius:20px}
  .fp-hero{padding:16px 15px 17px;border-radius:20px}
  .fp-wbtns{grid-template-columns:1fr 1fr}
  .fp-w-main{grid-column:1/-1}
  .fp-it{flex-basis:calc((100% - 10px)/2)}
  .fp-fab span{display:none}
  .fp-fab{width:56px;padding:0;justify-content:center}
}
@media(max-width:380px){
  .fp-pstats{grid-template-columns:1fr 1fr}
  .fp-pstats .fp-pst:last-child{grid-column:1/-1}
  .fp-big{font-size:27px}
  .fp-stat-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.fp *,.fp-m *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.fp-conf{display:none}}

/* ---- Fixed Plan specifics ---- */
.fp-plan.locked{border-left-color:var(--y)}
.fp-plan.matured{border-left-color:#167449;background:linear-gradient(180deg,#f6fbf8,#fff)}
.fp-st.locked{background:#fff4d9;color:#9b6800}
.fp-st.matured{background:#e8f5ed;color:#167449}
.fp-bar{height:6px;margin:12px 0 7px;border-radius:99px;background:#edf2ee;overflow:hidden}
.fp-bar i{display:block;height:100%;border-radius:99px;background:var(--g);transition:width .5s}
.fp-meta{font-size:10.5px;color:#66756b;line-height:1.6}
.fp-meta b{color:var(--ink)}
.fp-plan-sub b{color:var(--ink)}
.fp-sum-row strong.bad{color:#b42318}
.fp-drow strong.bad,.fp-r-row strong.bad{color:#b42318}
.fp-chip{min-width:96px}
`
