// The story's events (docs/story-and-npcs-plan.md, step 6): each a node of its Part's storyline with a number ("1",
// "2a"), linked by "leads to" links (`EventLink`, a to b). Where an event happens is its `where` (places the DM set,
// never a parent, never inferred from its notes' links, which are mentions), so a place's events are those whose
// `where` holds it or a place inside it. Where the
// story is: the frontier, the events not done whose incoming events are all done, or that have a When (a trigger needs
// no incoming link); the current Part holds the first frontier event without a When. Shared by main and the renderer.

import type { EventLink, Location, PlayerCharacter, StoryEvent } from './types'
import { orderedParts, type PartInfo, type Story } from './story'

/** Parts and Arcs as story order reads them (reading order: Arc order, then Part order). */
type PartOrder = { id: string; order: number; arcId?: string }
type ArcOrder = { id: string; order: number }
import { isWithin, partyLocation } from './location-map'
import { byNumber } from './story-levels'

/** Storyline order within a Part: by number ("2" < "2a" < "10"), then by name. */
export { byNumber }

/** The number after the highest plain number among the Part's events ("1" for none). `partId` undefined: the "No part" events. */
export function nextEventNumber(events: readonly Pick<StoryEvent, 'partId' | 'number'>[], partId: string | undefined): string {
  const used = events.filter(e => (e.partId ?? undefined) === partId).map(e => parseInt(e.number ?? '', 10)).filter(n => !isNaN(n))
  return String(Math.max(0, ...used) + 1)
}

/** The events of a Part in storyline order (`partId` undefined: those in no Part). */
export function eventsOfPart<E extends Pick<StoryEvent, 'partId' | 'number' | 'name'>>(events: readonly E[], partId: string | undefined): E[] {
  return events.filter(e => (e.partId ?? undefined) === partId).sort(byNumber)
}

/**
 * Every event in story order: by its Part's place in reading order (the "No part" events last), then by number. Parts
 * are given as `{ id, order, arcId }` records, ordered by `arcs`.
 */
export function storyOrder<E extends Pick<StoryEvent, 'partId' | 'number' | 'name'>>(events: readonly E[], parts: readonly PartOrder[], arcs: readonly ArcOrder[] = []): E[] {
  const rank = new Map(orderedParts(parts, arcs).map((p, i) => [p.id, i]))
  const r = (e: E) => (e.partId && rank.has(e.partId) ? rank.get(e.partId)! : Infinity)
  return [...events].sort((a, b) => r(a) - r(b) || byNumber(a, b))
}

/** The events leading to `id` (the `a` of each link to it that still exists). */
export function incomingEvents<E extends Pick<StoryEvent, 'id'>>(events: readonly E[], links: readonly Pick<EventLink, 'a' | 'b'>[], id: string): E[] {
  const from = new Set(links.filter(l => l.b === id && l.a !== id).map(l => l.a))
  return events.filter(e => from.has(e.id))
}

/** The frontier: the events not done whose incoming events are all done (none counts), or that have a When. */
export function frontier<E extends Pick<StoryEvent, 'id' | 'done' | 'when'>>(events: readonly E[], links: readonly Pick<EventLink, 'a' | 'b'>[]): E[] {
  return events.filter(e => !e.done && (!!e.when?.trim() || incomingEvents(events, links, e.id).every(x => x.done)))
}

/**
 * Where the story is: every Part holding a frontier event without a When (Parts may run side by side in play), in
 * reading order. A When event is left out: a trigger that may come at any time, it would pin its Part from the start.
 * Empty when every such event is done, or sits in no Part.
 */
export function storyParts<P extends { id: string; order: number }>(story: Story<P>, events: readonly StoryEvent[], links: readonly Pick<EventLink, 'a' | 'b'>[]): PartInfo<P>[] {
  const held = new Set(frontier(events, links).filter(e => !e.when?.trim()).map(e => e.partId).filter((id): id is string => !!id))
  // The story's Parts are in reading order already.
  return story.parts.filter(p => held.has(p.part.id))
}

