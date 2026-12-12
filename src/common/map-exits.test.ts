import { describe, expect, it } from 'vitest'
import { partyFit, playerFocus } from './location-areas'
import { applyPlayerAction } from './play-player'
import { blockRegion, encodeOpenings, exitMarkers, exitsOfSpot, placeRegion, regionAdjacency, regionAreas, sameSpot, spotRegion } from './map-exits'
import { encodeSquares, type Cell } from './map-grid'
import type { Location, MapBlock } from './types'

const rect = (c0: number, r0: number, c1: number, r1: number): Cell[] => {
  const out: Cell[] = []
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r, 0])
  return out
}
const now = '2026-12-02T00:00:00.000Z'
const loc = (id: string, more: Partial<Location> = {}): Location => ({ id, name: id, description: '', tags: [], createdAt: now, updatedAt: now, ...more })
const grid = { size: 10, x: 0, y: 0 }

// A room R (columns 0-3), a passage block P beside it (columns 4-5), a room S right of P (columns 6-9), all rows 0-3;
// a room T below R (rows 4-6). R opens into P at rows 1-2; P into S at row 0; R and T share a wall.
const R = loc('R', { parentId: 'map', area: { squares: encodeSquares(rect(0, 0, 3, 3)) } })
const S = loc('S', { parentId: 'map', area: { squares: encodeSquares(rect(6, 0, 9, 3)) } })
const T = loc('T', { parentId: 'map', area: { squares: encodeSquares(rect(0, 4, 3, 6)) } })
const P: MapBlock = { id: 'p', squares: encodeSquares(rect(4, 0, 5, 3)) }
const openings = encodeOpenings([[3, 1, 0], [3, 2, 0], [5, 0, 0]], [])
const map = loc('map', { mapGrid: grid, mapBlocks: [P], mapOpenings: openings })

describe('regionAdjacency', () => {
  it('joins areas where Find rooms found them open, and nowhere else', () => {
    const adj = regionAdjacency(map, [R, S, T])
    expect(adj.get(placeRegion('R'))!.map(e => e.to)).toEqual([blockRegion('p')])
    expect(adj.get(blockRegion('p'))!.map(e => e.to)).toEqual([placeRegion('R'), placeRegion('S')])
    expect(adj.get(placeRegion('T'))).toEqual([])
    const rp = adj.get(placeRegion('R'))![0]
    expect(rp.sides).toEqual([{ from: [3, 1, 0], to: [4, 1, 0] }, { from: [3, 2, 0], to: [4, 2, 0] }])
    expect(rp.loose).toBeUndefined()
  })

  it('falls back to any shared side only on a map without openings; never for an area painted since', () => {
    const bare = { ...map, mapOpenings: undefined }
    const adj = regionAdjacency(bare, [R, S, T])
    expect(adj.get(placeRegion('R'))!.map(e => e.to).sort()).toEqual([placeRegion('T'), blockRegion('p')].sort())
    expect(adj.get(placeRegion('R'))!.every(e => e.loose)).toBe(true)
    // T and the block painted since: still no exit through the wall T shares with R; R and P keep their openings.
    const painted = { ...T, area: { ...T.area!, manual: true } }
    const adj2 = regionAdjacency({ ...map, mapBlocks: [{ ...P, manual: true }] }, [R, S, painted])
    expect(adj2.get(placeRegion('T'))).toEqual([])
    expect(adj2.get(placeRegion('R'))!.map(e => e.to)).toEqual([blockRegion('p')])
    expect(adj2.get(placeRegion('R'))![0].loose).toBeUndefined()
  })

  it('two rooms sharing a long wall with one door in it: one exit, one arrow (the DM\'s House of Night G20, 2026-12-11)', () => {
    // A (columns 0-3) and B (columns 4-7), rows 0-5: the wall between them six squares long, its door at row 2.
    const A = loc('A', { parentId: 'm', area: { squares: encodeSquares(rect(0, 0, 3, 5)) } })
    const B = loc('B', { parentId: 'm', area: { squares: encodeSquares(rect(4, 0, 7, 5)) } })
    const m = loc('m', { mapGrid: grid, mapOpenings: encodeOpenings([[3, 2, 0]], []) })
    const adj = regionAdjacency(m, [A, B])
    const areas = regionAreas(m, [A, B])
    expect(adj.get(placeRegion('A'))!.map(e => e.to)).toEqual([placeRegion('B')])
    expect(adj.get(placeRegion('A'))![0].sides).toEqual([{ from: [3, 2, 0], to: [4, 2, 0] }])
    expect(exitMarkers(grid, adj.get(placeRegion('A'))![0], areas, placeRegion('A'))).toHaveLength(1)
    expect(exitMarkers(grid, adj.get(placeRegion('B'))![0], areas, placeRegion('B'))).toHaveLength(1)
  })

  it('a connection between two places with areas is an exit where no opening joins them; secret marked, one-way its way', () => {
    const adj = regionAdjacency(map, [R, S, T], [{ a: 'R', b: 'T', secret: true }, { a: 'S', b: 'R', oneWay: true }])
    expect(adj.get(placeRegion('R'))!.find(e => e.to === placeRegion('T'))).toEqual({ to: placeRegion('T'), sides: [], connection: true, secret: true })
    expect(adj.get(placeRegion('T'))!.map(e => e.to)).toEqual([placeRegion('R')])
    expect(adj.get(placeRegion('S'))!.some(e => e.to === placeRegion('R'))).toBe(true)
    expect(adj.get(placeRegion('R'))!.some(e => e.to === placeRegion('S'))).toBe(false)
    // An opening wins over a connection: R to P stays the opening's.
    const adj2 = regionAdjacency(map, [R, S, T], [{ a: 'R', b: 'S' }])
    expect(adj2.get(placeRegion('R'))!.find(e => e.to === placeRegion('S'))!.connection).toBe(true)
  })
})

