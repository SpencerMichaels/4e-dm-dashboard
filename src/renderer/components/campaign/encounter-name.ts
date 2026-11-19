// What an encounter is called (@common/encounter-name): its own name if it has one, else its location's, live, so
// renaming the location renames an unnamed one. Every list, link, pane and header names encounters through this.

import type { Encounter } from '@common/types'
import { encounterName } from '@common/encounter-name'
import { useCampaignStore } from '../../stores/campaign-store'

export { encounterName, ownName } from '@common/encounter-name'

/** `encounterName` with the open campaign's locations. */
export function useEncounterName(): (e: Encounter) => string {
  const locations = useCampaignStore(s => s.locations)
  return e => encounterName(e, locations)
}
