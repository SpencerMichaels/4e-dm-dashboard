import { describe, expect, it } from 'vitest'
import type { Connection } from './types'
import { bendThrough, trimCurve, canConnect, connectionBetween, connectionsOf, curveControl, curveMid, curveTangent, directionFrom, liveConnections, mapConnections, newConnection, otherEnd, reversed, stubDirections } from './location-connections'
import { toImage, toScreen } from './location-map'

const loc = (id: string, more: { parentId?: string; mapPos?: { x: number; y: number }; event?: boolean } = {}) => ({ id, name: id, ...more })
const at = { x: 0.5, y: 0.5 }
// A town with a map: the market and the inn are pins, the gallows not placed; the chapel holds the nave; an event.
const places = [
  loc('town'), loc('abbey'),
  loc('market', { parentId: 'town', mapPos: at }), loc('inn', { parentId: 'town', mapPos: at }), loc('gallows', { parentId: 'town' }),
  loc('chapel', { parentId: 'town', mapPos: at }), loc('nave', { parentId: 'chapel', mapPos: at }), loc('vestry', { parentId: 'chapel', mapPos: at }),
  loc('storm', { parentId: 'town', event: true }),
]
const conn = (id: string, a: string, b: string, more: Partial<Connection> = {}): Connection => ({ id, a, b, createdAt: '', updatedAt: '', ...more })
const ids = (cs: { id: string }[]) => cs.map(c => c.id)

describe('location connections', () => {
  const all = [
    conn('road', 'market', 'inn'), conn('lane', 'market', 'gallows'), conn('door', 'nave', 'market'), conn('path', 'inn', 'abbey', { oneWay: true }),
    conn('aisle', 'nave', 'vestry'), conn('gone', 'market', 'deleted'), conn('ev', 'market', 'storm'),
  ]

  it('lists the connections of a place, dropping those to a deleted place or an event', () => {
    expect(ids(connectionsOf(liveConnections(all, places), 'market'))).toEqual(['road', 'lane', 'door'])
    expect(otherEnd(all[2], 'market')).toBe('nave')
    expect(ids(liveConnections(all, places))).toEqual(['road', 'lane', 'door', 'path', 'aisle'])
  })

  it('splits a map\'s connections into lines between its pins and stubs to places off it', () => {
    const town = mapConnections(all, places, 'town')
    expect(town.lines.map(l => `${l.connection.id}:${l.a.id}-${l.b.id}`)).toEqual(['road:market-inn'])
    // The unplaced gallows, the nave inside the chapel, the abbey up the tree: stubs from the pin here.
    expect(town.stubs.map(s => `${s.connection.id}:${s.near.id}>${s.far.id}`)).toEqual(['lane:market>gallows', 'door:market>nave', 'path:inn>abbey'])
    // The chapel's map: the aisle between its pins, the door a stub out to the market.
    const chapel = mapConnections(all, places, 'chapel')
    expect(ids(chapel.lines.map(l => l.connection))).toEqual(['aisle'])
    expect(chapel.stubs.map(s => `${s.near.id}>${s.far.id}`)).toEqual(['nave>market'])
    // The top level has no pins: nothing.
    expect(mapConnections(all, places, undefined)).toEqual({ lines: [], stubs: [] })
  })

  it('refuses duplicates (either way round), a place to itself, and events', () => {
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
    expect(reversed({ ...path, bend: 0.2 }).bend).toBe(-0.2)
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

describe('bent connections', () => {
  const square = { w: 100, h: 100 }
  it('puts the midpoint to the left of a→b for a positive bend, and the control point twice as far', () => {
    // East from (0, 0.5) to (1, 0.5): left is up (y down).
    const a = { x: 0, y: 0.5 }, b = { x: 1, y: 0.5 }
    expect(curveMid(a, b, 0.25, square)).toEqual({ x: 0.5, y: 0.25 })
    expect(curveControl(a, b, 0.25, square)).toEqual({ x: 0.5, y: 0 })
    expect(curveMid(a, b, -0.25, square)).toEqual({ x: 0.5, y: 0.75 })
    expect(curveMid(a, b, undefined, square)).toEqual({ x: 0.5, y: 0.5 })
    expect(bendThrough(a, b, { x: 0.3, y: 0.25 }, square)).toBeCloseTo(0.25)
    expect(bendThrough(a, b, { x: 0.3, y: 0.5 }, square)).toBeCloseTo(0)
  })

  it('works in the image\'s pixels, whatever its proportions', () => {
    // A 200x100 image: a→b is 200px long, a bend of 0.25 is 50px up, half the height.
    const a = { x: 0, y: 0.5 }, b = { x: 1, y: 0.5 }
    expect(curveMid(a, b, 0.25, { w: 200, h: 100 })).toEqual({ x: 0.5, y: 0 })
    // A diagonal: the midpoint's offset is perpendicular in pixels, and bendThrough reads it back.
    const c = { x: 0.1, y: 0.2 }, d = { x: 0.7, y: 0.9 }, img = { w: 300, h: 120 }
    const m = curveMid(c, d, 0.3, img)
    const dot = ((m.x - (c.x + d.x) / 2) * img.w) * ((d.x - c.x) * img.w) + ((m.y - (c.y + d.y) / 2) * img.h) * ((d.y - c.y) * img.h)
    expect(dot).toBeCloseTo(0)
    expect(bendThrough(c, d, m, img)).toBeCloseTo(0.3)
  })

  it('keeps its shape on the screen under a turn, a zoom and a pan', () => {
    const img = { w: 900, h: 600 }, a = { x: 0.45, y: 0.4 }, b = { x: 0.25, y: 0.65 }
    for (const rotation of [0, 90, 180, 270]) {
      const view = { scale: 0.7, x: 30, y: -12 }
      const sa = toScreen(a, img, rotation, view), sb = toScreen(b, img, rotation, view)
      // The same construction on the screen (square pixels) gives the midpoint drawn there.
      const want = curveMid(sa, sb, 0.2, { w: 1, h: 1 })
      const got = toScreen(curveMid(a, b, 0.2, img), img, rotation, view)
      expect(got.x).toBeCloseTo(want.x)
      expect(got.y).toBeCloseTo(want.y)
      // And a point on the screen reads back as the same bend.
      expect(bendThrough(a, b, toImage(got, img, rotation, view), img)).toBeCloseTo(0.2)
    }
    expect(curveTangent({ x: 0, y: 0 }, { x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 })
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
