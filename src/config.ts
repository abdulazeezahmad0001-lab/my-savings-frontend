// ---- Routes that are real server pages (your PHP backend). These do a normal page load. ----
export const REGISTER_URL = '/register'
export const LOGIN_URL = '/login'

// ---- Pages inside this React site (no reload, handled by src/router.tsx) ----
export const SUPPORT_URL = '/support'
export const CONTACT_URL = '/contact'
export const ABOUT_URL = '/about'
export const PRIVACY_URL = '/privacy-policy'
export const TERMS_URL = '/terms-and-conditions'

/**
 * Where the contact form is sent (POST, JSON). Example: '/api/contact.php'.
 * Leave '' to open the visitor's email app instead (needs SITE.email below).
 */
export const CONTACT_ENDPOINT = ''

/**
 * Business details used on the About, Contact and Support pages AND in SEO structured data.
 * Replace every value that starts with "[". Values that still start with "[" are skipped in SEO data.
 */
export const SITE = {
  name: 'TAKE A STEP',
  /** Full site address, e.g. 'https://www.yourdomain.com'. Empty = use the address the site is opened on. */
  url: '',
  description:
    'TAKE A STEP is a savings app for students and low-income earners in Nigeria. Save in small amounts with Small Small, Fixed and Special plans, and buy airtime and data from one wallet.',
  email: '[Add your support email]',
  phone: '[Add your phone number]',
  address: '[Add your office address]',
  hours: '[Add your support hours]',
  /** Social profile links (Facebook, Instagram, X, LinkedIn...). Used as "sameAs" in SEO data. */
  social: [] as string[],
  updated: '2026-11-04',
}

export const isReal = (v: string) => !v.trim().startsWith('[')
