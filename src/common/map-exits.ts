// Exits on a battle map (2026-12-02, the DM: "there is no way in the Play screen to reveal un-keyed blocks"): which of
// a map's areas (its places' rooms, `Location.area`, and its blocks, `Location.mapBlocks`) open into which, so a group
// standing in one can step into the next, and where on the map that opening is (an arrow on the DM's map, Play's
// Nearby "Exits").
//
// Two areas are adjacent where they open into each other: the sides between their squares that Find rooms found open
// (a doorway, a door bar; `Location.mapOpenings` on the place holding the map, @common/room-areas `openings`). Only a
// map with none recorded (Find rooms has not run on it since) falls back to any side two areas share; on a map with
// openings, a pair with none has no exit, painted or not (2026-12-11, the DM: arrows "point through every edge shared
// between 2 areas"; a doorway stays where it is when the squares round it are painted). A connection between two places with areas on the map is an exit too (a secret one is
// marked, DM side only; one-way only its way), when no opening joins them already.
//
// A group stands in a place (`PlayerCharacter.locationId`) or on a block of the map of that place (`blockId`): a
// `Spot`. Pure, shared by main and the renderer.

import type { Connection, Location, MapOpenings } from './types'
import { areaCells, cellCentre, cellKey, decodeSquares, encodeSquares, latticeOf, type Cell, type MapGrid } from './map-grid'
import { blockCells, middleCell } from './map-blocks'
import { endKey, liveConnections, parseEnd, spotEnd } from './location-connections'

/** Where a group stands: a place, or a block on the map of `placeId` (the place holding that map). */
export interface Spot { placeId: string; blockId?: string }

export const sameSpot = (a: Spot | undefined, b: Spot | undefined) => !!a && !!b && a.placeId === b.placeId && (a.blockId ?? '') === (b.blockId ?? '')

/** An area on a map: a place's room (`place:<id>`) or a block (`block:<id>`, as @common/map-blocks `blockKey`). */
export type RegionKey = string
export const placeRegion = (id: string): RegionKey => `place:${id}`
export const blockRegion = (id: string): RegionKey => `block:${id}`
/** What a region key names. */
export function regionOf(key: RegionKey): { placeId: string } | { blockId: string } {
  return key.startsWith('block:') ? { blockId: key.slice(6) } : { placeId: key.slice(6) }
}

/** A side between two squares, seen from the area being left: `from` is its square, `to` the other area's. */
export interface ExitSide { from: Cell; to: Cell }

/** A way out of an area into another. */
export interface Exit {
  to: RegionKey
  /** The open sides between them (none for a connection with no opening). */
  sides: ExitSide[]
  /** Found from shared sides alone (no openings recorded on the map): one arrow is enough. */
  loose?: boolean
  /** A connection's way, with no opening between them; `secret` when the connection is. */
  connection?: true
  secret?: true
}

/** The open sides between squares, as stored (`Location.mapOpenings`). */
export function encodeOpenings(right: readonly Cell[], down: readonly Cell[]): MapOpenings {
  return { right: encodeSquares(right), down: encodeSquares(down) }
}

type MapHolder = Pick<Location, 'mapOpenings' | 'mapBlocks'> & { id?: string }
type Way = Pick<Connection, 'a' | 'b' | 'aBlock' | 'bBlock' | 'oneWay' | 'secret'>

/** A connection's end as a region of the map of `mapId`: a block of it (`block:<id>`), else its place's. */
function endRegion(c: Way, side: 'a' | 'b', mapId: string | undefined): RegionKey {
  const block = side === 'a' ? c.aBlock : c.bBlock
  return block && mapId && c[side] === mapId ? blockRegion(block) : placeRegion(c[side])
}
type Area = Pick<Location, 'id' | 'area'>

/** Every area on a map, by region key: its places' (with squares) first, then its blocks. */
export function regionAreas(map: Pick<Location, 'mapBlocks'>, places: readonly Area[]): Map<RegionKey, Cell[]> {
  const out = new Map<RegionKey, Cell[]>()
  for (const p of places) { const cells = areaCells(p); if (cells.length) out.set(placeRegion(p.id), cells) }
  for (const b of map.mapBlocks ?? []) { const cells = blockCells(b); if (cells.length) out.set(blockRegion(b.id), cells) }
  return out
}

