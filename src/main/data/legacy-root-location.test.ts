import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateRootLocation, ROOT_ID, type LegacyAdventureMap } from './legacy-root-location'
import { migrateLocationEvents } from './legacy-location-events'

const base = mkdtempSync(join(tmpdir(), 'legacy-root-'))
afterAll(() => rmSync(base, { recursive: true, force: true }))
const dir = (name: string) => { const d = join(base, name); mkdirSync(d, { recursive: true }); return d }
const write = (d: string, id: string, data: object) => writeFileSync(join(d, `${id}.json`), JSON.stringify({ id, description: '', tags: [], createdAt: '', updatedAt: '', ...data }))
const read = (d: string, id: string) => JSON.parse(readFileSync(join(d, `${id}.json`), 'utf8'))
const grid = { size: 32, x: 0, y: 0 }
const oldMeta = (): LegacyAdventureMap => ({
  id: 'a', name: 'Karpad', systemId: 'dnd-4e', createdAt: '', lastOpenedAt: '',
  mapImageId: 'world.png', mapRotation: 90, mapGrid: grid as never, mapBlocks: [{ id: 'b1', squares: ['1: 1'] }],
})

describe('root location migration', () => {
  it('makes the root from the adventure, moves its map onto it and puts every parentless place in it', async () => {
    const adv = dir('a')
    const locs = dir('a/locations')
    write(locs, 'town', { name: 'Old Town', key: '1', mapPos: { x: 0.2, y: 0.3 }, mapImageId: 'town.png', keyPrefix: 'T' })
    write(locs, 'inn', { name: 'Inn', key: '2', parentId: 'town' })
    write(locs, 'orphan', { name: 'Lost Shrine', parentId: 'gone' })
    write(locs, 'loop', { name: 'Loop', parentId: 'loop' })
    const meta = oldMeta()
    const res = await migrateRootLocation(adv, meta, 'now')
    expect(res).toEqual({ made: true, reparented: 3 })
    expect(meta.rootLocationId).toBe(ROOT_ID)
    for (const f of ['mapImageId', 'mapRotation', 'mapGrid', 'mapBlocks']) expect(f in meta).toBe(false)
    const root = read(locs, ROOT_ID)
    expect(root).toMatchObject({ name: 'Karpad', description: '', mapImageId: 'world.png', mapRotation: 90, mapGrid: grid, mapBlocks: [{ id: 'b1', squares: ['1: 1'] }] })
    expect(root.parentId).toBeUndefined()
    expect(root.keyPrefix).toBeUndefined()
    // The top-level places keep their keys and pins, now on the root's map.
    expect(read(locs, 'town')).toMatchObject({ parentId: ROOT_ID, key: '1', mapPos: { x: 0.2, y: 0.3 } })
    expect(read(locs, 'inn').parentId).toBe('town')
    expect(read(locs, 'orphan').parentId).toBe(ROOT_ID)
    expect(read(locs, 'loop').parentId).toBe(ROOT_ID)
    // Backups of what changed, as it was.
    expect(JSON.parse(readFileSync(join(adv, '_legacy-root-adventure.json'), 'utf8')).mapImageId).toBe('world.png')
    expect(read(locs, '_legacy-root-town').parentId).toBeUndefined()
    expect(read(locs, '_legacy-root-orphan').parentId).toBe('gone')
    expect(existsSync(join(locs, '_legacy-root-inn.json'))).toBe(false)

    // Run again: nothing changes.
    const again = await migrateRootLocation(adv, meta, 'later')
    expect(again).toEqual({ made: false, reparented: 0 })
    expect(read(locs, ROOT_ID).updatedAt).toBe('now')
  })

  it('is safe to rerun after a crash before adventure.json was written', async () => {
    const adv = dir('b')
    const locs = dir('b/locations')
    write(locs, 'town', { name: 'Old Town' })
    await migrateRootLocation(adv, oldMeta(), 'now')
    // adventure.json never got the root: the old meta again.
    const meta = oldMeta()
    const res = await migrateRootLocation(adv, meta, 'later')
    expect(res.made).toBe(false)
    expect(meta.rootLocationId).toBe(ROOT_ID)
    expect(read(locs, ROOT_ID)).toMatchObject({ name: 'Karpad', mapImageId: 'world.png' })
    expect(read(locs, 'town').parentId).toBe(ROOT_ID)
    // The first copies are kept.
    expect(read(locs, '_legacy-root-town').parentId).toBeUndefined()
  })

  it('gives a new place saved without a parent the root, and leaves an adventure with one alone', async () => {
    const adv = dir('c')
    const locs = dir('c/locations')
    write(locs, 'setting', { name: 'The Sword Coast', mapSketch: true })
    write(locs, 'city', { name: 'Waterdeep', parentId: 'setting' })
    write(locs, 'stray', { name: 'Stray' })
    const meta: LegacyAdventureMap = { id: 'c', name: 'Adventure', systemId: 'dnd-4e', createdAt: '', lastOpenedAt: '', rootLocationId: 'setting' }
    const res = await migrateRootLocation(adv, meta, 'now')
    expect(res).toEqual({ made: false, reparented: 1 })
    expect(read(locs, 'stray').parentId).toBe('setting')
    expect(read(locs, 'setting').name).toBe('The Sword Coast')
    expect(existsSync(join(locs, `${ROOT_ID}.json`))).toBe(false)
    expect(existsSync(join(adv, '_legacy-root-adventure.json'))).toBe(false)
  })

  it('runs after the location events migration on old data, putting the places it leaves at the top in the root', async () => {
    const adv = dir('d')
    const locs = dir('d/locations')
    dir('d/events')
    // An old location event at the top level, and one in a place.
    write(locs, 'crypt', { name: 'Crypt' })
    write(locs, 'ev', { name: 'Ambush', event: true })
    write(locs, 'ev2', { name: 'Séance', event: true, parentId: 'crypt' })
    await migrateLocationEvents(adv)
    const meta = oldMeta()
    await migrateRootLocation(adv, meta, 'now')
    expect(read(locs, 'crypt').parentId).toBe(ROOT_ID)
    expect(existsSync(join(locs, 'ev.json'))).toBe(false)
    expect(existsSync(join(adv, 'events', 'ev.json'))).toBe(true)
  })
})
