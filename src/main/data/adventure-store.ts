import type { Adventure, EntityType, Location } from '@common/types'
import type { CompendiumAnnotation, CompendiumEntry, CreatureRecord } from '@common/types'
import {
  getAdventuresRoot,
  getAdventureDir,
  getAdventureMetaPath,
  getEntityDir,
  getEntityPath,
  getAnnotationsPath,
  getAssetsDir,
  getLibraryAssetsDir,
} from './paths'
import { atomicWriteJson, readJson, deleteFile, listJsonFiles, ensureDir, copyFile, deleteDir } from './file-io'
import { generateId } from '@common/utils/id'
import { join, extname } from 'path'
import { readdir } from 'fs/promises'
import { withWriteLock } from './write-lock'
import { migrateLegacyItems } from './legacy-items'
import { migrateLegacyCreatures } from './legacy-creatures'
import { migratePartyLevel } from './legacy-party-level'
import { migrateLegacyPcDiseases } from './legacy-pc-diseases'
import { migrateLegacyEncounterChallenges } from './legacy-encounter-challenge'
import { migrateLocationEncounters } from './legacy-location-encounters'
import { migrateEncounterVariants } from './legacy-encounter-variants'
import { migrateCampaignRefs } from './legacy-campaign-refs'
import { migrateEncounterTreasure } from './legacy-encounter-treasure'
import { migrateLevelFrames } from './legacy-level-frames'
import { migrateLocationEvents, repointEventLinks } from './legacy-location-events'
import { migrateStoryV2, STORY_V2 } from './legacy-story-v2'
import { migrateStoryV3, STORY_VERSION } from './legacy-story-v3'
import { migrateRoomOutlines } from './legacy-room-outlines'
import { migratePassages } from './legacy-passages'
import { migrateRootLocation, newRoot, type LegacyAdventureMap } from './legacy-root-location'
import { DEFAULT_PARTY_SIZE, firstStory } from '@common/story'
import { RECORD_STORAGE, checkRecord, isLibrary, isRecordType } from '@common/adventure-records'
import { monsterIndexRow } from '@common/compendium-index'
import { listedCreatures } from '@common/npcs'

let activeAdventureId: string | null = null

export function getActiveAdventureId(): string | null {
  return activeAdventureId
}

export async function listAdventures(): Promise<Adventure[]> {
  const root = getAdventuresRoot()
  await ensureDir(root)
  const dirs = await readdir(root, { withFileTypes: true })
  const adventures: Adventure[] = []

  for (const entry of dirs) {
    if (entry.isDirectory()) {
      const meta = await readJson<Adventure>(getAdventureMetaPath(entry.name))
      if (meta) adventures.push(meta)
    }
  }

  return adventures.sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
}

export async function createAdventure(name: string): Promise<Adventure> {
  const id = generateId()
  const now = new Date().toISOString()
  // systemId is kept in adventure.json for compatibility; the app is 4e-only.
  // One Arc and one Part, no marks, starting at level 1 (a new adventure has no PCs yet).
  const story = firstStory({ arc: generateId(), part: generateId() }, now)
  // Its top level, a place of its own named after it to start with (the DM renames it after the setting).
  const root = newRoot(generateId(), name, now)
  const adventure: Adventure = { id, name, systemId: 'dnd-4e', createdAt: now, lastOpenedAt: now, startLevel: 1, partySize: DEFAULT_PARTY_SIZE, storyVersion: STORY_VERSION, rootLocationId: root.id }

  const dir = getAdventureDir(id)
  await ensureDir(dir)
  await ensureDir(join(dir, 'creatures'))
  await ensureDir(join(dir, 'encounters'))
  await ensureDir(join(dir, 'locations'))
  await ensureDir(join(dir, 'items'))
  await ensureDir(join(dir, 'player-characters'))
  for (const { dir: sub } of Object.values(RECORD_STORAGE)) await ensureDir(join(dir, sub))
  await ensureDir(join(dir, 'assets', 'images'))

  await atomicWriteJson(join(getEntityDir(id, 'arc'), `${story.arc.id}.json`), story.arc)
  await atomicWriteJson(join(getEntityDir(id, 'part'), `${story.part.id}.json`), story.part)
  await atomicWriteJson(getEntityPath(id, 'location', root.id), root)
  await atomicWriteJson(getAdventureMetaPath(id), adventure)

  activeAdventureId = id
  return adventure
}

