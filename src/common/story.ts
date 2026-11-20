// The story's Arcs and Parts (docs/story-and-npcs-plan.md). A Part is exactly one level: its level is the adventure's
// `startLevel` plus its index in the order, its number ("Part 2") the index plus one, so the Parts cover one unbroken
// run of levels by construction, and a level has at most one Part. Arcs are folders over consecutive Parts: along the
// part order, a Part's Arc never comes before the previous Part's. Levels and numbers are always derived from the
// sorted order, never from the stored `order` values, so gaps or ties there (a crash between two writes) never make a
// level gap. Content belongs to Parts: a place names its Part or takes the one of the place holding it
// (`effectivePart`), an encounter takes its event's or its place's (else, in neither, its own), a treasure its quest's, its event's or its place's
// (else its own), a quest names its own. Shared by main (the commands that reorder Parts, the migration) and the renderer.

import type { Adventure, Arc, Encounter, Location, Part, Quest, StoryEvent, Treasure } from './types'

/** The party size the books build for (DMG p. 56): an adventure's designed size when none is set. */
export const DEFAULT_PARTY_SIZE = 5

type Ordered = { id: string; order: number }
const byOrder = (a: Ordered, b: Ordered) => a.order - b.order || a.id.localeCompare(b.id)

/** Parts in story order. */
export const orderedParts = <T extends Ordered>(parts: readonly T[]): T[] => [...parts].sort(byOrder)
/** Arcs in story order. */
export const orderedArcs = <T extends Ordered>(arcs: readonly T[]): T[] => [...arcs].sort(byOrder)

/** The first Part's level (1 when the adventure has none). */
export const startLevelOf = (adventure: Pick<Adventure, 'startLevel'> | null | undefined): number => clampLevel(adventure?.startLevel ?? 1)
/** The party size the adventure is designed for. */
export const designedPartySize = (adventure: Pick<Adventure, 'partySize'> | null | undefined): number => adventure?.partySize || DEFAULT_PARTY_SIZE

const clampLevel = (n: number) => Math.min(30, Math.max(1, Math.round(n)))

/** A Part's place in the story: its number ("Part 2") and its level. */
export interface PartInfo<P extends Ordered = Part> { part: P; number: number; level: number }

/**
 * The story as the rest of the app reads it: the Parts in order with their numbers and levels, and lookups by id and
 * by level. Levels past 30 are still counted (the DM sees them as such); nothing clamps them here.
 */
export interface Story<P extends Ordered = Part> {
  startLevel: number
  parts: PartInfo<P>[]
  byId: (id: string | undefined) => PartInfo<P> | undefined
  atLevel: (level: number) => PartInfo<P> | undefined
  /** The level after the last Part's (the next "+ Part"), or the start level when there are none. */
  nextLevel: number
}

export function storyOf<P extends Ordered>(adventure: Pick<Adventure, 'startLevel'> | null | undefined, parts: readonly P[]): Story<P> {
  const startLevel = startLevelOf(adventure)
  const infos = orderedParts(parts).map((part, i) => ({ part, number: i + 1, level: startLevel + i }))
  const ids = new Map(infos.map(p => [p.part.id, p]))
  return {
    startLevel,
    parts: infos,
    byId: id => (id ? ids.get(id) : undefined),
    atLevel: level => infos[level - startLevel],
    nextLevel: startLevel + infos.length,
  }
}

/**
 * A one-shot: an adventure of exactly one Part. Never stored: the Story page opens on that Part and names it by the
 * adventure, and a second Part makes it an ordinary adventure.
 */
export const isOneShot = (story: Pick<Story<Ordered>, 'parts'>): boolean => story.parts.length === 1

/** "Part 2" */
export const partLabel = (p: Pick<PartInfo, 'number'>) => `Part ${p.number}`

// ─── Where content belongs ───

type Place = Pick<Location, 'id' | 'parentId' | 'partId'>

