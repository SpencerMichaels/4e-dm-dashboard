// Connections between places (a road, a door, a secret passage): `Connection` records, two location ids each, drawn on
// the map holding both ends as a line between their pins, and on a map holding only one end as a stub from its pin
// toward the place off the map. Any two places, not only two on one map. DM only. Shared by
// main (deleting a location deletes its connections) and the renderer (the location page).

import type { Connection, ConnectionArc, Location } from './types'
import { placesIn } from './location-map'

type Place = Pick<Location, 'id' | 'name' | 'parentId' | 'key' | 'mapPos'>

/** The connections whose ends both still exist (a connection to a deleted place is dropped). */
export function liveConnections<C extends Connection>(connections: readonly C[], locations: readonly Place[]): C[] {
  const places = new Set(locations.map(l => l.id))
  return connections.filter(c => c.a !== c.b && places.has(c.a) && places.has(c.b))
}

/** The connections with `id` at one end (also what deleting that place deletes). */
export function connectionsOf<C extends Pick<Connection, 'a' | 'b'>>(connections: readonly C[], id: string): C[] {
  return connections.filter(c => c.a === id || c.b === id)
}

/** The end that is not `id`. */
export const otherEnd = (c: Pick<Connection, 'a' | 'b'>, id: string) => c.a === id ? c.b : c.a

/** Which way it goes, seen from `id`: out (one-way from it), in (one-way to it), or both. */
export function directionFrom(c: Pick<Connection, 'a' | 'b' | 'oneWay'>, id: string): 'out' | 'in' | 'both' {
  return !c.oneWay ? 'both' : c.a === id ? 'out' : 'in'
}

/** The connection between two places, either way round, if there is one. */
export function connectionBetween<C extends Pick<Connection, 'a' | 'b'>>(connections: readonly C[], a: string, b: string): C | undefined {
  return connections.find(c => (c.a === a && c.b === b) || (c.a === b && c.b === a))
}

/** Whether two places may be connected: two different places that exist and aren't connected already. */
export function canConnect(connections: readonly Pick<Connection, 'a' | 'b'>[], locations: readonly Place[], a: string, b: string): boolean {
  if (a === b) return false
  const place = (id: string) => locations.some(l => l.id === id)
  return place(a) && place(b) && !connectionBetween(connections, a, b)
}

/** A new connection from `a` to `b`, or null when they may not be connected (canConnect). */
export function newConnection(connections: readonly Pick<Connection, 'a' | 'b'>[], locations: readonly Place[], a: string, b: string,
  id: string, now: string): Connection | null {
  return canConnect(connections, locations, a, b) ? { id, a, b, createdAt: now, updatedAt: now } : null
}

/** Its ends the other way round (Reverse direction), its arc kept where it was (its point is given from a). */
export function reversed<C extends Connection>(c: C): C {
  const arc = arcOf(c)
  return { ...withoutBend(c), a: c.b, b: c.a, arc: arc && { along: 1 - arc.along, across: -arc.across } }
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

export interface MapConnections<C> {
  /** Both ends are pins on this map: a line between them. */
  lines: { connection: C; a: Place; b: Place }[]
  /** One end is a pin here, the other off this map (up the tree, another branch, a place not on it yet): a stub. */
  stubs: { connection: C; near: Place; far: Place }[]
}

/**
 * What `parentId`'s map draws of the connections: lines between its pins, stubs from a
 * pin to a place elsewhere. A connection between places inside its pins belongs to their maps, not this one.
 */
export function mapConnections<C extends Connection, P extends Place>(connections: readonly C[], locations: readonly P[], parentId: string): MapConnections<C> {
  const pins = new Map(placesIn(locations, parentId).filter(l => l.mapPos).map(l => [l.id, l]))
  const byId = new Map(locations.map(l => [l.id, l]))
  const out: MapConnections<C> = { lines: [], stubs: [] }
  for (const c of liveConnections(connections, locations)) {
    const a = pins.get(c.a), b = pins.get(c.b)
    if (a && b) out.lines.push({ connection: c, a, b })
    else if (a) out.stubs.push({ connection: c, near: a, far: byId.get(c.b)! })
    else if (b) out.stubs.push({ connection: c, near: b, far: byId.get(c.a)! })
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
