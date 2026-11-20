import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { gridPos, migrateLocationEvents, repointEventLinks } from './legacy-location-events'

const root = mkdtempSync(join(tmpdir(), 'legacy-location-events-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

function adventure(name: string) {
  const dir = join(root, name)
  for (const d of ['encounters', 'treasure', 'locations', 'player-characters', 'npcs', 'connections', 'quests', 'events']) mkdirSync(join(dir, d), { recursive: true })
  const write = (sub: string, id: string, data: object) => writeFileSync(join(dir, sub, `${id}.json`), JSON.stringify({ id, createdAt: '', updatedAt: '', ...data }))
  const read = (sub: string, id: string) => JSON.parse(readFileSync(join(dir, sub, `${id}.json`), 'utf8'))
  const has = (sub: string, file: string) => existsSync(join(dir, sub, file))
  const list = (sub: string) => readdirSync(join(dir, sub)).filter(f => !f.startsWith('_')).map(f => JSON.parse(readFileSync(join(dir, sub, f), 'utf8')))
  return { dir, write, read, has, list }
}

describe('location events into the story', () => {
  // Invented data: a town in Part 2 holding a market and the "Wreckers" event (encounter, treasure, a trap, a banner, a
  // PC and an NPC there, linked from the market's description and an NPC's background); a top-level "Storm" event in
  // no Part; an existing story event 1 in Part 2.
  function build(name: string) {
    const a = adventure(name)
    writeFileSync(join(a.dir, 'adventure.json'), JSON.stringify({ id: name, name: 'Saltreach', description: 'Begins with [the wreckers](location:wreckers).' }))
    a.write('locations', 'town', { name: 'Harrowmere', description: '', tags: [], partId: 'p2', sceneImageId: 'town.png' })
    a.write('locations', 'market', { name: 'Market', description: 'Watch for [Wreckers](location:wreckers) and [the town](location:town).', tags: [], parentId: 'town' })
    a.write('locations', 'wreckers', {
      name: 'Wreckers on the road', description: 'They strike at dusk.', tags: [], parentId: 'town', event: true,
      sceneImageId: 'wreck.png', traps: [{ compendiumId: 'net-trap' }], createdAt: '2026-01-02',
    })
    a.write('locations', 'storm', { name: 'Storm', description: '', tags: [], event: true, createdAt: '2026-01-01' })
    a.write('encounters', 'ambush', { name: '', creatures: [], tags: [], locationId: 'wreckers' })
    a.write('encounters', 'market-fight', { name: 'Brawl', creatures: [], tags: [], locationId: 'market' })
    a.write('treasure', 'loot', { locationId: 'wreckers', money: { text: '40 gp', gp: 40 } })
    a.write('treasure', 'stall', { locationId: 'market', money: { text: '5 gp', gp: 5 } })
    a.write('player-characters', 'pc1', { name: 'Ash', locationId: 'wreckers' })
    a.write('player-characters', 'pc2', { name: 'Bryn', locationId: 'storm' })
    a.write('npcs', 'mira', { name: 'Mira', locationId: 'wreckers', background: 'She fled [the wreckers](location:wreckers).' })
    a.write('connections', 'odd', { a: 'market', b: 'wreckers' })
    a.write('connections', 'road', { a: 'market', b: 'town' })
    a.write('events', 'first', { partId: 'p2', number: '1', name: 'Arrival', notes: '' })
    return a
  }

  it('makes each event location a story event with its Part, number, notes, banner and traps', async () => {
    const a = build('saltreach')
    const r = await migrateLocationEvents(a.dir, 'now')
    expect(r.ids.sort()).toEqual(['storm', 'wreckers'])
    const wreckers = a.read('events', 'wreckers')
    expect(wreckers).toMatchObject({
      id: 'wreckers', partId: 'p2', number: '2', name: 'Wreckers on the road', bannerImageId: 'wreck.png', traps: [{ compendiumId: 'net-trap' }],
      notes: '[Harrowmere](location:town)\n\nThey strike at dusk.', where: ['town'], pos: gridPos(1),
    })
    // In no Part, nothing holding it: no link, number 1.
    const storm = a.read('events', 'storm')
    expect(storm.partId).toBeUndefined()
    expect(storm).toMatchObject({ number: '1', notes: '', pos: gridPos(0) })
    expect(storm.where).toBeUndefined()
    // The locations are gone, kept as _legacy copies.
    expect(a.list('locations').map(l => l.id).sort()).toEqual(['market', 'town'])
    expect(a.has('locations', '_legacy-wreckers.json')).toBe(true)
  })

  it('moves its encounter and treasure to the event, and its PCs and NPCs to the place that held it', async () => {
    const a = build('followers')
    await migrateLocationEvents(a.dir, 'now')
    expect(a.read('encounters', 'ambush')).toMatchObject({ eventId: 'wreckers' })
    expect(a.read('encounters', 'ambush').locationId).toBeUndefined()
    expect(a.read('encounters', 'market-fight')).toMatchObject({ locationId: 'market' })
    expect(a.read('treasure', 'loot')).toMatchObject({ eventId: 'wreckers' })
    expect(a.read('treasure', 'loot').locationId).toBeUndefined()
    expect(a.read('treasure', 'stall').locationId).toBe('market')
    expect(a.read('player-characters', 'pc1').locationId).toBe('town')
    // A top-level event: nowhere.
    expect(a.read('player-characters', 'pc2').locationId).toBeUndefined()
    expect(a.read('npcs', 'mira').locationId).toBe('town')
    expect(a.has('encounters', '_legacy-ambush.json')).toBe(true)
  })

  it('repoints links to it in other notes, and drops connections to it', async () => {
    const a = build('links')
    const { ids } = await migrateLocationEvents(a.dir, 'now')
    expect(a.read('locations', 'market').description).toBe('Watch for [Wreckers](event:wreckers) and [the town](location:town).')
    expect(a.read('npcs', 'mira').background).toBe('She fled [the wreckers](event:wreckers).')
    expect(a.list('connections').map(c => c.id)).toEqual(['road'])
    // adventure.json is the caller's to write: kept, and repointed by repointEventLinks.
    const meta = JSON.parse(readFileSync(join(a.dir, 'adventure.json'), 'utf8'))
    expect(repointEventLinks(meta, ids)).toMatchObject({ description: 'Begins with [the wreckers](event:wreckers).' })
    expect(existsSync(join(a.dir, '_legacy-adventure.json'))).toBe(true)
  })

  it('does nothing without event locations, and a rerun gives the same result', async () => {
    const a = build('rerun')
    await migrateLocationEvents(a.dir, 'now')
    const before = a.list('events')
    expect(await migrateLocationEvents(a.dir, 'later')).toEqual({ events: [], ids: [] })
    expect(a.list('events')).toEqual(before)
    // A crash before the locations went: the copies are back, and the rerun numbers the same.
    const b = build('crashed')
    await migrateLocationEvents(b.dir, 'now')
    b.write('locations', 'wreckers', JSON.parse(readFileSync(join(b.dir, 'locations', '_legacy-wreckers.json'), 'utf8')))
    await migrateLocationEvents(b.dir, 'now')
    expect(b.read('events', 'wreckers').number).toBe('2')
    expect(b.list('events')).toHaveLength(3)
  })
})
