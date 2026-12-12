// The play dashboard on Play (the "Play Dashboard and Theater Inserts" proposal, build step 4): location-first. A tab is
// a group of active PCs at one place and shows where they are and what can happen there. Tabs are derived from where
// the PCs are (`PlayerCharacter.locationId`), never from the story's frontier: any move anywhere reshapes them. What a
// tab keeps beyond its PCs and place (events pulled in, NPCs added to its cast) is saved in adventure.json (`play`).
// Pure, shared by main and the renderer; the renderer reads it through stores/play-store.ts.

import type { Connection, EventLink, Location, Npc, PlayerCharacter, StoryEvent } from './types'
import { ancestorsOf, parentOf } from './location-tree'
import { pcPlace, placeLabel, placesIn } from './location-map'
import { connectionsAt, liveConnections, otherEnd, parseEnd, spotEnd } from './location-connections'
import { linkedIds, storyOrder, whereOf } from './story-events'
import { companionsOf } from './npcs'
import { sameSpot, type Spot } from './map-exits'

/** A tab as saved: its group of PCs (party order), where they are, and what the DM added to it. */
export interface PlayTabRecord {
  id: string
  /** Its PCs' ids, in party order (none only while there are no active PCs). */
  pcs: string[]
  /** Where they are: their place, or the adventure's top level for PCs with none. */
  placeId: string
  /** The block of that place's map they stand on (`PlayerCharacter.blockId`: a passage); none in the place itself. */
  blockId?: string
  /** Story events pulled into this tab (the quick search), in the order they came. */
  pulled?: string[]
  /** NPCs added to its cast (the quick search). */
  cast?: string[]
  /**
   * A tab with no PCs, opened by the DM on a place (an event set there, a place from the quick search): kept until the
   * DM closes it (×) or PCs arrive there (they join it, and it is an ordinary tab).
   */
  noPcs?: true
  /** What players see for it (@common/play-player): main's alone, kept with the tab and gone with it. */
  player?: import('./play-player').TabPlayer
}

/** The dashboard's saved state (`Adventure.play`): its tabs, and the notes pinned for every tab. */
export interface PlayState {
  tabs: PlayTabRecord[]
  /** Notes pinned for quick access (the Notes panel's pin), in the order pinned; shared by every tab. */
  pins?: PlayNote[]
}

// ── Notes: what the Notes panel shows, pins and recently viewed ─────────────────────────────────────────────────────

/**
 * Something the Notes panel shows: an event, an NPC's pane, a place opened for reference, a PC's sheet, or an
 * encounter creature's stat block (its id "<encounterId>:<row index>").
 */
export interface PlayNote { kind: 'event' | 'npc' | 'place' | 'pc' | 'creature'; id: string }

export const sameNote = (a: PlayNote | undefined, b: PlayNote | undefined) => !!a && !!b && a.kind === b.kind && a.id === b.id

/** How many recently viewed notes a tab remembers. */
export const RECENT_NOTES = 8

/** The pins with `note` pinned (at the end) or, pinned already, unpinned. */
export function togglePin(pins: readonly PlayNote[] | undefined, note: PlayNote): PlayNote[] {
  const list = pins ?? []
  return list.some(p => sameNote(p, note)) ? list.filter(p => !sameNote(p, note)) : [...list, { kind: note.kind, id: note.id }]
}

/** The pins without `note`. */
export const unpin = (pins: readonly PlayNote[] | undefined, note: PlayNote): PlayNote[] => (pins ?? []).filter(p => !sameNote(p, note))

/** What a note may name: the adventure's records, by id (an encounter with its creature rows). */
export interface NoteWorld {
  events: readonly { id: string }[]
  npcs: readonly { id: string }[]
  locations: readonly { id: string }[]
  pcs: readonly { id: string }[]
  encounters: readonly { id: string; creatures: readonly unknown[] }[]
}

/** The thing a note shows still exists (a creature: its encounter, with a row at its index). */
export function noteExists(note: PlayNote, world: NoteWorld): boolean {
  const has = (list: readonly { id: string }[]) => list.some(x => x.id === note.id)
  switch (note.kind) {
    case 'event': return has(world.events)
    case 'npc': return has(world.npcs)
    case 'place': return has(world.locations)
    case 'pc': return has(world.pcs)
    case 'creature': {
      const at = note.id.lastIndexOf(':')
      const enc = world.encounters.find(e => e.id === note.id.slice(0, at))
      const i = Number(note.id.slice(at + 1))
      return !!enc && Number.isInteger(i) && i >= 0 && i < enc.creatures.length
    }
  }
  return false
}

