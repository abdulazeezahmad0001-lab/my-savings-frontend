import { useState } from 'react'
import { CONTACT_URL, PRIVACY_URL, REGISTER_URL, SUPPORT_URL, TERMS_URL } from '../config'
import { Link } from '../router'
import Icon from './Icon'

export default function Footer() {
  const [logoFailed, setLogoFailed] = useState(false)

  return (
    <footer className="footer">
      <div className="footer-in">
        <div className="footer-grid">
          <div className="foot-brand">
            <Link className="foot-logo" to="/" aria-label="TAKE A STEP home">
              {logoFailed ? (
                <span className="foot-wordmark">TAKE A STEP</span>
              ) : (
                <img src="/logo.png" alt="TAKE A STEP" onError={() => setLogoFailed(true)} />
              )}
            </Link>
            <p>Simple savings, cheap data and everyday bills in one wallet, built for students and low-income earners in Nigeria.</p>
          </div>

          <nav aria-label="Explore">
            <h2>Explore</h2>
            <ul>
              <li><Link to="/about">About</Link></li>
              <li><Link to="/#features">Savings plans</Link></li>
              <li><Link to="/#vtu">Data and airtime</Link></li>
              <li><Link to="/#safety">Safety</Link></li>
              <li><Link to="/#reviews">Reviews</Link></li>
              <li><Link to="/#faq">FAQ</Link></li>
            </ul>
          </nav>

          <nav aria-label="Help">
            <h2>Help</h2>
            <ul>
              <li><Link to={SUPPORT_URL}>Support</Link></li>
              <li><Link to={CONTACT_URL}>Contact us</Link></li>
              <li><a href={REGISTER_URL}>Create account</a></li>
            </ul>
          </nav>

          <nav aria-label="Legal">
            <h2>Legal</h2>
            <ul>
              <li><Link to={PRIVACY_URL}>Privacy Policy</Link></li>
              <li><Link to={TERMS_URL}>Terms &amp; Conditions</Link></li>
            </ul>
          </nav>
        </div>

        <div className="foot-bottom">
          <span>© {new Date().getFullYear()} TAKE A STEP · Student &amp; Low-Income Earner Savings</span>
          <a className="totop" href="#top" aria-label="Back to top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
            <Icon name="up" size={18} />
          </a>
        </div>
      </div>
    </footer>
  )
}
