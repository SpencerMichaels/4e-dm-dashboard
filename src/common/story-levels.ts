// The level of everything in the story (docs/story-and-npcs-plan.md, Revision 2). Parts carry no level: levels come from
// optional level marks ("Level N from here"), as books' Advancement Tracks print them, on an event (it and what follows
// it in its Part's storyline), on a place (its subtree) and on a Part (from its start). Nothing is stored per encounter,
// quest or treasure. `levelOf(x)`, with the level's source:
//
//   1. a mark on its event or place;
//   2. for a place, a mark on a place holding it; for an event, the latest event mark before it in its Part's storyline;
//   3. the entry level of its Part (an event's Part; a place's Part, inherited down the tree; an unplaced encounter's,
//      quest's or treasure's own `partId`). A Part's entry level is its own mark, else the latest mark before its first
//      event in reading order (event marks in earlier Parts, and place marks of places whose Part is earlier: by the end
//      of a Part its marked places have been reached, so the highest of them counts there), else its Arc's start (the
//      previous Arc's `endLevel`, else the level in effect there, else the adventure's start);
//   4. the adventure's start level.
//
// Reading order is Arc order, then Part order within the Arc (Parts in no Arc after every Arc), then event number. An
// encounter takes its event's level, else its place's, else its own Part's; a quest its event's, else its Part's; a
// treasure its quest's, else its event's, else its place's (an NPC's it carries: where the NPC is now), else its Part's. Marks are never refused: one lower than the
// level already in effect, or a place marked lower than a place holding it, is reported as a warning. An event with a
// When and no mark of its own follows the party (it is fought at the party's level at run time); what takes its level
// from such an event carries the flag. Pure and shared by main and the renderer.

import type { Adventure, Arc, Encounter, Location, Npc, Part, Quest, StoryEvent, Treasure } from './types'

const clampLevel = (n: number) => Math.min(30, Math.max(1, Math.round(n)))
const isMark = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

type Ordered = { id: string; order: number }
const byOrder = (a: Ordered, b: Ordered) => a.order - b.order || a.id.localeCompare(b.id)

type Numbered = Pick<StoryEvent, 'number' | 'name'>
/** A number's leading integer ("2a" is 2; none: Infinity, after every numbered event). */
const numberValue = (n: string | undefined) => { const v = parseInt(n ?? '', 10); return isNaN(v) ? Infinity : v }

/** Storyline order within a Part: by number ("2" < "2a" < "10"), then by name. */
export function byNumber<E extends Numbered>(a: E, b: E): number {
  return numberValue(a.number) - numberValue(b.number)
    || (a.number ?? '').localeCompare(b.number ?? '', 'en', { numeric: true })
    || (a.name ?? '').localeCompare(b.name ?? '', 'en', { numeric: true })
}

type PartLike = Pick<Part, 'id' | 'order'> & { arcId?: string }

/**
 * The Parts in reading order: by their Arc's order, then their own order (ties by id); Parts in no Arc (or one that is
 * gone) after every Arc's.
 */
export function readingOrder<P extends PartLike>(parts: readonly P[], arcs: readonly Ordered[]): P[] {
  const rank = new Map([...arcs].sort(byOrder).map((a, i) => [a.id, i]))
  const r = (p: P) => (p.arcId != null && rank.has(p.arcId) ? rank.get(p.arcId)! : Infinity)
  return [...parts].sort((a, b) => r(a) - r(b) || byOrder(a, b))
}

/** Where a level comes from. */
export type LevelSource =
  | { kind: 'start' }
  /** The end of an Arc (its `endLevel`), starting the next one. */
  | { kind: 'arc'; arcId: string }
  | { kind: 'part'; partId: string }
  | { kind: 'event'; eventId: string }
  | { kind: 'place'; locationId: string }

export interface DerivedLevel {
  level: number
  source: LevelSource
  /** An event with a When and no mark of its own (or what takes its level from one): fought at the party's level. */
  followsParty?: boolean
}