export async function openAdventure(adventureId: string): Promise<Adventure | null> {
  const meta = await readJson<LegacyAdventureMap & { partyLevel?: number }>(getAdventureMetaPath(adventureId))
  if (!meta) return null
  // Items and creatures became kit records (2026-11-13); convert any legacy files once.
  // The adventure-wide party level became each PC's own level (2026-11-14).
  // PC diseases became one kind of lasting condition (2026-11-14).
  // An encounter's inline skill challenge became a challenge record and a row (2026-11-17).
  // A location's list of encounters became at most one encounter, derived from Encounter.locationId (2026-11-17).
  // Encounters lost their level variants, and their treasure moved to their places (2026-11-18).
  // Campaigns became adventures, and encounters' "campaign:<id>" template and theme refs "adventure:<id>" (2026-11-19).
  // Level frames became the story's Parts (2026-11-19), then Parts gave their levels to level marks (2026-11-20).
  await withWriteLock(getAdventureMetaPath(adventureId), async () => {
    // What a change made while it waited for the lock wrote.
    Object.assign(meta, await readJson<typeof meta>(getAdventureMetaPath(adventureId)))
    await migrateLegacyItems(getEntityDir(adventureId, 'item'))
    await migrateLegacyCreatures(getEntityDir(adventureId, 'creature'))
    if (meta.partyLevel != null) await migratePartyLevel(getEntityDir(adventureId, 'player-character'), meta.partyLevel)
    await migrateLegacyPcDiseases(getEntityDir(adventureId, 'player-character'))
    await migrateLegacyEncounterChallenges(getEntityDir(adventureId, 'encounter'), getEntityDir(adventureId, 'challenge'))
    await migrateLocationEncounters(getEntityDir(adventureId, 'location'), getEntityDir(adventureId, 'encounter'))
    await migrateEncounterVariants(getEntityDir(adventureId, 'encounter'))
    await migrateCampaignRefs(getEntityDir(adventureId, 'encounter'))
    await migrateEncounterTreasure(getEntityDir(adventureId, 'treasure'), getEntityDir(adventureId, 'encounter'), getEntityDir(adventureId, 'location'))
    // Levels moved into the story's Parts: encounters, quests and treasure belong to Parts (2026-11-19).
    if (meta.startLevel == null) {
      const { startLevel, partySize } = await migrateLevelFrames(getAdventureDir(adventureId))
      Object.assign(meta, { startLevel, partySize })
    }
    // Events moved from the location tree into the story (2026-11-19).
    const { ids } = await migrateLocationEvents(getAdventureDir(adventureId))
    if (ids.length) Object.assign(meta, repointEventLinks(meta, ids))
    // Parts lost their levels to level marks (2026-11-20, docs/story-and-npcs-plan.md "Revision 2").
    if ((meta.storyVersion ?? 0) < STORY_V2) {
      await migrateStoryV2(getAdventureDir(adventureId), meta.startLevel)
      meta.storyVersion = STORY_V2
    }
    // The storyline graph's canvas became unbounded: event positions in canvas units, not 0-1 of a sheet (2026-11-20).
    if ((meta.storyVersion ?? 0) < STORY_VERSION) {
      await migrateStoryV3(getAdventureDir(adventureId))
      meta.storyVersion = STORY_VERSION
    }
    // Rooms on battle maps became sets of grid squares; their outlines are dropped (2026-11-20).
    await migrateRoomOutlines(getEntityDir(adventureId, 'location'))
    // The top level became a place of its own, the root, holding every place without a parent (2026-11-29). Runs on
    // every open (it changes nothing once done), before the passages: theirs at the top level go onto the root's map.
    const root = await migrateRootLocation(getAdventureDir(adventureId), meta)
    if (root.made || root.reparented) console.log(`Root location: ${root.made ? 'made, ' : ''}${root.reparented} places put in it`)
    // The passages Find rooms made became blocks on their maps, but those the DM renamed or used (2026-11-20); version 2
    // also deletes the untouched ones whose outlines were dropped, which version 1 left as places.
    if ((meta.mapVersion ?? 0) < 2) {
      const passages = await migratePassages(getAdventureDir(adventureId), getEntityDir(adventureId, 'location'), meta)
      if (passages.blocks || passages.dropped || passages.kept) console.log(`Passages: ${passages.blocks} made map blocks, ${passages.dropped} without squares deleted, ${passages.kept} untouched but in use, kept as places`)
      meta.mapVersion = 2
    }
    delete meta.partyLevel
    // Under the lock, so a change to adventure.json waiting on it (updateAdventure) reads what this writes.
    meta.lastOpenedAt = new Date().toISOString()
    await atomicWriteJson(getAdventureMetaPath(adventureId), meta)
  })

  activeAdventureId = adventureId
  return meta
}

