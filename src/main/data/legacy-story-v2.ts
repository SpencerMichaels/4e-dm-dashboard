// From 2026-11-19 to 11-20 every Part was exactly one level: its level was the adventure's `startLevel` plus its index
// in the sorted Part order, and it held its level's treasure plan (`Part.treasure`). Now Parts carry no level: levels come
// from optional level marks (@common/story-levels, docs/story-and-npcs-plan.md "Revision 2"). When an adventure whose
// `storyVersion` is not 2 opens:
//
// - each Part's old level is computed with the old formula, frozen below (the Parts as they are now: the DM may have
//   renamed, reordered, added or deleted Parts since the first migration);
// - walking the Parts in reading order, a Part whose entry level (by the new rule, with the marks written so far) is not
//   its old level gets `levelMark` = its old level. Normally that is every Part after the first, each one level above the
//   level in effect before it. No event, place, encounter, quest or treasure changes: they keep their `partId`, so
//   every derived level equals the old one;
// - each `Part.treasure` goes back to `levels/<old level>.json` (a `LevelPlan`; the first migration renamed the old
//   plans to `levels/_legacy-<n>.json`, so those names are free), written before its Part loses it.
//
// Every Part changed is first copied to `parts/_legacy-v2-<file>`, and a rerun reads those copies, never the first
// migration's `_legacy-<file>` copies (they predate the DM's edits since). So a crash midway, or a second run, gives the
// same result. What can't be kept (content in no Part, which had no level and was planned at the party's level, now at
// the adventure's start; a level above 30; a level plan already there) is listed in `_legacy-story-v2.txt` in the
// adventure's folder and logged. The caller writes `storyVersion: 2` into adventure.json afterwards.

import { existsSync } from 'fs'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import type { Arc, Encounter, LevelPlan, Location, Part, Quest, StoryEvent, Treasure, TreasurePlan } from '@common/types'
import { ENTITY_DIRS } from '@common/adventure-records'
import { readingOrder, storyLevels, type StoryLevelsInput } from '@common/story-levels'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

/** The `storyVersion` this migration brings an adventure to. */
export const STORY_V2 = 2

/** A Part as it was stored before this migration. */
export type PartV1 = Part & { treasure?: TreasurePlan }

// ─── The old formula, frozen (src/common/story.ts as of 2026-11-19) ───

type Ordered = { id: string; order: number }
const byOrder = (a: Ordered, b: Ordered) => a.order - b.order || a.id.localeCompare(b.id)

/** Each Part's old level: `startLevel` (1 when none) plus its index in the order sorted by `order`, then id. */
export function oldPartLevels(startLevel: number | undefined, parts: readonly Ordered[]): Map<string, number> {
  const start = Math.min(30, Math.max(1, Math.round(startLevel ?? 1)))
  return new Map([...parts].sort(byOrder).map((p, i) => [p.id, start + i]))
}

type Place = Pick<Location, 'id' | 'parentId' | 'partId'>

/** The old effective Part of a place: its own, else the nearest place holding it that names one. */
function oldPlacePart(locations: readonly Place[], id: string | undefined): string | undefined {
  const byId = new Map(locations.map(l => [l.id, l]))
  const seen = new Set<string>()
  let l = id ? byId.get(id) : undefined
  while (l && !seen.has(l.id)) {
    if (l.partId) return l.partId
    seen.add(l.id)
    l = l.parentId ? byId.get(l.parentId) : undefined
  }
  return undefined
}

export interface OldStory {
  events: readonly Pick<StoryEvent, 'id' | 'partId'>[]
  locations: readonly Place[]
  encounters: readonly Pick<Encounter, 'id' | 'eventId' | 'locationId' | 'partId'>[]
  quests: readonly Pick<Quest, 'id' | 'partId'>[]
  treasures: readonly Pick<Treasure, 'id' | 'questId' | 'eventId' | 'locationId' | 'partId'>[]
}

/**
 * The old level frame of everything, through its Part (undefined: in no Part, or one that is gone): an event's Part; a
 * place's own or inherited; an encounter's event's (an event in no Part: none), else its place's, else its own; a
 * quest's own; a treasure's quest's, else its event's, else its place's, else its own.
 */