export interface PartLevels {
  /** Its entry level. */
  entry: DerivedLevel
  /** The lowest and highest level of its entry, its events and its places ("Levels 2-3"). */
  min: number
  max: number
  /** Its number in reading order ("Part 2"). */
  number: number
}

export interface LevelWarning {
  on: 'event' | 'place' | 'part' | 'arc'
  id: string
  mark: number
  /** The level it is lower than. */
  inEffect: number
  /** Lower than the level already in effect, or (a place) lower than a place holding it. */
  reason: 'below-in-effect' | 'below-holder'
  /** Where the level it is lower than comes from. */
  from: LevelSource
}

type EventIn = Pick<StoryEvent, 'id' | 'partId' | 'number' | 'name'> & Partial<Pick<StoryEvent, 'levelMark' | 'when'>>
type PlaceIn = Pick<Location, 'id' | 'parentId' | 'partId'> & Partial<Pick<Location, 'levelMark'>>
type PartIn = PartLike & Partial<Pick<Part, 'levelMark'>>
type ArcIn = Ordered & Partial<Pick<Arc, 'endLevel'>>
type EncounterIn = Pick<Encounter, 'id'> & Partial<Pick<Encounter, 'eventId' | 'locationId' | 'partId'>>
type QuestIn = Pick<Quest, 'id'> & Partial<Pick<Quest, 'eventId' | 'partId'>>
type TreasureIn = Pick<Treasure, 'id'> & Partial<Pick<Treasure, 'questId' | 'eventId' | 'locationId' | 'npcId' | 'partId'>>
type NpcIn = Pick<Npc, 'id'> & Partial<Pick<Npc, 'locationId'>>

export interface StoryLevelsInput {
  adventure: Pick<Adventure, 'startLevel'> | null | undefined
  arcs?: readonly ArcIn[]
  parts?: readonly PartIn[]
  events?: readonly EventIn[]
  locations?: readonly PlaceIn[]
  encounters?: readonly EncounterIn[]
  quests?: readonly QuestIn[]
  treasures?: readonly TreasureIn[]
  /** The NPCs (an NPC has no level: the treasure it carries takes the level of where it is now). */
  npcs?: readonly NpcIn[]
}

export interface StoryLevels {
  /** The adventure's start level. */
  start: number
  /** Each Part's entry level and span, in reading order. */
  parts: Map<string, PartLevels>
  /** Each Arc's start (in Arc order) and its end when set. */
  arcs: Map<string, { start: DerivedLevel; end?: number }>
  events: Map<string, DerivedLevel>
  places: Map<string, DerivedLevel>
  encounters: Map<string, DerivedLevel>
  quests: Map<string, DerivedLevel>
  treasures: Map<string, DerivedLevel>
  warnings: LevelWarning[]
  /** The lowest and highest level anything derives (the start between them, or at one end). */
  minLevel: number
  maxLevel: number
  /** The level of a record of a kind, by id (the adventure's start when it is unknown). */
  levelOf: (kind: 'event' | 'place' | 'encounter' | 'quest' | 'treasure' | 'part', id: string | undefined) => DerivedLevel
  /** The level of any encounter, quest or treasure by its fields (one not in the maps: a new one, a combat's copy). */
  encounter: (e: Omit<EncounterIn, 'id'>) => DerivedLevel
  quest: (q: Omit<QuestIn, 'id'>) => DerivedLevel
  treasure: (t: Omit<TreasureIn, 'id'>) => DerivedLevel
  /** The warnings about one record's mark. */
  warningsOf: (id: string) => LevelWarning[]
}

let cache: { input: StoryLevelsInput; result: StoryLevels } | undefined
const KEYS = ['arcs', 'parts', 'events', 'locations', 'encounters', 'quests', 'treasures', 'npcs'] as const

