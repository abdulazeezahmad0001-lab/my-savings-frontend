import LegalLayout, { type LegalSection } from '../components/LegalLayout'
import { CONTACT_URL, PRIVACY_URL, SITE } from '../config'
import { Link } from '../router'
import { useSeo } from '../seo'

/**
 * TEMPLATE: written to match what a savings and airtime platform normally does.
 * Have a lawyer review it against how your business really works before launch.
 */
const SECTIONS: LegalSection[] = [
  {
    id: 'acceptance',
    title: 'Accepting these terms',
    body: (
      <p>
        By creating an account or using {SITE.name}, you agree to these Terms & Conditions and to our{' '}
        <Link to={PRIVACY_URL}>Privacy Policy</Link>. If you do not agree, please do not use the platform.
      </p>
    ),
  },
  {
    id: 'eligibility',
    title: 'Who can use the platform',
    body: (
      <p>
        You must be at least 18 years old and able to enter a binding agreement. You must give accurate information
        when you register and keep it up to date. A parent or guardian may use child-focused plans, but the account
        holder is always an adult.
      </p>
    ),
  },
  {
    id: 'your-account',
    title: 'Your account',
    body: (
      <ul>
        <li>You are responsible for keeping your password private and for everything done through your account.</li>
        <li>Tell us straight away if you think someone else has accessed your account.</li>
        <li>Each person may hold one account unless we agree otherwise.</li>
      </ul>
    ),
  },
  {
    id: 'wallet-and-plans',
    title: 'Wallet and savings plans',
    body: (
      <ul>
        <li>Money you add goes into your main wallet. From there you can move it into savings plans or goal funds.</li>
        <li>Each plan has its own rules, such as amounts, timing and withdrawal conditions. These are shown before you confirm, and you agree to them when you start the plan.</li>
        <li>Withdrawals and transfers are processed after the checks we need to keep members safe.</li>
        <li>Transfers between members are final once completed, so check the recipient before you confirm.</li>
      </ul>
    ),
  },
  {
    id: 'purchases',
    title: 'Airtime, data and bill payments',
    body: (
      <ul>
        <li>You are responsible for entering the correct phone number or account details. We cannot always reverse a purchase sent to the wrong number.</li>
        <li>Prices are shown before you pay. A purchase is deducted from your wallet and recorded in your transactions with its status.</li>
        <li>If a purchase fails, the amount is returned to your wallet in line with the status shown on your account.</li>
      </ul>
    ),
  },
  {
    id: 'fees',
    title: 'Fees and charges',
    body: (
      <p>
        Any fee that applies to a service is shown in the app before you confirm the action. We will tell you before
        we change a fee that affects you.
      </p>
    ),
  },
  {
    id: 'loans',
    title: 'Loans',
    body: (
      <p>
        Where loans are offered, they are subject to approval and to the terms shown when you apply. Please borrow only
        what you can repay.
      </p>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'What you must not do',
    body: (
      <ul>
        <li>Use the platform for fraud, money laundering or any unlawful purpose.</li>
        <li>Give false information, or use another person's account or details.</li>
        <li>Try to break, overload or gain unauthorised access to the platform.</li>
        <li>Abuse our team or other members.</li>
      </ul>
    ),
  },
  {
    id: 'suspension',
    title: 'Suspending or closing an account',
    body: (
      <p>
        We may limit, suspend or close an account if we believe these terms were broken, if we suspect fraud, or if
        the law requires it. You may close your account at any time by contacting us, after any pending activity is
        complete.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Our responsibility',
    body: (
      <p>
        We work hard to keep the platform available and accurate, but we cannot promise it will always be free from
        interruption or error. To the extent the law allows, we are not responsible for losses that come from events
        outside our control, from incorrect details you enter, or from you sharing your password.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        We may update these terms. When we do, we will change the date at the top of this page and, for important
        changes, tell you in the app or by email. Using the platform after a change means you accept it.
      </p>
    ),
  },
  {
    id: 'law',
    title: 'Governing law',
    body: <p>These terms are governed by the laws of the Federal Republic of Nigeria.</p>,
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <p>
        Questions about these terms? Reach us through the <Link to={CONTACT_URL}>contact page</Link>.
      </p>
    ),
  },
]

export default function TermsPage() {
  useSeo({
    title: 'Terms & Conditions | TAKE A STEP',
    description:
      'The rules for using TAKE A STEP: your account, wallet, savings plans, airtime and data purchases, and what we expect from members.',
    path: '/terms-and-conditions',
    breadcrumb: [
      { name: 'Home', path: '/' },
      { name: 'Terms & Conditions', path: '/terms-and-conditions' },
    ],
  })

  return (
    <LegalLayout
      title="Terms & Conditions"
      crumb="Terms & Conditions"
      updated={SITE.updated}
      lead="These terms explain how TAKE A STEP works and what we expect from each other. Please read them before you use the platform."
      sections={SECTIONS}
    />
  )
}