export function oldFrames(levels: Map<string, number>, s: OldStory) {
  const event = (id: string | undefined) => { const e = id ? s.events.find(x => x.id === id) : undefined; return e ? { found: true, partId: e.partId } : { found: false } }
  const encounterPart = (e: OldStory['encounters'][number]) => { const ev = event(e.eventId); return ev.found ? ev.partId : oldPlacePart(s.locations, e.locationId) ?? e.partId }
  const treasurePart = (t: OldStory['treasures'][number]) => {
    const q = t.questId ? s.quests.find(x => x.id === t.questId) : undefined
    if (q) return q.partId
    const ev = event(t.eventId)
    if (ev.found) return ev.partId
    return oldPlacePart(s.locations, t.locationId) ?? t.partId
  }
  const lv = (partId: string | undefined) => (partId ? levels.get(partId) : undefined)
  return {
    events: new Map(s.events.map(e => [e.id, lv(e.partId)])),
    places: new Map(s.locations.map(l => [l.id, lv(oldPlacePart(s.locations, l.id))])),
    encounters: new Map(s.encounters.map(e => [e.id, lv(encounterPart(e))])),
    quests: new Map(s.quests.map(q => [q.id, lv(q.partId)])),
    treasures: new Map(s.treasures.map(t => [t.id, lv(treasurePart(t))])),
  }
}

// ─── The migration ───

interface Entry<T> { file: string; path: string; value: T }

async function readAll<T>(dir: string, backupPrefix?: string): Promise<Entry<T>[]> {
  const out: Entry<T>[] = []
  for (const file of await listJsonFiles(dir)) {
    const backup = backupPrefix ? join(dir, `${backupPrefix}${file}`) : undefined
    const value = (backup && existsSync(backup) ? await readJson<T>(backup) : null) ?? await readJson<T>(join(dir, file))
    if (value) out.push({ file, path: join(dir, file), value })
  }
  return out
}

const BACKUP = '_legacy-v2-'

/**
 * The Parts with the marks that keep every old level: walking reading order, a Part whose entry level is not its old
 * one gets it as a mark. Pure (for tests and the migration).
 */
export function partsWithMarks(startLevel: number | undefined, parts: readonly PartV1[], rest: Omit<StoryLevelsInput, 'adventure' | 'parts'>): Part[] {
  const old = oldPartLevels(startLevel, parts)
  const next = new Map<string, Part>(parts.map(p => { const { treasure: _, levelMark: __, ...plain } = p; return [p.id, plain] }))
  for (const p of readingOrder([...next.values()], rest.arcs ?? [])) {
    const entry = storyLevels({ adventure: { startLevel }, ...rest, parts: [...next.values()] }).parts.get(p.id)!.entry.level
    const want = old.get(p.id)!
    if (entry !== Math.min(30, want)) next.set(p.id, { ...p, levelMark: Math.min(30, want) })
  }
  return parts.map(p => next.get(p.id)!)
}

export interface StoryV2Result {
  /** What the marks can't keep, one line each (also in `_legacy-story-v2.txt`). */
  notes: string[]
}

