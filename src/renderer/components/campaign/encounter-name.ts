// What an encounter is called: a location's encounter is named after its location, live, so
// renaming the location renames it; its own `name` is never overwritten and is what it is called again when unlinked.

import type { Encounter, Location } from '@common/types'
import { useCampaignStore } from '../../stores/campaign-store'

export function encounterName(e: Encounter, locations: Location[]): string {
  return (e.locationId && locations.find(l => l.id === e.locationId)?.name) || e.name
}

/** `encounterName` with the open campaign's locations. */
export function useEncounterName(): (e: Encounter) => string {
  const locations = useCampaignStore(s => s.locations)
  return e => encounterName(e, locations)
}
