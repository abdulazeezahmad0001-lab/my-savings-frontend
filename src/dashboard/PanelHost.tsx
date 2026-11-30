import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../components/Icon'
import { useModalLock } from '../hooks/useModalLock'
import type { PanelId } from './actions'
import { useDashboard } from './DashboardContext'
import { PANELS, panelTitle } from './panels/registry'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'

/** Slide-over that holds whatever screen a button opens. Desktop: drawer on the right. Phones: full screen. */
function Shell({ id }: { id: PanelId }) {
  const { closePanel } = useDashboard()
  const ref = useRef<HTMLElement>(null)
  useModalLock()

  useEffect(() => {
    ref.current?.focus()
  }, [id])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closePanel])

  const trap = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return
    const nodes = ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
    if (!nodes?.length) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="db-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closePanel()
      }}
    >
      <section ref={ref} className="db-panel" role="dialog" aria-modal="true" aria-labelledby="db-panel-title" tabIndex={-1} onKeyDown={trap}>
        <header className="db-panel-head">
          <button type="button" className="db-back" onClick={closePanel} aria-label="Back to dashboard">
            <Icon name="arrowl" size={20} />
          </button>
          <h2 id="db-panel-title">{panelTitle(id)}</h2>
        </header>
        <div className="db-panel-body" key={id}>
          {PANELS[id]()}
        </div>
      </section>
    </div>,
    document.body,
  )
}

export default function PanelHost() {
  const { panel } = useDashboard()
  return panel ? <Shell id={panel} /> : null
}
