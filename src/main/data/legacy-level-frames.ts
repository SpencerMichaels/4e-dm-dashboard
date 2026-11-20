// Until 2026-11-19 encounters, quests and treasure each kept a level frame of their own (`Encounter.level` and
// `partySize`, `Quest.level`, `Treasure.level`), and each level's treasure plan was a file of its own (`levels/<n>.json`).
// Now the story's Parts carry the levels (@common/story, docs/story-and-npcs-plan.md step 5). When an adventure without
// a `startLevel` opens:
//
// - `startLevel` is the lowest level any encounter, quest, treasure (not a quest's reward, which took its quest's) or
//   level plan has; with none, the active party's level, else 1. An encounter with no level and no place counted at the
//   party's level, so that level counts too.
// - `partySize` is the number of active PCs; with none, the size most encounters were planned for; else 5 (DMG p. 56).
// - One Part per level from `startLevel` to the highest level used, all in one Arc, "Arc 1", each named "Level N" for
//   the DM to rename. Each `levels/<n>.json` becomes its Part's `treasure` (the file kept as `levels/_legacy-<n>.json`).
// - A place (or event) takes the Part of its encounter's level; a place whose encounter has no level (or with no
//   encounter) takes the Part of its treasure's level, so treasure keeps its level; else none (the places inside a place
//   with one inherit it). Quests and treasure in no place or quest name the Part at their level; an encounter in no
//   place keeps its level as its `partId` (none: the party's level, else the first Part). Then `level` and `partySize`
//   leave encounters, `level` leaves quests and treasure.
//
// Every file losing a field is first copied to `_legacy-<file>` beside it (files starting with "_" are never listed),
// and those copies are what a second run reads, so a crash midway reruns to the same result (the Arc and Parts have
// fixed ids). What the Parts can't say (a place's treasure at a level other than its encounter's; encounters planned
// for another party size) is listed in `_legacy-level-frames.txt` in the adventure's folder and logged.

import { existsSync } from 'fs'
import { readdir, rename, writeFile } from 'fs/promises'
import { join } from 'path'
import type { Arc, Encounter, Location, Part, PlayerCharacter, Quest, Treasure, TreasurePlan } from '@common/types'
import { ENTITY_DIRS } from '@common/adventure-records'
import { isActivePc, partyLevel } from '@common/rules/party'
import { DEFAULT_PARTY_SIZE } from '@common/story'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

type OldEncounter = Encounter & { level?: number; partySize?: number }
type OldQuest = Omit<Quest, 'partId'> & { partId?: string; level?: number }
type OldTreasure = Treasure & { level?: number }
interface OldPlan { id: string; level: number; treasure?: TreasurePlan }
/** A Part as this migration wrote it (2026-11-19): with its level's treasure plan, which legacy-story-v2.ts moves back out. */
type PartV1 = Part & { arcId: string; treasure?: TreasurePlan }

/** The ids the migration gives the Arc and the Part at a level, fixed so a rerun writes the same files. */
export const MIGRATED_ARC_ID = 'arc-1'
export const migratedPartId = (level: number) => `part-level-${level}`

const clamp = (n: number) => Math.min(30, Math.max(1, Math.round(n)))
const isLevel = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

interface Entry<T> { file: string; path: string; value: T }

/** The records in `dir`, each as it was before this migration (its `_legacy-` copy when a crashed run left one). */
async function readAll<T>(dir: string): Promise<Entry<T>[]> {
  const out: Entry<T>[] = []
  for (const file of await listJsonFiles(dir)) {
    const backup = join(dir, `_legacy-${file}`)
    const value = (existsSync(backup) ? await readJson<T>(backup) : null) ?? await readJson<T>(join(dir, file))
    if (value) out.push({ file, path: join(dir, file), value })
  }
  return out
}

/** Writes a record that lost a field, after keeping the original as `_legacy-<file>`. */
async function replace<T>(dir: string, e: Entry<unknown>, next: T): Promise<void> {
  const backup = join(dir, `_legacy-${e.file}`)
  if (!existsSync(backup)) await atomicWriteJson(backup, e.value)
  await atomicWriteJson(e.path, next)
}

export interface LevelFramesResult {
  startLevel: number
  partySize: number
  /** What the Parts can't express, one line each (also in `_legacy-level-frames.txt`). */
  notes: string[]
}

/**
 * Migrates the adventure in `adventureDir` to Parts. The caller writes `startLevel` and `partySize` into adventure.json
 * afterwards (their absence is what makes it run).
 */
