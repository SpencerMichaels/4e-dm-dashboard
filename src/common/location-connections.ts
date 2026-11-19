// Connections between places (a road, a door, a secret passage): `Connection` records, two location ids each, drawn on
// the map holding both ends as a line between their pins, and on a map holding only one end as a stub from its pin
// toward the place off the map. Places only, never events; any two places, not only two on one map. DM only. Shared by
// main (deleting a location deletes its connections) and the renderer (the location page).

import type { Connection, Location } from './types'
import { placesIn } from './location-map'

type Place = Pick<Location, 'id' | 'name' | 'parentId' | 'event' | 'key' | 'mapPos'>

/** The connections whose ends both still exist and are places (a connection to a deleted place or an event is dropped). */
export function liveConnections<C extends Connection>(connections: readonly C[], locations: readonly Place[]): C[] {
  const places = new Set(locations.filter(l => !l.event).map(l => l.id))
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

/** Whether two places may be connected: two different places (not events) that exist and aren't connected already. */
export function canConnect(connections: readonly Pick<Connection, 'a' | 'b'>[], locations: readonly Place[], a: string, b: string): boolean {
  if (a === b) return false
  const place = (id: string) => locations.some(l => l.id === id && !l.event)
  return place(a) && place(b) && !connectionBetween(connections, a, b)
}

/** A new connection from `a` to `b`, or null when they may not be connected (canConnect). */
export function newConnection(connections: readonly Pick<Connection, 'a' | 'b'>[], locations: readonly Place[], a: string, b: string,
  id: string, now: string): Connection | null {
  return canConnect(connections, locations, a, b) ? { id, a, b, createdAt: now, updatedAt: now } : null
}

/** Its ends the other way round (Reverse direction). */
export const reversed = <C extends Connection>(c: C): C => ({ ...c, a: c.b, b: c.a })

export interface MapConnections<C> {
  /** Both ends are pins on this map: a line between them. */
  lines: { connection: C; a: Place; b: Place }[]
  /** One end is a pin here, the other off this map (up the tree, another branch, a place not on it yet): a stub. */
  stubs: { connection: C; near: Place; far: Place }[]
}

/**
 * What `parentId`'s map (the top level for undefined) draws of the connections: lines between its pins, stubs from a
 * pin to a place elsewhere. A connection between places inside its pins belongs to their maps, not this one.
 */
export function mapConnections<C extends Connection, P extends Place>(connections: readonly C[], locations: readonly P[], parentId: string | undefined): MapConnections<C> {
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
 * The directions (unit vectors, screen axes) of `count` stubs from a pin at `at`: outward from the map box's `centre`
 * through the pin, toward its nearest side (straight up from the centre), each turned as little as it takes to keep
 * clear of the pin's lines (`avoid`, their angles) and its other stubs.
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
