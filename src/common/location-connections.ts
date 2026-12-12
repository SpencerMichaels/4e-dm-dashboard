// Connections between places (a road, a door, a secret passage, stairs): `Connection` records, two ends each, drawn on
// the map holding both ends as a line between their pins, and on a map holding only one end as a stub from its pin
// toward the place off the map. Any two places, not only two on one map; an end may be a block of a battle map (an
// unnamed hallway, 2026-12-11: stairs often start or end in one), its point the block's middle square. DM only. Shared
// by main (deleting a location deletes its connections) and the renderer (the location page).
//
// An end is named by a key: a place's id, or `block:<holder id>:<block id>` for a block on the map of its holder
// (`blockEnd`; never a place id, which has no colon). A block end whose block is gone reads as its holder (`endKey`
// with the locations), never dropped: the pane warns of it.

import type { Connection, ConnectionArc, Location, MapBlock } from './types'
import type { Spot } from './map-exits'
import { placesIn } from './location-map'

type Place = Pick<Location, 'id' | 'name' | 'parentId' | 'key' | 'mapPos' | 'mapBlocks'>
type Ends = Pick<Connection, 'a' | 'b' | 'aBlock' | 'bBlock'>
type Side = 'a' | 'b'

/** A block's end key: the block `blockId` on the map of `holderId`. */
export const blockEnd = (holderId: string, blockId: string) => `block:${holderId}:${blockId}`
export const isBlockEnd = (key: string) => key.startsWith('block:')
/** The spot an end key names: a place, or a block on its holder's map. */
export function parseEnd(key: string): Spot {
  if (!isBlockEnd(key)) return { placeId: key }
  const rest = key.slice('block:'.length), i = rest.indexOf(':')
  return { placeId: rest.slice(0, i), blockId: rest.slice(i + 1) }
}
/** A spot's end key. */
export const spotEnd = (s: Spot) => s.blockId ? blockEnd(s.placeId, s.blockId) : s.placeId

/** The block `blockId` on the map of `holderId`, if it is there. */
export function blockOf(locations: readonly Pick<Location, 'id' | 'mapBlocks'>[], holderId: string, blockId: string): MapBlock | undefined {
  return locations.find(l => l.id === holderId)?.mapBlocks?.find(b => b.id === blockId)
}

/** Whether an end names a block that is gone (Find rooms changed its map, or it was deleted): it reads as its holder. */
export function blockGone(c: Ends, side: Side, locations: readonly Pick<Location, 'id' | 'mapBlocks'>[]): boolean {
  const block = side === 'a' ? c.aBlock : c.bBlock
  return !!block && !blockOf(locations, c[side], block)
}

/** An end's key: the block's (`blockEnd`) when it names one (with `locations`: one still there), else its place's id. */
export function endKey(c: Ends, side: Side, locations?: readonly Pick<Location, 'id' | 'mapBlocks'>[]): string {
  const block = side === 'a' ? c.aBlock : c.bBlock
  return block && !(locations && blockGone(c, side, locations)) ? blockEnd(c[side], block) : c[side]
}

/** The fields an end key gives side `side` of a connection (its place, and its block or none). */
export function endFields(side: Side, key: string): Partial<Connection> {
  const s = parseEnd(key)
  return side === 'a' ? { a: s.placeId, aBlock: s.blockId } : { b: s.placeId, bBlock: s.blockId }
}

/** Whether an end key names something there: a place, or a block on its holder's map. */
export function endExists(locations: readonly Pick<Location, 'id' | 'mapBlocks'>[], key: string): boolean {
  const s = parseEnd(key)
  return s.blockId ? !!blockOf(locations, s.placeId, s.blockId) : locations.some(l => l.id === s.placeId)
}

/** The connections whose ends both still exist (a connection to a deleted place is dropped; a gone block reads as its holder). */
export function liveConnections<C extends Ends>(connections: readonly C[], locations: readonly Pick<Location, 'id' | 'mapBlocks'>[]): C[] {
  const places = new Set(locations.map(l => l.id))
  return connections.filter(c => places.has(c.a) && places.has(c.b) && endKey(c, 'a', locations) !== endKey(c, 'b', locations))
}

/** The connections with place `id` at one end, its blocks' ends included (what deleting that place deletes). */
export function connectionsOf<C extends Pick<Connection, 'a' | 'b'>>(connections: readonly C[], id: string): C[] {
  return connections.filter(c => c.a === id || c.b === id)
}

/** The connections with the end `end` (a place's id or a block's key; with `locations`, gone blocks reading as their holders). */
export function connectionsAt<C extends Ends>(connections: readonly C[], end: string, locations?: readonly Pick<Location, 'id' | 'mapBlocks'>[]): C[] {
  return connections.filter(c => endKey(c, 'a', locations) === end || endKey(c, 'b', locations) === end)
}