/** The first Part where the story is (`storyParts`), where the sidebar's Story opens. */
export function storyPart<P extends { id: string; order: number }>(story: Story<P>, events: readonly StoryEvent[], links: readonly Pick<EventLink, 'a' | 'b'>[]): PartInfo<P> | undefined {
  return storyParts(story, events, links)[0]
}

/** Names for a short line: all of them up to `max` ("Part 2, Part 3"), else the first and how many more ("Part 2 +2"). */
export function shortList<T>(items: readonly T[], max = 2): { shown: T[]; more: number } {
  return items.length <= max ? { shown: [...items], more: 0 } : { shown: items.slice(0, 1), more: items.length - 1 }
}

// ─── Entity links in notes ───

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The ids a note links of one kind (`[Name](kind:id)`), in order, each once. */
export function linkedIds(markdown: string | undefined, kind: string): string[] {
  if (!markdown) return []
  const re = new RegExp(`\\]\\(${escape(kind)}:([^)\\s]+)\\)`, 'g')
  return [...new Set([...markdown.matchAll(re)].map(m => m[1]))]
}

/** Whether a note links `kind:id`. */
export const linksTo = (markdown: string | undefined, kind: string, id: string): boolean => linkedIds(markdown, kind).includes(id)

/** Where an event happens: its `where` places, each once, in its order (with `locations`: those that exist). */
export function whereOf(ev: Pick<StoryEvent, 'where'>, locations?: readonly { id: string }[]): string[] {
  const ids = [...new Set(ev.where ?? [])]
  return locations ? ids.filter(id => locations.some(l => l.id === id)) : ids
}

/** The events happening at `locationId` itself (their `where` holds it), in story order. */
export function eventsAt<E extends Pick<StoryEvent, 'where' | 'partId' | 'number' | 'name'>>(events: readonly E[], locationId: string, parts: readonly PartOrder[] = [], arcs: readonly ArcOrder[] = []): E[] {
  return storyOrder(events.filter(e => (e.where ?? []).includes(locationId)), parts, arcs)
}

/**
 * The events happening at `locationId` or in a place inside it, grouped by where (`at`): those at it first, then a
 * group per place inside it, in story order of their first event. An event is listed once: under `locationId` when
 * its `where` holds it, else under the first of its places inside it.
 */
export function eventsWithin<E extends Pick<StoryEvent, 'where' | 'partId' | 'number' | 'name'>>(events: readonly E[],
  locations: Parameters<typeof isWithin>[0], locationId: string, parts: readonly PartOrder[] = [], arcs: readonly ArcOrder[] = []): { at: string; events: E[] }[] {
  const groups = new Map<string, E[]>()
  for (const e of storyOrder(events, parts, arcs)) {
    const where = whereOf(e, locations)
    const at = where.includes(locationId) ? locationId : where.find(id => isWithin(locations, id, locationId))
    if (at) groups.set(at, [...(groups.get(at) ?? []), e])
  }
  return [...groups].map(([at, events]) => ({ at, events })).sort((x, y) => Number(x.at !== locationId) - Number(y.at !== locationId))
}

/** The places the events happen at (their `where`), in event order, each once (a Part's places). */
export function whereOfEvents(events: readonly Pick<StoryEvent, 'where'>[], locations?: readonly { id: string }[]): string[] {
  return [...new Set(events.flatMap(e => whereOf(e, locations)))]
}

/**
 * "Set Where from its links": the event's `where` with the places its notes link (that exist) added after it, for the
 * DM to trim. Undefined when that would change nothing.
 */
export function whereFromLinks(ev: Pick<StoryEvent, 'where' | 'notes'>, locations: readonly { id: string }[]): string[] | undefined {
  const now = ev.where ?? []
  const add = linkedIds(ev.notes, 'location').filter(id => locations.some(l => l.id === id) && !now.includes(id))
  return add.length ? [...now, ...add] : undefined
}

