import { useState } from 'react'
import './Preloader.css'

/**
 * Put your GIF at  public/preloader.gif
 * The supplied GIF plays ONCE (about 1.7 seconds) and then stays on the finished logo.
 * Until the file exists (or if it fails to load) a green spinner is shown instead.
 */
export const PRELOADER_SRC = '/preloader.gif'

/** How long the preloader stays up at least, so the whole logo animation can finish. */
export const PRELOADER_MS = 2000

/** Call once at start-up so the GIF is already cached when it is needed. */
export function warmPreloader() {
  const img = new Image()
  img.src = PRELOADER_SRC
}

type Props = { label?: string; mode?: 'full' | 'overlay' | 'inline' }

export default function Preloader({ label = 'Loading...', mode = 'full' }: Props) {
  const [failed, setFailed] = useState(false)

  return (
    <div className={`pl is-${mode}`} role="status" aria-live="polite">
      {failed ? (
        <span className="pl-ring" aria-hidden="true" />
      ) : (
        <img src={PRELOADER_SRC} alt="" className="pl-gif" onError={() => setFailed(true)} />
      )}
      <p>{label}</p>
    </div>
  )
}
