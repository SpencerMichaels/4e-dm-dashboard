// The story's events (docs/story-and-npcs-plan.md, step 6): each a node of its Part's storyline with a number ("1",
// "2a"), linked by "leads to" links (`EventLink`, a to b). Where an event happens is a location link in its notes
// (`[Old Chapel](location:<id>)`), never a parent, so a place's events are the events whose notes link it. Where the
// story is: the frontier, the events not done whose incoming events are all done, or that have a When (a trigger needs
// no incoming link); the current Part holds the first frontier event without a When. Shared by main and the renderer.

import type { EventLink, Location, PlayerCharacter, StoryEvent } from './types'
import { orderedParts, type PartInfo, type Story } from './story'
import { partyLocation } from './location-map'

type Numbered = Pick<StoryEvent, 'number'>

/** A number's leading integer ("2a" is 2; none: Infinity, after every numbered event). */
const numberValue = (n: string | undefined) => { const v = parseInt(n ?? '', 10); return isNaN(v) ? Infinity : v }

/** Storyline order within a Part: by number ("2" < "2a" < "10"), then by name. */
export function byNumber<E extends Numbered & Pick<StoryEvent, 'name'>>(a: E, b: E): number {
  return numberValue(a.number) - numberValue(b.number)
    || (a.number ?? '').localeCompare(b.number ?? '', 'en', { numeric: true })
    || a.name.localeCompare(b.name, 'en', { numeric: true })
}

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
 * Every event in story order: by its Part's place in the order (the "No part" events last), then by number. Parts are
 * given as `{ id, order }` records.
 */
export function storyOrder<E extends Pick<StoryEvent, 'partId' | 'number' | 'name'>>(events: readonly E[], parts: readonly { id: string; order: number }[]): E[] {
  const rank = new Map(orderedParts(parts).map((p, i) => [p.id, i]))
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
 * Where the story is: the Part holding the first frontier event without a When, in story order (Parts in order, then
 * numbers). Undefined when every such event is done, or sits in no Part.
 */
export function storyPart<P extends { id: string; order: number }>(story: Story<P>, events: readonly StoryEvent[], links: readonly Pick<EventLink, 'a' | 'b'>[]): PartInfo<P> | undefined {
  const first = storyOrder(frontier(events, links).filter(e => !e.when?.trim()), story.parts.map(p => p.part))[0]
  return story.byId(first?.partId)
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

/** The events whose notes link the place `locationId` (where they may happen), in storyline order within each Part. */
export function eventsAt<E extends Pick<StoryEvent, 'notes' | 'partId' | 'number' | 'name'>>(events: readonly E[], locationId: string, parts: readonly { id: string; order: number }[] = []): E[] {
  return storyOrder(events.filter(e => linksTo(e.notes, 'location', locationId)), parts)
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

// ─── Level-up marks ───

/** A milestone's mark: the level the party reaches after it, or `extra` for a second one in a Part (a warning). */
export type MilestoneMark = { level: number; extra?: boolean }

/**
 * The milestones of a Part's events (in storyline order) at `partLevel`: a Part is one level, and a milestone means
 * the party reaches the next Part's level after it, so the first reads `partLevel + 1` and any later one in the same
 * Part is `extra` (two level-ups in one Part), never a level past the next Part's.
 */
export function milestoneMarks(events: readonly Pick<StoryEvent, 'id' | 'milestone'>[], partLevel: number): Map<string, MilestoneMark> {
  const marks = new Map<string, MilestoneMark>()
  for (const e of events) if (e.milestone) marks.set(e.id, marks.size ? { level: partLevel + 1, extra: true } : { level: partLevel + 1 })
  return marks
}

// ─── Where the story is, on the Locations page ───

/**
 * The first place a frontier event links (its notes' first location link that still exists): the frontier events
 * without a When first, in story order (they say where the story is), then those with one. Undefined when none links one.
 */
export function frontierPlace(events: readonly StoryEvent[], links: readonly Pick<EventLink, 'a' | 'b'>[], parts: readonly { id: string; order: number }[],
  locations: readonly { id: string }[]): string | undefined {
  const known = new Set(locations.map(l => l.id))
  const ahead = frontier(events, links)
  const ordered = [...storyOrder(ahead.filter(e => !e.when?.trim()), parts), ...storyOrder(ahead.filter(e => !!e.when?.trim()), parts)]
  for (const e of ordered) for (const id of linkedIds(e.notes, 'location')) if (known.has(id)) return id
  return undefined
}

/**
 * Where the sidebar's Locations opens: the party's place (`partyLocation`), else the first place a frontier event
 * links (`frontierPlace`), else the top level (undefined).
 */
export function locationsStart(locations: readonly Location[], pcs: readonly PlayerCharacter[], events: readonly StoryEvent[],
  links: readonly Pick<EventLink, 'a' | 'b'>[], parts: readonly { id: string; order: number }[]): string | undefined {
  return partyLocation(locations, pcs) ?? frontierPlace(events, links, parts, locations)
}
