// A Part's storyline as a graph (docs/story-and-npcs-plan.md, step 7): its events are cards on an unbounded canvas, at
// `StoryEvent.pos` (canvas units, any real numbers, negative too: since 2026-11-20; migration v3 converted the old 0-1
// fractions of a 1200x900 sheet), and its "leads to" links are lines between them, or stubs to events in other Parts.
// Events without a position stand in a grid in storyline order until one is moved (its position is saved then). Shared
// by the renderer's graph and its tests.

import type { ConnectionArc, EventLink, StoryEvent } from './types'
import { partLabel, type PartInfo } from './story'
import { arcPoint, curveTangent, stubDirections } from './location-connections'
import { lineCandidates, rectAt, stubCandidates, type Rect } from './label-placement'

/**
 * The canvas's unit square, as the map helpers' image size (`toScreen`, `toImage`, `arcPoint`, ...): positions are in
 * canvas units already, so they pass through unscaled.
 */
export const CANVAS_UNIT = { w: 1, h: 1 }

type Pt = { x: number; y: number }
type Half = { w: number; h: number }

/**
 * The grid events without a position stand in: three across, 400 apart (room for a card and a link between), a row
 * every 180, from (200, 90). These are the old 1200x900 sheet's grid cells, so a Part with some events moved before
 * migration v3 and some not looks as it did.
 */
const GRID_COLUMNS = 3
const GRID_X0 = 200, GRID_DX = 400
const GRID_Y0 = 90, GRID_DY = 180

/** The `index`th cell of the grid (canvas units): left to right, then down. */
export function gridPos(index: number): Pt {
  const col = index % GRID_COLUMNS, row = Math.floor(index / GRID_COLUMNS)
  return { x: GRID_X0 + col * GRID_DX, y: GRID_Y0 + row * GRID_DY }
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

/** A stub's length from its card's edge, its end ring's radius, and the gap before its label (canvas units). */
export const STUB = 34
export const STUB_RING = 5
export const STUB_LABEL_GAP = 5
/** The gap between a link's middle and its label. */
export const LINE_LABEL_GAP = 7

/** A box in canvas units. */
export interface Bounds { x0: number; y0: number; x1: number; y1: number }

/**
 * What the graph draws, in canvas units: each card round its centre (`at`; `half` its half size at scale 1), grown by
 * `reach` on every side, and any further boxes (`extra`: labels, rings, an arc's bulge). Null for no cards.
 */
export function contentBounds(cards: readonly { at: Pt; half: Half; reach?: number }[], extra: readonly Rect[] = []): Bounds | null {
  if (!cards.length) return null
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const { at, half, reach = 0 } of cards) {
    b.x0 = Math.min(b.x0, at.x - half.w - reach); b.x1 = Math.max(b.x1, at.x + half.w + reach)
    b.y0 = Math.min(b.y0, at.y - half.h - reach); b.y1 = Math.max(b.y1, at.y + half.h + reach)
  }
  for (const r of extra) {
    b.x0 = Math.min(b.x0, r.x); b.x1 = Math.max(b.x1, r.x + r.w)
    b.y0 = Math.min(b.y0, r.y); b.y1 = Math.max(b.y1, r.y + r.h)
  }
  return b
}


/**
 * The centre of the cards' bounds (canvas units), what stubs point away from: a property of the graph, not of the
 * view, so a pan or a zoom never swings a stub. The origin for no cards.
 */
export function cardsCentre(cards: readonly { at: Pt; half: Half }[]): Pt {
  const b = contentBounds(cards)
  return b ? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } : { x: 0, y: 0 }
}
/** A graph's shape for fitting, in canvas units at scale 1. */
export interface GraphShape {
  cards: readonly { id: string; at: Pt; half: Half }[]
  /** Lines between two cards; `label` its label's size, when it has one. */
  lines: readonly { a: string; b: string; arc?: ConnectionArc; label?: { w: number; h: number } | null }[]
  /** Stubs from a card; `label` the size of the words past its ring. */
  stubs: readonly { near: string; label: { w: number; h: number } }[]
}

/**
 * Everything the graph draws, as the fitted view draws it (canvas units): the cards; each line's arc and its label (on
 * either side of its middle, the places label placement tries first); each stub with its ring and its label, pointed
 * away from the cards' centre as the graph points them (cardsCentre, whatever the view). Null for no cards.
 */
export function graphBounds(g: GraphShape): Bounds | null {
  if (!g.cards.length) return null
  const byId = new Map(g.cards.map(c => [c.id, c]))
  const extra: Rect[] = []
  const centre = cardsCentre(g.cards)
  const angles = new Map<string, number[]>()
  const leaves = (id: string, from: Pt, to: Pt) => angles.set(id, [...(angles.get(id) ?? []), Math.atan2(to.y - from.y, to.x - from.x)])
  for (const l of g.lines) {
    const a = byId.get(l.a), b = byId.get(l.b)
    if (!a || !b) continue
    const mid = arcPoint(a.at, b.at, l.arc, CANVAS_UNIT)
    extra.push({ x: mid.x, y: mid.y, w: 0, h: 0 })
    if (l.label) for (const c of lineCandidates(mid, curveTangent(a.at, b.at), LINE_LABEL_GAP).slice(0, 2)) extra.push(rectAt(c, l.label))
    // The line leaves each card towards the curve's control point; stubs keep clear of it.
    const ctl = { x: 2 * mid.x - (a.at.x + b.at.x) / 2, y: 2 * mid.y - (a.at.y + b.at.y) / 2 }
    leaves(a.id, a.at, ctl)
    leaves(b.id, b.at, ctl)
  }
  const byCard = new Map<string, GraphShape['stubs'][number][]>()
  for (const s of g.stubs) if (byId.has(s.near)) byCard.set(s.near, [...(byCard.get(s.near) ?? []), s])
  for (const [id, list] of byCard) {
    const card = byId.get(id)!
    const dirs = stubDirections(card.at, centre, list.length, angles.get(id) ?? [])
    list.forEach((s, i) => {
      const from = rectExit(card.at, card.half, dirs[i])
      const to = { x: from.x + dirs[i].x * STUB, y: from.y + dirs[i].y * STUB }
      extra.push({ x: to.x - STUB_RING, y: to.y - STUB_RING, w: 2 * STUB_RING, h: 2 * STUB_RING })
      extra.push(rectAt(stubCandidates(to, dirs[i], STUB_LABEL_GAP)[0], s.label))
    })
  }
  return contentBounds(g.cards, extra)
}

/**
 * The view framing `b` in a box (`margin` screen pixels clear on every side), centred, at most at `max` (1: a small
 * storyline shows at actual size, a large one shrinks to fit). A view as the map's: `x`, `y` where the canvas's origin
 * shows, `scale` screen pixels per canvas unit. A point (the origin, for a Part with no events) shows at `max`, centred.
 */
export function fitBounds(box: { w: number; h: number }, b: Bounds, margin: number, max = 1): { scale: number; x: number; y: number } {
  const w = Math.max(1, b.x1 - b.x0), h = Math.max(1, b.y1 - b.y0)
  const scale = Math.max(0.01, Math.min(max, (box.w - 2 * margin) / w, (box.h - 2 * margin) / h))
  return { scale, x: box.w / 2 - (b.x0 + b.x1) / 2 * scale, y: box.h / 2 - (b.y0 + b.y1) / 2 * scale }
}
