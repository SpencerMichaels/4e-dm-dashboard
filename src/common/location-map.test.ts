import { describe, expect, it } from 'vitest'
import type { Location, PlayerCharacter } from './types'
import {
  duplicateKeys, eventPlace, fitView, keyLabel, keysAfterDrop, nextKey, nextKeyPrefix, nextRotation, parseKey, partyLocation, partyPlaces, pcsWithin, placesIn, playerMap, readingOrder,
  renumberChanges, rotatePoint, rotatedSize, toImage, toScreen, unrotatePoint, zoomAt,
} from './location-map'

const loc = (id: string, name: string, more: Partial<Location> = {}): Location =>
  ({ id, name, description: '', tags: [], createdAt: '', updatedAt: '', ...more })
const pc = (id: string, locationId?: string, more: Partial<PlayerCharacter> = {}): PlayerCharacter =>
  ({ id, name: id, playerName: '', createdAt: '', updatedAt: '', locationId, ...more })

const town = [
  loc('town', 'Harrowmere', { keyPrefix: 'T', mapImageId: 'town.png' }),
  loc('market', 'Market', { parentId: 'town', key: '1', mapPos: { x: 0.5, y: 0.5 }, revealed: true }),
  loc('inn', 'Inn', { parentId: 'town', key: '2', mapPos: { x: 0.3, y: 0.6 } }),
  loc('chapel', 'Chapel', { parentId: 'town', key: '10', mapPos: { x: 0.7, y: 0.3 }, keyPrefix: 'C' }),
  loc('nave', 'Nave', { parentId: 'chapel', key: '1' }),
  loc('vestry', 'Vestry', { parentId: 'chapel', key: '2' }),
  loc('ambush', 'Ambush', { parentId: 'town', event: true }),
  loc('fen', 'Fen'),
]

describe('keys', () => {
  it('sorts the places on a map by key, numbers by value, never listing events', () => {
    expect(placesIn(town, 'town').map(l => l.id)).toEqual(['market', 'inn', 'chapel'])
    expect(placesIn(town, undefined).map(l => l.id)).toEqual(['fen', 'town'])
  })

  it('shows a key after its map\'s letter and strips the letter typed', () => {
    expect(keyLabel('3', 'C')).toBe('C3')
    expect(keyLabel(undefined, 'C')).toBe('')
    expect(parseKey('c4', 'C')).toBe('4')
    expect(parseKey(' 4a ', 'C')).toBe('4a')
    expect(parseKey('C', 'C')).toBe('C')
    expect(parseKey('  ', 'C')).toBeUndefined()
  })

  it('takes the next free number, and finds keys used twice', () => {
    expect(nextKey(placesIn(town, 'town'))).toBe('11')
    expect(nextKey([])).toBe('1')
    expect([...duplicateKeys([{ key: '1' }, { key: '2a' }, { key: '2A' }, {}])]).toEqual(['2A'])
  })

  it('gives a new map its name\'s initial, else the first free letter', () => {
    expect(nextKeyPrefix(town, 'fen', 'Fen')).toBe('F')
    expect(nextKeyPrefix(town, 'x', 'Crypt')).toBe('A')
    expect(nextKeyPrefix(town, 'chapel', 'Chapel')).toBe('C')
  })
})

describe('reading order', () => {
  const at = (id: string, x: number, y: number) => ({ id, mapPos: { x, y } })
  it('reads rows top to bottom, left to right within a row', () => {
    const order = readingOrder([at('c', 0.2, 0.52), at('a', 0.8, 0.1), at('b', 0.1, 0.5), at('d', 0.5, 0.9), at('e', 0.4, 0.13)])
    expect(order.map(p => p.id)).toEqual(['e', 'a', 'b', 'c', 'd'])
  })

  it('renumbers the places on the map in reading order, then the ones off it', () => {
    const places = [
      loc('a', 'A', { key: '1', mapPos: { x: 0.9, y: 0.1 } }),
      loc('b', 'B', { key: '2', mapPos: { x: 0.1, y: 0.1 } }),
      loc('c', 'C', { key: '3', mapPos: { x: 0.5, y: 0.8 } }),
      loc('d', 'D', { key: '3a' }),
      loc('e', 'E'),
    ]
    expect(renumberChanges(places).map(c => `${c.place.id} ${c.from ?? '-'}->${c.to}`)).toEqual(['b 2->1', 'a 1->2', 'd 3a->4'])
  })
})