/** The pins whose things still exist (pins of deleted things drop out). */
export const livePins = (pins: readonly PlayNote[] | undefined, world: NoteWorld): PlayNote[] => (pins ?? []).filter(p => noteExists(p, world))

/** A tab's recently viewed notes after viewing `note`: newest first, each once, at most RECENT_NOTES. */
export const withRecent = (recent: readonly PlayNote[] | undefined, note: PlayNote): PlayNote[] =>
  [{ kind: note.kind, id: note.id }, ...(recent ?? []).filter(r => !sameNote(r, note))].slice(0, RECENT_NOTES)

/**
 * A tab's Notes stack after showing `note` (2026-12-01). A preview (a list row clicked, its Enter or double click, j/k
 * moving the selection) replaces the top when the top is itself a preview, so clicking through rows leaves one entry
 * and Esc goes back to what was open before them; else it pushes. Anything else (a link, the quick search, a pin,
 * arriving) always pushes. The same note as the top stays one (opened any other way, it is no longer a preview); a
 * preview of the note just under a preview pops back to it. `preview` says whether the top is a preview now.
 */
export function withNote(notes: readonly PlayNote[], topIsPreview: boolean, note: PlayNote, preview: boolean, max = 20): { notes: PlayNote[]; preview: boolean } {
  const entry = { kind: note.kind, id: note.id }
  const top = notes[notes.length - 1]
  if (sameNote(top, note)) return { notes: [...notes], preview: topIsPreview && preview }
  if (preview && topIsPreview && top) {
    const under = notes.slice(0, -1)
    if (sameNote(under[under.length - 1], note)) return { notes: under, preview: false }
    return { notes: [...under, entry], preview: true }
  }
  return { notes: [...notes, entry].slice(-max), preview }
}

/**
 * A tab's Notes stack after its group moved to `placeId`: that place, opened for reference, "moves from Notes to Place"
 * (each such entry goes, so Notes shows what was under it); everything else stays.
 */
export const withoutArrivedPlace = (notes: readonly PlayNote[], placeId: string): PlayNote[] =>
  notes.filter(n => !(n.kind === 'place' && n.id === placeId))

/**
 * A place a PC left, and when (`PlayerCharacter.placeHistory`, newest first; main records it on every move); `blockId`
 * when it stood on a block of that place's map (a passage).
 */
export interface PlaceVisit { locationId: string; blockId?: string; left: string }

/** How many places a PC's history keeps. */
export const HISTORY_LENGTH = 20

type Place = Pick<Location, 'id' | 'parentId' | 'name' | 'key' | 'mapPos'> & Partial<Pick<Location, 'keyPrefix' | 'mapBlocks'>>

/** The block a PC (or NPC) stands on, when that block is still on the map of its place; else none (it is at the place). */
export function pcBlock(locations: readonly Pick<Location, 'id' | 'mapBlocks'>[], pc: Pick<PlayerCharacter, 'locationId' | 'blockId'>): string | undefined {
  if (!pc.blockId || !pc.locationId) return undefined
  return locations.find(l => l.id === pc.locationId)?.mapBlocks?.some(b => b.id === pc.blockId) ? pc.blockId : undefined
}

/**
 * PCs (or NPCs) on a block that is no longer on their place's map (deleted, or not found again by Find rooms), each
 * without it: they are at that place. Main saves them after a map's blocks change and when an adventure opens.
 */
export function offGoneBlocks<T extends Pick<PlayerCharacter, 'locationId' | 'blockId'>>(people: readonly T[], locations: readonly Pick<Location, 'id' | 'mapBlocks'>[]): T[] {
  return people.filter(p => p.blockId && !pcBlock(locations, p)).map(p => { const { blockId: _gone, ...rest } = p; return rest as T })
}

/** Where a PC stands: its place (if it still exists) and its block (if still on that place's map). */
export function pcSpot(locations: readonly Place[], pc: Pick<PlayerCharacter, 'locationId' | 'blockId'>): Spot | undefined {
  const placeId = pcPlace(locations, pc)
  if (!placeId) return undefined
  const blockId = pcBlock(locations, pc)
  return blockId ? { placeId, blockId } : { placeId }
}

/**
 * A PC's history after a move from `from` to `to` (newest first, each place or block once, at most HISTORY_LENGTH):
 * `from` goes first, with the block it stood on (`fromBlock`). Unchanged when it doesn't move or came from nowhere.
 */
