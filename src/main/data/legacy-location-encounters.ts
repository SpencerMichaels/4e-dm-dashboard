// A location listed its encounters (`Location.encounterIds`) until 2026-11-17; by the books' convention it has at
// most one encounter (a fight, a skill challenge, or both, with its level variants), which is now derived from
// `Encounter.locationId`. When a campaign opens, a location that still has the list keeps its first encounter and
// that encounter's level variants (named after the location: the name follows it); the others stay in the
// campaign, unlinked. The list is dropped.

import { join } from 'path'
import type { Encounter, Location } from '@common/types'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

/** Migrates the locations in `locationDir` against the encounters in `encounterDir`. Returns how many locations changed. */
export async function migrateLocationEncounters(locationDir: string, encounterDir: string): Promise<number> {
  const encounters: { path: string; e: Encounter }[] = []
  for (const file of await listJsonFiles(encounterDir)) {
    const e = await readJson<Encounter>(join(encounterDir, file))
    if (e) encounters.push({ path: join(encounterDir, file), e })
  }
  let changed = 0
  for (const file of await listJsonFiles(locationDir)) {
    const path = join(locationDir, file)
    const location = await readJson<Location & { encounterIds?: string[] }>(path)
    if (!location || !('encounterIds' in location)) continue
    const first = encounters.find(x => x.e.id === location.encounterIds?.[0])?.e
    const kept = (x: Encounter) => !!first && (x.id === first.id || (!!first.variantGroup && x.variantGroup === first.variantGroup))
    for (const { path: ePath, e } of encounters) {
      const listed = (location.encounterIds ?? []).includes(e.id) || e.locationId === location.id
      if (!listed) continue
      const next: Encounter = kept(e) ? { ...e, locationId: location.id, name: location.name } : { ...e, locationId: undefined }
      if (next.locationId === e.locationId && next.name === e.name) continue
      if (next.locationId === undefined) delete next.locationId
      await atomicWriteJson(ePath, next)
      Object.assign(e, next)
      if (next.locationId === undefined) delete e.locationId
    }
    delete location.encounterIds
    await atomicWriteJson(path, location)
    changed++
  }
  return changed
}