/**
 * Every level in the adventure, computed once per change: the last result is returned while every list (and the
 * adventure's start level) is the same object as before.
 */
export function storyLevels(input: StoryLevelsInput): StoryLevels {
  if (cache && cache.input.adventure?.startLevel === input.adventure?.startLevel && KEYS.every(k => cache!.input[k] === input[k])) return cache.result
  const result = computeLevels(input)
  cache = { input, result }
  return result
}

function computeLevels(input: StoryLevelsInput): StoryLevels {
  const start = clampLevel(input.adventure?.startLevel ?? 1)
  const startLevel: DerivedLevel = { level: start, source: { kind: 'start' } }
  const arcs = [...(input.arcs ?? [])].sort(byOrder)
  const parts = readingOrder(input.parts ?? [], arcs)
  const events = input.events ?? []
  const locations = input.locations ?? []
  const partIds = new Set(parts.map(p => p.id))
  const warnings: LevelWarning[] = []
  const warn = (w: LevelWarning) => warnings.push(w)

  // Each place's Part, inherited down the tree (a loop in bad data stops the walk).
  const placeById = new Map(locations.map(l => [l.id, l]))
  const placePart = new Map<string, string | undefined>()
  for (const l of locations) {
    const seen = new Set<string>()
    let x: PlaceIn | undefined = l
    let found: string | undefined
    while (x && !seen.has(x.id)) {
      if (x.partId) { found = x.partId; break }
      seen.add(x.id)
      x = x.parentId ? placeById.get(x.parentId) : undefined
    }
    placePart.set(l.id, found && partIds.has(found) ? found : undefined)
  }
  const markedPlacesOf = new Map<string, PlaceIn[]>()
  for (const l of locations) {
    const p = placePart.get(l.id)
    if (p && isMark(l.levelMark)) markedPlacesOf.set(p, [...(markedPlacesOf.get(p) ?? []), l])
  }
  const eventsOf = new Map<string, EventIn[]>()
  for (const e of events) if (e.partId && partIds.has(e.partId)) eventsOf.set(e.partId, [...(eventsOf.get(e.partId) ?? []), e])

  // The walk along reading order.
  const partLevels = new Map<string, PartLevels>()
  const arcLevels = new Map<string, { start: DerivedLevel; end?: number }>()
  const eventLevels = new Map<string, DerivedLevel>()
  let current = startLevel
  let number = 0
  const arcRank = new Map(arcs.map((a, i) => [a.id, i]))
  const groups: { arc?: ArcIn; parts: PartIn[] }[] = [
    ...arcs.map(arc => ({ arc, parts: parts.filter(p => p.arcId === arc.id) })),
    { parts: parts.filter(p => p.arcId == null || !arcRank.has(p.arcId)) },
  ]
  let previousArc: ArcIn | undefined
  for (const group of groups) {
    // An Arc starts at the previous Arc's end, else at the level in effect there.
    if (previousArc && isMark(previousArc.endLevel)) current = { level: clampLevel(previousArc.endLevel), source: { kind: 'arc', arcId: previousArc.id } }
    if (group.arc) arcLevels.set(group.arc.id, { start: current, ...(isMark(group.arc.endLevel) ? { end: clampLevel(group.arc.endLevel) } : {}) })
    for (const part of group.parts) {
      number++
      if (isMark(part.levelMark)) {
        const mark = clampLevel(part.levelMark)
        if (mark < current.level) warn({ on: 'part', id: part.id, mark, inEffect: current.level, reason: 'below-in-effect', from: current.source })
        current = { level: mark, source: { kind: 'part', partId: part.id } }
      }
      const entry = current
      let min = entry.level, max = entry.level
      for (const e of [...(eventsOf.get(part.id) ?? [])].sort(byNumber)) {
        if (isMark(e.levelMark)) {
          const mark = clampLevel(e.levelMark)
          if (mark < current.level) warn({ on: 'event', id: e.id, mark, inEffect: current.level, reason: 'below-in-effect', from: current.source })
          current = { level: mark, source: { kind: 'event', eventId: e.id } }
          eventLevels.set(e.id, current)
        } else eventLevels.set(e.id, e.when?.trim() ? { ...current, followsParty: true } : current)
        min = Math.min(min, current.level); max = Math.max(max, current.level)
      }
      partLevels.set(part.id, { entry, min, max, number })
      // By its end, its marked places have been reached: the highest of them counts from there on.
      for (const l of markedPlacesOf.get(part.id) ?? []) {
        const mark = clampLevel(l.levelMark!)
        if (mark > current.level) current = { level: mark, source: { kind: 'place', locationId: l.id } }
      }
    }
    if (group.arc) {
      // An Arc's end below the level in effect at its end (its last Part's) is a conflict, as a low mark is.
      const end = group.arc.endLevel
      if (isMark(end) && clampLevel(end) < current.level) warn({ on: 'arc', id: group.arc.id, mark: clampLevel(end), inEffect: current.level, reason: 'below-in-effect', from: current.source })
      previousArc = group.arc
    }
  }
  // Events in no Part: their own mark, else the start.
  for (const e of events) if (!eventLevels.has(e.id)) {
    eventLevels.set(e.id, isMark(e.levelMark) ? { level: clampLevel(e.levelMark), source: { kind: 'event', eventId: e.id } }
      : e.when?.trim() ? { ...startLevel, followsParty: true } : startLevel)
  }

  const entryOf = (partId: string | undefined): DerivedLevel | undefined => partId ? partLevels.get(partId)?.entry : undefined

  // Places: their own mark, else the nearest place holding them with one, else their Part's entry, else the start.
  const placeLevels = new Map<string, DerivedLevel>()
  for (const l of locations) {
    let holder: PlaceIn | undefined
    const seen = new Set<string>([l.id])
    for (let x = l.parentId ? placeById.get(l.parentId) : undefined; x && !seen.has(x.id); x = x.parentId ? placeById.get(x.parentId) : undefined) {
      seen.add(x.id)
      if (isMark(x.levelMark)) { holder = x; break }
    }
    const held: DerivedLevel | undefined = holder ? { level: clampLevel(holder.levelMark!), source: { kind: 'place', locationId: holder.id } } : undefined
    const inherited = held ?? entryOf(placePart.get(l.id)) ?? startLevel
    if (isMark(l.levelMark)) {
      const mark = clampLevel(l.levelMark)
      if (mark < inherited.level) warn({ on: 'place', id: l.id, mark, inEffect: inherited.level, reason: held ? 'below-holder' : 'below-in-effect', from: inherited.source })
      placeLevels.set(l.id, { level: mark, source: { kind: 'place', locationId: l.id } })
    } else placeLevels.set(l.id, inherited)
    const p = placePart.get(l.id)
    const pl = p ? partLevels.get(p) : undefined
    if (pl) { const lv = placeLevels.get(l.id)!.level; pl.min = Math.min(pl.min, lv); pl.max = Math.max(pl.max, lv) }
  }

  const ofEncounter = (e: Omit<EncounterIn, 'id'>): DerivedLevel =>
    (e.eventId ? eventLevels.get(e.eventId) : undefined) ?? (e.locationId ? placeLevels.get(e.locationId) : undefined) ?? entryOf(e.partId) ?? startLevel
  const ofQuest = (q: Omit<QuestIn, 'id'>): DerivedLevel =>
    (q.eventId ? eventLevels.get(q.eventId) : undefined) ?? entryOf(q.partId) ?? startLevel
  const questLevels = new Map((input.quests ?? []).map(q => [q.id, ofQuest(q)]))
  // An NPC has no level: what it carries is at the level of the place it is now (else the treasure's own Part's).
  const npcPlace = new Map((input.npcs ?? []).map(n => [n.id, n.locationId]))
  const ofTreasure = (t: Omit<TreasureIn, 'id'>): DerivedLevel => {
    const at = t.npcId ? npcPlace.get(t.npcId) : t.locationId
    return (t.questId ? questLevels.get(t.questId) : undefined) ?? (t.eventId ? eventLevels.get(t.eventId) : undefined)
      ?? (at ? placeLevels.get(at) : undefined) ?? entryOf(t.partId) ?? startLevel
  }
  const encounterLevels = new Map((input.encounters ?? []).map(e => [e.id, ofEncounter(e)]))
  const treasureLevels = new Map((input.treasures ?? []).map(t => [t.id, ofTreasure(t)]))

  const all = [startLevel, ...[...partLevels.values()].flatMap(p => [{ level: p.min }, { level: p.max }] as DerivedLevel[]), ...eventLevels.values(), ...placeLevels.values(),
    ...encounterLevels.values(), ...questLevels.values(), ...treasureLevels.values()]
  const minLevel = Math.min(...all.map(d => d.level))
  const maxLevel = Math.max(...all.map(d => d.level))
  const maps = { event: eventLevels, place: placeLevels, encounter: encounterLevels, quest: questLevels, treasure: treasureLevels }
  return {
    start, parts: partLevels, arcs: arcLevels, events: eventLevels, places: placeLevels, encounters: encounterLevels,
    quests: questLevels, treasures: treasureLevels, warnings, minLevel, maxLevel,
    levelOf: (kind, id) => (id ? kind === 'part' ? partLevels.get(id)?.entry : maps[kind].get(id) : undefined) ?? startLevel,
    encounter: ofEncounter, quest: ofQuest, treasure: ofTreasure,
    warningsOf: id => warnings.filter(w => w.id === id),
  }
}