export async function getActiveAdventure(): Promise<Adventure | null> {
  if (!activeAdventureId) return null
  return readJson<Adventure>(getAdventureMetaPath(activeAdventureId))
}

/** Changes adventure.json: a patch, or one made from what is stored now (serialized with every other change to it). */
export async function updateAdventure(patch: Partial<Adventure> | ((meta: Adventure) => Partial<Adventure>)): Promise<Adventure | null> {
  if (!activeAdventureId) throw new Error('No active adventure')
  const path = getAdventureMetaPath(activeAdventureId)
  return withWriteLock(path, async () => {
    const meta = await readJson<Adventure>(path)
    if (!meta) return null
    const updated = { ...meta, ...(typeof patch === 'function' ? patch(meta) : patch), id: meta.id }
    await atomicWriteJson(path, updated)
    return updated
  })
}

export async function deleteAdventure(adventureId: string): Promise<void> {
  const dir = getAdventureDir(adventureId)
  await withWriteLock(getAdventureMetaPath(adventureId), () => deleteDir(dir))
  if (activeAdventureId === adventureId) activeAdventureId = null
}

export async function saveEntity<T extends { id: string }>(entityType: EntityType, input: T): Promise<void> {
  if (!activeAdventureId) throw new Error('No active adventure')
  // Record envelopes are checked; their kit content is validated in the editor, not refused here.
  const entity = isRecordType(entityType) ? checkRecord(entityType, input) : input
  const adventureId = activeAdventureId
  const path = getEntityPath(adventureId, entityType, entity.id)
  await withWriteLock(getAdventureMetaPath(adventureId), async () => {
    if (!await readJson(getAdventureMetaPath(adventureId))) throw new Error('Adventure no longer exists')
    await withWriteLock(path, () => atomicWriteJson(path, entity))
  })
}

/**
 * A place as it is saved: the root keeps no parent, pin, key or area (it is on no map); any other place without a parent
 * (a new one) goes into the root. A parent not saved yet is left alone (places saved together, in any order); one that
 * is gone for good is the root's on the next open (legacy-root-location.ts).
 */
export async function placeInTree<T extends Location>(place: T): Promise<T> {
  const rootId = (await getActiveAdventure())?.rootLocationId
  if (!rootId) return place
  if (place.id === rootId) {
    const { parentId: _p, mapPos: _m, mapSeeds: _s, key: _k, area: _a, ...rest } = place
    return rest as T
  }
  return place.parentId && place.parentId !== place.id ? place : { ...place, parentId: rootId }
}

export async function deleteEntity(entityType: EntityType, entityId: string): Promise<void> {
  if (!activeAdventureId) throw new Error('No active adventure')
  const path = getEntityPath(activeAdventureId, entityType, entityId)
  await withWriteLock(path, () => deleteFile(path))
}

export async function getEntity<T>(entityType: EntityType, entityId: string): Promise<T | null> {
  if (!activeAdventureId) return null
  return readJson<T>(getEntityPath(activeAdventureId, entityType, entityId))
}

export async function listEntities<T>(entityType: EntityType): Promise<T[]> {
  if (!activeAdventureId) return []
  const dir = getEntityDir(activeAdventureId, entityType)
  const files = await listJsonFiles(dir)
  const entities: T[] = []
  for (const file of files) {
    const entity = await readJson<T>(join(dir, file))
    if (entity) entities.push(entity)
  }
  return entities
}