export function withVisit(history: readonly PlaceVisit[] | undefined, from: string | undefined, to: string | undefined, at: string, fromBlock?: string, toBlock?: string): PlaceVisit[] | undefined {
  if (!from || (from === to && (fromBlock ?? '') === (toBlock ?? ''))) return history ? [...history] : undefined
  const same = (v: PlaceVisit) => v.locationId === from && (v.blockId ?? '') === (fromBlock ?? '')
  return [{ locationId: from, ...(fromBlock && { blockId: fromBlock }), left: at }, ...(history ?? []).filter(v => !same(v))].slice(0, HISTORY_LENGTH)
}

/**
 * The places to reveal when PCs move (main, on every PC move): each active PC that moved to a place reveals it and every
 * place holding it, up to but not the adventure's root, so the way to them shows on each map; one that moved onto a
 * block (a passage) reveals that block too (on the map of its place, which it reveals as a place it is in). Never hides
 * anything. Those already revealed are left out, so a second move changes nothing. Inactive PCs reveal nothing (nor do
 * NPCs, whose moves never come here).
 */
export function revealedByMove<L extends Pick<Location, 'id' | 'name' | 'parentId' | 'revealed'> & Partial<Pick<Location, 'mapBlocks'>>>(
  locations: readonly L[], moved: readonly Pick<PlayerCharacter, 'active' | 'locationId' | 'blockId'>[], rootId: string | undefined,
): L[] {
  const out = new Map<string, L>()
  for (const pc of moved) {
    if (pc.active === false || !pc.locationId) continue
    if (!locations.some(l => l.id === pc.locationId)) continue
    const here = locations.find(l => l.id === pc.locationId)!
    for (const l of [...ancestorsOf(locations, here.id), here]) {
      if (l.id === rootId || !parentOf(locations, l) || l.revealed) continue
      out.set(l.id, { ...(out.get(l.id) ?? l), revealed: true })
    }
    const holder = out.get(here.id) ?? here
    if (pc.blockId && holder.mapBlocks?.some(b => b.id === pc.blockId && !b.revealed)) {
      out.set(here.id, { ...holder, mapBlocks: holder.mapBlocks.map(b => b.id === pc.blockId ? { ...b, revealed: true } : b) })
    }
  }
  return [...out.values()]
}

/**
 * A group's history, newest first: the places (and blocks) its PCs left (each once, the latest leaving first), without
 * where they are now and without places (or blocks) that no longer exist. Its first is "Came from".
 */
export function groupHistory(pcs: readonly Pick<PlayerCharacter, 'placeHistory'>[], locations: readonly Pick<Location, 'id' | 'mapBlocks'>[], current: Spot | string): Spot[] {
  const now: Spot = typeof current === 'string' ? { placeId: current } : current
  const visits = pcs.flatMap(pc => pc.placeHistory ?? []).sort((a, b) => b.left.localeCompare(a.left))
  const out: Spot[] = []
  for (const v of visits) {
    const spot: Spot = v.blockId ? { placeId: v.locationId, blockId: v.blockId } : { placeId: v.locationId }
    const place = locations.find(l => l.id === v.locationId)
    if (!place || (v.blockId && !place.mapBlocks?.some(b => b.id === v.blockId))) continue
    if (!sameSpot(spot, now) && !out.some(o => sameSpot(o, spot))) out.push(spot)
  }
  return out
}

/** A group: its PCs and where they stand (a place, or a block of that place's map). */
export interface PcGroup { placeId: string; blockId?: string; pcs: string[] }

/** The active PCs grouped by where they stand (PCs with no place at `rootId`; a block apart from its place), in party order of their first PC. */
export function groupsOf(pcs: readonly Pick<PlayerCharacter, 'id' | 'locationId' | 'blockId'>[], locations: readonly Place[], rootId: string): PcGroup[] {
  const groups: PcGroup[] = []
  for (const pc of pcs) {
    const at = pcSpot(locations, pc) ?? { placeId: rootId }
    const g = groups.find(x => sameSpot(x, at))
    if (g) g.pcs.push(pc.id)
    else groups.push({ ...at, pcs: [pc.id] })
  }
  return groups
}