/**
 * Which areas of a map open into which (each area's exits, in the order of the areas: places, then blocks). Recorded
 * openings decide when the map has them; else (none recorded) any shared side. Then the
 * connections between two places with areas, where no opening joins them (both ways, one-way only from `a`).
 */
export function regionAdjacency(map: MapHolder, places: readonly Area[], connections: readonly Way[] = []): Map<RegionKey, Exit[]> {
  const areas = regionAreas(map, places)
  const owner = new Map<string, RegionKey>()
  for (const [key, cells] of areas) for (const c of cells) if (!owner.has(cellKey(c))) owner.set(cellKey(c), key)
  const recorded = map.mapOpenings ? new Set([
    ...decodeSquares(map.mapOpenings.right).map(c => `${cellKey(c)}>`),
    ...decodeSquares(map.mapOpenings.down).map(c => `${cellKey(c)}v`),
  ]) : null
  const exits = new Map<RegionKey, Map<RegionKey, Exit>>()
  for (const key of areas.keys()) exits.set(key, new Map())
  const add = (a: RegionKey, b: RegionKey, side: ExitSide, loose: boolean) => {
    const list = exits.get(a)!
    const e = list.get(b) ?? { to: b, sides: [], ...(loose && { loose: true as const }) }
    e.sides.push(side)
    list.set(b, e)
  }
  for (const [key, cells] of areas) for (const c of cells) {
    for (const [dc, dr, mark] of [[1, 0, '>'], [0, 1, 'v']] as const) {
      const n: Cell = [c[0] + dc, c[1] + dr, c[2]]
      const other = owner.get(cellKey(n))
      if (!other || other === key || owner.get(cellKey(c)) !== key) continue
      const loose = !recorded
      if (!loose && !recorded!.has(`${cellKey(c)}${mark}`)) continue
      add(key, other, { from: c, to: n }, loose)
      add(other, key, { from: n, to: c }, loose)
    }
  }
  for (const c of connections) {
    const a = endRegion(c, 'a', map.id), b = endRegion(c, 'b', map.id)
    if (a === b || !areas.has(a) || !areas.has(b)) continue
    for (const [x, y] of c.oneWay ? [[a, b]] : [[a, b], [b, a]]) {
      const list = exits.get(x)!
      if (list.get(y)?.sides.length) continue
      list.set(y, { to: y, sides: [], connection: true, ...(c.secret && { secret: true as const }) })
    }
  }
  return new Map([...exits].map(([k, m]) => {
    const order = [...areas.keys()]
    return [k, [...m.values()].sort((p, q) => order.indexOf(p.to) - order.indexOf(q.to))]
  }))
}

/**
 * Where a spot is on a map: the place holding the map (a block's: its place; a place's: its parent) and its region
 * there; none when it is no area on a map (a place without squares, a block that is gone, the top level).
 */
export function spotRegion(locations: readonly Pick<Location, 'id' | 'parentId' | 'area' | 'mapBlocks'>[], spot: Spot): { holderId: string; region: RegionKey } | undefined {
  const at = locations.find(l => l.id === spot.placeId)
  if (!at) return undefined
  if (spot.blockId) return at.mapBlocks?.some(b => b.id === spot.blockId && blockCells(b).length) ? { holderId: at.id, region: blockRegion(spot.blockId) } : undefined
  return at.parentId && areaCells(at).length ? { holderId: at.parentId, region: placeRegion(at.id) } : undefined
}

/** The spot a region of a map is: a place, or a block on the holder's map. */
export function regionSpot(holderId: string, key: RegionKey): Spot {
  const r = regionOf(key)
  return 'blockId' in r ? { placeId: holderId, blockId: r.blockId } : { placeId: r.placeId }
}

/**
 * A spot's exits (`regionAdjacency` on the map holding it), each with the spot it leads to; none when it is no area on a
 * map. Then its connections to an area of another map (stairs to another floor, its room or hallway block: 2026-12-11,
 * the DM: "so the party can move between floors"), keyed `far:<end key>`, with no sides (no arrow on this map).
 */
