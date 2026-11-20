// Rooms on a battle map were outlines (`Location.area.points`, image fractions) until 2026-11-20; they are sets of the
// map's grid squares now (`area.squares`, @common/map-grid). The outlines were often wrong and can't become squares
// without the grid, so when an adventure opens they are dropped (the DM runs Find rooms again); everything else on the
// place stays: its Hidden flag, its name, a passage Find rooms made ("Passage", unkeyed) and its pin.

import { join } from 'path'
import type { Location } from '@common/types'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

/** Drops the outline areas of the locations in `locationDir`. Returns how many locations changed. */
export async function migrateRoomOutlines(locationDir: string): Promise<number> {
  let changed = 0
  for (const file of await listJsonFiles(locationDir)) {
    const path = join(locationDir, file)
    const location = await readJson<Location & { area?: { points?: unknown } }>(path)
    if (!location?.area || !('points' in location.area)) continue
    delete location.area
    await atomicWriteJson(path, location)
    changed++
  }
  return changed
}
