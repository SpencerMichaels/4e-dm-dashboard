// What a combat is: its encounter's name and where it happens (`CombatState.placeId`: its location, or the place an
// event's encounter was found to happen at when it started). The place is said only when it isn't already the name.

import type { CombatState } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { encounterName } from '../adventure/encounter-name'

export function useCombatTitle(combat: Pick<CombatState, 'encounterId' | 'placeId'> | null): { name?: string; at?: string } {
  const encounters = useAdventureStore(s => s.encounters)
  const locations = useAdventureStore(s => s.locations)
  const found = combat?.encounterId ? encounters.find(e => e.id === combat.encounterId) : undefined
  const name = found ? encounterName(found, locations) : undefined
  const place = combat?.placeId ? locations.find(l => l.id === combat.placeId)?.name : undefined
  return { name, at: place && place !== name ? place : undefined }
}

/** "Gutter Ambush at Market Square": a muted line under the combat's heading. */
export function CombatTitle({ combat, style }: { combat: Pick<CombatState, 'encounterId' | 'placeId'>; style?: React.CSSProperties }) {
  const { name, at } = useCombatTitle(combat)
  if (!name) return null
  return (
    <div className="combat-title" title={at ? `${name} at ${at}` : name}
      style={{ color: 'var(--muted)', fontSize: 'var(--font-size-sm)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...style }}>
      {name}{at && <> at <span className="combat-place">{at}</span></>}
    </div>
  )
}