/**
 * The tabs for these groups, given the tabs before (`previous`). A tab keeps its id (and what was added to it) while
 * it keeps its PCs, by this rule: each previous tab goes to the group that stayed at its place and shares PCs with it,
 * else to the group holding most of its PCs; a group claimed by two tabs goes to the one that stayed at its place,
 * then to the one sharing more PCs with it, then to the earlier tab. So the PCs who stay keep the tab, a group moving
 * together takes its tab along, and PCs who rejoin another group close their tab (it goes to its `heirs`: the tab now
 * holding most of its PCs, for focus to follow). A group no tab claims joins the tab with no PCs at its place (`noPcs`,
 * opened by the DM: it becomes theirs, keeping its id and what it keeps), else opens a new tab after the others; both
 * are `opened` (focus goes there). A tab with no PCs that a group's tab reached (the whole group moved to its place) is
 * merged into that tab (`merged`, also in `heirs`): the PCs' tab keeps its id, and the pulled events and cast of both
 * (its own first). Other tabs with no PCs stay as they are until the DM closes them. With no active PCs, one tab with
 * none at the top level (not closable; a tab with no PCs there serves), beside the tabs with no PCs. `newId` names new
 * tabs.
 */
export function deriveTabs(groups: readonly PcGroup[], previous: readonly PlayTabRecord[], rootId: string, newId: () => string):
  { tabs: PlayTabRecord[]; opened: string[]; heirs: Record<string, string>; merged: Record<string, string> } {
  const own = previous.filter(t => !t.noPcs)
  const free = previous.filter(t => t.noPcs)
  if (!groups.length) {
    const keep = own[0]
    const base: PlayTabRecord[] = free.some(t => t.placeId === rootId) ? [] : [{ ...(keep ?? {}), id: keep?.id ?? newId(), pcs: [], placeId: rootId }]
    return { tabs: [...base, ...free.map(t => ({ ...t }))], opened: [], heirs: {}, merged: {} }
  }
  const pairs: { t: number; g: number; at: number; overlap: number }[] = []
  own.forEach((tab, t) => groups.forEach((group, g) => {
    const overlap = group.pcs.filter(id => tab.pcs.includes(id)).length
    const at = sameSpot(group, tab) ? 1 : 0
    // A tab without PCs (none were active) goes to a group at its place.
    if (overlap > 0 || (!tab.pcs.length && at)) pairs.push({ t, g, at, overlap })
  }))
  pairs.sort((a, b) => b.at - a.at || b.overlap - a.overlap || a.t - b.t || a.g - b.g)
  const tabOf = new Map<number, number>(), groupOf = new Map<number, number>()
  for (const p of pairs) {
    if (tabOf.has(p.g) || groupOf.has(p.t)) continue
    tabOf.set(p.g, p.t); groupOf.set(p.t, p.g)
  }
  // What each previous tab becomes, by id (one merged or closed: nothing).
  const out = new Map<string, PlayTabRecord>()
  own.forEach((tab, t) => {
    const g = groupOf.get(t)
    if (g !== undefined) out.set(tab.id, atSpot({ ...tab, pcs: [...groups[g].pcs] }, groups[g]))
  })
  const opened: PlayTabRecord[] = []
  const joined: string[] = []
  groups.forEach((group, g) => {
    if (tabOf.has(g)) return
    // A tab with no PCs is at a place, never on a block.
    const host = !group.blockId && free.find(t => t.placeId === group.placeId && !out.has(t.id))
    if (!host) { opened.push(atSpot({ id: newId(), pcs: [...group.pcs], placeId: group.placeId }, group)); return }
    const { noPcs: _was, ...rest } = host
    out.set(host.id, { ...rest, pcs: [...group.pcs], placeId: group.placeId })
    joined.push(host.id)
  })
  const union = (a: string[] | undefined, b: string[] | undefined) => {
    const all = [...a ?? [], ...(b ?? []).filter(x => !(a ?? []).includes(x))]
    return all.length ? all : undefined
  }
  const merged: Record<string, string> = {}
  for (const tab of free) {
    if (out.has(tab.id)) continue
    const into = [...out.values()].find(t => t.placeId === tab.placeId && !t.blockId)
    if (!into) { out.set(tab.id, { ...tab }); continue }
    merged[tab.id] = into.id
    const pulled = union(into.pulled, tab.pulled), cast = union(into.cast, tab.cast)
    if (pulled) into.pulled = pulled
    if (cast) into.cast = cast
  }
  const tabs = [...previous.flatMap(t => out.get(t.id) ?? []), ...opened]
  const heirs: Record<string, string> = { ...merged }
  for (const tab of own) {
    if (tabs.some(t => t.id === tab.id)) continue
    const best = [...tabs].sort((a, b) => b.pcs.filter(id => tab.pcs.includes(id)).length - a.pcs.filter(id => tab.pcs.includes(id)).length)[0]
    if (best) heirs[tab.id] = best.id
  }
  // A tab without PCs (none were active) gives way silently: its group is not "opened" by a move.
  const real = own.some(t => t.pcs.length)
  return { tabs, opened: real ? [...joined, ...opened.map(t => t.id)] : [], heirs, merged }
}

