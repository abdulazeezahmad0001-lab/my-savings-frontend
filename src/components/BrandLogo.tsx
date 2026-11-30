import { useState } from 'react'

/** Your logo (public/logo.png) on a white chip, with a text fallback until the file exists. */
export default function BrandLogo({ className = '' }: { className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={`brand-chip ${className}`}>
      {failed ? <b>TAKE A STEP</b> : <img src="/logo.png" alt="TAKE A STEP" onError={() => setFailed(true)} />}
    </span>
  )
}
