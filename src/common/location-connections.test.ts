import { describe, expect, it } from 'vitest'
import type { Connection } from './types'
import { arcControl, arcOf, arcPoint, arcThrough, distanceToSegment, trimCurve, canConnect, connectionBetween, connectionsOf, curveTangent, directionFrom, liveConnections, mapConnections, mapStubDirections, newConnection, otherEnd, reversed, screenDirection, stubDirections, withoutBend, blockEnd, blockGone, blockMadePlace, connectionsAt, endKey, parseEnd } from './location-connections'
import { toImage, toScreen, type MapView, type Rotation } from './location-map'

const loc = (id: string, more: { parentId?: string; mapPos?: { x: number; y: number } } = {}) => ({ id, name: id, ...more })
const at = { x: 0.5, y: 0.5 }
// A town with a map: the market and the inn are pins, the gallows not placed; the chapel holds the nave.
const places = [
  loc('root'), loc('town', { parentId: 'root' }), loc('abbey', { parentId: 'root' }),
  loc('market', { parentId: 'town', mapPos: at }), loc('inn', { parentId: 'town', mapPos: at }), loc('gallows', { parentId: 'town' }),
  loc('chapel', { parentId: 'town', mapPos: at }), loc('nave', { parentId: 'chapel', mapPos: at }), loc('vestry', { parentId: 'chapel', mapPos: at }),
]
const conn = (id: string, a: string, b: string, more: Partial<Connection> = {}): Connection => ({ id, a, b, createdAt: '', updatedAt: '', ...more })
const ids = (cs: { id: string }[]) => cs.map(c => c.id)

describe('location connections', () => {
  const all = [
    conn('road', 'market', 'inn'), conn('lane', 'market', 'gallows'), conn('door', 'nave', 'market'), conn('path', 'inn', 'abbey', { oneWay: true }),
    conn('aisle', 'nave', 'vestry'), conn('gone', 'market', 'deleted'), conn('ev', 'market', 'storm'),
  ]

  it('lists the connections of a place, dropping those to a deleted place (the storm is gone)', () => {
    expect(ids(connectionsOf(liveConnections(all, places), 'market'))).toEqual(['road', 'lane', 'door'])
    expect(otherEnd(all[2], 'market')).toBe('nave')
    expect(ids(liveConnections(all, places))).toEqual(['road', 'lane', 'door', 'path', 'aisle'])
  })

  it('splits a map\'s connections into lines between its pins and stubs to places off it', () => {
    const town = mapConnections(all, places, 'town')
    expect(town.lines.map(l => `${l.connection.id}:${l.a.key}-${l.b.key}`)).toEqual(['road:market-inn'])
    // The unplaced gallows, the nave inside the chapel, the abbey up the tree: stubs from the pin here.
    expect(town.stubs.map(s => `${s.connection.id}:${s.near.key}>${s.far.key}`)).toEqual(['lane:market>gallows', 'door:market>nave', 'path:inn>abbey'])
    // The chapel's map: the aisle between its pins, the door a stub out to the market.
    const chapel = mapConnections(all, places, 'chapel')
    expect(ids(chapel.lines.map(l => l.connection))).toEqual(['aisle'])
    expect(chapel.stubs.map(s => `${s.near.key}>${s.far.key}`)).toEqual(['nave>market'])
    // The root's map has no pins placed: nothing.
    expect(mapConnections(all, places, 'root')).toEqual({ lines: [], stubs: [] })
  })

  it('refuses duplicates (either way round), a place to itself, and a missing place', () => {
    expect(connectionBetween(all, 'inn', 'market')?.id).toBe('road')
    expect(canConnect(all, places, 'inn', 'market')).toBe(false)
    expect(canConnect(all, places, 'market', 'market')).toBe(false)
    expect(canConnect(all, places, 'market', 'storm')).toBe(false)
    expect(canConnect(all, places, 'market', 'missing')).toBe(false)
    expect(newConnection(all, places, 'inn', 'market', 'x', 'now')).toBeNull()
    expect(newConnection(all, places, 'inn', 'gallows', 'x', 'now')).toEqual({ id: 'x', a: 'inn', b: 'gallows', createdAt: 'now', updatedAt: 'now' })
  })

  it('says which way a one-way connection goes, and reverses it', () => {
    const path = all[3]
    expect(directionFrom(path, 'inn')).toBe('out')
    expect(directionFrom(path, 'abbey')).toBe('in')
    expect(directionFrom(all[0], 'inn')).toBe('both')
    expect(directionFrom(reversed(path), 'abbey')).toBe('out')
    expect(reversed({ ...path, arc: { along: 0.5, across: 0.2 } }).arc).toEqual({ along: 0.5, across: -0.2 })
  })

  it('points stubs outward from the map\'s centre, fanned out around that', () => {
    const [right] = stubDirections({ x: 300, y: 100 }, { x: 100, y: 100 }, 1)
    expect(right.x).toBeCloseTo(1)
    expect(right.y).toBeCloseTo(0)
    const [up] = stubDirections({ x: 100, y: 100 }, { x: 100, y: 100 }, 1)
    expect(up.y).toBeCloseTo(-1)
    // Two stubs from a pin below the centre: the first straight down, the next turned clear of it.
    const two = stubDirections({ x: 100, y: 300 }, { x: 100, y: 100 }, 2)
    expect(two[0].y).toBeCloseTo(1)
    expect(two[1].y).toBeGreaterThan(0.7)
    expect(Math.acos(two[0].x * two[1].x + two[0].y * two[1].y)).toBeGreaterThanOrEqual(0.6)
    // A line already leaving the pin that way: the stub turns away from it.
    const [clear] = stubDirections({ x: 300, y: 100 }, { x: 100, y: 100 }, 1, [0.1])
    expect(Math.abs(Math.atan2(clear.y, clear.x) - 0.1)).toBeGreaterThanOrEqual(0.6)
  })
})

