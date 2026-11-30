import type { ReactNode } from 'react'
import { Link } from '../router'

type Props = { title: string; lead: ReactNode; crumb: string; updated?: string }

/** Title block shared by every inner page. */
export default function PageHero({ title, lead, crumb, updated }: Props) {
  return (
    <header className="page-hero">
      <div className="page-in">
        <nav className="crumbs" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link to="/">Home</Link>
            </li>
            <li aria-current="page">{crumb}</li>
          </ol>
        </nav>
        <h1 className="page-title">{title}</h1>
        <p className="page-lead">{lead}</p>
        {updated && (
          <p className="page-updated">
            Last updated: <time dateTime={updated}>{new Date(updated).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}</time>
          </p>
        )}
      </div>
    </header>
  )
}
