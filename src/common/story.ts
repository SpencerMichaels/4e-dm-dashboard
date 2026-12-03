// The story's Arcs and Parts (docs/story-and-npcs-plan.md, Revision 2). A Part is a grouping of story content with no
// level of its own; Arcs are book or module-sized folders of Parts. Parts keep reading order (Arc order, then their own
// order within the Arc; Parts in no Arc after every Arc's) and a number from it ("Part 2"), but nothing ties them to
// levels: levels are derived from optional level marks (@common/story-levels), so a Part's level here is its entry
// level, and a Part may span several. There are no rules to keep: a Part is inserted, moved (into any Arc, at any index)
// or deleted (the last one too) as an ordinary save; deleting a Part leaves what named it in no Part, deleting an Arc
// leaves its Parts in no Arc. Content belongs to Parts: a place names its Part or takes the one of the place holding it
// (`effectivePart`), an encounter takes its event's or its place's (else, in neither, its own), a treasure its quest's,
// its event's or its place's (else its own), a quest its event's (else its own). Shared by main and the renderer.

import type { Adventure, Arc, Encounter, Location, Npc, Part, Quest, StoryEvent, Treasure } from './types'
import { readingOrder, storyLevels, type StoryLevels, type StoryLevelsInput } from './story-levels'

/** The party size the books build for (DMG p. 56): an adventure's designed size when none is set. */
export const DEFAULT_PARTY_SIZE = 5

type Ordered = { id: string; order: number }
type PartLike = Ordered & { arcId?: string }
const byOrder = (a: Ordered, b: Ordered) => a.order - b.order || a.id.localeCompare(b.id)

/** Parts in reading order (by their Arc's order when `arcs` are given, then their own). */
export const orderedParts = <T extends PartLike>(parts: readonly T[], arcs: readonly Ordered[] = []): T[] => readingOrder(parts, arcs)
/** Arcs in story order. */
export const orderedArcs = <T extends Ordered>(arcs: readonly T[]): T[] => [...arcs].sort(byOrder)

/** The adventure's first level (1 when none is set). */
export const startLevelOf = (adventure: Pick<Adventure, 'startLevel'> | null | undefined): number => clampLevel(adventure?.startLevel ?? 1)
/** The party size the adventure is designed for. */
export const designedPartySize = (adventure: Pick<Adventure, 'partySize'> | null | undefined): number => adventure?.partySize || DEFAULT_PARTY_SIZE

const clampLevel = (n: number) => Math.min(30, Math.max(1, Math.round(n)))

/** A Part's place in the story: its number ("Part 2"), its entry level, and the levels it spans. */
export interface PartInfo<P extends PartLike = Part> { part: P; number: number; level: number; minLevel: number; maxLevel: number }

/** The story as the rest of the app reads it: the Parts in reading order with their numbers and levels, and the levels of everything. */
export interface Story<P extends PartLike = Part> {
  startLevel: number
  parts: PartInfo<P>[]
  byId: (id: string | undefined) => PartInfo<P> | undefined
  /** Every derived level (@common/story-levels). */
  levels: StoryLevels
}

/** The rest of the adventure the levels are derived from (the Arcs order the Parts). */
export type StoryContext = Omit<StoryLevelsInput, 'adventure' | 'parts'>

export function storyOf<P extends PartLike & { levelMark?: number }>(adventure: Pick<Adventure, 'startLevel'> | null | undefined, parts: readonly P[], context: StoryContext = {}): Story<P> {
  const levels = storyLevels({ adventure, parts, ...context })
  const infos = orderedParts(parts, context.arcs ?? []).map(part => {
    const l = levels.parts.get(part.id)!
    return { part, number: l.number, level: l.entry.level, minLevel: l.min, maxLevel: l.max }
  })
  const ids = new Map(infos.map(p => [p.part.id, p]))
  return { startLevel: levels.start, parts: infos, byId: id => (id ? ids.get(id) : undefined), levels }
}

/**
 * A one-shot: an adventure of exactly one Part. Never stored: the Story page opens on that Part and names it by the
 * adventure, and a second Part makes it an ordinary adventure.
 */
export const isOneShot = (story: Pick<Story<PartLike>, 'parts'>): boolean => story.parts.length === 1

/** "Part 2" */
export const partLabel = (p: Pick<PartInfo, 'number'>) => `Part ${p.number}`

