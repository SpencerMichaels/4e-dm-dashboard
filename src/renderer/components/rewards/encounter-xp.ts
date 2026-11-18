// Every encounter's XP, as main resolves each row the way combat would (`CMD.COMBAT_ENCOUNTER_XP`): the Rewards
// page's encounter rows and a location's encounter rows show it.

import { useEffect, useState } from 'react'
import { useCampaignStore } from '../../stores/campaign-store'
import { useLibraryStore } from '../../stores/library-store'

/** Every encounter's XP by id, refreshed when what it depends on changes. */
export function useEncounterXp(): Record<string, number> {
  const encounters = useCampaignStore(s => s.encounters)
  const locations = useCampaignStore(s => s.locations)
  const creatures = useCampaignStore(s => s.creatures)
  const traps = useCampaignStore(s => s.traps)
  const templates = useCampaignStore(s => s.templates)
  const library = useLibraryStore(s => s.creatures)
  const [xp, setXp] = useState<Record<string, number>>({})
  useEffect(() => {
    let cancelled = false
    void window.api.combat.encounterXp().then(r => { if (!cancelled) setXp(r) })
    return () => { cancelled = true }
  }, [encounters, locations, creatures, traps, templates, library])
  return xp
}