// Images: an adventure's in its assets folder, a Library entry's in the Library's.
const assetsDir = (home: string) => isLibrary(home) ? getLibraryAssetsDir() : getAssetsDir(home)

export async function importImage(home: string, sourcePath: string): Promise<string> {
  await ensureDir(assetsDir(home))
  const imageId = generateId()
  const srcExt = extname(sourcePath).toLowerCase()
  // For PNGs (and other alpha-bearing formats), trim transparent borders so the
  // creature occupies the full image box. Re-save as PNG.
  const trimmable = srcExt === '.png' || srcExt === '.webp'
  if (trimmable) {
    const trimmed = await trimTransparentBorders(sourcePath)
    if (trimmed) {
      const destPath = join(assetsDir(home), `${imageId}.png`)
      const { writeFile } = await import('fs/promises')
      await writeFile(destPath, trimmed)
      return imageId + '.png'
    }
  }
  // Fallback (or non-alpha format): just copy as-is
  const destPath = join(assetsDir(home), `${imageId}${srcExt}`)
  await copyFile(sourcePath, destPath)
  return imageId + srcExt
}

// Use Electron's built-in nativeImage to find the bounding box of non-transparent
// pixels and return a cropped PNG buffer. Returns null if the image has no alpha
// channel, can't be loaded, or is already tight (no cropping needed).
async function trimTransparentBorders(sourcePath: string): Promise<Buffer | null> {
  const { nativeImage } = await import('electron')
  const img = nativeImage.createFromPath(sourcePath)
  if (img.isEmpty()) return null
  const { width, height } = img.getSize()
  if (width <= 0 || height <= 0) return null
  // getBitmap() returns BGRA pixels in row-major order. width*4 bytes per row.
  const bitmap = img.toBitmap()
  if (bitmap.length < width * height * 4) return null
  const ALPHA_THRESHOLD = 0  // any non-zero alpha counts as content (preserves AA fringe)
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = bitmap[(y * width + x) * 4 + 3]
      if (alpha > ALPHA_THRESHOLD) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null  // fully transparent
  // Add a small margin so we don't clip antialiased edges
  const margin = 2
  const x = Math.max(0, minX - margin)
  const y = Math.max(0, minY - margin)
  const w = Math.min(width - x, maxX - minX + 1 + margin * 2)
  const h = Math.min(height - y, maxY - minY + 1 + margin * 2)
  // No-op if the bounding box is already (close to) the full image
  if (w >= width - 2 && h >= height - 2) return null
  const cropped = img.crop({ x, y, width: w, height: h })
  return cropped.toPNG()
}

export async function getImagePath(home: string, imageId: string): Promise<string> {
  return join(assetsDir(home), imageId)
}

// Annotations
export async function loadAnnotations(adventureId: string): Promise<Record<string, CompendiumAnnotation>> {
  return (await readJson<Record<string, CompendiumAnnotation>>(getAnnotationsPath(adventureId))) ?? {}
}

export async function saveAnnotation(adventureId: string, compendiumId: string, annotation: CompendiumAnnotation): Promise<Record<string, CompendiumAnnotation>> {
  const all = await loadAnnotations(adventureId)
  if (Object.keys(annotation).length === 0) {
    delete all[compendiumId]
  } else {
    all[compendiumId] = annotation
  }
  await atomicWriteJson(getAnnotationsPath(adventureId), all)
  return all
}

// Custom creature index — builds CompendiumEntry[] from adventure creatures
export async function buildCreatureIndex(adventureId: string): Promise<CompendiumEntry[]> {
  return creatureIndexEntries(await listEntities<CreatureRecord>('creature'), 'Custom')
}

/** Index rows for custom creature records: the open adventure's ("Custom") or the Library's ("Library"). */
export function creatureIndexEntries(creatures: CreatureRecord[], source: 'Custom' | 'Library'): CompendiumEntry[] {
  // An NPC's own creature belongs to it: listed nowhere.
  return listedCreatures(creatures).filter(r => r.content).map(r => monsterIndexRow(r.content, r.id, source))
}