/**
 * The event to open when a tab's group arrives at a place (or a tab with no PCs opens on it): the one event happening
 * there (its `where` names the place: the Here band) that is not done, when there is exactly one; else none.
 */
export function arrivalEvent<E extends Pick<StoryEvent, 'id' | 'where' | 'done'>>(events: readonly E[], placeId: string, locations: readonly Place[]): E | undefined {
  const open = events.filter(e => !e.done && whereOf(e, locations).includes(placeId))
  return open.length === 1 ? open[0] : undefined
}

/** The tabs with one on `placeId`: the tab already there, else a new tab with no PCs (`newId`) at the end. */
export function withPlaceTab(tabs: readonly PlayTabRecord[], placeId: string, newId: () => string): { tabs: PlayTabRecord[]; id: string; created: boolean } {
  const there = tabs.find(t => t.placeId === placeId && !t.blockId)
  if (there) return { tabs: [...tabs], id: there.id, created: false }
  const tab: PlayTabRecord = { id: newId(), pcs: [], placeId, noPcs: true }
  return { tabs: [...tabs, tab], id: tab.id, created: true }
}

/** The tabs without this one, when it has no PCs (only those close; else unchanged). */
export const withoutTab = (tabs: readonly PlayTabRecord[], id: string): PlayTabRecord[] => tabs.filter(t => !(t.id === id && t.noPcs))

/** Whether two saved tab lists say the same (ids, groups, places, additions, having no PCs). */
export function sameTabs(a: readonly PlayTabRecord[] | undefined, b: readonly PlayTabRecord[] | undefined): boolean {
  const norm = (ts: readonly PlayTabRecord[] | undefined) => JSON.stringify((ts ?? []).map(t => [t.id, t.pcs, t.placeId, t.blockId ?? null, t.pulled ?? [], t.cast ?? [], !!t.noPcs]))
  return norm(a) === norm(b)
}

/** What a block is called (it has no name: floor no place has, a corridor, a hall no key names). */
export const BLOCK_NAME = 'Passage'

/**
 * A tab's name: its PCs, then its place as a reference ("Brannoc, Vela · Sitting Room (A8)"); on a block of a place's
 * map, the place then "Passage" ("Brannoc · House of Night · Passage").
 */
export function tabName(tab: Pick<PlayTabRecord, 'pcs' | 'placeId' | 'blockId'>, pcs: readonly Pick<PlayerCharacter, 'id' | 'name'>[], locations: readonly Place[]): string {
  const names = tab.pcs.map(id => pcs.find(p => p.id === id)?.name || '?')
  const place = locations.find(l => l.id === tab.placeId)
  const where = (place ? placeLabel(place, locations) : 'Nowhere') + (tab.blockId ? ` · ${BLOCK_NAME}` : '')
  return names.length ? `${names.join(', ')} · ${where}` : where
}

/** A tab at a spot: its place, and its block or none. */
function atSpot<T extends PlayTabRecord>(tab: T, spot: Spot): T {
  const { blockId: _was, ...rest } = tab
  return { ...rest, placeId: spot.placeId, ...(spot.blockId && { blockId: spot.blockId }) } as T
}

type EventLike = Pick<StoryEvent, 'id' | 'where' | 'partId' | 'number' | 'name' | 'notes' | 'done'>
type PartOrder = { id: string; order: number; arcId?: string }

/**
 * Why an event is in a tab's Events, strongest first: it happens here, it was pulled in, it happens in a place holding
 * this one (Around), it is next to one of the first two (or to the event open in Notes) in the story, it happens at a
 * Nearby place.
 */
export type EventBand = 'here' | 'pulled' | 'around' | 'next' | 'nearby'

export const EVENT_BANDS: { band: EventBand; label: string }[] = [
  { band: 'here', label: 'Here' },
  { band: 'pulled', label: 'Pulled in' },
  { band: 'around', label: 'Around' },
  { band: 'next', label: 'Next' },
  { band: 'nearby', label: 'Nearby' },
]

/**
 * A row of a tab's Events: the event, its band, and for a Nearby one the Nearby place it happens at (`at`, with that
 * place's Nearby kind: a place directly inside reads by its name alone); for an Around one the place holding the tab's
 * place that it happens in (`at`, no kind).
 */
export interface TabEvent<E> { event: E; band: EventBand; pulled: boolean; at?: string; atKind?: NearbyKind }

