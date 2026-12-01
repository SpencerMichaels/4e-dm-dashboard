// A page's pane popped out into an OS window of its own (the Story page's pane, the NPC pane; story/StoryPopout.tsx,
// npc/NpcPopout.tsx): the pop-out icon in its header, the window (usePopoutWindow, its bounds remembered per pane), and
// the quiet placeholder the page shows where the pane was. Inside the window `useHostWindow` is that window, so menus,
// dialogs and keys work there; the keys it doesn't take go on to the DM window, as a popped panel's do.

import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePopoutWindow } from './popout-window'
import { HostWindowContext } from './host-window'
import { Icon } from './Icon'

export const typingIn = (t: HTMLElement) => t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable

/** The pop-out icon of a pane's header (the app's pop-out icon, as on compendium entries and floating panels). */
export function PopoutButton({ onClick, disabled, title = 'Open in its own window' }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return <button className="sb-icon-btn pane-popout" aria-label="Pop out" title={title} disabled={disabled} onClick={onClick}>
    <Icon name="square-arrow-up-right-exit" />
  </button>
}

/** Where a popped pane was: a quiet panel, with a button bringing it back. */
export function PoppedPlaceholder({ onBack }: { onBack: () => void }) {
  return (
    <div className="stat-block-4e popped-placeholder" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header"><span className="sb-name">In its own window</span></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', padding: 'var(--space-2) var(--space-3)', color: 'var(--muted)' }}>
        The pane is open in its own window.
        <button className="btn btn-sm popped-back" title="Close its window and show it here" onClick={onBack}>Bring it back</button>
      </div>
    </div>
  )
}

/**
 * The pane in its OS window (`popKey`: the window's name, and where its bounds are remembered). `onKey` takes the
 * window's own keys (true: taken, not sent on to the DM window); `onClosed` runs when the DM closes the window.
 */
export function PoppedPane({ popKey, boundsKey, title, onClosed, onKey, className, children, width = 480, height = 760 }: {
  popKey: string
  /** Where its bounds are remembered, when several windows of one sort share them (a note per kind); else `popKey`. */
  boundsKey?: string
  title: string
  /** Its first size (later, where the DM left it). */
  width?: number
  height?: number
  onClosed: () => void
  onKey?: (e: KeyboardEvent) => boolean
  className?: string
  children: ReactNode
}) {
  const container = usePopoutWindow(popKey, true, { title, width, height, onClosed, onKey, boundsKey })
  const win = container?.ownerDocument.defaultView
  if (!container || !win) return null
  return createPortal(
    <HostWindowContext.Provider value={win}>
      <div className={`popped-pane${className ? ' ' + className : ''}`}>{children}</div>
    </HostWindowContext.Provider>,
    container)
}
