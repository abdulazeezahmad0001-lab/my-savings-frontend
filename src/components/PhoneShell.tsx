import type { ReactNode } from 'react'

type Props = { children: ReactNode }

/** Decorative phone frame. Hidden from assistive tech: it only illustrates the app. */
export default function PhoneShell({ children }: Props) {
  return (
    <div className="phone" aria-hidden="true">
      <span className="phone-notch" />
      <div className="phone-screen">
        <div className="ui-status">
          <span>9:41</span>
          <span className="ui-status-dots">
            <i />
            <i />
            <i />
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}