export function exitsOfSpot(locations: readonly Location[], connections: readonly Way[], spot: Spot): { holderId: string; region: RegionKey; exits: (Exit & { spot: Spot })[] } | undefined {
  const at = spotRegion(locations, spot)
  if (!at) return undefined
  const holder = locations.find(l => l.id === at.holderId)
  if (!holder) return undefined
  const places = locations.filter(l => l.parentId === holder.id)
  const live = liveConnections(connections, locations)
  const exits: (Exit & { spot: Spot })[] = (regionAdjacency(holder, places, live).get(at.region) ?? []).map(e => ({ ...e, spot: regionSpot(holder.id, e.to) }))
  const here = spotEnd(spot)
  for (const c of live) {
    const a = endKey(c, 'a', locations), b = endKey(c, 'b', locations)
    const far = a === here ? b : b === here && !c.oneWay ? a : null
    if (!far) continue
    const to = parseEnd(far), there = spotRegion(locations, to)
    if (!there || there.holderId === at.holderId || exits.some(e => sameSpot(e.spot, to))) continue
    exits.push({ to: `far:${far}`, sides: [], connection: true, ...(c.secret && { secret: true as const }), spot: to })
  }
  return { ...at, exits }
}

/** An exit's arrow on the map: a point in the image's pixels (on the opening's side) and the way it points (a unit vector, image axes). */
export interface ExitMarker { x: number; y: number; dx: number; dy: number }

/**
 * Where an exit's arrows go: one at the middle of each straight run of its open sides (a doorway, a wide opening),
 * pointing out of the area; for a loose exit (shared sides only) the longest run alone. A connection with no opening:
 * one on the side of the area's square nearest the other area's middle, pointing at it.
 */
export function exitMarkers(grid: MapGrid, exit: Exit, areas: ReadonlyMap<RegionKey, readonly Cell[]>, from: RegionKey): ExitMarker[] {
  const unit = (x: number, y: number) => { const n = Math.hypot(x, y) || 1; return { dx: x / n, dy: y / n } }
  if (!exit.sides.length) {
    const own = areas.get(from) ?? [], target = areas.get(exit.to) ?? []
    const mid = middleCell(grid, target)
    if (!own.length || !mid) return []
    const m = cellCentre(grid, mid)
    let best = own[0], near = Infinity
    for (const c of own) { const p = cellCentre(grid, c); const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2; if (d < near) { near = d; best = c } }
    const p = cellCentre(grid, best), d = unit(m.x - p.x, m.y - p.y)
    const half = latticeOf(grid, best[2]).size / 2, k = half / Math.max(Math.abs(d.dx), Math.abs(d.dy), 1e-6)
    return [{ x: p.x + d.dx * k, y: p.y + d.dy * k, ...d }]
  }
  // Runs: sides on one grid line, the same way, next to each other along it.
  const lines = new Map<string, { along: number; side: ExitSide }[]>()
  for (const s of exit.sides) {
    const across = s.from[1] === s.to[1]
    const key = across ? `x${s.from[2]}:${Math.max(s.from[0], s.to[0])}:${s.to[0] - s.from[0]}` : `y${s.from[2]}:${Math.max(s.from[1], s.to[1])}:${s.to[1] - s.from[1]}`
    const list = lines.get(key) ?? []
    list.push({ along: across ? s.from[1] : s.from[0], side: s })
    lines.set(key, list)
  }
  const runs: ExitSide[][] = []
  for (const list of lines.values()) {
    list.sort((a, b) => a.along - b.along)
    let run: ExitSide[] = []
    list.forEach((x, i) => {
      if (i && x.along !== list[i - 1].along + 1) { runs.push(run); run = [] }
      run.push(x.side)
    })
    runs.push(run)
  }
  const chosen = exit.loose ? [runs.reduce((a, b) => b.length > a.length ? b : a)] : runs
  return chosen.map(run => {
    const mids = run.map(s => { const a = cellCentre(grid, s.from), b = cellCentre(grid, s.to); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ...unit(b.x - a.x, b.y - a.y) } })
    const n = mids.length
    return { x: mids.reduce((t, p) => t + p.x, 0) / n, y: mids.reduce((t, p) => t + p.y, 0) / n, dx: mids[0].dx, dy: mids[0].dy }
  })
}
