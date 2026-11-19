// Encounters could hold treasure (`Treasure.encounterId`) until 2026-11-18; now treasure belongs to a place (a location
// or an event, then a location with `event: true`, a story event since 2026-11-19: legacy-location-events.ts) or a quest. When an adventure opens, an encounter's treasure moves to the encounter's
// location; an encounter with no location (or one that is gone) first gets an event of its own, at the top level and
// named after it, as its place. The treasure keeps the level frame it had: its encounter's level, else its own.

import { join } from 'path'
import type { Encounter, Location, Treasure } from '@common/types'
import { generateId } from '@common/utils/id'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

// The level frames they had then (encounters, quests and treasure lost them to the story's Parts on 2026-11-19, legacy-level-frames.ts).
type Legacy = Treasure & { encounterId?: string; level?: number }
type OldEncounter = Encounter & { level?: number }

/** Migrates the treasure in `treasureDir`. Returns how many treasures moved. */
export async function migrateEncounterTreasure(treasureDir: string, encounterDir: string, locationDir: string): Promise<number> {
  const legacy: { path: string; t: Legacy }[] = []
  for (const file of await listJsonFiles(treasureDir)) {
    const t = await readJson<Legacy>(join(treasureDir, file))
    if (t && 'encounterId' in t) legacy.push({ path: join(treasureDir, file), t })
  }
  if (!legacy.length) return 0
  const encounters = new Map<string, { path: string; e: OldEncounter }>()
  for (const file of await listJsonFiles(encounterDir)) {
    const e = await readJson<OldEncounter>(join(encounterDir, file))
    if (e) encounters.set(e.id, { path: join(encounterDir, file), e })
  }
  const locationIds = new Set<string>()
  for (const file of await listJsonFiles(locationDir)) {
    const l = await readJson<Location>(join(locationDir, file))
    if (l) locationIds.add(l.id)
  }
  const now = new Date().toISOString()
  // The place of an encounter's treasure: its location, or an event made for it (once).
  const placeOf = async (e: Encounter): Promise<string> => {
    if (e.locationId && locationIds.has(e.locationId)) return e.locationId
    const event: Location & { event: true } = { id: generateId(), name: e.name || 'Event', description: '', tags: [], event: true, createdAt: now, updatedAt: now }
    await atomicWriteJson(join(locationDir, `${event.id}.json`), event)
    locationIds.add(event.id)
    e.locationId = event.id
    e.updatedAt = now
    await atomicWriteJson(encounters.get(e.id)!.path, e)
    return event.id
  }
  for (const { path, t } of legacy) {
    const { encounterId, ...next } = t
    const found = encounterId ? encounters.get(encounterId)?.e : undefined
    // Its encounter gone, it stays unplaced (as it already counted).
    if (found) {
      next.locationId = await placeOf(found)
      next.level = found.level ?? t.level
    }
    await atomicWriteJson(path, next)
  }
  return legacy.length
}
