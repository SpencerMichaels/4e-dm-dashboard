// What a combat is: its encounter's name and, for a story event's encounter, the event's name ("Gutter Ambush · The
// Wreckers Strike"), said only when it isn't already the name. Where a fight happens is never guessed (2026-11-19).

import type { CombatState } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { encounterName, useEncounterHolders } from '../adventure/encounter-name'

export function useCombatTitle(combat: Pick<CombatState, 'encounterId'> | null): { name?: string; event?: string } {
  const encounters = useAdventureStore(s => s.encounters)
  const events = useAdventureStore(s => s.events)
  const holders = useEncounterHolders()
  const found = combat?.encounterId ? encounters.find(e => e.id === combat.encounterId) : undefined
  const name = found ? encounterName(found, holders) : undefined
  const event = found?.eventId ? events.find(e => e.id === found.eventId)?.name : undefined
  return { name, event: event && event !== name ? event : undefined }
}

/** The title as one line: "Gutter Ambush · The Wreckers Strike". */
export const combatTitleText = (t: { name?: string; event?: string }) => t.name ? `${t.name}${t.event ? ` · ${t.event}` : ''}` : undefined

/** "Gutter Ambush · The Wreckers Strike": a muted line under the combat's heading. */
export function CombatTitle({ combat, style }: { combat: Pick<CombatState, 'encounterId'>; style?: React.CSSProperties }) {
  const title = useCombatTitle(combat)
  if (!title.name) return null
  return (
    <div className="combat-title" title={combatTitleText(title)}
      style={{ color: 'var(--muted)', fontSize: 'var(--font-size-sm)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...style }}>
      {title.name}{title.event && <> · <span className="combat-event">{title.event}</span></>}
    </div>
  )
}
