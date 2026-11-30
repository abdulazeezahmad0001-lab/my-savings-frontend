import { useEffect } from 'react'
import { SITE, isReal } from './config'

const origin = () => (SITE.url || window.location.origin).replace(/\/+$/, '')
export const absolute = (path: string) => origin() + (path.startsWith('/') ? path : '/' + path)

/* ------------------------------------------------------------------ */
/* Structured data (JSON-LD): helps Google, Bing and AI answer engines  */
/* ------------------------------------------------------------------ */

const orgLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': absolute('/#organization'),
  name: SITE.name,
  url: absolute('/'),
  logo: absolute('/logo.png'),
  description: SITE.description,
  areaServed: 'NG',
  ...(isReal(SITE.email) && { email: SITE.email }),
  ...(isReal(SITE.phone) && { telephone: SITE.phone }),
  ...(isReal(SITE.address) && {
    address: { '@type': 'PostalAddress', streetAddress: SITE.address, addressCountry: 'NG' },
  }),
  ...(SITE.social.length > 0 && { sameAs: SITE.social }),
})

const websiteLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': absolute('/#website'),
  name: SITE.name,
  url: absolute('/'),
  inLanguage: 'en-NG',
  publisher: { '@id': absolute('/#organization') },
})

export type PageType = 'WebPage' | 'AboutPage' | 'ContactPage'

export const pageLd = (type: PageType, name: string, description: string, path: string) => ({
  '@context': 'https://schema.org',
  '@type': type,
  '@id': absolute(path) + '#webpage',
  url: absolute(path),
  name,
  description,
  inLanguage: 'en-NG',
  dateModified: SITE.updated,
  isPartOf: { '@id': absolute('/#website') },
  about: { '@id': absolute('/#organization') },
})

export const breadcrumbLd = (items: { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it.name,
    item: absolute(it.path),
  })),
})

export const faqLd = (faqs: { q: string; a: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqs.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a },
  })),
})

/* ------------------------------------------------------------------ */
/* Per-page head tags                                                   */
/* ------------------------------------------------------------------ */

function upsertMeta(kind: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${kind}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(kind, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.rel = 'canonical'
    document.head.appendChild(el)
  }
  el.href = href
}

export type SeoInput = {
  title: string
  description: string
  path: string
  type?: PageType
  breadcrumb?: { name: string; path: string }[]
  extraLd?: object[]
  noindex?: boolean
}

/** Call once per page. Sets title, description, canonical, social tags and JSON-LD. */
export function useSeo(seo: SeoInput) {
  const { title, description, path, type = 'WebPage', breadcrumb, extraLd, noindex } = seo
  const crumbKey = breadcrumb?.map((b) => b.path).join('|') ?? ''
  const extraKey = extraLd ? JSON.stringify(extraLd) : ''

  useEffect(() => {
    const url = absolute(path)
    document.title = title

    upsertMeta('name', 'description', description)
    upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1')
    upsertCanonical(url)

    upsertMeta('property', 'og:type', 'website')
    upsertMeta('property', 'og:site_name', SITE.name)
    upsertMeta('property', 'og:locale', 'en_NG')
    upsertMeta('property', 'og:title', title)
    upsertMeta('property', 'og:description', description)
    upsertMeta('property', 'og:url', url)
    upsertMeta('property', 'og:image', absolute('/logo.png'))
    upsertMeta('name', 'twitter:card', 'summary')
    upsertMeta('name', 'twitter:title', title)
    upsertMeta('name', 'twitter:description', description)
    upsertMeta('name', 'twitter:image', absolute('/logo.png'))

    document.head.querySelectorAll('script[data-seo-ld]').forEach((n) => n.remove())
    const blocks: object[] = [
      orgLd(),
      websiteLd(),
      pageLd(type, title, description, path),
      ...(breadcrumb ? [breadcrumbLd(breadcrumb)] : []),
      ...(extraLd ?? []),
    ]
    for (const b of blocks) {
      const s = document.createElement('script')
      s.type = 'application/ld+json'
      s.setAttribute('data-seo-ld', '')
      s.text = JSON.stringify(b)
      document.head.appendChild(s)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, description, path, type, noindex, crumbKey, extraKey])
}
