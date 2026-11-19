import { describe, expect, it } from 'vitest'
import type { Connection } from './types'
import { canConnect, connectionBetween, connectionsOf, directionFrom, liveConnections, mapConnections, newConnection, otherEnd, reversed, stubDirections } from './location-connections'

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