describe('connections ending on a block (a hallway on a battle map)', () => {
  // The chapel's map has a passage block p; the town's map a lane block l.
  const withBlocks = places.map(p => p.id === 'chapel' ? { ...p, mapBlocks: [{ id: 'p', squares: ['0: 0'] }] } : p.id === 'town' ? { ...p, mapBlocks: [{ id: 'l', squares: ['0: 0'] }] } : p)
  const stairs = conn('stairs', 'chapel', 'vestry', { aBlock: 'p' })
  const lane = conn('lane', 'town', 'nave', { aBlock: 'l' })

  it('names a block end by its key, apart from the place holding its map', () => {
    expect(blockEnd('chapel', 'p')).toBe('block:chapel:p')
    expect(parseEnd('block:chapel:p')).toEqual({ placeId: 'chapel', blockId: 'p' })
    expect(parseEnd('nave')).toEqual({ placeId: 'nave' })
    expect(endKey(stairs, 'a', withBlocks)).toBe('block:chapel:p')
    expect(otherEnd(stairs, 'vestry', withBlocks)).toBe('block:chapel:p')
    expect(ids(connectionsAt([stairs], 'chapel', withBlocks))).toEqual([])
    expect(ids(connectionsAt([stairs], 'block:chapel:p', withBlocks))).toEqual(['stairs'])
    // Deleting the chapel deletes it all the same.
    expect(ids(connectionsOf([stairs], 'chapel'))).toEqual(['stairs'])
  })

  it('connects a pin to a block, a block to a block of the same map, never a block that isn\'t there', () => {
    expect(newConnection([], withBlocks, 'nave', 'block:chapel:p', 'x', 'now')).toEqual({ id: 'x', a: 'nave', b: 'chapel', bBlock: 'p', createdAt: 'now', updatedAt: 'now' })
    expect(canConnect([stairs], withBlocks, 'vestry', 'block:chapel:p')).toBe(false)
    expect(canConnect([], withBlocks, 'block:chapel:p', 'block:chapel:p')).toBe(false)
    expect(canConnect([], withBlocks, 'block:chapel:p', 'block:town:l')).toBe(true)
    expect(canConnect([], withBlocks, 'block:chapel:gone', 'nave')).toBe(false)
    expect(canConnect([], withBlocks, 'block:chapel:p', 'chapel')).toBe(true)
  })

  it('draws a block end on its holder\'s map (a line to a pin there, a stub to another map)', () => {
    const chapel = mapConnections([stairs, lane], withBlocks, 'chapel')
    expect(chapel.lines.map(l => `${l.a.key}-${l.b.key}:${l.a.block?.id}`)).toEqual(['block:chapel:p-vestry:p'])
    expect(chapel.stubs.map(s => `${s.near.key}>${s.far.key}`)).toEqual(['nave>block:town:l'])
    const town = mapConnections([stairs, lane], withBlocks, 'town')
    expect(town.stubs.map(s => `${s.near.key}>${s.far.key}:${s.far.place.id}`)).toEqual(['block:town:l>nave:nave'])
  })

  it('a block gone reads as the place holding its map, never dropped; reversing swaps the blocks too', () => {
    const gone = conn('g', 'chapel', 'vestry', { aBlock: 'old' })
    expect(blockGone(gone, 'a', withBlocks)).toBe(true)
    expect(blockGone(stairs, 'a', withBlocks)).toBe(false)
    expect(endKey(gone, 'a', withBlocks)).toBe('chapel')
    expect(ids(liveConnections([gone], withBlocks))).toEqual(['g'])
    expect(ids(connectionsAt([gone], 'chapel', withBlocks))).toEqual(['g'])
    // Drawn from the chapel's pin on the town's map, a stub into it.
    expect(mapConnections([gone], withBlocks, 'town').stubs.map(s => `${s.near.key}>${s.far.key}`)).toEqual(['chapel>vestry'])
    // A block ending on its own holder, once the block is gone, is no connection to draw (but is kept).
    expect(liveConnections([conn('self', 'chapel', 'chapel', { aBlock: 'old' })], withBlocks)).toEqual([])
    expect(reversed(stairs)).toMatchObject({ a: 'vestry', b: 'chapel', bBlock: 'p' })
    expect(reversed(stairs).aBlock).toBeUndefined()
  })

  it('Make a place: its connections end on the new place', () => {
    const out = blockMadePlace([stairs, lane, conn('both', 'chapel', 'chapel', { aBlock: 'p', bBlock: 'q' })], 'chapel', 'p', 'hall')
    expect(out.map(c => [c.id, c.a, c.aBlock, c.b, c.bBlock])).toEqual([['stairs', 'hall', undefined, 'vestry', undefined], ['both', 'hall', undefined, 'chapel', 'q']])
  })
})

