// What the Story page's two levels share (StoryView.tsx, Storyline.tsx): the page's layout, its name bar, an NPC's
// pane shown in place of the pane, and the checks its keys make.

import { useState } from 'react'

export const typingIn = (t: HTMLElement) => t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable
/** A dialog or menu is open over the page (its own keys come first). */
export const overlayOpen = () => !!document.querySelector('[role="dialog"], [role="menu"]')

/** The page: the name bar, the box at the left, the pane at the right (as the Location page). */
export function StoryPage({ bar, box, pane, className }: { bar: React.ReactNode; box: React.ReactNode; pane: React.ReactNode; className?: string }) {
  return (
    <div className={`location-page story-page${className ? ' ' + className : ''}`} style={{ height: '100%', padding: 'var(--space-6) var(--space-6) 0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {bar}
      <div className="location-body" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 'var(--space-3)', paddingTop: 'var(--space-3)', paddingBottom: 'var(--space-6)' }}>
        <div className="location-main" style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>{box}</div>
        <div className="location-side story-side" style={{ flex: '0 1 520px', minWidth: 360, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>{pane}</div>
      </div>
    </div>
  )
}

/** The name bar: a stat block header, as a location's without a banner. */
export function StoryBar({ children, onContextMenu }: { children: React.ReactNode; onContextMenu?: (e: React.MouseEvent) => void }) {
  return <div className="stat-block-4e location-banner story-bar" style={{ flexShrink: 0 }} onContextMenu={onContextMenu}><div className="sb-header">{children}</div></div>
}

/** An NPC's link clicked in the pane shows its pane in place; Esc (or `back`) goes back. */
export function useNpcInPlace() {
  const [npc, setNpc] = useState<string | null>(null)
  const open = (kind: string, id: string) => { if (kind !== 'npc') return false; setNpc(id); return true }
  return { npc, setNpc, open }
}

