// Until 2026-11-29 an adventure's top level was not a place: the adventure itself held its map (`mapImageId`,
// `mapRotation`, `mapGrid`, `mapBlocks` in adventure.json) and the top-level places had no `parentId`. Now the top level
// is a Location like any other, the adventure's root (`Adventure.rootLocationId`: the setting, with its own name,
// description, banner and map), and every other place has a parent.
//
// When an adventure opens this makes the root if it has none (named after the adventure, its description empty, the
// adventure's map fields moved onto it), gives every place without a parent (or whose parent is gone) the root as its
// parent, and takes the map fields off `meta` (the caller writes adventure.json, as for the other migrations). Every
// file it changes is copied first, to `_legacy-root-<file>` (adventure.json's beside it), unless a copy is there already.
// It runs on every open and changes nothing once done; a rerun after a crash (the root written, adventure.json not yet)
// finds the root under the same id (`ROOT_ID`) and moves the map fields again, so it gives the same result.

import { existsSync } from 'fs'
import { join } from 'path'
import type { Adventure, Location, MapBlock } from '@common/types'
import type { MapGrid } from '@common/map-grid'
import { ENTITY_DIRS } from '@common/adventure-records'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

/** The id a migrated adventure's root takes (a new adventure's is generated). */
export const ROOT_ID = 'root'

const BACKUP = '_legacy-root-'

/** adventure.json as it was before the root: the top level's map on the adventure. */
export type LegacyAdventureMap = Adventure & { mapImageId?: string; mapRotation?: number; mapGrid?: MapGrid; mapBlocks?: MapBlock[] }

const MAP_FIELDS = ['mapImageId', 'mapRotation', 'mapGrid', 'mapBlocks'] as const

export interface RootMigration {
  /** The root was made now. */
  made: boolean
  /** Places given the root as their parent. */
  reparented: number
}

/** A new root place for an adventure named `name`. */
export function newRoot(id: string, name: string, at: string): Location {
  return { id, name, description: '', tags: [], createdAt: at, updatedAt: at }
}

/**
 * Makes sure the adventure in `adventureDir` (its adventure.json read as `meta`, changed in place) has its root and
 * that every other place has a parent.
 */
export async function migrateRootLocation(adventureDir: string, meta: LegacyAdventureMap, at = new Date().toISOString()): Promise<RootMigration> {
  const dir = join(adventureDir, ENTITY_DIRS.location)
  const out: RootMigration = { made: false, reparented: 0 }
  const locations = new Map<string, Location>()
  for (const file of await listJsonFiles(dir)) {
    const l = await readJson<Location>(join(dir, file))
    if (l?.id) locations.set(l.id, l)
  }
  const backup = async (l: Location) => {
    const path = join(dir, `${BACKUP}${l.id}.json`)
    if (!existsSync(path)) await atomicWriteJson(path, l)
  }
  const hadMap = MAP_FIELDS.some(f => meta[f] !== undefined)
  const metaBackup = join(adventureDir, `${BACKUP}adventure.json`)
  if ((hadMap || !meta.rootLocationId) && !existsSync(metaBackup)) await atomicWriteJson(metaBackup, meta)

  // The root: the one adventure.json names, else this migration's (a rerun), else a new one.
  let id = meta.rootLocationId && locations.has(meta.rootLocationId) ? meta.rootLocationId : undefined
  if (!id && locations.has(ROOT_ID) && !locations.get(ROOT_ID)!.parentId) id = ROOT_ID
  if (!id) {
    id = locations.has(ROOT_ID) ? `${ROOT_ID}-${Date.now().toString(36)}` : ROOT_ID
    locations.set(id, newRoot(id, meta.name, at))
    out.made = true
  }
  let root = locations.get(id)!
  if (hadMap || root.parentId) {
    if (!out.made) await backup(root)
    const moved: Partial<Location> = {}
    for (const f of MAP_FIELDS) if (meta[f] !== undefined) Object.assign(moved, { [f]: meta[f] })
    const { parentId: _, ...rest } = root
    root = { ...rest, ...moved, updatedAt: at }
  }
  if (out.made || hadMap || locations.get(id)!.parentId) {
    await atomicWriteJson(join(dir, `${id}.json`), root)
    locations.set(id, root)
  }

  // Every other place without a parent (or with one that is gone, or itself) goes into the root.
  for (const l of locations.values()) {
    if (l.id === id) continue
    const p = l.parentId
    if (p && p !== l.id && locations.has(p)) continue
    await backup(l)
    await atomicWriteJson(join(dir, `${l.id}.json`), { ...l, parentId: id, updatedAt: at })
    out.reparented++
  }

  for (const f of MAP_FIELDS) delete meta[f]
  meta.rootLocationId = id
  return out
}
