import { describe, expect, it } from 'vitest'
import type { Location, Npc, PlayerCharacter } from './types'
import {
  arrivalRoom, duplicateKeys, fightBackground, keyNeighbours, pcArrival, placeKey, placeLabel, fitView, keyLabel, keysAfterDrop, nextKey, nextKeyPrefix, nextRotation, parseKey, partyLocation, partyPlaces, npcsOnPin, npcsWithin, pcsWithin, placesIn, playerMap, playerPlaceKey, readingOrder,
  renumberChanges, rotatePoint, rotatedSize, toImage, toScreen, unrotatePoint, zoomAt,
} from './location-map'

const loc = (id: string, name: string, more: Partial<Location> = {}): Location =>
  ({ id, name, description: '', tags: [], createdAt: '', updatedAt: '', ...more })
const pc = (id: string, locationId?: string, more: Partial<PlayerCharacter> = {}): PlayerCharacter =>
  ({ id, name: id, playerName: '', createdAt: '', updatedAt: '', locationId, ...more })

// The adventure's root (its top level, the setting) holds the town and the fen; its map has no key letter.
const town = [
  loc('root', 'Karpad', { mapImageId: 'world.png' }),
  loc('town', 'Harrowmere', { parentId: 'root', keyPrefix: 'T', mapImageId: 'town.png' }),
  loc('market', 'Market', { parentId: 'town', key: '1', mapPos: { x: 0.5, y: 0.5 }, revealed: true }),
  loc('inn', 'Inn', { parentId: 'town', key: '2', mapPos: { x: 0.3, y: 0.6 } }),
  loc('chapel', 'Chapel', { parentId: 'town', key: '10', mapPos: { x: 0.7, y: 0.3 }, keyPrefix: 'C' }),
  loc('nave', 'Nave', { parentId: 'chapel', key: '1' }),
  loc('vestry', 'Vestry', { parentId: 'chapel', key: '2' }),
  loc('fen', 'Fen', { parentId: 'root', key: '2' }),
]