/** The end that is not `end` (end keys; with `locations`, gone blocks reading as their holders). */
export const otherEnd = (c: Ends, end: string, locations?: readonly Pick<Location, 'id' | 'mapBlocks'>[]) =>
  endKey(c, 'a', locations) === end ? endKey(c, 'b', locations) : endKey(c, 'a', locations)

/** Which way it goes, seen from `end`: out (one-way from it), in (one-way to it), or both. */
export function directionFrom(c: Ends & Pick<Connection, 'oneWay'>, end: string, locations?: readonly Pick<Location, 'id' | 'mapBlocks'>[]): 'out' | 'in' | 'both' {
  return !c.oneWay ? 'both' : endKey(c, 'a', locations) === end ? 'out' : 'in'
}

/** The connection between two ends, either way round, if there is one. */
export function connectionBetween<C extends Ends>(connections: readonly C[], a: string, b: string, locations?: readonly Pick<Location, 'id' | 'mapBlocks'>[]): C | undefined {
  return connections.find(c => { const x = endKey(c, 'a', locations), y = endKey(c, 'b', locations); return (x === a && y === b) || (x === b && y === a) })
}

/** Whether two ends may be connected: two different ends that exist (places, or blocks on their maps) and aren't connected already. */
export function canConnect(connections: readonly Ends[], locations: readonly Pick<Location, 'id' | 'mapBlocks'>[], a: string, b: string): boolean {
  if (a === b) return false
  return endExists(locations, a) && endExists(locations, b) && !connectionBetween(connections, a, b, locations)
}

/** A new connection from `a` to `b` (end keys), or null when they may not be connected (canConnect). */
export function newConnection(connections: readonly Ends[], locations: readonly Pick<Location, 'id' | 'mapBlocks'>[], a: string, b: string,
  id: string, now: string): Connection | null {
  if (!canConnect(connections, locations, a, b)) return null
  const pa = parseEnd(a), pb = parseEnd(b)
  return { id, a: pa.placeId, b: pb.placeId, ...(pa.blockId && { aBlock: pa.blockId }), ...(pb.blockId && { bBlock: pb.blockId }), createdAt: now, updatedAt: now }
}

/**
 * The connections a block's ends move to when it is made a place (Make a place): each now ends on the new place, its
 * block gone from that end. Only the ones that change.
 */
export function blockMadePlace<C extends Connection>(connections: readonly C[], holderId: string, blockId: string, placeId: string): C[] {
  return connections.flatMap(c => {
    const a = c.a === holderId && c.aBlock === blockId, b = c.b === holderId && c.bBlock === blockId
    if (!a && !b) return []
    const out = { ...c }
    if (a) { out.a = placeId; delete out.aBlock }
    if (b) { out.b = placeId; delete out.bBlock }
    return [out]
  })
}

/** Its ends the other way round (Reverse direction), its arc kept where it was (its point is given from a). */
export function reversed<C extends Connection>(c: C): C {
  const arc = arcOf(c)
  return { ...withoutBend(c), a: c.b, b: c.a, aBlock: c.bBlock, bBlock: c.aBlock, arc: arc && { along: 1 - arc.along, across: -arc.across } }
}

/** Its arc: `arc`, or an older file's `bend` (a midpoint offset across a→b) read as one. */
export function arcOf(c: Connection & { bend?: number }): ConnectionArc | undefined {
  return c.arc ?? (c.bend ? { along: 0.5, across: c.bend } : undefined)
}

/** A connection as written: its arc in `arc`, never an older `bend` beside it. */
export function withoutBend<C extends Connection>(c: C & { bend?: number }): C {
  if (!('bend' in c)) return c
  const { bend: _, ...rest } = c
  return { ...rest, arc: arcOf(c) } as C
}

/** An end as a map draws it: its key, its place (a block's: the place holding its map) and its block, if one. */
export interface MapEnd<P> { key: string; place: P; block?: MapBlock }

export interface MapConnections<C, P = Place> {
  /** Both ends are on this map (pins, or blocks of it): a line between them. */
  lines: { connection: C; a: MapEnd<P>; b: MapEnd<P> }[]
  /** One end is on this map, the other off it (up the tree, another branch, a place not on it yet, a block of another map): a stub. */
  stubs: { connection: C; near: MapEnd<P>; far: MapEnd<P> }[]
}

/**
 * What `parentId`'s map draws of the connections: lines between its pins (and its blocks), stubs from one of them to a
 * place elsewhere. A connection between places inside its pins belongs to their maps, not this one.
 */
