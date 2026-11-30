import LegalLayout, { type LegalSection } from '../components/LegalLayout'
import { CONTACT_URL, SITE } from '../config'
import { Link } from '../router'
import { useSeo } from '../seo'

/**
 * TEMPLATE: written to match what a savings and airtime platform normally does.
 * Have a lawyer review it against how your business really works before launch.
 */
const SECTIONS: LegalSection[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: (
      <p>
        {SITE.name} (“we”, “us”) runs a savings and payments platform for students and low-income earners in
        Nigeria. This policy explains what personal information we collect, why we collect it and the choices you
        have. It applies to our website and to your account on the platform.
      </p>
    ),
  },
  {
    id: 'information-we-collect',
    title: 'Information we collect',
    body: (
      <>
        <p>We collect only what we need to run your account:</p>
        <ul>
          <li><b>Account details:</b> your name, email address, phone number and sign-in details.</li>
          <li><b>Transaction details:</b> deposits, withdrawals, transfers, savings plan activity and airtime or data purchases, including phone numbers you buy for.</li>
          <li><b>Messages:</b> what you send us through the contact form or support.</li>
          <li><b>Technical data:</b> device and browser type, pages visited and basic logs that help us keep the service secure and working.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'how-we-use-it',
    title: 'How we use your information',
    body: (
      <ul>
        <li>To create and manage your account, wallet and savings plans.</li>
        <li>To process deposits, withdrawals, transfers and purchases, and to show your history and statements.</li>
        <li>To send you notifications about activity on your account.</li>
        <li>To answer your questions and resolve problems.</li>
        <li>To detect fraud, protect members and keep the platform secure.</li>
        <li>To meet our legal obligations and improve how the service works.</li>
      </ul>
    ),
  },
  {
    id: 'sharing',
    title: 'Who we share it with',
    body: (
      <>
        <p>We do not sell your personal information. We share it only when needed to run the service:</p>
        <ul>
          <li>With payment and service providers that help us process deposits, withdrawals and airtime or data purchases.</li>
          <li>With professional advisers, regulators or law enforcement when the law requires it.</li>
          <li>With another party if our business is restructured, and then only under the same protections.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'security',
    title: 'How we protect your information',
    body: (
      <p>
        Your account sits behind your own sign-in, and we check that each money action comes from your session. We
        record activity on your account so you can see what happened. No system is perfectly secure, so please keep
        your password private and sign out on shared devices.
      </p>
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep it',
    body: (
      <p>
        We keep your information while your account is active and for as long afterwards as we need it to meet legal,
        accounting and security requirements. After that we delete it or make it anonymous.
      </p>
    ),
  },
  {
    id: 'your-rights',
    title: 'Your rights',
    body: (
      <>
        <p>
          Under Nigerian data protection law, including the Nigeria Data Protection Act 2023, you may have the right
          to:
        </p>
        <ul>
          <li>Ask what personal information we hold about you and request a copy.</li>
          <li>Ask us to correct information that is wrong or out of date.</li>
          <li>Ask us to delete your information, where the law allows.</li>
          <li>Object to or limit certain uses of your information.</li>
          <li>Complain to the Nigeria Data Protection Commission if you are unhappy with how we handle it.</li>
        </ul>
        <p>
          To use any of these rights, <Link to={CONTACT_URL}>contact us</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies and similar tools',
    body: (
      <p>
        We use cookies and similar tools to keep you signed in, remember your settings and understand how the site is
        used. You can block cookies in your browser, but parts of the platform may then stop working.
      </p>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: (
      <p>
        Our services are for adults. A parent or guardian may use plans such as My Child Plan for a child, but the
        account holder must be an adult. We do not knowingly collect information directly from children.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        We may update this policy from time to time. When we do, we will change the date at the top of this page and,
        for important changes, tell you in the app or by email.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <p>
        Questions about this policy? Reach us through the <Link to={CONTACT_URL}>contact page</Link>.
      </p>
    ),
  },
]

export default function PrivacyPage() {
  useSeo({
    title: 'Privacy Policy | TAKE A STEP',
    description:
      'How TAKE A STEP collects, uses, shares and protects your personal information, and the rights you have under Nigerian data protection law.',
    path: '/privacy-policy',
    breadcrumb: [
      { name: 'Home', path: '/' },
      { name: 'Privacy Policy', path: '/privacy-policy' },
    ],
  })

  return (
    <LegalLayout
      title="Privacy Policy"
      crumb="Privacy Policy"
      updated={SITE.updated}
      lead="Your privacy matters to us. This page explains what we collect, why, and the control you have over your information."
      sections={SECTIONS}
    />
  )
}