/**
 * What can happen here, only what is near (2026-12-01: the DM found a manor listing the whole plot through its rooms'
 * rooms): Here, the events whose `where` names the tab's place itself; Pulled in, those the quick search pulled into
 * the tab; Around (2026-12-01), those whose `where` names a place holding the tab's place (its parent, its parent's
 * parent, ..., never the adventure's top level, `rootId`: an event anywhere in the manor shows in each of its rooms;
 * `at` is the nearest such place); Next, those a "leads to" link joins to an event here, a pulled one or the one open
 * in Notes (`open`); Nearby, those whose `where` names a place in the tab's Nearby list (`tabNearby`; `at` is the
 * first of them in that list's order). Never the events of places nested deeper. Each event once, in its strongest band; story order (Part,
 * then number) within a band.
 */
export function tabEvents<E extends EventLike>(events: readonly E[], input: {
  locations: readonly Place[]
  placeId: string
  /** The adventure's top level: never an Around place. */
  rootId?: string
  pulled?: readonly string[]
  /** The event open in Notes. */
  open?: string
  links?: readonly Pick<EventLink, 'a' | 'b'>[]
  /** The tab's Nearby places (tabNearby), strongest first. */
  nearby?: readonly Pick<NearbyRow, 'id' | 'kind'>[]
  parts?: readonly PartOrder[]
  arcs?: readonly { id: string; order: number }[]
}): TabEvent<E>[] {
  const { locations, placeId, pulled = [], links = [], nearby = [], parts = [], arcs = [] } = input
  const rows = new Map<string, TabEvent<E>>()
  const add = (event: E | undefined, row: Omit<TabEvent<E>, 'event'>) => { if (event && !rows.has(event.id)) rows.set(event.id, { event, ...row }) }
  const ordered = storyOrder(events, parts, arcs)
  for (const e of ordered) if (whereOf(e, locations).includes(placeId)) add(e, { band: 'here', pulled: false })
  for (const id of pulled) add(events.find(e => e.id === id), { band: 'pulled', pulled: true })
  const seeds = new Set([...rows.keys(), ...(input.open ? [input.open] : [])])
  // The places holding this one, nearest first (not the top level).
  const holders = ancestorsOf(locations, placeId).filter(l => l.id !== input.rootId).map(l => l.id).reverse()
  if (holders.length) for (const e of ordered) {
    const where = whereOf(e, locations)
    const at = holders.find(h => where.includes(h))
    if (at) add(e, { band: 'around', pulled: false, at })
  }
  const next = new Set(links.flatMap(l => seeds.has(l.a) ? [l.b] : seeds.has(l.b) ? [l.a] : []))
  for (const e of ordered) if (next.has(e.id)) add(e, { band: 'next', pulled: false })
  for (const e of ordered) {
    const where = whereOf(e, locations)
    const near = nearby.find(n => where.includes(n.id))
    if (near) add(e, { band: 'nearby', pulled: false, at: near.id, atKind: near.kind })
  }
  const rank = new Map(ordered.map((e, i) => [e.id, i]))
  const band = (b: EventBand) => EVENT_BANDS.findIndex(x => x.band === b)
  return [...rows.values()].sort((a, b) => band(a.band) - band(b.band) || rank.get(a.event.id)! - rank.get(b.event.id)!)
}

/** A row of a tab's Cast, with why it is there: its strongest reason, a word or two (its tooltip). */
export type CastRow =
  /** `companion`: going with one of the tab's PCs (`Npc.with`), in its own band. */
  | { kind: 'npc'; id: string; why: string; added: boolean; companion?: boolean }
  /** An encounter row that is not an NPC: `encounterId` and its index among the encounter's creatures. */
  | { kind: 'creature'; encounterId: string; index: number; count: number; why: string }
  | { kind: 'pc'; id: string; why: string }

/** How strong a Cast reason is (lower: stronger): here (no word: everyone in Cast is here), Mentioned, Encounter, Added. */
const WHY_WORDS = ['Mentioned', 'Encounter', 'Added']
const WHY_RANK = (why: string) => WHY_WORDS.includes(why) ? WHY_WORDS.indexOf(why) + 1 : 0

type EncounterLike = { id: string; creatures: { npcId?: string; count: number }[] }

/**
 * Who is in a tab's scene: the NPCs at its place now (not in a place inside it), those its notes and its events' notes
 * link, the NPCs and creatures of its encounters (the place's, and its pulled events'), the NPCs added to it; then
 * its PCs, then their companions (`Npc.with`: "With Brannoc"). Each once, with its strongest reason only (the DM: anything more was too much): none for those here
 * (Cast is the people here: never those of places inside it, 2026-12-01), "Mentioned" (linked in the place's or its events' notes),
 * "Encounter", "Added" (from the search); a creature "Encounter", a PC "This group".
 */