export function mapConnections<C extends Connection, P extends Place>(connections: readonly C[], locations: readonly P[], parentId: string): MapConnections<C, P> {
  const pins = new Map(placesIn(locations, parentId).filter(l => l.mapPos).map(l => [l.id, l]))
  const byId = new Map(locations.map(l => [l.id, l]))
  const end = (c: C, side: Side): { end: MapEnd<P>; here: boolean } => {
    const key = endKey(c, side, locations), s = parseEnd(key), place = byId.get(s.placeId)!
    if (!s.blockId) return { end: { key, place }, here: pins.has(s.placeId) }
    return { end: { key, place, block: blockOf(locations, s.placeId, s.blockId) }, here: s.placeId === parentId }
  }
  const out: MapConnections<C, P> = { lines: [], stubs: [] }
  for (const c of liveConnections(connections, locations)) {
    const a = end(c, 'a'), b = end(c, 'b')
    if (a.here && b.here) out.lines.push({ connection: c, a: a.end, b: b.end })
    else if (a.here) out.stubs.push({ connection: c, near: a.end, far: b.end })
    else if (b.here) out.stubs.push({ connection: c, near: b.end, far: a.end })
  }
  return out
}

/** The angle steps stubs are tried at, and how far a stub keeps from a line or another stub of its pin, in radians. */
const STUB_STEP = Math.PI / 8
const STUB_CLEAR = 0.6

const angleBetween = (a: number, b: number) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d }

/**
 * The directions (unit vectors) of `count` stubs from a pin at `at`: outward from `centre` through the pin (straight up
 * from the centre), each turned as little as it takes to keep clear of the pin's lines (`avoid`, their angles) and its
 * other stubs. All in one space, never the view's (a pan or a zoom would swing them): a map's image pixels
 * (`mapStubDirections`), the storyline's canvas.
 */
export function stubDirections(at: { x: number; y: number }, centre: { x: number; y: number }, count: number, avoid: readonly number[] = []): { x: number; y: number }[] {
  const dx = at.x - centre.x, dy = at.y - centre.y
  const base = Math.hypot(dx, dy) < 1 ? -Math.PI / 2 : Math.atan2(dy, dx)
  const taken = [...avoid]
  // Tried outward first, then a step either side, and so on round.
  const tries = [0, ...Array.from({ length: 8 }, (_, i) => [(i + 1) * STUB_STEP, -(i + 1) * STUB_STEP]).flat()].map(d => base + d)
  return Array.from({ length: count }, () => {
    const angle = tries.find(a => taken.every(t => angleBetween(a, t) >= STUB_CLEAR))
      ?? tries.reduce((best, a) => Math.min(...taken.map(t => angleBetween(a, t))) > Math.min(...taken.map(t => angleBetween(best, t))) ? a : best)
    taken.push(angle)
    return { x: Math.cos(angle), y: Math.sin(angle) }
  })
}

/**
 * A map pin's stub directions, a property of the map, not of the view: worked out in the unturned image's pixels, away
 * from the image's centre and clear of the pin's lines (`toward`: the image points, 0-1, each line leaves the pin
 * toward: its other end, or a bent line's control point). Unit vectors in image pixels; `screenDirection` shows them,
 * so they turn with the map and stay put under a pan or a zoom.
 */
export function mapStubDirections(pin: Pt, img: Size, count: number, toward: readonly Pt[] = []): Pt[] {
  const px = (p: Pt) => ({ x: p.x * img.w, y: p.y * img.h })
  const at = px(pin)
  const avoid = toward.map(px).map(t => Math.atan2(t.y - at.y, t.x - at.x))
  return stubDirections(at, { x: img.w / 2, y: img.h / 2 }, count, avoid)
}

/** A direction in image pixels at the image point `at` (0-1), as a unit vector on the screen (`project`: an image point's place there). */
export function screenDirection(at: Pt, dir: Pt, img: Size, project: (pos: Pt) => Pt): Pt {
  // One image pixel along it (the projection is affine, so any step gives the same direction).
  const p = project(at), q = project({ x: at.x + dir.x / (img.w || 1), y: at.y + dir.y / (img.h || 1) })
  const d = Math.hypot(q.x - p.x, q.y - p.y) || 1
  return { x: (q.x - p.x) / d, y: (q.y - p.y) / d }
}

// ── Arcs ──
// A connection may bend into an arc (`Connection.arc`): a quadratic curve through a point given relative to a→b,
// `along` it and `across` it (to the left positive) as fractions of its length. It is worked out in the map image's
// pixels (the 0-1 positions times its size), so the arc keeps its shape whatever the image's proportions, and a zoom,
// a pan, a turn (toScreen) or a pin moved keeps it, being relative.

type Pt = { x: number; y: number }
type Size = { w: number; h: number }