describe('where the party is', () => {
  it('is the active PCs\' place', () => {
    expect(partyLocation(town, [pc('a', 'nave'), pc('b', 'nave'), pc('c', 'fen', { active: false })])).toBe('nave')
  })

  it('is the closest place holding a split party\'s places', () => {
    expect(partyLocation(town, [pc('a', 'nave'), pc('b', 'vestry')])).toBe('chapel')
    expect(partyLocation(town, [pc('a', 'nave'), pc('b', 'market')])).toBe('town')
    expect(partyLocation(town, [pc('a', 'nave'), pc('b', 'chapel')])).toBe('chapel')
  })

  it('is the top level when the places share none, or no PC has one', () => {
    expect(partyLocation(town, [pc('a', 'nave'), pc('b', 'fen')])).toBeUndefined()
    expect(partyLocation(town, [pc('a'), pc('b', 'gone')])).toBeUndefined()
    expect(partyPlaces(town, [pc('a', 'nave'), pc('b', 'nave'), pc('c', 'fen')])).toEqual(['nave', 'fen'])
  })

  it('counts PCs in a place inside one as in it', () => {
    expect(pcsWithin(town, [pc('a', 'nave'), pc('b', 'market')], 'chapel').map(p => p.id)).toEqual(['a'])
  })
})

describe('the players\' map', () => {
  it('shows revealed pins and pins with PCs there, with names and PCs only', () => {
    const map = playerMap(town, [pc('a', 'nave', { color: 'red' }), pc('b', 'chapel'), pc('z', 'inn', { active: false })], 'town', { name: 'Harrowmere', imageId: 'town.png' })
    expect(map.title).toBe('Harrowmere')
    expect(map.imageId).toBe('town.png')
    expect(map.pins.map(p => p.id)).toEqual(['market', 'chapel'])
    expect(map.pins[1]).toEqual({ id: 'chapel', name: 'Chapel', x: 0.7, y: 0.3, faceImageId: undefined, pcs: [
      { id: 'a', name: 'a', color: 'red', imageId: undefined, inside: true }, { id: 'b', name: 'b', color: undefined, imageId: undefined, inside: false },
    ] })
    expect(JSON.stringify(map)).not.toMatch(/"key"|encounter/)
  })

  it('leaves out places not on the map, and events', () => {
    const map = playerMap([...town, loc('cellar', 'Cellar', { parentId: 'town', revealed: true })], [pc('a', 'ambush')], 'town', { name: 'T', sketch: true })
    expect(map.pins.map(p => p.id)).toEqual(['market'])
    expect(map.sketch).toBe(true)
  })
})

describe('showing a map', () => {
  const img = { w: 400, h: 200 }
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => { expect(a.x).toBeCloseTo(b.x, 9); expect(a.y).toBeCloseTo(b.y, 9) }

  it('turns image points clockwise, and back', () => {
    near(rotatePoint({ x: 0, y: 0 }, 90), { x: 1, y: 0 })
    near(rotatePoint({ x: 1, y: 0 }, 90), { x: 1, y: 1 })
    near(rotatePoint({ x: 0.2, y: 0.3 }, 180), { x: 0.8, y: 0.7 })
    near(rotatePoint({ x: 0.2, y: 0.3 }, 270), { x: 0.3, y: 0.8 })
    for (const r of [0, 90, 180, 270]) near(unrotatePoint(rotatePoint({ x: 0.15, y: 0.6 }, r), r), { x: 0.15, y: 0.6 })
    expect(rotatedSize(img, 90)).toEqual({ w: 200, h: 400 })
    expect(nextRotation(270)).toBe(0)
    expect(nextRotation(undefined)).toBe(90)
  })

  it('fits the turned map in the box, centred', () => {
    expect(fitView({ w: 800, h: 600 }, img, 0)).toEqual({ scale: 2, x: 0, y: 100 })
    expect(fitView({ w: 800, h: 600 }, img, 90)).toEqual({ scale: 1.5, x: 250, y: 0 })
  })

  it('maps screen points to image points and back under rotation, zoom and pan', () => {
    for (const r of [0, 90, 180, 270]) {
      const view = { scale: 1.7, x: -35, y: 12 }
      const p = { x: 0.25, y: 0.9 }
      near(toImage(toScreen(p, img, r, view), img, r, view), p)
    }
    // Turned a quarter, the image's top left corner is the box's top right of the map.
    near(toScreen({ x: 0, y: 0 }, img, 90, { scale: 1, x: 10, y: 20 }), { x: 210, y: 20 })
  })

  it('zooms around a point, which stays over the same image point', () => {
    const view = { scale: 1, x: 0, y: 0 }
    const at = { x: 120, y: 80 }
    const before = toImage(at, img, 90, view)
    const zoomed = zoomAt(view, 2, at, 0.5, 8)
    expect(zoomed.scale).toBe(2)
    near(toImage(at, img, 90, zoomed), before)
    expect(zoomAt(view, 100, at, 0.5, 8).scale).toBe(8)
  })
})