export function tabCast(input: {
  placeId: string
  locations: readonly Place[]
  npcs: readonly Pick<Npc, 'id' | 'name' | 'locationId' | 'with' | 'dead'>[]
  /** The tab's PCs' names, for a companion's reason ("With Brannoc"). */
  pcNames?: Readonly<Record<string, string>>
  /** The place's own notes (its description). */
  placeNotes: string
  /** The events whose named NPCs are in the scene: the one open in Notes and those pulled in. */
  events: readonly Pick<StoryEvent, 'id' | 'number' | 'name' | 'notes'>[]
  encounters: readonly EncounterLike[]
  pcs: readonly string[]
  added?: readonly string[]
}): CastRow[] {
  const { placeId, npcs } = input
  const rows: CastRow[] = []
  const npcRow = (id: string, why: string, added = false) => {
    if (!npcs.some(n => n.id === id)) return
    const row = rows.find((r): r is Extract<CastRow, { kind: 'npc' }> => r.kind === 'npc' && r.id === id)
    if (row) { if (WHY_RANK(why) < WHY_RANK(row.why)) row.why = why; row.added ||= added }
    else rows.push({ kind: 'npc', id, why, added })
  }
  for (const n of npcs) {
    if (!n.locationId) continue
    if (n.locationId === placeId) npcRow(n.id, '')
  }
  for (const id of linkedIds(input.placeNotes, 'npc')) npcRow(id, 'Mentioned')
  for (const e of input.events) for (const id of linkedIds(e.notes, 'npc')) npcRow(id, 'Mentioned')
  for (const e of input.encounters) e.creatures.forEach((c, index) => {
    if (c.npcId) npcRow(c.npcId, 'Encounter')
    else rows.push({ kind: 'creature', encounterId: e.id, index, count: c.count, why: 'Encounter' })
  })
  for (const id of input.added ?? []) npcRow(id, 'Added', true)
  for (const id of input.pcs) rows.push({ kind: 'pc', id, why: 'This group' })
  // Companions go with their PC: in their own band after the PCs, whatever else names them.
  for (const n of companionsOf(npcs, input.pcs)) {
    const i = rows.findIndex(r => r.kind === 'npc' && r.id === n.id)
    const added = i >= 0 && (rows[i] as Extract<CastRow, { kind: 'npc' }>).added
    if (i >= 0) rows.splice(i, 1)
    rows.push({ kind: 'npc', id: n.id, why: `With ${input.pcNames?.[n.with!] || 'the party'}`, added, companion: true })
  }
  return rows
}

/** Why a place is in Nearby; the first a place has puts it in its group. */
export type NearbyKind = 'came-from' | 'exit' | 'connection' | 'inside' | 'linked' | 'npc' | 'map'

/**
 * A Nearby row: a place (`id` its id), or a block of a place's map (`block`: where it is; `id` "block:<place>:<block>").
 * A block has no name: it reads "Passage".
 */
export interface NearbyRow { id: string; kind: NearbyKind; why: string[]; block?: Required<Spot> }

/** A Nearby row's id for a spot (a place's id, or a block's). */
export const nearbyId = (s: Spot) => s.blockId ? `block:${s.placeId}:${s.blockId}` : s.placeId

/** Where a Nearby row is. */
export const nearbySpot = (r: Pick<NearbyRow, 'id' | 'block'>): Spot => r.block ?? { placeId: r.id }

export const NEARBY_GROUPS: { kind: NearbyKind; label: string }[] = [
  { kind: 'came-from', label: 'Came from' },
  { kind: 'exit', label: 'Exits' },
  { kind: 'connection', label: 'Connected' },
  { kind: 'inside', label: 'Inside' },
  { kind: 'linked', label: 'Linked' },
  { kind: 'npc', label: 'Where the cast are' },
  { kind: 'map', label: 'Same map' },
]

/**
 * Where a tab's group can go next: first where it came from (its history's newest), then the exits of the area it
 * stands in on a battle map (the rooms and blocks it opens into, @common/map-exits), its place's connections, the
 * places inside it, the places its notes and its events' notes link (saying where: "In this place's notes", "In <event>"),
 * where its cast's NPCs are, and its neighbours on the same map. Each place (or block) once (in the group of its first
 * reason, with every reason), never where the group stands.
 */