/**
 * The level something is fought (or its generic DCs set) at: its derived level, or, for what follows the party (an event
 * with a When and no mark of its own), the active party's level now when there is one. Rewards still counts it at its
 * derived level.
 */
export const runLevel = (d: DerivedLevel, partyLevel: number | undefined): number =>
  d.followsParty && partyLevel != null ? partyLevel : d.level

/** Names for a source's text ("from Plague House basement"). */
export interface SourceNames {
  event?: (id: string) => string | undefined
  place?: (id: string) => string | undefined
  part?: (id: string) => string | undefined
  arc?: (id: string) => string | undefined
}

/** "start", "from Plague House basement", "from the end of Book 1". */
export function levelSourceText(source: LevelSource, names: SourceNames = {}): string {
  switch (source.kind) {
    case 'start': return 'start'
    case 'arc': return `from the end of ${names.arc?.(source.arcId) || 'the previous Arc'}`
    case 'part': return `from ${names.part?.(source.partId) || 'its Part'}`
    case 'event': return `from ${names.event?.(source.eventId) || 'an event'}`
    case 'place': return `from ${names.place?.(source.locationId) || 'a place'}`
  }
}

/** A new mark's level: one above the level in effect there. */
export const newMarkLevel = (inEffect: number): number => clampLevel(inEffect + 1)

/**
 * A mark's warning as a sentence: "Level 3 is below level 4, already in effect here (from Old Chapel)", or for a place
 * below a place holding it, "Level 2 is below level 4 of Harrowmere, which holds it". A warning only: the mark stays.
 */
export function markWarningText(w: LevelWarning, names: SourceNames = {}): string {
  if (w.reason === 'below-holder' && w.from.kind === 'place') {
    return `Level ${w.mark} is below level ${w.inEffect} of ${names.place?.(w.from.locationId) || 'the place holding it'}, which holds it: raise it, or remove the mark`
  }
  const from = w.from.kind === 'start' ? 'the adventure\'s start' : levelSourceText(w.from, names)
  return `Level ${w.mark} is below level ${w.inEffect}, already in effect here (${from}): raise it, or remove the mark`
}
