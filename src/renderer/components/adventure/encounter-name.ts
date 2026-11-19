// What an encounter is called (@common/encounter-name): its own name if it has one, else its location's or its story
// event's, live, so renaming the holder renames an unnamed one. Every list, link, pane and header names encounters
// through this, passing the holders: the locations and the events.

import { useMemo } from 'react'
import type { Encounter } from '@common/types'
import { encounterName } from '@common/encounter-name'
import { useAdventureStore } from '../../stores/adventure-store'

export { encounterName, ownName } from '@common/encounter-name'

/** What can hold an encounter (and name an unnamed one): the open adventure's locations and events. */
export function useEncounterHolders(): { id: string; name: string }[] {
  const locations = useAdventureStore(s => s.locations)
  const events = useAdventureStore(s => s.events)
  return useMemo(() => [...locations, ...events], [locations, events])
}

/** The holders now, read once outside React. */
export function holdersNow(): { id: string; name: string }[] {
  const s = useAdventureStore.getState()
  return [...s.locations, ...s.events]
}

/** `encounterName` with the open adventure's locations and events. */
export function useEncounterName(): (e: Encounter) => string {
  const holders = useEncounterHolders()
  return e => encounterName(e, holders)
}