export function tabNearby(input: {
  placeId: string
  /** The block of the place's map the group stands on. */
  blockId?: string
  locations: readonly Place[]
  connections: readonly Connection[]
  /** The group's history, newest first (groupHistory). */
  history: readonly (Spot | string)[]
  /** The exits of where the group stands (@common/map-exits `exitsOfSpot`). */
  exits?: readonly { spot: Spot; secret?: boolean; connection?: boolean }[]
  /** The place's notes (no `event`) and its events' notes (`event`: the event's name, for the reason). */
  notes: readonly { text: string; event?: string }[]
  /** The cast's NPCs (name and where they are). */
  castNpcs: readonly Pick<Npc, 'name' | 'locationId'>[]
}): NearbyRow[] {
  const { placeId, locations } = input
  const here: Spot = { placeId, ...(input.blockId && { blockId: input.blockId }) }
  const rows: NearbyRow[] = []
  const addSpot = (spot: Spot | string | undefined, kind: NearbyKind, why: string) => {
    if (!spot) return
    const s: Spot = typeof spot === 'string' ? { placeId: spot } : spot
    const place = locations.find(l => l.id === s.placeId)
    if (sameSpot(s, here) || (!s.blockId && s.placeId === placeId) || !place || (s.blockId && !place.mapBlocks?.some(b => b.id === s.blockId))) return
    const id = nearbyId(s)
    const row = rows.find(r => r.id === id)
    if (row) { if (!row.why.includes(why)) row.why.push(why) }
    else rows.push({ id, kind, why: [why], ...(s.blockId && { block: { placeId: s.placeId, blockId: s.blockId } }) })
  }
  const add = (id: string | undefined, kind: NearbyKind, why: string) => addSpot(id, kind, why)
  addSpot(input.history[0], 'came-from', 'Came from')
  for (const e of input.exits ?? []) addSpot(e.spot, 'exit', e.secret ? 'Secret way' : e.connection ? 'Connected' : 'Exit')
  // The connections of where it stands (its block's, when on one) and of its place.
  const live = liveConnections(input.connections, locations)
  for (const end of [...new Set([spotEnd(here), placeId])]) for (const c of connectionsAt(live, end, locations)) {
    addSpot(parseEnd(otherEnd(c, end, locations)), 'connection', [c.secret ? 'Secret way' : 'Connected', c.label && `via ${c.label}`].filter(Boolean).join(' '))
  }
  for (const l of placesIn(locations, placeId)) add(l.id, 'inside', 'Inside')
  // Where each link is: "In this place's notes", "In Entering the Mirror" (several events: the first and "+N").
  const linkedBy = new Map<string, { place: boolean; events: string[] }>()
  for (const n of input.notes) for (const id of linkedIds(n.text, 'location')) {
    const by = linkedBy.get(id) ?? { place: false, events: [] }
    if (n.event === undefined) by.place = true
    else if (!by.events.includes(n.event)) by.events.push(n.event)
    linkedBy.set(id, by)
  }
  for (const [id, by] of linkedBy) {
    if (by.place) add(id, 'linked', "In this place's notes")
    if (by.events.length) add(id, 'linked', `In ${by.events[0]}${by.events.length > 1 ? ` +${by.events.length - 1}` : ''}`)
  }
  for (const n of input.castNpcs) add(n.locationId, 'npc', `${n.name || 'An NPC'} is there`)
  const herePlace = locations.find(l => l.id === placeId)
  const parent = herePlace ? parentOf(locations, herePlace) : undefined
  if (parent) for (const l of placesIn(locations, parent)) add(l.id, 'map', 'Same map')
  return rows
}

/** The map that shows a tab's place: its own (when it has one), else the one holding it (the closest place up with a map). */
export function mapHolder<L extends Place & Pick<Location, 'mapImageId' | 'mapSketch'>>(locations: readonly L[], placeId: string): { holderId: string; selectId?: string } | undefined {
  const place = locations.find(l => l.id === placeId)
  if (!place) return undefined
  if (place.mapImageId || place.mapSketch) return { holderId: place.id }
  const up = [...ancestorsOf(locations, placeId)].reverse().find(l => l.mapImageId || l.mapSketch)
  const parentId = parentOf(locations, place)
  // The place holding it shows it as a pin; a map further up shows the pin of the place holding it.
  if (up) return { holderId: up.id, selectId: up.id === parentId ? place.id : ancestorsOf(locations, placeId).find(l => parentOf(locations, l) === up.id)?.id ?? place.id }
  return parentId ? { holderId: parentId, selectId: place.id } : { holderId: place.id }
}
