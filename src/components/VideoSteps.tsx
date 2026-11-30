import { useState, type CSSProperties } from 'react'
import { useInView } from '../hooks/useInView'
import Icon, { type IconName } from './Icon'
import Reveal from './Reveal'

/**
 * Put your video at  public/videos/intro.mp4  (optional poster: public/videos/poster.jpg).
 * Until the file exists, a sample screen is shown.
 */
const VIDEO_SRC = '/videos/intro.mp4'
const POSTER_SRC = '/videos/poster.jpg'

const STEPS: { title: string; text: string; chip: string; icon: IconName }[] = [
  {
    title: 'Create your account',
    text: 'Sign up with your details in a few minutes and land on your own dashboard, with a wallet that is ready to fund.',
    chip: 'Account created',
    icon: 'user',
  },
  {
    title: 'Fund your wallet',
    text: 'Add money to your main wallet and watch your balance update. Your wallet is the one place that feeds your savings and your bills.',
    chip: 'Wallet funded',
    icon: 'wallet',
  },
  {
    title: 'Pick a plan or a goal',
    text: 'Choose Small Small, Fixed Plan or Special Plan, or set money aside for school fees, rent or an emergency. Each goal keeps its own balance.',
    chip: 'Plan started',
    icon: 'auto',
  },
  {
    title: 'Spend smartly',
    text: 'Use the same wallet to buy airtime and data, pay bills and send money to other members, then check every move in your history.',
    chip: 'Data sent',
    icon: 'wifi',
  },
]

export default function VideoSteps() {
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(false)
  const [ref, visible] = useInView<HTMLDivElement>(0.4)

  return (
    <section id="how-it-works" className="vsteps">
      <div className="vsteps-in">
        {/* LEFT: the video */}
        <Reveal variant="left" className="vs-media">
          <div className="vs-stairs" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>

          <div className="vs-frame">
            <div className="vs-screen">
              {/* sample screen, hidden once a real video loads */}
              <div className={`vs-sample${ready ? ' off' : ''}`} aria-hidden="true">
                <i />
                <i />
                <span className="vs-play">
                  <Icon name="play" size={34} />
                </span>
                <small>Your video goes here</small>
              </div>

              <video
                className={ready ? 'ready' : ''}
                src={VIDEO_SRC}
                poster={POSTER_SRC}
                controls={ready}
                playsInline
                preload="metadata"
                aria-label="TAKE A STEP walkthrough video"
                onLoadedMetadata={() => setReady(true)}
                onError={() => setReady(false)}
              />
            </div>

            <span key={index} className={`vs-chip${ready ? ' off' : ''}`} aria-hidden="true">
              <Icon name={STEPS[index].icon} size={15} />
              {STEPS[index].chip}
            </span>
          </div>
        </Reveal>

        {/* RIGHT: steps that change by themselves */}
        <Reveal variant="right" className="vs-info">
          <h2>See how it works, step by step</h2>
          <p className="vs-lead">From sign-up to your first saving, here is the whole journey in four steps.</p>

          <div ref={ref} className={`vs-steps${visible ? ' running' : ''}`}>
            {STEPS.map((s, i) => {
              const open = i === index
              return (
                <div key={s.title} className={`vs-step${open ? ' open' : ''}`} style={{ '--n': i } as CSSProperties}>
                  <button type="button" className="vs-step-head" aria-expanded={open} onClick={() => setIndex(i)}>
                    <span className="vs-num">{i + 1}</span>
                    <span className="vs-title">{s.title}</span>
                  </button>
                  <div className="vs-step-body">
                    <div className="vs-step-inner">
                      <p>{s.text}</p>
                      {open && (
                        <span
                          key={`${index}-bar`}
                          className="vs-bar"
                          onAnimationEnd={() => setIndex((n) => (n + 1) % STEPS.length)}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
