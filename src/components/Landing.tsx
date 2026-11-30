import { useScrollStage } from '../hooks/useScrollStage'
import { faqLd, useSeo } from '../seo'
import { FAQS } from '../data/faqs'
import AboutArticles from './AboutArticles'
import FAQ from './FAQ'
import FeaturesHead from './FeaturesHead'
import FlipCards from './FlipCards'
import HeroCopy from './HeroCopy'
import PhoneDashboard from './PhoneDashboard'
import PhoneServices from './PhoneServices'
import Testimonials from './Testimonials'
import TrustSection from './TrustSection'
import VideoSteps from './VideoSteps'

const FAQ_LD = [faqLd(FAQS)]

export default function Landing() {
  const { aboutRef, railRef, phonesRef, slotARef, slotBRef, haloRef } = useScrollStage()

  useSeo({
    title: 'TAKE A STEP | Savings App & Cheap Data for Nigerians',
    description:
      'Save in small amounts with Small Small, Fixed and Special plans, and buy airtime and data from one wallet. Built for students and low-income earners in Nigeria.',
    path: '/',
    extraLd: FAQ_LD,
  })

  return (
    <main id="main">
      {/* Hero + intro share one sticky phone layer */}
      <div className="duo">
        <div className="rail" aria-hidden="true">
          <div className="rail-sticky" ref={railRef}>
            <div className="rail-grid">
              <div className="rail-spacer" />
              <div className="phone-col">
                <div className="rings">
                  <i />
                  <i />
                  <i />
                </div>

                <div className="phones" ref={phonesRef}>
                  <div className="slot slot-b" ref={slotBRef}>
                    <div className="halo" ref={haloRef}>
                      <span className="glow" />
                      <span className="ring" />
                      <span className="orbit">
                        <b />
                        <b />
                        <b />
                      </span>
                    </div>
                    <div className="phone-wrap">
                      <PhoneServices />
                    </div>
                  </div>

                  <div className="slot slot-a" ref={slotARef}>
                    <div className="phone-wrap">
                      <PhoneDashboard />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section id="home" className="block" aria-label="Welcome">
          <div className="block-grid">
            <HeroCopy />
          </div>
        </section>

        <section id="why" className="block block-white" ref={aboutRef} aria-label="Why TAKE A STEP">
          <div className="block-grid">
            <div className="copy">
              <h2>Built for how you actually earn</h2>
              <AboutArticles />
            </div>
          </div>
        </section>
      </div>

      <section id="features" className="features" aria-label="What you can do">
        <div className="features-in">
          <FeaturesHead />
          <FlipCards />
        </div>
      </section>

      <TrustSection />
      <VideoSteps />
      <Testimonials />
      <FAQ />
    </main>
  )
}