describe('where an event\'s encounter happens', () => {
  it('is the party\'s place when they are all at one place inside the event\'s parent', () => {
    expect(eventPlace(town, [pc('a', 'nave'), pc('b', 'nave'), pc('c', 'fen', { active: false })], 'ambush')).toBe('nave')
    expect(eventPlace(town, [pc('a', 'market'), pc('b')], 'ambush', 'inn')).toBe('market')
  })

  it('is the selected place when the party is split, outside the parent or nowhere', () => {
    expect(eventPlace(town, [pc('a', 'nave'), pc('b', 'market')], 'ambush', 'inn')).toBe('inn')
    expect(eventPlace(town, [pc('a', 'fen')], 'ambush', 'vestry')).toBe('vestry')
    expect(eventPlace(town, [], 'ambush', 'market')).toBe('market')
  })

  it('is the event\'s parent otherwise: no selection, or one outside the parent, or an event', () => {
    expect(eventPlace(town, [pc('a', 'nave'), pc('b', 'market')], 'ambush')).toBe('town')
    expect(eventPlace(town, [pc('a', 'fen')], 'ambush', 'fen')).toBe('town')
    expect(eventPlace(town, [], 'ambush', 'ambush')).toBe('town')
  })

  it('takes any place at the top level for a top-level event, else none', () => {
    const top = [...town, loc('storm', 'Storm', { event: true })]
    expect(eventPlace(top, [pc('a', 'fen')], 'storm')).toBe('fen')
    expect(eventPlace(top, [], 'storm')).toBeUndefined()
    expect(eventPlace(top, [], 'gone')).toBeUndefined()
  })
})

describe('keys after a row is dragged in the table', () => {
  const rows = (...keys: (string | undefined)[]) => keys.map((key, i) => loc(`p${i}`, `P${i}`, { key }))
  const after = (list: Location[], from: number, to: number) =>
    Object.fromEntries(keysAfterDrop(list, from, to).map(c => [c.place.id, c.to]))

  it('takes the number after the row it lands below, and moves the rows up to the gap it left', () => {
    // 1 2 3 4 5: the 5th dragged below 2 becomes 3; 3 and 4 move up to 4 and 5 (5 was left free).
    expect(after(rows('1', '2', '3', '4', '5'), 4, 2)).toEqual({ p4: '3', p2: '4', p3: '5' })
    // Dragged down: 2 below 4 becomes 5; 5 moves to 6, and nothing above it changes (its 2 is simply free).
    expect(after(rows('1', '2', '3', '4', '5'), 1, 3)).toEqual({ p1: '5', p4: '6' })
  })

  it('is 1 at the top', () => {
    expect(after(rows('1', '2', '3'), 2, 0)).toEqual({ p2: '1', p0: '2', p1: '3' })
  })

  it('changes nothing more when the next number is free', () => {
    expect(after(rows('1', '2', '5', '6'), 3, 2)).toEqual({ p3: '3' })
    expect(after(rows('1', '2', '3'), 1, 1)).toEqual({})
  })

  it('never renumbers a key that is not a plain number: its row only moves', () => {
    // 1 2 3 3a 4 5: the 5 below 2 becomes 3; 3 → 4, the 3a stays, 4 → 5.
    expect(after(rows('1', '2', '3', '3a', '4', '5'), 5, 2)).toEqual({ p5: '3', p2: '4', p4: '5' })
    // Below a 3a: its number counts, so the row takes 4.
    expect(after(rows('3', '3a', '7'), 2, 2)).toEqual({ p2: '4' })
  })

  it('numbers rows without a key the same way', () => {
    // A row without a key dragged below 1 becomes 2; the 2 moves up to 3.
    expect(after(rows('1', '2', undefined), 2, 1)).toEqual({ p2: '2', p1: '3' })
    // Among rows without keys it takes the number after the last key above it.
    expect(after(rows('1', '2', undefined, undefined), 0, 3)).toEqual({ p0: '3' })
  })
})
