// Every encounter's XP, as main resolves each row the way combat would (`CMD.COMBAT_ENCOUNTER_XP`): the Rewards
// page's encounter rows and a location's encounter rows show it.

import { useEffect, useState } from 'react'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLibraryStore } from '../../stores/library-store'

/** Every encounter's XP by id, refreshed when what it depends on changes. */
export function useEncounterXp(): Record<string, number> {
  const encounters = useAdventureStore(s => s.encounters)
  const locations = useAdventureStore(s => s.locations)
  const creatures = useAdventureStore(s => s.creatures)
  const traps = useAdventureStore(s => s.traps)
  const templates = useAdventureStore(s => s.templates)
  // A challenge that follows the party is at its encounter's Part's level.
  const parts = useAdventureStore(s => s.parts)
  const adventure = useAdventureStore(s => s.adventure)
  const library = useLibraryStore(s => s.creatures)
  const [xp, setXp] = useState<Record<string, number>>({})
  useEffect(() => {
    let cancelled = false
    void window.api.combat.encounterXp().then(r => { if (!cancelled) setXp(r) })
    return () => { cancelled = true }
  }, [encounters, locations, creatures, traps, templates, library, parts, adventure])
  return xp
}
