// Find rooms made a place named "Passage" for each stretch of floor no pin reached until 2026-11-20; the DM decided
// they are not places ("they are just blocks on the map"): floor no place has is a block on its map now
// (`Location.mapBlocks`; @common/map-blocks). When an adventure opens, each passage the DM never
// touched becomes a block on the map holding it (its squares, Hidden, and `manual` when its area was painted) and its
// record goes. One the DM renamed or used stays a place: a name other than "Passage", a key, a description, an image,
// anything inside it, a Part or level mark, traps, or its id anywhere else in the adventure (an encounter, treasure, a
// connection, a PC or NPC there, a note's link, an event's place). A passage of the first Find rooms, whose outline
// `legacy-room-outlines.ts` dropped, has no area left at all: an untouched one is deleted, being nothing but a pin on
// floor Find rooms again makes a block of (one cleared by the DM, `manual` with no squares, is left alone).

import { basename, join, relative } from 'path'
import { readFile, readdir } from 'fs/promises'
import type { Adventure, Location, MapBlock } from '@common/types'
import { hasSquares } from '@common/map-grid'
import { newBlockId } from '@common/map-blocks'
import { atomicWriteJson, deleteFile, listJsonFiles, readJson } from './file-io'

/** A passage as Find rooms made it, its own fields untouched (references to it are checked apart). */
export function untouchedPassage(l: Location): boolean {
  return /^Passage( \d+)?$/.test(l.name ?? '') && !l.key && !l.description?.trim() && !l.tags?.length && (hasSquares(l) || !l.area)
    && !l.imageId && !l.sceneImageId && !l.mapImageId && !l.mapSketch && !l.mapBlocks?.length && !l.keyPrefix
    && !l.partId && l.levelMark == null && !l.traps?.length && !l.mapSeeds?.length
}

/** Every JSON file under `dir` (recursive), but the image store. */
async function jsonFilesUnder(dir: string): Promise<string[]> {
  const out: string[] = []
  let entries
  try { entries = await readdir(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const path = join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== 'assets') out.push(...await jsonFilesUnder(path)) }
    else if (e.name.endsWith('.json')) out.push(path)
  }
  return out
}

export interface PassageMigration {
  /** Passages made blocks (their records deleted). */
  blocks: number
  /** Passages with no area left (their outlines dropped), deleted. */
  dropped: number
  /** Untouched passages kept as places because something uses them (one renamed is no passage). */
  kept: number
}

/**
 * Turns the untouched passages of the adventure in `adventureDir` (its locations in `locationDir`) into blocks on their
 * maps, in the files of the places holding them. It runs after legacy-root-location.ts, so every place but the root has a
 * parent, a top-level passage's being the root. `meta` is the adventure, read already: its text is searched for links too.
 */
export async function migratePassages(adventureDir: string, locationDir: string, meta: Adventure): Promise<PassageMigration> {
  const out: PassageMigration = { blocks: 0, dropped: 0, kept: 0 }
  const locations = new Map<string, Location>()
  for (const file of await listJsonFiles(locationDir)) {
    const l = await readJson<Location>(join(locationDir, file))
    if (l?.id) locations.set(l.id, l)
  }
  const candidates = [...locations.values()].filter(untouchedPassage)
  if (!candidates.length) return out
  // Its id anywhere else in the adventure (a child's parentId, an encounter's place, a link in a note, …) means it is used.
  const own = new Set(candidates.map(c => join(locationDir, `${c.id}.json`)))
  const texts = [JSON.stringify(meta)]
  for (const path of await jsonFilesUnder(adventureDir)) {
    // The app's own files (`_legacy-` copies, the root migration's of these very passages among them) are no use of it.
    if (own.has(path) || relative(adventureDir, path) === 'adventure.json' || basename(path).startsWith('_')) continue
    try { texts.push(await readFile(path, 'utf8')) } catch { /* gone */ }
  }
  const text = texts.join('\n')
  const byMap = new Map<string, MapBlock[]>()
  const gone: string[] = []
  for (const p of candidates) {
    if (text.includes(`"${p.id}"`) || text.includes(`location:${p.id}`)) { out.kept++; continue }
    if (!p.area) { gone.push(p.id); out.dropped++; continue }
    const mapOf = p.parentId && locations.has(p.parentId) ? p.parentId : undefined
    if (!mapOf) { out.kept++; continue }
    const list = byMap.get(mapOf) ?? []
    const taken = [...list, ...locations.get(mapOf)!.mapBlocks ?? []].map(b => b.id)
    list.push({ id: newBlockId(taken), squares: p.area!.squares, ...(p.revealed && { revealed: true }), ...(p.area!.manual && { manual: true }) })
    byMap.set(mapOf, list)
    gone.push(p.id)
    out.blocks++
  }
  for (const [mapOf, blocks] of byMap) {
    const parent = locations.get(mapOf)!
    await atomicWriteJson(join(locationDir, `${mapOf}.json`), { ...parent, mapBlocks: [...(parent.mapBlocks ?? []), ...blocks] })
  }
  for (const id of gone) await deleteFile(join(locationDir, `${id}.json`))
  return out
}