/** "Level 2", or "Levels 2-3" for a Part spanning marks. */
export const partLevelsText = (p: Pick<PartInfo, 'minLevel' | 'maxLevel'>) => p.minLevel === p.maxLevel ? `Level ${p.minLevel}` : `Levels ${p.minLevel}-${p.maxLevel}`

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

/** The story events content may belong to, as the Part helpers read them. */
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

/** A quest's Part: its event's, else its own. */
export function questPart(q: Pick<Quest, 'partId' | 'eventId'>, events: EventParts = []): string | undefined {
  const ev = eventPart(events, q.eventId)
  return ev.found ? ev.partId : q.partId
}

/** A treasure's Part: its quest's (a reward), else its event's, else its place's (an NPC's it carries: where the NPC is now), else its own (treasure in none). */
export function treasurePart(t: Pick<Treasure, 'questId' | 'locationId' | 'partId' | 'eventId'> & { npcId?: string }, locations: readonly Place[], quests: readonly Pick<Quest, 'id' | 'partId' | 'eventId'>[], events: EventParts = [], npcs: readonly Pick<Npc, 'id' | 'locationId'>[] = []): string | undefined {
  const q = t.questId ? quests.find(x => x.id === t.questId) : undefined
  if (q) return questPart(q, events)
  const ev = eventPart(events, t.eventId)
  if (ev.found) return ev.partId
  return placePart(locations, t.npcId ? npcs.find(n => n.id === t.npcId)?.locationId : t.locationId) ?? t.partId
}

// ─── Changing the order (ordinary saves; main writes the files each returns) ───

/** The Parts of one Arc (`undefined`: those in no Arc, or in one that is gone) in their order. */
function partsOfArc<P extends PartLike>(parts: readonly P[], arcs: readonly Ordered[], arcId: string | undefined): P[] {
  const known = new Set(arcs.map(a => a.id))
  const inNone = (p: P) => p.arcId == null || !known.has(p.arcId)
  return [...parts].filter(p => (arcId != null && known.has(arcId) ? p.arcId === arcId : inNone(p))).sort(byOrder)
}

/** The Parts whose stored fields differ between two versions (the files a command writes). */
const changed = <P extends Ordered>(before: readonly P[], after: readonly P[]): P[] => {
  const old = new Map(before.map(p => [p.id, JSON.stringify(p)]))
  return after.filter(p => old.get(p.id) !== JSON.stringify(p))
}

/** `list` with its `order` renumbered 0..n-1 in its current order. */
const renumbered = <P extends Ordered>(list: readonly P[]): P[] => list.map((p, i) => (p.order === i ? p : { ...p, order: i }))

/** A Part with its Arc set (`undefined`: none). */
const withArc = <P extends PartLike>(p: P, arcId: string | undefined): P => {
  if (arcId) return { ...p, arcId }
  const { arcId: _, ...rest } = p
  return rest as P
}

/**
 * A new Part in `arcId` (none: in no Arc) at `index` among that Arc's Parts (default: last). Returns the new Part and
 * the other Parts whose order changed to make room.
 */
export function insertPart(parts: readonly Part[], arcs: readonly Ordered[], make: (order: number, arcId: string | undefined) => Part,
  arcId?: string, index?: number): { part: Part; changed: Part[] } {
  const arc = arcId && arcs.some(a => a.id === arcId) ? arcId : undefined
  const siblings = partsOfArc(parts, arcs, arc)
  const at = Math.min(siblings.length, Math.max(0, Math.round(index ?? siblings.length)))
  const part = make(at, arc)
  const next = renumbered([...siblings.slice(0, at), part, ...siblings.slice(at)])
  return { part: next[at], changed: changed(siblings, next.filter(p => p.id !== part.id)) }
}

/**
 * Moves a Part into `arcId` (none: no Arc) at `index` among that Arc's other Parts (0 = first). Never refused. Returns
 * the Parts whose order or Arc changed.
 */