/**
 * The events whose `where` names a deleted place, with it replaced by `up` (the place that held it, where its
 * contents move), or dropped when there is none or `where` has it already. The changed events only.
 */
export function whereOnDelete<E extends Pick<StoryEvent, 'where'>>(events: readonly E[], id: string, up: string | undefined): E[] {
  return events.filter(e => e.where?.includes(id)).map(e => {
    const where = [...new Set(e.where!.map(x => x === id ? up : x).filter((x): x is string => !!x))]
    return { ...e, where: where.length ? where : undefined }
  })
}

/** A note with every link to `fromKind:id` made a link to `toKind:id` (the text is kept). */
export function repointLinks(markdown: string, fromKind: string, toKind: string, id: string): string {
  return markdown.split(`](${fromKind}:${id})`).join(`](${toKind}:${id})`)
}

/** The links an event takes with it when it is deleted: those from or to it. */
export const linksOfEvent = <L extends Pick<EventLink, 'a' | 'b'>>(links: readonly L[], id: string): L[] => links.filter(l => l.a === id || l.b === id)

/** "2a · Gutter Ambush" */
export const eventLabel = (e: Pick<StoryEvent, 'number' | 'name'>) => [e.number, e.name || 'Unnamed event'].filter(Boolean).join(' · ')

/** An encounter or treasure left in no event when its event is deleted: it keeps the event's Part as its own. */
export function unlinkFromEvent<T extends { eventId?: string; partId?: string; updatedAt: string }>(x: T, partId: string | undefined, at = new Date().toISOString()): T {
  const { eventId: _, ...rest } = x
  return { ...rest, ...(partId ? { partId } : {}), updatedAt: at } as T
}

// ─── What a Part's events link ───

/** The ids of one kind the events' notes link, in event order, each once (a Part's places, its NPCs). */
export function linkedByEvents(events: readonly Pick<StoryEvent, 'notes'>[], kind: string): string[] {
  return [...new Set(events.flatMap(e => linkedIds(e.notes, kind)))]
}

/** Whether `a` may lead to `b`: two events, no link from `a` to `b` yet. */
export const canLinkEvents = (links: readonly Pick<EventLink, 'a' | 'b'>[], a: string, b: string): boolean =>
  a !== b && !links.some(l => l.a === a && l.b === b)

/** A new "leads to" link from `a` to `b`. */
export const newEventLink = (id: string, a: string, b: string, at: string): EventLink => ({ id, a, b, createdAt: at, updatedAt: at })

// ─── Where the story is, on the Locations page ───

/**
 * The first place a frontier event happens at (its first `where` place that still exists): the frontier events without
 * a When first, in story order (they say where the story is), then those with one. Undefined when none has one. Links
 * in notes are mentions and never count.
 */
export function frontierPlace(events: readonly StoryEvent[], links: readonly Pick<EventLink, 'a' | 'b'>[], parts: readonly PartOrder[],
  locations: readonly { id: string }[], arcs: readonly ArcOrder[] = []): string | undefined {
  const known = new Set(locations.map(l => l.id))
  const ahead = frontier(events, links)
  const ordered = [...storyOrder(ahead.filter(e => !e.when?.trim()), parts, arcs), ...storyOrder(ahead.filter(e => !!e.when?.trim()), parts, arcs)]
  for (const e of ordered) for (const id of whereOf(e)) if (known.has(id)) return id
  return undefined
}

/**
 * Where the sidebar's Locations opens: the party's place (`partyLocation`), else the first place a frontier event
 * happens at (`frontierPlace`), else undefined: the adventure's root (its top level). A room among them opens on the
 * page holding it, selected (`pageFor` in location-tree.ts, the renderer's placeView).
 */
export function locationsStart(locations: readonly Location[], pcs: readonly PlayerCharacter[], events: readonly StoryEvent[],
  links: readonly Pick<EventLink, 'a' | 'b'>[], parts: readonly PartOrder[], arcs: readonly ArcOrder[] = []): string | undefined {
  return partyLocation(locations, pcs) ?? frontierPlace(events, links, parts, locations, arcs)
}
