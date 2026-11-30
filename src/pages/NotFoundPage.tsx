import PageHero from '../components/PageHero'
import { Link } from '../router'
import { useSeo } from '../seo'

export default function NotFoundPage() {
  useSeo({ title: 'Page not found | TAKE A STEP', description: 'This page could not be found.', path: '/404', noindex: true })
  return (
    <main id="main" className="page">
      <PageHero crumb="Not found" title="We could not find that page" lead="The link may be old or mistyped. Head back home and try again." />
      <div className="page-body">
        <div className="page-in">
          <Link className="btn btn-primary" to="/">
            Back to home
          </Link>
        </div>
      </div>
    </main>
  )
}