/**
 * The Part a place belongs to: its own, else the one of the nearest place holding it that names one (`from`), else
 * none. A loop in bad data stops the walk.
 */
export function effectivePart<L extends Place>(locations: readonly L[], location: L): { partId: string; from?: L } | undefined {
  const byId = new Map(locations.map(l => [l.id, l]))
  const seen = new Set<string>()
  let l: L | undefined = location
  while (l && !seen.has(l.id)) {
    if (l.partId) return l === location ? { partId: l.partId } : { partId: l.partId, from: l }
    seen.add(l.id)
    l = l.parentId ? byId.get(l.parentId) : undefined
  }
  return undefined
}

const placePart = (locations: readonly Place[], id: string | undefined) => {
  const l = id ? locations.find(x => x.id === id) : undefined
  return l ? effectivePart(locations, l)?.partId : undefined
}

/** The story events content may belong to, as the frame helpers read them. */
export type EventParts = readonly Pick<StoryEvent, 'id' | 'partId'>[]

/** An event's Part, when the event exists (`found` false: no such event). */
const eventPart = (events: EventParts, id: string | undefined): { found: boolean; partId?: string } => {
  const ev = id ? events.find(x => x.id === id) : undefined
  return ev ? { found: true, partId: ev.partId } : { found: false }
}

/**
 * An encounter's Part: its event's (an event in no Part: none), else its place's (the place's own or inherited), else
 * its own (an encounter in neither).
 */
export function encounterPart(e: Pick<Encounter, 'locationId' | 'partId' | 'eventId'>, locations: readonly Place[], events: EventParts = []): string | undefined {
  const ev = eventPart(events, e.eventId)
  if (ev.found) return ev.partId
  return placePart(locations, e.locationId) ?? e.partId
}

/** A treasure's Part: its quest's (a reward), else its event's, else its place's, else its own (treasure in none). */
export function treasurePart(t: Pick<Treasure, 'questId' | 'locationId' | 'partId' | 'eventId'>, locations: readonly Place[], quests: readonly Pick<Quest, 'id' | 'partId'>[], events: EventParts = []): string | undefined {
  const q = t.questId ? quests.find(x => x.id === t.questId) : undefined
  if (q) return q.partId
  const ev = eventPart(events, t.eventId)
  if (ev.found) return ev.partId
  return placePart(locations, t.locationId) ?? t.partId
}

// ─── Changing the order (main applies these in one command each) ───

/** Whether the Arcs are folders over consecutive Parts: along the part order, a Part's Arc never comes before the previous one's. */
export function isConsistent(parts: readonly Pick<Part, 'id' | 'order' | 'arcId'>[], arcs: readonly Ordered[]): boolean {
  const rank = new Map(orderedArcs(arcs).map((a, i) => [a.id, i]))
  let last = -1
  for (const p of orderedParts(parts)) {
    const r = rank.get(p.arcId)
    if (r === undefined || r < last) return false
    last = r
  }
  return true
}

/** The Parts with their `order` renumbered 0..n-1 in story order. */
const renumbered = <P extends Ordered>(parts: readonly P[]): P[] => orderedParts(parts).map((p, i) => (p.order === i ? p : { ...p, order: i }))

/** The Parts whose stored fields differ between two versions (the files a command writes). */
const changed = <P extends Ordered>(before: readonly P[], after: readonly P[]): P[] => {
  const old = new Map(before.map(p => [p.id, JSON.stringify(p)]))
  return after.filter(p => old.get(p.id) !== JSON.stringify(p))
}

/**
 * A new Part at either end: after the last (in the last Part's Arc, or `arcId` when that Arc comes at or after it), or
 * before the first ("New Part before" on the first, only while `startLevel` > 1: the start level drops by one, so every
 * other Part keeps its level). `make` builds the record from its order and Arc.
 */
