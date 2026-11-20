// A Part's storyline as a graph (docs/story-and-npcs-plan.md, step 7): its events are cards on a blank canvas the size
// of the Location map's sketch, at `StoryEvent.pos` (0-1 of the canvas, as a pin's `mapPos`), and its "leads to" links
// are lines between them, or stubs to events in other Parts. Events without a position stand in a grid in storyline
// order until one is moved (its position is saved then). Shared by the renderer's graph and its tests.

import type { ConnectionArc, EventLink, StoryEvent } from './types'
import { partLabel, type PartInfo } from './story'

/** The canvas, in its own pixels (the Location map's blank sketch: arcs are worked out in them). */
export const STORY_CANVAS = { w: 1200, h: 900 }

type Pt = { x: number; y: number }

/** The grid events without a position stand in: three across (room for a card and a link between), a row every fifth of the canvas's height. */
const GRID_COLUMNS = 3
const GRID_TOP = 0.1
const GRID_ROW = 0.2

/** The `index`th cell of the grid (0-1 of the canvas): left to right, then down. */
export function gridPos(index: number): Pt {
  const col = index % GRID_COLUMNS, row = Math.floor(index / GRID_COLUMNS)
  return { x: (col + 0.5) / GRID_COLUMNS, y: GRID_TOP + row * GRID_ROW }
}

/**
 * Where each of a Part's events shows: its own position, else the grid cell of its place in the storyline (`events` in
 * storyline order). The cell goes by its place among all the Part's events, so an event moved (given a position) never
 * moves the others.
 */
export function eventPositions<E extends Pick<StoryEvent, 'id' | 'pos'>>(events: readonly E[]): Map<string, Pt> {
  return new Map(events.map((e, i) => [e.id, e.pos ?? gridPos(i)]))
}

/** What a Part's graph draws of the links: lines between two of its events, stubs to events elsewhere. */
export interface StorylineLinks<L, E> {
  lines: { link: L; a: E; b: E }[]
  /** `near` is this Part's, `far` another Part's (or in none); `out`: the link leads from `near` to `far`. */
  stubs: { link: L; near: E; far: E; out: boolean }[]
}

/** The links of a Part's graph: `here` its events, `events` every event (to find the far ends). */
export function storylineLinks<L extends Pick<EventLink, 'a' | 'b'>, E extends Pick<StoryEvent, 'id'>>(links: readonly L[], here: readonly E[], events: readonly E[]): StorylineLinks<L, E> {
  const mine = new Map(here.map(e => [e.id, e]))
  const all = new Map(events.map(e => [e.id, e]))
  const out: StorylineLinks<L, E> = { lines: [], stubs: [] }
  for (const link of links) {
    if (link.a === link.b) continue
    const a = mine.get(link.a), b = mine.get(link.b)
    if (a && b) out.lines.push({ link, a, b })
    else if (a && all.has(link.b)) out.stubs.push({ link, near: a, far: all.get(link.b)!, out: true })
    else if (b && all.has(link.a)) out.stubs.push({ link, near: b, far: all.get(link.a)!, out: false })
  }
  return out
}

/** A stub's words: "Part 3 · 1 The flooded undercroft", or "from …" for a link coming in. */
export function stubText(far: Pick<StoryEvent, 'number' | 'name'>, part: Pick<PartInfo, 'number'> | undefined, out: boolean): string {
  const text = `${part ? partLabel(part) : 'No part'} · ${[far.number, far.name || 'Unnamed event'].filter(Boolean).join(' ')}`
  return out ? text : `from ${text}`
}

/**
 * Where a ray from a card's centre along `dir` (a unit vector) leaves the card (`half`: half its width and height):
 * where a stub starts.
 */
export function rectExit(centre: Pt, half: { w: number; h: number }, dir: Pt): Pt {
  const s = Math.min(dir.x ? half.w / Math.abs(dir.x) : Infinity, dir.y ? half.h / Math.abs(dir.y) : Infinity)
  return { x: centre.x + dir.x * s, y: centre.y + dir.y * s }
}

/** Whether a point is on a card (`half` its half size, round `centre`). */
export const inRect = (centre: Pt, half: { w: number; h: number }) => (at: Pt) => Math.abs(at.x - centre.x) < half.w && Math.abs(at.y - centre.y) < half.h

/** A link the other way round, its arc kept in place (the arc's point is relative to a→b). */
export function reversedLink<L extends Pick<EventLink, 'a' | 'b' | 'arc'>>(l: L): L {
  const arc: ConnectionArc | undefined = l.arc && { along: 1 - l.arc.along, across: -l.arc.across }
  return { ...l, a: l.b, b: l.a, arc }
}

/** A box in the canvas's pixels. */
export interface Bounds { x0: number; y0: number; x1: number; y1: number }

/**
 * What the graph draws, in the canvas's pixels: each card round its centre (`at`, pixels; `half` its half size at scale
 * 1), grown by `reach` on every side for a card with stubs (they may point any way). Null for no cards.
 */
export function contentBounds(cards: readonly { at: Pt; half: { w: number; h: number }; reach?: number }[]): Bounds | null {
  if (!cards.length) return null
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const { at, half, reach = 0 } of cards) {
    b.x0 = Math.min(b.x0, at.x - half.w - reach); b.x1 = Math.max(b.x1, at.x + half.w + reach)
    b.y0 = Math.min(b.y0, at.y - half.h - reach); b.y1 = Math.max(b.y1, at.y + half.h + reach)
  }
  return b
}

/**
 * The view framing `b` in a box (`margin` screen pixels clear on every side), centred, at most at `max` (1: a small
 * storyline shows at actual size, a large one shrinks to fit). A view as the map's: `x`, `y` where the canvas's top left
 * shows, `scale` screen pixels per canvas pixel.
 */
export function fitBounds(box: { w: number; h: number }, b: Bounds, margin: number, max = 1): { scale: number; x: number; y: number } {
  const w = Math.max(1, b.x1 - b.x0), h = Math.max(1, b.y1 - b.y0)
  const scale = Math.max(0.01, Math.min(max, (box.w - 2 * margin) / w, (box.h - 2 * margin) / h))
  return { scale, x: box.w / 2 - (b.x0 + b.x1) / 2 * scale, y: box.h / 2 - (b.y0 + b.y1) / 2 * scale }
}