export function movePart(parts: readonly Part[], arcs: readonly Ordered[], id: string, index: number, arcId: string | undefined): Part[] {
  const moving = parts.find(p => p.id === id)
  if (!moving) throw new Error('No such Part')
  const arc = arcId && arcs.some(a => a.id === arcId) ? arcId : undefined
  const rest = parts.filter(p => p.id !== id)
  const target = partsOfArc(rest, arcs, arc)
  const at = Math.min(target.length, Math.max(0, Math.round(index)))
  const next = renumbered([...target.slice(0, at), withArc(moving, arc), ...target.slice(at)])
  // The Arc it left keeps its order closed up.
  const left = moving.arcId !== arc ? renumbered(partsOfArc(rest, arcs, moving.arcId && arcs.some(a => a.id === moving.arcId) ? moving.arcId : undefined)) : []
  return changed(parts, [...next, ...left])
}

/** Deleting an Arc: its Parts stay, in no Arc. Returns them without it. */
export function partsLeftByArc(parts: readonly Part[], arcId: string): Part[] {
  return parts.filter(p => p.arcId === arcId).map(p => withArc(p, undefined))
}

/** A new Arc's order: after the last. */
export const nextArcOrder = (arcs: readonly Ordered[]) => arcs.reduce((n, a) => Math.max(n, a.order + 1), 0)

/** The first Arc and Part of a new adventure ("Arc 1" and an unnamed Part, no marks): a place to start writing. */
export function firstStory(ids: { arc: string; part: string }, at: string): { arc: Arc; part: Part } {
  return {
    arc: { id: ids.arc, name: 'Arc 1', order: 0, createdAt: at, updatedAt: at },
    part: { id: ids.part, arcId: ids.arc, name: '', order: 0, createdAt: at, updatedAt: at },
  }
}

/**
 * The Part new content goes into when nothing else says: the last one whose entry level is at or below the party's
 * level now, else the first. Undefined only with no Parts. (Where the story is, by its events, is `storyPart` in
 * story-events.ts.)
 */
export function currentPart<P extends PartLike>(story: Pick<Story<P>, 'parts'>, partyLevel: number | undefined): PartInfo<P> | undefined {
  const { parts } = story
  if (!parts.length) return undefined
  if (partyLevel == null) return parts[0]
  return [...parts].reverse().find(p => p.level <= partyLevel) ?? parts[0]
}

/**
 * A Part's own name, or undefined while it has none (or only the one an earlier version gave it, "Level 4", which no
 * longer says anything): views then call it by its number.
 */
export const partOwnName = (part: Pick<Part, 'name'>): string | undefined => {
  const name = part.name.trim()
  return !name || /^Level \d+$/.test(name) ? undefined : name
}

/** "Part 2: The Old Chapel", or "Part 2" for a Part with no name of its own. */
export const partTitle = (p: Pick<PartInfo, 'part' | 'number'>) => { const own = partOwnName(p.part); return own ? `${partLabel(p)}: ${own}` : partLabel(p) }

// ─── The Parts table (the Story page) ───

/** Where a Part dragged in the Parts table is over: a Part's row (its top or bottom half), or an Arc's header row. */
export type PartDropOver = { partId: string; after: boolean } | { arcId: string }

/**
 * Where a dragged Part lands (`movePart`'s index and Arc): before or after the Part it is over, in that Part's Arc; over
 * an Arc's header, first in that Arc. Undefined when it would land where it is (or over itself).
 */
export function partDropTarget(parts: readonly PartLike[], arcs: readonly Ordered[], movingId: string, over: PartDropOver): { index: number; arcId: string | undefined } | undefined {
  const moving = parts.find(p => p.id === movingId)
  if (!moving) return undefined
  const known = new Set(arcs.map(a => a.id))
  const arcOf = (p: PartLike) => (p.arcId != null && known.has(p.arcId) ? p.arcId : undefined)
  let target: { index: number; arcId: string | undefined }
  if ('partId' in over) {
    if (over.partId === movingId) return undefined
    const o = parts.find(p => p.id === over.partId)
    if (!o) return undefined
    const siblings = partsOfArc(parts.filter(p => p.id !== movingId), arcs, arcOf(o))
    target = { index: siblings.findIndex(p => p.id === o.id) + (over.after ? 1 : 0), arcId: arcOf(o) }
  } else {
    if (!known.has(over.arcId)) return undefined
    target = { index: 0, arcId: over.arcId }
  }
  const home = partsOfArc(parts, arcs, arcOf(moving)).findIndex(p => p.id === movingId)
  return target.arcId === arcOf(moving) && target.index === home ? undefined : target
}