export function addPart(parts: readonly Part[], arcs: readonly Arc[], startLevel: number, where: 'start' | 'end',
  make: (order: number, arcId: string) => Part, arcId?: string): { part: Part; startLevel: number } {
  const ordered = orderedParts(parts)
  const arcOrder = orderedArcs(arcs)
  if (!arcOrder.length) throw new Error('An adventure needs an Arc to hold its Parts')
  const rank = (id: string | undefined) => arcOrder.findIndex(a => a.id === id)
  if (where === 'start') {
    if (startLevel <= 1 && ordered.length) throw new Error('The first Part is at level 1: no level before it')
    const first = ordered[0]
    const arc = arcId && (!first || rank(arcId) >= 0 && rank(arcId) <= rank(first.arcId)) ? arcId : first?.arcId ?? arcOrder[0].id
    const part = make(first ? first.order - 1 : 0, arc)
    return { part, startLevel: first ? startLevel - 1 : startLevel }
  }
  const last = ordered[ordered.length - 1]
  const arc = arcId && (!last || rank(arcId) >= rank(last.arcId)) && rank(arcId) >= 0 ? arcId : last?.arcId ?? arcOrder[0].id
  return { part: make(last ? last.order + 1 : 0, arc), startLevel }
}

/**
 * Moves a Part to `index` in the order (0 = first), into `arcId`: where it lands sets its level and its Arc. Refused
 * (an error) when the Arc can't hold it there, as the Arcs must stay folders over consecutive Parts. Returns the Parts
 * whose order or Arc changed.
 */
export function movePart(parts: readonly Part[], arcs: readonly Arc[], id: string, index: number, arcId: string): Part[] {
  const ordered = orderedParts(parts)
  const moving = ordered.find(p => p.id === id)
  if (!moving) throw new Error('No such Part')
  if (!arcs.some(a => a.id === arcId)) throw new Error('No such Arc')
  const rest = ordered.filter(p => p.id !== id)
  const at = Math.min(rest.length, Math.max(0, Math.round(index)))
  const next = [...rest.slice(0, at), { ...moving, arcId }, ...rest.slice(at)].map((p, i) => (p.order === i ? p : { ...p, order: i }))
  if (!isConsistent(next, arcs)) throw new Error('An Arc holds consecutive Parts: that Arc can\'t hold this Part there')
  return changed(parts, next)
}

/**
 * Deletes a Part: the later Parts shift down a level. Its content goes to its heir, the Part that takes its level (the
 * next), else the previous one, so nothing it held changes level when it was not the last. The only Part can't be
 * deleted (there is always a Part to plan in). Returns the heir and the Parts whose order changed.
 */
export function deletePart(parts: readonly Part[], id: string): { heir: string; changed: Part[] } {
  const ordered = orderedParts(parts)
  const i = ordered.findIndex(p => p.id === id)
  if (i < 0) throw new Error('No such Part')
  if (ordered.length === 1) throw new Error('An adventure keeps at least one Part')
  const heir = (ordered[i + 1] ?? ordered[i - 1]).id
  const rest = ordered.filter(p => p.id !== id)
  return { heir, changed: changed(rest, renumbered(rest)) }
}

/**
 * Deletes an Arc: its Parts join the previous Arc (else the next), which keeps the Arcs over consecutive Parts. The
 * only Arc can't be deleted. Returns the Arc taking its Parts and the Parts that moved.
 */
export function deleteArc(arcs: readonly Arc[], parts: readonly Part[], id: string): { heir: string; changed: Part[] } {
  const ordered = orderedArcs(arcs)
  const i = ordered.findIndex(a => a.id === id)
  if (i < 0) throw new Error('No such Arc')
  if (ordered.length === 1) throw new Error('An adventure keeps at least one Arc')
  const heir = (ordered[i - 1] ?? ordered[i + 1]).id
  return { heir, changed: parts.filter(p => p.arcId === id).map(p => ({ ...p, arcId: heir })) }
}

/** A new Arc's order: after the last. */
export const nextArcOrder = (arcs: readonly Ordered[]) => arcs.reduce((n, a) => Math.max(n, a.order + 1), 0)

