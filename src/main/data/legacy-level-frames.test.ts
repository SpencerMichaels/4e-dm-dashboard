import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateLevelFrames, migratedPartId } from './legacy-level-frames'

const root = mkdtempSync(join(tmpdir(), 'legacy-level-frames-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

function adventure(name: string) {
  const dir = join(root, name)
  for (const d of ['encounters', 'quests', 'treasure', 'locations', 'player-characters', 'levels']) mkdirSync(join(dir, d), { recursive: true })
  const write = (sub: string, id: string, data: object) => writeFileSync(join(dir, sub, `${id}.json`), JSON.stringify({ id, createdAt: '', updatedAt: '', ...data }))
  const read = (sub: string, id: string) => JSON.parse(readFileSync(join(dir, sub, `${id}.json`), 'utf8'))
  const has = (sub: string, file: string) => existsSync(join(dir, sub, file))
  const list = (sub: string) => readdirSync(join(dir, sub)).filter(f => !f.startsWith('_')).map(f => JSON.parse(readFileSync(join(dir, sub, f), 'utf8')))
  return { dir, write, read, has, list }
}

describe('level frames into Parts', () => {
  it('makes one Part per level used, in Arc 1, and gives every record its Part', async () => {
    const a = adventure('needle')
    // Invented data: a town (no level of its own) holding a mill (level 3 fight) and a cellar (level 5 treasure only),
    // a tower whose fight has no level, an unplaced level 4 encounter, a quest at level 6 with its reward, loose treasure.
    a.write('player-characters', 'pc1', { name: 'Ash', level: 4 })
    a.write('player-characters', 'pc2', { name: 'Bryn', level: 4 })
    a.write('player-characters', 'pc3', { name: 'Cole', level: 2, active: false })
    a.write('locations', 'town', { name: 'Town', description: '', tags: [] })
    a.write('locations', 'mill', { name: 'Mill', description: '', tags: [], parentId: 'town' })
    a.write('locations', 'cellar', { name: 'Cellar', description: '', tags: [], parentId: 'town' })
    a.write('locations', 'tower', { name: 'Tower', description: '', tags: [] })
    a.write('encounters', 'mill-fight', { name: '', creatures: [], tags: [], locationId: 'mill', level: 3, partySize: 2 })
    a.write('encounters', 'tower-fight', { name: '', creatures: [], tags: [], locationId: 'tower' })
    a.write('encounters', 'road', { name: 'Road ambush', creatures: [], tags: [], level: 4, partySize: 2 })
    a.write('encounters', 'drifting', { name: 'Drifting', creatures: [], tags: [] })
    a.write('quests', 'q', { name: 'Find the bell', kind: 'major', level: 6 })
    a.write('treasure', 'reward', { level: 9, questId: 'q', money: { text: '90 gp', gp: 90 } })
    a.write('treasure', 'mill-gold', { level: 3, locationId: 'mill', money: { text: '30 gp', gp: 30 } })
    a.write('treasure', 'cellar-wine', { level: 5, locationId: 'cellar', money: { text: 'wine', gp: 50 } })
    a.write('treasure', 'loose', { level: 4, money: { text: '4 gp', gp: 4 } })
    writeFileSync(join(a.dir, 'levels', '4.json'), JSON.stringify({ id: '4', level: 4, treasure: { mode: 'rc', rolled: [{ key: 'rc:1', kind: 'money', gp: 10, label: 'Treasure 1' }] }, updatedAt: '' }))

    const r = await migrateLevelFrames(a.dir, '2026-11-19T00:00:00.000Z')
    // Levels 3 (mill), 4 (road, loose, plan, the party now), 5 (cellar), 6 (quest); the reward's 9 followed its quest.
    expect(r).toEqual({ startLevel: 3, partySize: 2, notes: [] })
    expect(a.list('arcs')).toEqual([expect.objectContaining({ name: 'Arc 1', order: 0 })])
    const parts = a.list('parts').sort((x, y) => x.order - y.order)
    expect(parts.map(p => [p.name, p.order, p.arcId])).toEqual([['Level 3', 0, 'arc-1'], ['Level 4', 1, 'arc-1'], ['Level 5', 2, 'arc-1'], ['Level 6', 3, 'arc-1']])
    // The level plan went into its Part; its file is kept as _legacy.
    expect(parts[1].treasure).toEqual({ mode: 'rc', rolled: [{ key: 'rc:1', kind: 'money', gp: 10, label: 'Treasure 1' }] })
    expect(a.has('levels', '4.json')).toBe(false)
    expect(a.has('levels', '_legacy-4.json')).toBe(true)

    // Places: the mill by its fight, the cellar by its treasure; the town and the tower (its fight has no level) none.
    expect(a.read('locations', 'mill').partId).toBe(migratedPartId(3))
    expect(a.read('locations', 'cellar').partId).toBe(migratedPartId(5))
    expect(a.read('locations', 'town').partId).toBeUndefined()
    expect(a.read('locations', 'tower').partId).toBeUndefined()
    // Encounters lose their level and size; one in no place names its Part (no level: the party's level now).
    expect(a.read('encounters', 'mill-fight')).not.toHaveProperty('level')
    expect(a.read('encounters', 'mill-fight')).not.toHaveProperty('partySize')
    expect(a.read('encounters', 'mill-fight').partId).toBeUndefined()
    expect(a.read('encounters', 'road').partId).toBe(migratedPartId(4))
    expect(a.read('encounters', 'drifting').partId).toBe(migratedPartId(4))
    expect(a.has('encounters', '_legacy-mill-fight.json')).toBe(true)
    expect(a.has('encounters', '_legacy-tower-fight.json')).toBe(false)
    // Quests and loose treasure name their Part; placed treasure and rewards take their place's or quest's.
    expect(a.read('quests', 'q')).toMatchObject({ partId: migratedPartId(6) })
    expect(a.read('quests', 'q')).not.toHaveProperty('level')
    expect(a.read('treasure', 'loose').partId).toBe(migratedPartId(4))
    expect(a.read('treasure', 'reward').partId).toBeUndefined()
    expect(a.read('treasure', 'mill-gold').partId).toBeUndefined()
    expect(a.read('treasure', 'mill-gold')).not.toHaveProperty('level')
    expect(JSON.parse(readFileSync(join(a.dir, 'treasure', '_legacy-loose.json'), 'utf8')).level).toBe(4)
  })

  it('reruns from the _legacy copies to the same result (a crash midway)', async () => {
    const a = adventure('rerun')
    a.write('encounters', 'e', { name: 'E', creatures: [], tags: [], level: 2 })
    a.write('quests', 'q', { name: 'Q', kind: 'minor', level: 3 })
    const first = await migrateLevelFrames(a.dir)
    const second = await migrateLevelFrames(a.dir)
    expect(second).toEqual(first)
    expect(a.read('encounters', 'e').partId).toBe(migratedPartId(2))
    expect(a.read('quests', 'q').partId).toBe(migratedPartId(3))
    expect(a.list('parts')).toHaveLength(2)
  })

  it('notes what the Parts cannot keep, and keeps the originals', async () => {
    const a = adventure('collide')
    a.write('locations', 'keep', { name: 'Keep', description: '', tags: [] })
    a.write('encounters', 'f', { name: 'Gate', creatures: [], tags: [], locationId: 'keep', level: 2, partySize: 6 })
    a.write('encounters', 'g', { name: 'Hall', creatures: [], tags: [], level: 2, partySize: 4 })
    a.write('encounters', 'h', { name: 'Yard', creatures: [], tags: [], level: 2, partySize: 4 })
    a.write('treasure', 't', { level: 5, locationId: 'keep', money: { text: 'a crown', gp: 500 } })
    const r = await migrateLevelFrames(a.dir)
    // No active PCs: the size most encounters were planned for.
    expect(r.partySize).toBe(4)
    expect(r.startLevel).toBe(2)
    expect(a.read('locations', 'keep').partId).toBe(migratedPartId(2))
    expect(r.notes).toEqual([
      'Treasure "a crown" in Keep was at level 5; Keep is now in the Part at level 2.',
      'Encounter "Gate" was planned for 6 PCs; the adventure is now designed for 4.',
    ])
    expect(readFileSync(join(a.dir, '_legacy-level-frames.txt'), 'utf8')).toContain('a crown')
    expect(JSON.parse(readFileSync(join(a.dir, 'treasure', '_legacy-t.json'), 'utf8')).level).toBe(5)
    // Level 5 still has its Part (the treasure's level was used), so the DM can move it there.
    expect(a.list('parts')).toHaveLength(4)
  })

  it('starts an adventure with nothing levelled at the party level, else 1', async () => {
    const a = adventure('empty')
    a.write('player-characters', 'pc', { name: 'Ash', level: 7 })
    expect(await migrateLevelFrames(a.dir)).toEqual({ startLevel: 7, partySize: 1, notes: [] })
    expect(a.list('parts').map(p => p.name)).toEqual(['Level 7'])
    const b = adventure('blank')
    expect(await migrateLevelFrames(b.dir)).toEqual({ startLevel: 1, partySize: 5, notes: [] })
  })
})