describe('exitMarkers', () => {
  it('one arrow per run of open sides, at its middle, pointing out', () => {
    const adj = regionAdjacency(map, [R, S, T])
    const areas = regionAreas(map, [R, S, T])
    const [m] = exitMarkers(grid, adj.get(placeRegion('R'))![0], areas, placeRegion('R'))
    expect(m).toEqual({ x: 40, y: 20, dx: 1, dy: 0 })
    expect(exitMarkers(grid, adj.get(blockRegion('p'))![0], areas, blockRegion('p'))).toEqual([{ x: 40, y: 20, dx: -1, dy: 0 }])
  })

  it('a loose exit has one arrow (its longest run); a connection one toward the other area', () => {
    const adj = regionAdjacency({ ...map, mapOpenings: undefined }, [R, S, T], [{ a: 'R', b: 'S', secret: true }])
    const areas = regionAreas(map, [R, S, T])
    expect(exitMarkers(grid, adj.get(placeRegion('R'))!.find(e => e.to === placeRegion('T'))!, areas, placeRegion('R'))).toEqual([{ x: 20, y: 40, dx: 0, dy: 1 }])
    const [c] = exitMarkers(grid, adj.get(placeRegion('R'))!.find(e => e.to === placeRegion('S'))!, areas, placeRegion('R'))
    expect(c.x).toBe(40)
    expect(c.dx).toBeGreaterThan(0.9)
  })
})

