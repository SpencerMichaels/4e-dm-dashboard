// Showing an NPC in place: a click on an NPC's link inside a pane shows the NPC's pane where that pane was, and Esc (or
// a click elsewhere on the page) goes back. The Location page does this through its pane's modes (location-pane.tsx);
// `NpcPaneHost` does it for any other pane (the Home board's description). Also "NPCs here", a place's NPCs as links.

import { useEffect, useRef, useState } from 'react'
import { npcsAt } from '@common/npcs'
import { useAdventureStore } from '../../stores/adventure-store'
import { EntityOpenContext } from '../entities/entity-open'
import { EntityChip } from '../entities/EntityLink'
import { entityKind } from '../entities/entity-kinds'
import { NpcPane } from './NpcPane'
import { usePopoutStore } from '../../stores/popout-store'

/**
 * Its children (a pane), or, after a click on an NPC's link in them, that NPC's pane in their place, in a box with the
 * same class and style. Esc goes back, as does a click on the page outside it (inside `page`, a selector: a click in a
 * menu or dialog over the page is not one).
 */
export function NpcPaneHost({ page, className, style, children }: { page: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const [id, setId] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!id) return
    const key = (e: KeyboardEvent) => {
      // (The app's own Esc, closing the command palette, marks every Esc handled: that is not a reason to stay.)
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      setId(null)
    }
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      if (!box.current?.contains(t) && t.closest?.(page)) setId(null)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', down, true)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', down, true) }
  }, [id, page])
  return (
    <EntityOpenContext.Provider value={(kind, npcId) => { if (kind !== 'npc') return false; setId(npcId); return true }}>
      {id
        ? <div ref={box} className={`npc-in-place${className ? ' ' + className : ''}`} style={style}><NpcPane id={id} onGone={() => setId(null)} onPopout={() => { usePopoutStore.getState().popNpc(id); setId(null) }} /></div>
        : children}
    </EntityOpenContext.Provider>
  )
}

/** The NPCs whose usual place is `locationId`, as links (a click opens the NPC's pane in place); null when none. */
export function NpcsHere({ locationId }: { locationId: string }) {
  const npcs = useAdventureStore(s => s.npcs)
  const here = npcsAt(npcs, locationId)
  const kind = entityKind('npc')
  if (!here.length || !kind) return null
  return (
    <span className="npc-links">
      {here.map((n, i) => (
        <span key={n.id} className={n.dead ? 'npc-link-dead' : undefined}>
          <EntityChip kind={kind} id={n.id} label={n.name} editable={() => false} />{i < here.length - 1 && ','}
        </span>
      ))}
    </span>
  )
}
