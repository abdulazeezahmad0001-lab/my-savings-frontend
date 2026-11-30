import type { ReactNode } from 'react'
import PageHero from './PageHero'
import Reveal from './Reveal'

export type LegalSection = { id: string; title: string; body: ReactNode }

type Props = { title: string; crumb: string; lead: string; updated: string; sections: LegalSection[] }

/** Table of contents + numbered sections. Used by Privacy Policy and Terms & Conditions. */
export default function LegalLayout({ title, crumb, lead, updated, sections }: Props) {
  return (
    <main id="main" className="page">
      <PageHero title={title} crumb={crumb} lead={lead} updated={updated} />
      <div className="page-body">
        <div className="page-in doc">
          <nav className="toc" aria-label="On this page">
            <h2>On this page</h2>
            <ol>
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>{s.title}</a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="prose">
            {sections.map((s, i) => (
              <Reveal as="section" key={s.id} className="doc-sec">
                <h2 id={s.id}>
                  {i + 1}. {s.title}
                </h2>
                {s.body}
              </Reveal>
            ))}
          </article>
        </div>
      </div>
    </main>
  )
}