describe('spots', () => {
  const locations = [loc('root'), { ...map, parentId: 'root' }, R, S, T, loc('U', { parentId: 'map' })]
  it('a place with squares is a region of its parent\'s map; a block of its holder\'s; others none', () => {
    expect(spotRegion(locations, { placeId: 'R' })).toEqual({ holderId: 'map', region: placeRegion('R') })
    expect(spotRegion(locations, { placeId: 'map', blockId: 'p' })).toEqual({ holderId: 'map', region: blockRegion('p') })
    expect(spotRegion(locations, { placeId: 'map', blockId: 'gone' })).toBeUndefined()
    expect(spotRegion(locations, { placeId: 'U' })).toBeUndefined()
    expect(sameSpot({ placeId: 'map' }, { placeId: 'map', blockId: undefined })).toBe(true)
    expect(sameSpot({ placeId: 'map' }, { placeId: 'map', blockId: 'p' })).toBe(false)
  })
  it('a spot\'s exits lead to spots: a block on the holder\'s map, a place', () => {
    expect(exitsOfSpot(locations, [], { placeId: 'R' })!.exits.map(e => e.spot)).toEqual([{ placeId: 'map', blockId: 'p' }])
    expect(exitsOfSpot(locations, [], { placeId: 'map', blockId: 'p' })!.exits.map(e => e.spot)).toEqual([{ placeId: 'R' }, { placeId: 'S' }])
  })
  // A second floor (map `up`): a room A and a hallway block H, apart (no opening between them).
  const A = loc('A', { parentId: 'up', area: { squares: encodeSquares(rect(0, 0, 3, 3)) } })
  const H: MapBlock = { id: 'h', squares: encodeSquares(rect(6, 0, 9, 3)) }
  const up = loc('up', { parentId: 'root', mapGrid: grid, mapBlocks: [H], mapOpenings: encodeOpenings([], []) })
  const floors = [...locations, up, A]
  const way = (id: string, a: string, b: string, more: object = {}) => ({ id, a, b, createdAt: now, updatedAt: now, ...more })
  it('a connection ending on a block is an exit into it, on its map (T to the passage, which no opening joins)', () => {
    const stairs = way('c', 'T', 'map', { bBlock: 'p' })
    expect(regionAdjacency(map, [R, S, T], [stairs]).get(placeRegion('T'))!.map(e => e.to)).toContain(blockRegion('p'))
    expect(exitsOfSpot(floors, [stairs], { placeId: 'T' })!.exits.find(e => e.connection)!.spot).toEqual({ placeId: 'map', blockId: 'p' })
    // And back, from the block.
    expect(exitsOfSpot(floors, [stairs], { placeId: 'map', blockId: 'p' })!.exits.map(e => e.spot)).toContainEqual({ placeId: 'T' })
  })
  it('stairs to another floor are exits: a room to a hallway block there, and a block to a room (one-way only its way)', () => {
    const stairs = way('s', 'R', 'up', { bBlock: 'h' })
    const fromR = exitsOfSpot(floors, [stairs], { placeId: 'R' })!.exits
    expect(fromR.map(e => e.spot)).toEqual([{ placeId: 'map', blockId: 'p' }, { placeId: 'up', blockId: 'h' }])
    expect(fromR[1]).toMatchObject({ connection: true, sides: [] })
    expect(exitsOfSpot(floors, [stairs], { placeId: 'up', blockId: 'h' })!.exits.map(e => e.spot)).toEqual([{ placeId: 'R' }])
    const down = way('d', 'up', 'A', { aBlock: 'h', oneWay: true, secret: true })
    expect(exitsOfSpot(floors, [down], { placeId: 'up', blockId: 'h' })!.exits).toMatchObject([{ spot: { placeId: 'A' }, secret: true }])
    expect(exitsOfSpot(floors, [down], { placeId: 'A' })!.exits).toEqual([])
  })
  it('a block gone reads as the place holding its map: no exit onto it', () => {
    const stairs = way('s', 'R', 'up', { bBlock: 'gone' })
    expect(exitsOfSpot(floors, [stairs], { placeId: 'R' })!.exits.map(e => e.spot)).toEqual([{ placeId: 'map', blockId: 'p' }])
  })
})

describe('framed around the party (partyFit, playerFocus)', () => {
  const img = { w: 1000, h: 800 }
  it('the group\'s area and those it opens into; on a masked map only the revealed ones', () => {
    const fit = partyFit(map, [R, S, T], [], { placeId: 'R' }, ['a'], false)
    expect(new Set(fit.cells!.map(c => `${c[0]},${c[1]}`)).size).toBe(16 + 8)
    // Masked: P is hidden, so only R itself.
    expect(partyFit(map, [R, S, T], [], { placeId: 'R' }, ['a'], true).cells).toHaveLength(16)
    const shownP = { ...map, mapBlocks: [{ ...P, revealed: true }] }
    expect(partyFit(shownP, [R, S, T], [], { placeId: 'R' }, ['a'], true).cells).toHaveLength(24)
    // From the block: R and S (both open into it).
    expect(partyFit(map, [R, S, T], [], { placeId: 'map', blockId: 'p' }, ['a'], false).cells).toHaveLength(8 + 16 + 16)
    // Its bounds with a square's margin.
    const focus = playerFocus({ masked: true, grid, areas: [], pins: [], fit }, img)
    expect(focus).toEqual({ x0: -10, y0: -10, x1: 70, y1: 50 })
  })
  it('with no area, the group\'s markers with six squares\' margin (no grid: an eighth of the shorter side); none: as for all', () => {
    const fit = partyFit(map, [R, S, T], [], { placeId: 'U' }, ['a'], false)
    expect(fit).toEqual({ pcs: ['a'] })
    const pins = [{ id: 'x', x: 0.5, y: 0.5, pcs: [{ id: 'a', name: 'A', inside: false }] }, { id: 'y', x: 0.1, y: 0.1, pcs: [{ id: 'b', name: 'B', inside: false }] }]
    expect(playerFocus({ grid, pins, fit }, img)).toEqual({ x0: 440, y0: 340, x1: 560, y1: 460 })
    expect(playerFocus({ pins, fit }, img)).toEqual({ x0: 400, y0: 300, x1: 600, y1: 500 })
    expect(playerFocus({ pins: [], fit }, img)).toBeNull()
  })
  it('a fit action sets it, and "all" clears it', () => {
    expect(applyPlayerAction(undefined, { kind: 'fit', fit: 'party' })).toEqual({ fit: 'party' })
    expect(applyPlayerAction({ fit: 'party', view: 'map' }, { kind: 'fit', fit: 'all' })).toEqual({ view: 'map' })
  })
})