export async function migrateLevelFrames(adventureDir: string, at = new Date().toISOString()): Promise<LevelFramesResult> {
  const dir = (type: keyof typeof ENTITY_DIRS) => join(adventureDir, ENTITY_DIRS[type])
  const levelsDir = join(adventureDir, 'levels')
  const [encounters, quests, treasures, locations, pcs] = await Promise.all([
    readAll<OldEncounter>(dir('encounter')), readAll<OldQuest>(dir('quest')), readAll<OldTreasure>(dir('treasure')),
    readAll<Location>(dir('location')), readAll<PlayerCharacter>(dir('player-character')),
  ])
  // Plans: `<n>.json`, or a rerun's `_legacy-<n>.json`.
  const plans: OldPlan[] = []
  for (const file of await listJsonFiles(levelsDir)) { const p = await readJson<OldPlan>(join(levelsDir, file)); if (p) plans.push(p) }
  try {
    for (const file of (await readdir(levelsDir)).filter(f => f.startsWith('_legacy-') && f.endsWith('.json'))) {
      const p = await readJson<OldPlan>(join(levelsDir, file))
      if (p && !plans.some(x => x.level === p.level)) plans.push(p)
    }
  } catch { /* no levels folder */ }

  const pcList = pcs.map(p => p.value)
  const nowLevel = partyLevel(pcList)
  const active = pcList.filter(isActivePc).length
  const locationIds = new Set(locations.map(l => l.value.id))
  const questIds = new Set(quests.map(q => q.value.id))
  const placed = (e: { locationId?: string }) => !!e.locationId && locationIds.has(e.locationId)
  const isReward = (t: OldTreasure) => !!t.questId && questIds.has(t.questId)

  // The levels in use.
  const used: number[] = [
    ...encounters.flatMap(e => isLevel(e.value.level) ? [e.value.level] : !placed(e.value) && nowLevel != null ? [nowLevel] : []),
    ...quests.flatMap(q => isLevel(q.value.level) ? [q.value.level] : []),
    ...treasures.flatMap(t => !isReward(t.value) && isLevel(t.value.level) ? [t.value.level] : []),
    ...plans.flatMap(p => isLevel(p.level) ? [p.level] : []),
  ].map(clamp)
  const startLevel = used.length ? Math.min(...used) : clamp(nowLevel ?? 1)
  const lastLevel = used.length ? Math.max(...used) : startLevel

  // The designed party size.
  const sizes = encounters.flatMap(e => isLevel(e.value.partySize) && e.value.partySize > 0 ? [Math.round(e.value.partySize)] : [])
  const commonest = sizes.length ? [...new Set(sizes)].sort((a, b) => sizes.filter(s => s === b).length - sizes.filter(s => s === a).length || b - a)[0] : undefined
  const partySize = active || commonest || DEFAULT_PARTY_SIZE

  const notes: string[] = []
  const partAt = (level: number) => migratedPartId(clamp(level))

  // The Arc and the Parts.
  const arc: Arc = { id: MIGRATED_ARC_ID, name: 'Arc 1', order: 0, createdAt: at, updatedAt: at }
  await atomicWriteJson(join(dir('arc'), `${arc.id}.json`), arc)
  for (let level = startLevel; level <= lastLevel; level++) {
    const plan = plans.find(p => isLevel(p.level) && clamp(p.level) === level)
    const part: PartV1 = { id: migratedPartId(level), arcId: arc.id, name: `Level ${level}`, order: level - startLevel, createdAt: at, updatedAt: at, ...(plan?.treasure && { treasure: plan.treasure }) }
    await atomicWriteJson(join(dir('part'), `${part.id}.json`), part)
  }

  // Places: their encounter's level, else their treasure's.
  for (const l of locations) {
    const here = encounters.filter(e => e.value.locationId === l.value.id)
    const fight = here.find(e => isLevel(e.value.level))
    const loot = treasures.filter(t => t.value.locationId === l.value.id && !isReward(t.value) && isLevel(t.value.level))
    const level = fight ? clamp(fight.value.level!) : loot.length ? Math.min(...loot.map(t => clamp(t.value.level!))) : undefined
    if (level === undefined) continue
    for (const e of here) if (isLevel(e.value.level) && clamp(e.value.level) !== level)
      notes.push(`Encounter "${e.value.name || e.value.id}" in ${l.value.name} was planned for level ${e.value.level}; ${l.value.name} is now in the Part at level ${level}.`)
    for (const t of loot) if (clamp(t.value.level!) !== level)
      notes.push(`Treasure "${t.value.money?.text || t.value.item?.compendiumId || t.value.item?.itemId || t.value.item?.libraryId || t.value.id}" in ${l.value.name} was at level ${t.value.level}; ${l.value.name} is now in the Part at level ${level}.`)
    if (l.value.partId !== partAt(level)) await atomicWriteJson(l.path, { ...l.value, partId: partAt(level) })
  }

  // Encounters: a placed one takes its place's Part; one in no place names its own.
  for (const e of encounters) {
    const { level, partySize: size, ...rest } = e.value
    if (isLevel(size) && Math.round(size) !== partySize)
      notes.push(`Encounter "${e.value.name || e.value.id}" was planned for ${size} PCs; the adventure is now designed for ${partySize}.`)
    const next: Encounter = placed(e.value) ? rest : { ...rest, partId: partAt(isLevel(level) ? level : nowLevel ?? startLevel) }
    if (same(next, e.value)) continue
    await replace(dir('encounter'), e, next)
  }

  // Quests name the Part at their level.
  for (const q of quests) {
    const { level, ...rest } = q.value
    const next: Quest = { ...rest, partId: rest.partId ?? partAt(isLevel(level) ? level : startLevel) }
    if (!same(next, q.value)) await replace(dir('quest'), q, next)
  }

  // Treasure: a reward takes its quest's Part, a place's its place's; any other names the Part at its level.
  for (const t of treasures) {
    const { level, ...rest } = t.value
    const next: Treasure = isReward(t.value) || placed(t.value) ? rest : { ...rest, partId: partAt(isLevel(level) ? level : startLevel) }
    if (same(next, t.value)) continue
    await replace(dir('treasure'), t, next)
  }

  // The level plans are in their Parts now.
  for (const file of await listJsonFiles(levelsDir)) await rename(join(levelsDir, file), join(levelsDir, `_legacy-${file}`))

  if (notes.length) {
    await writeFile(join(adventureDir, '_legacy-level-frames.txt'), `Moving levels into Parts (${at}) could not keep:\n${notes.map(n => `- ${n}`).join('\n')}\nThe originals are kept as _legacy-<file> beside each file.\n`, 'utf-8')
    for (const n of notes) console.warn(`[level frames] ${n}`)
  }
  return { startLevel, partySize, notes }
}