describe('arcs', () => {
  const square = { w: 100, h: 100 }
  const a = { x: 0, y: 0.5 }, b = { x: 1, y: 0.5 }
  it('puts the arc\'s point along a→b and to its left for a positive across, the curve through it', () => {
    // East from (0, 0.5) to (1, 0.5): left is up (y down).
    expect(arcPoint(a, b, { along: 0.5, across: 0.25 }, square)).toEqual({ x: 0.5, y: 0.25 })
    expect(arcPoint(a, b, { along: 0.2, across: -0.25 }, square)).toEqual({ x: 0.2, y: 0.75 })
    expect(arcPoint(a, b, undefined, square)).toEqual({ x: 0.5, y: 0.5 })
    // Control = 2P − (A+B)/2: the curve's middle (t = ½) is P.
    const arc = { along: 0.2, across: 0.3 }
    const c = arcControl(a, b, arc, square), mid = { x: 0.25 * a.x + 0.5 * c.x + 0.25 * b.x, y: 0.25 * a.y + 0.5 * c.y + 0.25 * b.y }
    const pt = arcPoint(a, b, arc, square)
    expect(mid.x).toBeCloseTo(pt.x)
    expect(mid.y).toBeCloseTo(pt.y)
    const back = arcThrough(a, b, { x: 0.2, y: 0.2 }, square)
    expect(back.along).toBeCloseTo(0.2)
    expect(back.across).toBeCloseTo(0.3)
  })

  it('works in the image\'s pixels, whatever its proportions', () => {
    // A 200x100 image: a→b is 200px long; across 0.25 is 50px up, half the height.
    expect(arcPoint(a, b, { along: 0.5, across: 0.25 }, { w: 200, h: 100 })).toEqual({ x: 0.5, y: 0 })
    const c = { x: 0.1, y: 0.2 }, d = { x: 0.7, y: 0.9 }, img = { w: 300, h: 120 }
    const p = arcPoint(c, d, { along: 0.3, across: 0.4 }, img)
    const r = arcThrough(c, d, p, img)
    expect(r.along).toBeCloseTo(0.3)
    expect(r.across).toBeCloseTo(0.4)
  })

  it('keeps its shape on the screen under a turn, a zoom and a pan', () => {
    const img = { w: 900, h: 600 }, pa = { x: 0.45, y: 0.4 }, pb = { x: 0.25, y: 0.65 }, arc = { along: 0.3, across: 0.2 }
    for (const rotation of [0, 90, 180, 270]) {
      const view = { scale: 0.7, x: 30, y: -12 }
      const sa = toScreen(pa, img, rotation, view), sb = toScreen(pb, img, rotation, view)
      // The same construction on the screen (square pixels) gives the point drawn there.
      const want = arcPoint(sa, sb, arc, { w: 1, h: 1 })
      const got = toScreen(arcPoint(pa, pb, arc, img), img, rotation, view)
      expect(got.x).toBeCloseTo(want.x)
      expect(got.y).toBeCloseTo(want.y)
      // And a point on the screen reads back as the same arc.
      const back = arcThrough(pa, pb, toImage(got, img, rotation, view), img)
      expect(back.along).toBeCloseTo(0.3)
      expect(back.across).toBeCloseTo(0.2)
    }
    expect(curveTangent({ x: 0, y: 0 }, { x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 })
  })

  it('reads an older bend as an arc, keeps the shape when reversed, and measures straightness', () => {
    const c = { id: 'x', a: 'p', b: 'q', createdAt: '', updatedAt: '', bend: 0.2 }
    expect(arcOf(c)).toEqual({ along: 0.5, across: 0.2 })
    const written = withoutBend(c) as Record<string, unknown>
    expect('bend' in written).toBe(false)
    expect(written.arc).toEqual({ along: 0.5, across: 0.2 })
    const r = reversed({ ...c, bend: undefined, arc: { along: 0.3, across: 0.2 } }) as Record<string, unknown>
    expect(r.arc).toEqual({ along: 0.7, across: -0.2 })
    expect('bend' in r).toBe(false)
    // The same point either way round.
    const img = { w: 300, h: 200 }, pa = { x: 0.1, y: 0.2 }, pb = { x: 0.8, y: 0.6 }
    const one = arcPoint(pa, pb, { along: 0.3, across: 0.2 }, img), other = arcPoint(pb, pa, { along: 0.7, across: -0.2 }, img)
    expect(one.x).toBeCloseTo(other.x)
    expect(one.y).toBeCloseTo(other.y)
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(3)
    expect(distanceToSegment({ x: 14, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(5)
  })
})

describe('trimming a connection to the markers\' rims', () => {
  it('starts and ends a straight line at the rims', () => {
    const t = trimCurve({ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, 18)!
    expect(t.p.x).toBeCloseTo(18)
    expect(t.q.x).toBeCloseTo(82)
    expect(t.c.y).toBeCloseTo(0)
  })

  it('keeps an arc on the same curve, ending on the rims', () => {
    const p = { x: 0, y: 0 }, q = { x: 100, y: 0 }, c = { x: 50, y: -60 }
    const t = trimCurve(p, c, q, 18)!
    expect(Math.hypot(t.p.x - p.x, t.p.y - p.y)).toBeCloseTo(18)
    expect(Math.hypot(t.q.x - q.x, t.q.y - q.y)).toBeCloseTo(18)
    // The trimmed piece's middle is on the original curve (whose middle is (50, -30)): symmetric, so the same point.
    const mid = { x: 0.25 * t.p.x + 0.5 * t.c.x + 0.25 * t.q.x, y: 0.25 * t.p.y + 0.5 * t.c.y + 0.25 * t.q.y }
    expect(mid.x).toBeCloseTo(50)
    expect(mid.y).toBeCloseTo(-30)
  })

  it('draws nothing between markers that touch', () => {
    expect(trimCurve({ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 30, y: 0 }, 18)).toBeNull()
  })
})

describe('stubs on a map: a property of the map, not of the view', () => {
  const img = { w: 800, h: 400 }
  const pin = { x: 0.9, y: 0.4 }
  const angle = (d: { x: number; y: number }) => Math.atan2(d.y, d.x)
  const shown = (rotation: Rotation, view: MapView) =>
    mapStubDirections(pin, img, 2, [{ x: 0.5, y: 0.4 }]).map(d => screenDirection(pin, d, img, p => toScreen(p, img, rotation, view)))

  it('points away from the image\'s centre, in its pixels, clear of the pin\'s lines', () => {
    // A pin right of the centre: its stub points right, turned clear of nothing; a line leaving left doesn't move it.
    const [right] = mapStubDirections(pin, img, 1, [{ x: 0.5, y: 0.4 }])
    expect(right.x).toBeGreaterThan(0.9)
    // Worked out in pixels, not 0-1 positions: on a wide image a pin at (0.75, 0.75) is nearer below than right.
    const [d] = mapStubDirections({ x: 0.75, y: 0.75 }, img, 1)
    expect(angle(d)).toBeCloseTo(Math.atan2(100, 200))
  })

  it('is the same for any pan or zoom', () => {
    const base = shown(0, { scale: 1, x: 0, y: 0 })
    for (const view of [{ scale: 1, x: 300, y: -120 }, { scale: 0.37, x: -50, y: 900 }, { scale: 4, x: 12, y: 7 }]) {
      shown(0, view).forEach((d, i) => { expect(d.x).toBeCloseTo(base[i].x); expect(d.y).toBeCloseTo(base[i].y) })
    }
  })

  it('turns with the map', () => {
    const view = { scale: 0.5, x: 10, y: 20 }
    const base = shown(0, view)
    for (const rotation of [90, 180, 270] as Rotation[]) {
      const turned = shown(rotation, view)
      // A quarter turn clockwise turns each stub a quarter turn clockwise on the screen (y down).
      turned.forEach((d, i) => {
        const a = rotation * Math.PI / 180
        expect(d.x).toBeCloseTo(base[i].x * Math.cos(a) - base[i].y * Math.sin(a))
        expect(d.y).toBeCloseTo(base[i].x * Math.sin(a) + base[i].y * Math.cos(a))
      })
    }
  })
})
