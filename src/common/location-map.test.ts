import { describe, expect, it } from 'vitest'
import type { Location, PlayerCharacter } from './types'
import {
  duplicateKeys, keyLabel, nextKey, nextKeyPrefix, parseKey, partyLocation, partyPlaces, pcsWithin, placesIn, playerMap, readingOrder, renumberChanges,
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