/** The first Arc and Part of a new adventure ("Arc 1" and a Part at `level`, named after it), so there is always a Part to plan in. */
export function firstStory(level: number, ids: { arc: string; part: string }, at: string): { arc: Arc; part: Part; startLevel: number } {
  const startLevel = clampLevel(level)
  return {
    arc: { id: ids.arc, name: 'Arc 1', order: 0, createdAt: at, updatedAt: at },
    part: { id: ids.part, arcId: ids.arc, name: `Level ${startLevel}`, order: 0, createdAt: at, updatedAt: at },
    startLevel,
  }
}

/**
 * The Part new content goes into when nothing else says: the one at the party's level now, else the nearest end of the
 * story (the last below it, the first above it). Undefined only with no Parts. (Where the story is, by its events, is
 * `storyPart` in story-events.ts.)
 */
export function currentPart<P extends Ordered>(story: Story<P>, partyLevel: number | undefined): PartInfo<P> | undefined {
  const { parts } = story
  if (!parts.length) return undefined
  if (partyLevel == null) return parts[0]
  return story.atLevel(partyLevel) ?? (partyLevel < story.startLevel ? parts[0] : parts[parts.length - 1])
}

/**
 * A Part's own name, or undefined while it has none but the one it was made with ("Level 4", which goes stale once it
 * moves): views then call it by its number.
 */
export const partOwnName = (part: Pick<Part, 'name'>): string | undefined => {
  const name = part.name.trim()
  return !name || /^Level \d+$/.test(name) ? undefined : name
}

/** "Part 2: The Old Chapel", or "Part 2" for a Part with no name of its own. */
export const partTitle = (p: PartInfo) => { const own = partOwnName(p.part); return own ? `${partLabel(p)}: ${own}` : partLabel(p) }

// ─── The Parts table (the Story page) ───

/** The later Parts' levels when `partId` is deleted: each moves down one (its delete confirm lists them). */
export function levelShiftsOnDelete<P extends Ordered>(story: Story<P>, partId: string): { info: PartInfo<P>; from: number; to: number }[] {
  const i = story.parts.findIndex(p => p.part.id === partId)
  return i < 0 ? [] : story.parts.slice(i + 1).map(info => ({ info, from: info.level, to: info.level - 1 }))
}

/** Where a Part dragged in the Parts table is over: a Part's row (its top or bottom half), or an Arc's header row. */
export type PartDropOver = { partId: string; after: boolean } | { arcId: string }

/**
 * Where a dragged Part lands (`movePart`'s index and Arc): before or after the Part it is over, in that Part's Arc, so
 * between two Parts of another Arc it joins that Arc; over an Arc's header, first in that Arc. Undefined when it would
 * land where it is (or over itself).
 */
export function partDropTarget(parts: readonly Pick<Part, 'id' | 'order' | 'arcId'>[], arcs: readonly Ordered[], movingId: string, over: PartDropOver): { index: number; arcId: string } | undefined {
  const ordered = orderedParts(parts)
  const moving = ordered.find(p => p.id === movingId)
  if (!moving) return undefined
  const rest = ordered.filter(p => p.id !== movingId)
  let target: { index: number; arcId: string }
  if ('partId' in over) {
    if (over.partId === movingId) return undefined
    const i = rest.findIndex(p => p.id === over.partId)
    if (i < 0) return undefined
    target = { index: i + (over.after ? 1 : 0), arcId: rest[i].arcId }
  } else {
    const rank = new Map(orderedArcs(arcs).map((a, i) => [a.id, i]))
    const r = rank.get(over.arcId)
    if (r === undefined) return undefined
    target = { index: rest.filter(p => (rank.get(p.arcId) ?? -1) < r).length, arcId: over.arcId }
  }
  return target.index === ordered.indexOf(moving) && target.arcId === moving.arcId ? undefined : target
}