/** The left-hand normal of a→b in pixels (y down: the left of east is north), and a→b's length. */
function normal(a: Pt, b: Pt, img: Size): { n: Pt; len: number } {
  const dx = (b.x - a.x) * img.w, dy = (b.y - a.y) * img.h
  const len = Math.hypot(dx, dy)
  return { n: len ? { x: dy / len, y: -dx / len } : { x: 0, y: 0 }, len }
}

/** The arc's point (0-1 image positions in and out); the middle of a→b when straight. */
export function arcPoint(a: Pt, b: Pt, arc: ConnectionArc | undefined, img: Size): Pt {
  const { n, len } = normal(a, b, img)
  const along = arc?.along ?? 0.5, k = (arc?.across ?? 0) * len
  return { x: a.x + (b.x - a.x) * along + n.x * k / img.w, y: a.y + (b.y - a.y) * along + n.y * k / img.h }
}

/** The quadratic curve's control point: 2P − (A+B)/2, so the curve passes through the arc's point (at its middle, t = ½). */
export function arcControl(a: Pt, b: Pt, arc: ConnectionArc | undefined, img: Size): Pt {
  const m = arcPoint(a, b, arc, img)
  return { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 }
}

/** The arc through `p` (0-1 image positions): where it lies along a→b and across it, as fractions of its length. */
export function arcThrough(a: Pt, b: Pt, p: Pt, img: Size): ConnectionArc {
  const { n, len } = normal(a, b, img)
  if (!len) return { along: 0.5, across: 0 }
  const dx = (p.x - a.x) * img.w, dy = (p.y - a.y) * img.h
  return { along: (dx * (b.x - a.x) * img.w + dy * (b.y - a.y) * img.h) / len / len, across: (dx * n.x + dy * n.y) / len }
}

/** How far `p` is from the segment a–b (any one space: the screen's pixels for snapping an arc straight). */
export function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/** The curve's direction at the arc's point (a unit vector in the space the points are in): a quadratic's at its middle is a→b's. */
export function curveTangent(a: Pt, b: Pt): Pt {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }
}

/** A point of the quadratic curve p, c, q at `t`. */
function curveAt(p: Pt, c: Pt, q: Pt, t: number): Pt {
  const u = 1 - t
  return { x: u * u * p.x + 2 * u * t * c.x + t * t * q.x, y: u * u * p.y + 2 * u * t * c.y + t * t * q.y }
}

/** Where on the curve (its t, from the near end's side) it leaves the region round that end (`inside`). */
function leaves(p: Pt, c: Pt, q: Pt, inside: (at: Pt) => boolean, fromQ: boolean): number {
  let lo = 0, hi = 0.5
  // Close enough to the edge for a screen in 24 halvings.
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2
    if (inside(curveAt(p, c, q, fromQ ? 1 - t : t))) lo = t; else hi = t
  }
  return (lo + hi) / 2
}

/**
 * The part of the quadratic curve p, c, q (screen points; a straight line has c midway) outside the regions round its
 * ends (`insideP`, `insideQ`: whether a point is in the marker or the card there), as a quadratic curve of its own;
 * null when the regions leave nothing between them (an end inside the other's region).
 */
export function trimCurveOutside(p: Pt, c: Pt, q: Pt, insideP: (at: Pt) => boolean, insideQ: (at: Pt) => boolean): { p: Pt; c: Pt; q: Pt } | null {
  if (insideP(q) || insideQ(p)) return null
  const t0 = leaves(p, c, q, insideP, false), t1 = 1 - leaves(p, c, q, insideQ, true)
  if (t0 >= t1) return null
  // The piece from t0 to t1: its ends on the curve, its control point the curve's blossom at (t0, t1).
  const w = (a: number, b: number, k: number) => (1 - t0) * (1 - t1) * a + ((1 - t0) * t1 + t0 * (1 - t1)) * b + t0 * t1 * k
  return { p: curveAt(p, c, q, t0), c: { x: w(p.x, c.x, q.x), y: w(p.y, c.y, q.y) }, q: curveAt(p, c, q, t1) }
}

/**
 * The part of the quadratic curve p, c, q (screen points; a straight line has c midway) outside circles of radius `r`
 * round its ends (the markers; `rq` round q when its marker is another size), as a quadratic curve of its own; null
 * when the circles leave nothing between them.
 */
export function trimCurve(p: Pt, c: Pt, q: Pt, r: number, rq = r): { p: Pt; c: Pt; q: Pt } | null {
  if (Math.hypot(q.x - p.x, q.y - p.y) <= r + rq) return null
  const round = (end: Pt, k: number) => (at: Pt) => Math.hypot(at.x - end.x, at.y - end.y) < k
  return trimCurveOutside(p, c, q, round(p, r), round(q, rq))
}