describe('keys', () => {
  it('sorts the places on a map by key, numbers by value', () => {
    expect(placesIn(town, 'town').map(l => l.id)).toEqual(['market', 'inn', 'chapel'])
    expect(placesIn(town, 'root').map(l => l.id)).toEqual(['fen', 'town'])
    // A key on the root's map shows without a letter, as the top level's always did.
    expect(placeKey(town.find(l => l.id === 'fen')!, town)).toBe('2')
    expect(placeLabel(town.find(l => l.id === 'root')!, town)).toBe('Karpad')
  })

  it('shows a key after its map\'s letter and strips the letter typed', () => {
    expect(keyLabel('3', 'C')).toBe('C3')
    expect(keyLabel(undefined, 'C')).toBe('')
    expect(parseKey('c4', 'C')).toBe('4')
    expect(parseKey(' 4a ', 'C')).toBe('4a')
    expect(parseKey('C', 'C')).toBe('C')
    expect(parseKey('  ', 'C')).toBeUndefined()
  })

  it('shows a reference to a place as its name and its key as shown', () => {
    const places = [
      { id: 'manor', name: 'Manor', keyPrefix: 'A' },
      { id: 'sitting', name: 'Sitting Room', parentId: 'manor', key: '8' },
      { id: 'hall', name: 'Hall', parentId: 'manor' },
      { id: 'shed', name: 'Shed', parentId: 'hall', key: '2' },
      { id: 'gate', name: 'Gate', key: '1' },
      { id: 'nameless', name: '', parentId: 'manor', key: '9a' },
    ]
    const label = (id: string) => placeLabel(places.find(p => p.id === id)!, places)
    expect(label('sitting')).toBe('Sitting Room (A8)')
    expect(placeKey(places[1], places)).toBe('A8')
    expect(label('hall')).toBe('Hall')
    expect(label('shed')).toBe('Shed (2)')
    expect(label('gate')).toBe('Gate (1)')
    expect(label('manor')).toBe('Manor')
    expect(label('nameless')).toBe('Unnamed location (A9a)')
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

  it('is the root when only it holds their places, none when no PC has one', () => {
    expect(partyLocation(town, [pc('a', 'nave'), pc('b', 'fen')])).toBe('root')
    expect(partyLocation(town, [pc('a', 'root'), pc('b', 'fen')])).toBe('root')
    expect(partyLocation(town, [pc('a'), pc('b', 'gone')])).toBeUndefined()
    expect(partyPlaces(town, [pc('a', 'nave'), pc('b', 'nave'), pc('c', 'fen')])).toEqual(['nave', 'fen'])
  })

  it('counts PCs in a place inside one as in it', () => {
    expect(pcsWithin(town, [pc('a', 'nave'), pc('b', 'market')], 'chapel').map(p => p.id)).toEqual(['a'])
  })
})

describe('the players\' map', () => {
  it('shows a plain marker only where active PCs are, with no place text or ids', () => {
    const map = playerMap(town, [pc('a', 'nave', { color: 'red' }), pc('b', 'chapel'), pc('z', 'inn', { active: false })], town[1])
    expect(map).not.toHaveProperty('title')
    expect(map.imageId).toBe('town.png')
    // The revealed market has no PCs: on an image, no marker there (the image says the rest).
    expect(map.pins).toEqual([{ id: playerPlaceKey('chapel'), x: 0.7, y: 0.3, pcs: [
      { id: 'a', name: 'a', color: 'red', imageId: undefined, inside: true }, { id: 'b', name: 'b', color: undefined, imageId: undefined, inside: false },
    ] }])
    // Labels are the DM's alone: no place's name, key, face or id reaches players.
    expect(JSON.stringify(map)).not.toMatch(/Chapel|Market|Inn|Harrowmere|"chapel"|"market"|"name":"[A-Z]|"key"|face|encounter/)
  })

  it('on a sketch, also the revealed places\' markers; leaves out places not on the map', () => {
    const all = [...town, loc('cellar', 'Cellar', { parentId: 'town', revealed: true })]
    const sketch = { ...town[1], mapImageId: undefined, mapSketch: true }
    const map = playerMap(all, [pc('a', 'gone')], sketch)
    expect(map.pins).toEqual([{ id: playerPlaceKey('market'), x: 0.5, y: 0.5, pcs: [] }])
    expect(map.sketch).toBe(true)
    expect(playerMap(all, [pc('a', 'inn')], sketch).pins.map(p => p.id)).toEqual([playerPlaceKey('market'), playerPlaceKey('inn')])
    expect(JSON.stringify(map)).not.toMatch(/Market|"market"/)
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

describe('the Player window\'s background in a fight', () => {
  const banners = town.map(l => l.id === 'nave' ? { ...l, sceneImageId: 'nave.png' } : l.id === 'chapel' ? { ...l, sceneImageId: 'chapel.png' } : l)
  const events = [{ id: 'ambush', bannerImageId: 'ambush.png' }, { id: 'quiet' }]

  it('is the encounter\'s own, else its event\'s banner, else its place\'s banner', () => {
    expect(fightBackground({ backgroundImageId: 'own.png', eventId: 'ambush' }, events, banners, [])).toBe('own.png')
    expect(fightBackground({ eventId: 'ambush' }, events, banners, [pc('a', 'nave')])).toBe('ambush.png')
    expect(fightBackground({ locationId: 'chapel' }, events, banners, [pc('a', 'nave')])).toBe('chapel.png')
  })

  it('takes an event\'s place when its Where names one place alone; several leave it to the party', () => {
    const where = [{ id: 'one', where: ['chapel'] }, { id: 'two', where: ['chapel', 'nave'] }]
    expect(fightBackground({ eventId: 'one' }, where, banners, [pc('a', 'nave')])).toBe('chapel.png')
    expect(fightBackground({ eventId: 'two' }, where, banners, [pc('a', 'nave')])).toBe('nave.png')
  })

  it('is else the banner of where the party is (never a place guessed from links)', () => {
    expect(fightBackground({ eventId: 'quiet' }, events, banners, [pc('a', 'nave'), pc('b', 'nave'), pc('c', 'fen', { active: false })])).toBe('nave.png')
    // Split between the nave and the vestry: the chapel holds both.
    expect(fightBackground({ eventId: 'quiet' }, events, banners, [pc('a', 'nave'), pc('b', 'vestry')])).toBe('chapel.png')
    expect(fightBackground({ eventId: 'quiet' }, events, banners, [pc('a', 'market')])).toBeUndefined()
    expect(fightBackground({ eventId: 'quiet' }, events, banners, [])).toBeUndefined()
    expect(fightBackground(null, events, banners, [pc('a', 'nave')])).toBe('nave.png')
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

describe('NPCs and the players\' map', () => {
  const npc = (id: string, locationId: string, more: Partial<Npc> = {}): Npc => ({ id, name: `Real ${id}`, locationId, createdAt: '', updatedAt: '', ...more })

  it('never sends an NPC, even where the PCs are (they come in on the stage)', () => {
    const map = playerMap(town, [pc('a', 'inn'), pc('b', 'nave')], town[1])
    expect(map.pins.map(p => Object.keys(p).sort().join())).toEqual(['id,pcs,x,y', 'id,pcs,x,y'])
    expect(JSON.stringify(map)).not.toMatch(/npc|Real/i)
  })

  it('finds the NPCs in a place or inside it (DM side)', () => {
    expect(npcsWithin(town, [npc('v', 'vestry'), npc('m', 'inn'), npc('g', 'gone')], 'chapel').map(n => n.id)).toEqual(['v'])
  })

  it("shows on a pin the NPCs at it and one level inside it (dashed), nothing deeper", () => {
    const deep = [...town, loc('crypt', 'Crypt', { parentId: 'vestry' })]
    const cast = [npc('t', 'town'), npc('c', 'chapel'), npc('v', 'vestry'), npc('x', 'crypt'), npc('m', 'market'), npc('g', 'gone')]
    expect(npcsOnPin(deep, cast, 'town').map(({ npc: n, inside }) => [n.id, inside])).toEqual([['t', false], ['c', true], ['m', true]])
    expect(npcsOnPin(deep, cast, 'chapel').map(({ npc: n, inside }) => [n.id, inside])).toEqual([['c', false], ['v', true]])
    // PCs still show at any depth.
    expect(pcsWithin(deep, [pc('p', 'crypt')], 'town').map(p => p.id)).toEqual(['p'])
  })
})

describe('keyNeighbours', () => {
  const map = [
    loc('root', 'World'),
    loc('manor', 'Manor', { parentId: 'root', keyPrefix: 'A', key: '1' }),
    loc('a10', 'Gallery', { parentId: 'manor', key: '10' }),
    loc('a3b', 'Pantry', { parentId: 'manor', key: '3b' }),
    loc('a2', 'Hall', { parentId: 'manor', key: '2' }),
    loc('a3', 'Kitchen', { parentId: 'manor', key: '3' }),
    loc('hallway', 'Hallway', { parentId: 'manor' }),
    loc('a3a', 'Larder', { parentId: 'manor', key: '3a' }),
    loc('a1', 'Gate', { parentId: 'manor', key: '1' }),
    loc('a4', 'Study', { parentId: 'manor', key: '4' }),
    loc('a8', 'Sitting Room', { parentId: 'manor', key: '8' }),
    loc('a8a', 'Closet', { parentId: 'a8', key: '1' }),
    loc('a8b', 'Wardrobe', { parentId: 'a8', key: '2' }),
  ]
  const ids = (id: string) => { const n = keyNeighbours(map, id); return [n.keyed, n.prev?.id, n.next?.id] }
  it('steps through the keys in natural order, skipping unkeyed places', () => {
    expect(ids('a2')).toEqual([true, 'a1', 'a3'])
    expect(ids('a3')).toEqual([true, 'a2', 'a3a'])
    expect(ids('a3a')).toEqual([true, 'a3', 'a3b'])
    expect(ids('a3b')).toEqual([true, 'a3a', 'a4'])
    expect(ids('a8')).toEqual([true, 'a4', 'a10'])
  })
  it('has nothing past either end', () => {
    expect(ids('a1')).toEqual([true, undefined, 'a2'])
    expect(ids('a10')).toEqual([true, 'a8', undefined])
  })
  it('gives nothing for an unkeyed place or the top level', () => {
    expect(ids('hallway')).toEqual([false, undefined, undefined])
    expect(ids('root')).toEqual([false, undefined, undefined])
  })
  it('keeps places inside a place to their own map', () => {
    expect(ids('a8a')).toEqual([true, undefined, 'a8b'])
    expect(ids('manor')).toEqual([true, undefined, undefined])
  })
})

describe('arrivalRoom and pcArrival', () => {
  const room = (row: number) => ({ squares: [`${row}: 1..3`] })
  const map = [
    loc('root', 'World', { mapImageId: 'world.png' }),
    loc('town', 'Town', { parentId: 'root', keyPrefix: 'T', mapImageId: 'town.png' }),
    loc('inn', 'Inn', { parentId: 'town', key: '1', mapPos: { x: 0.5, y: 0.5 } }),
    loc('house', 'House of Night', { parentId: 'town', key: '2', keyPrefix: 'G', mapImageId: 'house.png' }),
    loc('g10', 'Gallery', { parentId: 'house', key: '10', area: room(1) }),
    loc('g3a', 'Larder', { parentId: 'house', key: '3a', area: room(2) }),
    loc('g3', 'Kitchen', { parentId: 'house', key: '3', area: room(3) }),
    // Keyed but erased (no squares): no room.
    loc('g1', 'Porch', { parentId: 'house', key: '1', area: { squares: [], manual: true } }),
    loc('hall', 'Hallway', { parentId: 'house', area: room(4) }),
    loc('g12', 'Mirror', { parentId: 'house', key: '12', keyPrefix: 'M', mapImageId: 'mirror.png' }),
    // A room holding a battle map of its own.
    loc('crypt', 'Crypt', { parentId: 'root', key: '3', keyPrefix: 'K', mapImageId: 'crypt.png' }),
    loc('k1', 'Stair', { parentId: 'crypt', key: '1', keyPrefix: 'S', mapImageId: 'stair.png', area: room(1) }),
    loc('s2', 'Landing', { parentId: 'k1', key: '2', area: room(1) }),
    loc('s1b', 'Ledge', { parentId: 'k1', key: '1b', area: room(2) }),
    // Unkeyed rooms only: the first by name.
    loc('cellar', 'Cellar', { parentId: 'root', mapImageId: 'cellar.png' }),
    loc('vault', 'Vault', { parentId: 'cellar', area: room(1) }),
    loc('bins', 'Bins', { parentId: 'cellar', area: room(2) }),
  ]

  it('lands in the first room by key, keyed rooms before unkeyed, places without squares skipped', () => {
    expect(arrivalRoom(map, 'house')).toBe('g3')
    expect(arrivalRoom(map, 'cellar')).toBe('bins')
  })

  it('descends while the room holds a map with rooms', () => {
    expect(arrivalRoom(map, 'crypt')).toBe('s1b')
  })

  it('leaves a map without rooms, a room and a place without a map as they are', () => {
    expect(arrivalRoom(map, 'town')).toBe('town')
    expect(arrivalRoom(map, 'g12')).toBe('g12')
    expect(arrivalRoom(map, 'g10')).toBe('g10')
    expect(arrivalRoom(map, 'nowhere')).toBe('nowhere')
  })

  it('moves a PC from off the map to its first room, and leaves one already on it', () => {
    expect(pcArrival(map, 'inn', 'house')).toBe('g3')
    expect(pcArrival(map, undefined, 'house')).toBe('g3')
    // Already on the map: in a room, at the holder itself, or in a place inside one of its places.
    expect(pcArrival(map, 'g10', 'house')).toBeUndefined()
    expect(pcArrival(map, 'house', 'house')).toBeUndefined()
    expect(pcArrival(map, 'g12', 'house')).toBeUndefined()
    expect(pcArrival(map, 's2', 'crypt')).toBeUndefined()
    // A place without rooms is moved to as asked, from inside it too.
    expect(pcArrival(map, 'inn', 'town')).toBe('town')
    expect(pcArrival(map, 'g10', 'g3')).toBe('g3')
  })
})
