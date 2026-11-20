import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { storyLevels } from '@common/story-levels'
import { migrateStoryV2, oldFrames, oldPartLevels, partsWithMarks, type PartV1 } from './legacy-story-v2'

const root = mkdtempSync(join(tmpdir(), 'legacy-story-v2-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const DIRS = ['arcs', 'parts', 'events', 'locations', 'encounters', 'quests', 'treasure', 'levels']

function adventure(name: string) {
  const dir = join(root, name)
  for (const d of DIRS) mkdirSync(join(dir, d), { recursive: true })
  const write = (sub: string, id: string, data: object) => writeFileSync(join(dir, sub, `${id}.json`), JSON.stringify({ id, createdAt: '', updatedAt: '', ...data }))
  const writeRaw = (sub: string, file: string, data: object) => writeFileSync(join(dir, sub, file), JSON.stringify(data))
  const read = (sub: string, id: string) => JSON.parse(readFileSync(join(dir, sub, `${id}.json`), 'utf8'))
  const has = (sub: string, file: string) => existsSync(join(dir, sub, file))
  const list = (sub: string) => readdirSync(join(dir, sub)).filter(f => !f.startsWith('_') && f.endsWith('.json')).map(f => JSON.parse(readFileSync(join(dir, sub, f), 'utf8')))
  const snapshot = () => Object.fromEntries(DIRS.map(d => [d, readdirSync(join(dir, d)).sort().map(f => [f, { ...JSON.parse(readFileSync(join(dir, d, f), 'utf8')), updatedAt: '' }])]))
  return { dir, write, writeRaw, read, has, list, snapshot }
}

/**
 * An adventure as the first Story migration left it (one Part per level from 2, ids part-level-<n>), then edited by the
 * DM: Parts renamed, two swapped, one deleted, one added, a second Arc; events, places, encounters, quests and treasure in
 * them; an event and a place in no Part. Invented names.
 */
function fixture(name: string) {
  const a = adventure(name)
  a.write('arcs', 'arc-1', { name: 'Arc 1', order: 0 })
  a.write('arcs', 'book-2', { name: 'Book 2', order: 1 })
  a.write('parts', 'part-level-2', { arcId: 'arc-1', name: 'Prologue', order: 0, treasure: { mode: 'dmg' } })
  // Swapped: level 4's Part now comes before level 3's, so by the old formula it is level 3 and the other level 4.
  a.write('parts', 'part-level-4', { arcId: 'arc-1', name: 'The Mill', order: 1 })
  a.write('parts', 'part-level-3', { arcId: 'arc-1', name: 'Level 3', order: 2 })
  // part-level-5 was deleted; the DM added one in its place, in Book 2.
  a.write('parts', 'added', { arcId: 'book-2', name: 'Across the Moor', order: 3 })
  a.write('parts', 'part-level-6', { arcId: 'book-2', name: 'Level 6', order: 4, treasure: { mode: 'rc', rolled: [{ key: 'rc:1', kind: 'money', gp: 120, label: 'Treasure 1' }] } })
  a.write('events', 'arrive', { partId: 'part-level-2', number: '1', name: 'Arrival', notes: '' })
  a.write('events', 'flood', { partId: 'part-level-4', number: '1', name: 'The flood', notes: '', when: 'After the rain' })
  a.write('events', 'chase', { partId: 'part-level-3', number: '1', name: 'Chase', notes: '' })
  a.write('events', 'moor', { partId: 'added', number: '1', name: 'Fog', notes: '' })
  a.write('events', 'end', { partId: 'part-level-6', number: '2', name: 'The end', notes: '' })
  a.write('events', 'drift', { number: '1', name: 'Drifting', notes: '' })
  a.write('locations', 'town', { name: 'Town', description: '', tags: [], partId: 'part-level-2' })
  a.write('locations', 'mill', { name: 'Mill', description: '', tags: [], parentId: 'town', partId: 'part-level-4' })
  a.write('locations', 'cellar', { name: 'Cellar', description: '', tags: [], parentId: 'mill' })
  a.write('locations', 'tower', { name: 'Tower', description: '', tags: [] })
  a.write('encounters', 'ambush', { name: 'Ambush', creatures: [], tags: [], eventId: 'chase' })
  a.write('encounters', 'rats', { name: 'Rats', creatures: [], tags: [], locationId: 'cellar' })
  a.write('encounters', 'road', { name: 'Road', creatures: [], tags: [], partId: 'part-level-3' })
  a.write('encounters', 'tower-fight', { name: 'Tower fight', creatures: [], tags: [], locationId: 'tower' })
  a.write('encounters', 'drift-fight', { name: 'Drift fight', creatures: [], tags: [], eventId: 'drift' })
  a.write('quests', 'bell', { name: 'Find the bell', kind: 'major', partId: 'part-level-6' })
  a.write('quests', 'lost', { name: 'Lost quest', kind: 'minor', partId: 'part-level-5' })
  a.write('treasure', 'reward', { questId: 'bell', money: { text: '90 gp', gp: 90 } })
  a.write('treasure', 'cellar-wine', { locationId: 'cellar', money: { text: 'wine', gp: 50 } })
  a.write('treasure', 'fog-purse', { eventId: 'moor', money: { text: '5 gp', gp: 5 } })
  a.write('treasure', 'loose', { partId: 'added', money: { text: '4 gp', gp: 4 } })
  // The first migration's copies, older than the DM's edits: never current data.
  a.writeRaw('levels', '_legacy-2.json', { id: '2', level: 2, treasure: { mode: 'free' }, updatedAt: '' })
  a.writeRaw('encounters', '_legacy-road.json', { id: 'road', name: 'Road', creatures: [], tags: [], level: 9 })
  a.writeRaw('parts', '_legacy-part-level-3.json', { id: 'part-level-3', arcId: 'arc-1', name: 'Stale', order: 0, treasure: { mode: 'free' } })
  return a
}

function load(a: ReturnType<typeof adventure>) {
  return {
    arcs: a.list('arcs'), parts: a.list('parts'), events: a.list('events'), locations: a.list('locations'),
    encounters: a.list('encounters'), quests: a.list('quests'), treasures: a.list('treasure'),
  }
}

describe('story v2: Parts per level into level marks', () => {
  it('freezes the old formula: start level plus the index in the sorted order', () => {
    expect([...oldPartLevels(2, [{ id: 'b', order: 1 }, { id: 'a', order: 1 }, { id: 'c', order: 0 }])]).toEqual([['c', 2], ['a', 3], ['b', 4]])
  })

  it('keeps every level: each derived level equals the old one', async () => {
    const a = fixture('keep')
    const before = load(a)
    const old = oldFrames(oldPartLevels(2, before.parts), before)
    await migrateStoryV2(a.dir, 2, 'T')
    const after = load(a)
    const now = storyLevels({ adventure: { startLevel: 2 }, ...after })
    let checked = 0
    for (const kind of ['events', 'places', 'encounters', 'quests', 'treasures'] as const) {
      for (const [id, level] of old[kind]) {
        if (level === undefined) continue
        expect([kind, id, now[kind].get(id)?.level]).toEqual([kind, id, level])
        checked++
      }
    }
    expect(checked).toBe(16)
    // The Parts' entry levels are their old levels.
    for (const [id, level] of oldPartLevels(2, before.parts)) expect(now.parts.get(id)?.entry.level).toBe(level)
    expect(now.warnings).toEqual([])
  })

  it('marks each Part above the level in effect before it, and moves the treasure plans to levels/', async () => {
    const a = fixture('marks')
    await migrateStoryV2(a.dir, 2, 'T')
    expect(a.read('parts', 'part-level-2')).toEqual({ id: 'part-level-2', arcId: 'arc-1', name: 'Prologue', order: 0, createdAt: '', updatedAt: 'T' })
    expect(a.read('parts', 'part-level-4').levelMark).toBe(3)
    expect(a.read('parts', 'part-level-3').levelMark).toBe(4)
    expect(a.read('parts', 'added').levelMark).toBe(5)
    expect(a.read('parts', 'part-level-6')).toMatchObject({ levelMark: 6, name: 'Level 6' })
    expect(a.list('parts').some(p => 'treasure' in p)).toBe(false)
    expect(a.read('levels', '2')).toEqual({ id: '2', level: 2, treasure: { mode: 'dmg' }, updatedAt: 'T' })
    expect(a.read('levels', '6').treasure).toEqual({ mode: 'rc', rolled: [{ key: 'rc:1', kind: 'money', gp: 120, label: 'Treasure 1' }] })
    expect(a.list('levels').map(p => p.level).sort()).toEqual([2, 6])
    // Backups under the new prefix; the first migration's copies untouched.
    expect(JSON.parse(readFileSync(join(a.dir, 'parts', '_legacy-v2-part-level-6.json'), 'utf8')).treasure.mode).toBe('rc')
    expect(a.has('parts', '_legacy-v2-part-level-3.json')).toBe(true)
    expect(JSON.parse(readFileSync(join(a.dir, 'levels', '_legacy-2.json'), 'utf8')).treasure.mode).toBe('free')
    expect(JSON.parse(readFileSync(join(a.dir, 'parts', '_legacy-part-level-3.json'), 'utf8')).name).toBe('Stale')
    // Nothing else changes.
    expect(a.read('encounters', 'road')).toEqual({ id: 'road', name: 'Road', creatures: [], tags: [], partId: 'part-level-3', createdAt: '', updatedAt: '' })
    expect(a.has('events', '_legacy-v2-arrive.json')).toBe(false)
  })

  it('logs what had no level (in no Part)', async () => {
    const a = fixture('log')
    const { notes } = await migrateStoryV2(a.dir, 2, 'T')
    const log = readFileSync(join(a.dir, '_legacy-story-v2.txt'), 'utf8')
    for (const name of ['Event "Drifting"', 'Encounter "Drift fight"', 'Encounter "Tower fight"', 'Place "Tower"', 'Quest "Lost quest"']) {
      expect(log).toContain(name)
      expect(notes.some(n => n.startsWith(name))).toBe(true)
    }
    expect(notes.every(n => n.includes('in no Part'))).toBe(true)
  })

  it('reruns to the same result, also after a crash midway', async () => {
    const a = fixture('rerun')
    await migrateStoryV2(a.dir, 2, 'T')
    const once = a.snapshot()
    await migrateStoryV2(a.dir, 2, 'U')
    expect(a.snapshot()).toEqual(once)
    // A crash after the backups but before a Part was written: the Part is as it was, its backup there.
    a.write('parts', 'part-level-6', { arcId: 'book-2', name: 'Level 6', order: 4, treasure: { mode: 'rc', rolled: [{ key: 'rc:1', kind: 'money', gp: 120, label: 'Treasure 1' }] } })
    await migrateStoryV2(a.dir, 2, 'V')
    expect(a.snapshot()).toEqual(once)
  })

  it('keeps a level plan already in levels/ and says so', async () => {
    const a = fixture('clash')
    a.write('levels', '6', { level: 6, treasure: { mode: 'free' } })
    const { notes } = await migrateStoryV2(a.dir, 2, 'T')
    expect(a.read('levels', '6').treasure).toEqual({ mode: 'free' })
    expect(notes.some(n => n.includes('levels/6.json already holds one'))).toBe(true)
  })

  it('marks a Part whose Arc is gone, now read after every Arc', () => {
    const parts = [{ id: 'a', arcId: 'x', name: '', order: 0 }, { id: 'b', arcId: 'gone', name: '', order: 1 }, { id: 'c', arcId: 'x', name: '', order: 2 }] as PartV1[]
    const marked = partsWithMarks(1, parts, { arcs: [{ id: 'x', order: 0 }] })
    const L = storyLevels({ adventure: { startLevel: 1 }, arcs: [{ id: 'x', order: 0 }], parts: marked })
    expect(['a', 'b', 'c'].map(id => L.parts.get(id)?.entry.level)).toEqual([1, 2, 3])
  })
})
