import { FAQS } from '../data/faqs'
import Icon from './Icon'
import Reveal from './Reveal'

export default function FAQ() {
  return (
    <section id="faq" className="faq">
      <div className="faq-in">
        <Reveal className="faq-head">
          <h2>Questions people ask</h2>
          <p>Quick answers about saving, data and keeping your money safe.</p>
        </Reveal>

        <div className="faq-list">
          {FAQS.map((f, i) => (
            <Reveal key={f.q} delay={i * 60}>
              <details className="faq-item">
                <summary>
                  <span>{f.q}</span>
                  <i aria-hidden="true">
                    <Icon name="chev" size={18} />
                  </i>
                </summary>
                <p>{f.a}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