/** Migrates the adventure in `adventureDir` (whose adventure.json has `startLevel`) to Parts with no level. */
export async function migrateStoryV2(adventureDir: string, startLevel: number | undefined, at = new Date().toISOString()): Promise<StoryV2Result> {
  const dir = (type: keyof typeof ENTITY_DIRS) => join(adventureDir, ENTITY_DIRS[type])
  const [parts, arcs, events, locations, encounters, quests, treasures] = await Promise.all([
    readAll<PartV1>(dir('part'), BACKUP), readAll<Arc>(dir('arc')), readAll<StoryEvent>(dir('event')), readAll<Location>(dir('location')),
    readAll<Encounter>(dir('encounter')), readAll<Quest>(dir('quest')), readAll<Treasure>(dir('treasure')),
  ])
  const rest = {
    arcs: arcs.map(a => a.value), events: events.map(e => e.value), locations: locations.map(l => l.value),
    encounters: encounters.map(e => e.value), quests: quests.map(q => q.value), treasures: treasures.map(t => t.value),
  }
  const oldLevels = oldPartLevels(startLevel, parts.map(p => p.value))
  const marked = partsWithMarks(startLevel, parts.map(p => p.value), rest)
  const notes: string[] = []
  const partName = (p: Part) => p.name || p.id

  // The level plans go back to levels/<n>.json, each before its Part loses it.
  const levelsDir = join(adventureDir, ENTITY_DIRS.level)
  for (const p of parts) {
    const plan = p.value.treasure
    const level = oldLevels.get(p.value.id)!
    if (!plan) continue
    if (level > 30) { notes.push(`Part "${partName(p.value)}" was at level ${level}; its treasure plan was not kept (levels stop at 30).`); continue }
    const path = join(levelsDir, `${level}.json`)
    const there = existsSync(path) ? await readJson<LevelPlan>(path) : null
    if (there && JSON.stringify(there.treasure) !== JSON.stringify(plan)) {
      notes.push(`Part "${partName(p.value)}" had a treasure plan for level ${level}, but levels/${level}.json already holds one; it was kept, and the Part's is in parts/${BACKUP}${p.file}.`)
      continue
    }
    if (!there) await atomicWriteJson(path, { id: String(level), level, treasure: plan, updatedAt: at } satisfies LevelPlan)
  }

  // The Parts: marks in, treasure out, each kept first as _legacy-v2-<file>.
  for (const [i, p] of parts.entries()) {
    const next = marked[i]
    if (JSON.stringify(next) === JSON.stringify(p.value)) continue
    const backup = join(dir('part'), `${BACKUP}${p.file}`)
    if (!existsSync(backup)) await atomicWriteJson(backup, p.value)
    const current = await readJson<Part>(p.path)
    const plain = (x: Part | null) => x && JSON.stringify({ ...x, updatedAt: '' })
    if (plain(current) !== plain(next)) await atomicWriteJson(p.path, { ...next, updatedAt: at })
    if (next.levelMark != null && (oldLevels.get(p.value.id) ?? 0) > 30) notes.push(`Part "${partName(p.value)}" was at level ${oldLevels.get(p.value.id)}; it is marked level 30.`)
  }

  // Check: every old level is the new derived one; what had none (in no Part) is now at the start level.
  const now = storyLevels({ adventure: { startLevel }, ...rest, parts: marked })
  const before = oldFrames(oldLevels, rest)
  const names = {
    events: (id: string) => `Event "${rest.events.find(e => e.id === id)?.name || id}"`,
    places: (id: string) => `Place "${rest.locations.find(l => l.id === id)?.name || id}"`,
    encounters: (id: string) => `Encounter "${rest.encounters.find(e => e.id === id)?.name || id}"`,
    quests: (id: string) => `Quest "${rest.quests.find(q => q.id === id)?.name || id}"`,
    treasures: (id: string) => { const t = rest.treasures.find(x => x.id === id); return `Treasure "${t?.money?.text || t?.item?.compendiumId || t?.item?.itemId || t?.item?.libraryId || id}"` },
  }
  for (const kind of ['events', 'places', 'encounters', 'quests', 'treasures'] as const) {
    for (const [id, level] of before[kind]) {
      const derived = now[kind].get(id)?.level
      if (level === undefined) {
        // Places in no Part and their content had no level; only those that something is planned in are worth a line.
        if (kind === 'places' && !rest.encounters.some(e => e.locationId === id) && !rest.treasures.some(t => t.locationId === id)) continue
        notes.push(`${names[kind](id)} was in no Part (planned at the party's level); it is now at level ${derived}, the adventure's start, until it is put in a Part or marked.`)
      } else if (derived !== Math.min(30, level)) notes.push(`${names[kind](id)} was at level ${level}; it is now at level ${derived}.`)
    }
  }

  if (notes.length) {
    await writeFile(join(adventureDir, '_legacy-story-v2.txt'),
      `Moving levels out of Parts into level marks (${at}) could not keep:\n${notes.map(n => `- ${n}`).join('\n')}\nThe Parts as they were are kept as parts/${BACKUP}<file>.\n`, 'utf-8')
    for (const n of notes) console.warn(`[story v2] ${n}`)
  }
  return { notes }
}
