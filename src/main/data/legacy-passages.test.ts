import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Adventure } from '@common/types'
import { migratePassages } from './legacy-passages'
import { migrateRootLocation } from './legacy-root-location'

const root = mkdtempSync(join(tmpdir(), 'legacy-passages-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const dir = (name: string) => { const d = join(root, name); mkdirSync(d, { recursive: true }); return d }
const write = (d: string, id: string, data: object) => writeFileSync(join(d, `${id}.json`), JSON.stringify({ id, ...data }))
const read = (d: string, id: string) => JSON.parse(readFileSync(join(d, `${id}.json`), 'utf8'))
const passage = (patch = {}) => ({ name: 'Passage', description: '', tags: [], createdAt: '', updatedAt: '', parentId: 'crypt', mapPos: { x: 0.5, y: 0.5 }, area: { squares: ['3: 1..4'] }, ...patch })
const meta: Adventure = { id: 'a', name: 'Crypt', systemId: 'dnd4e', createdAt: '', lastOpenedAt: '', description: 'See [the long hall](location:linked).' }

describe('passages migration', () => {
  it('makes untouched passages blocks on their maps and keeps those the DM renamed or used', async () => {
    const adv = dir('a')
    const locs = dir('a/locations')
    const encs = dir('a/encounters')
    const npcs = dir('a/npcs')
    const pcs = dir('a/player-characters')
    write(locs, 'crypt', { name: 'Ash Crypt', description: '', tags: [], mapImageId: 'map', mapBlocks: [{ id: 'old', squares: ['9: 9'] }] })
    write(locs, 'room', { name: 'Guard Room', key: '1', description: 'Next to [a hall](location:noted).', tags: [], parentId: 'crypt', area: { squares: ['1: 1'] } })
    write(locs, 'p1', passage({ revealed: true }))
    write(locs, 'p2', passage({ area: { squares: ['5: 1..2'], manual: true } }))
    write(locs, 'top', passage({ parentId: undefined }))
    write(locs, 'orphan', passage({ parentId: 'gone' }))
    // Renamed, keyed, described: places.
    write(locs, 'renamed', passage({ name: 'Long Hall' }))
    write(locs, 'keyed', passage({ key: '4' }))
    write(locs, 'described', passage({ description: 'Bones.' }))
    // Used: an encounter there, a PC or NPC there, a place inside it, a link in a note, in the adventure's description.
    write(locs, 'fought', passage())
    write(encs, 'e1', { name: 'Ambush', locationId: 'fought' })
    write(locs, 'pc', passage())
    write(pcs, 'vela', { name: 'Vela', locationId: 'pc' })
    write(locs, 'npc', passage())
    write(npcs, 'n1', { name: 'Ghoul', locationId: 'npc' })
    write(locs, 'parent', passage())
    write(locs, 'child', { name: 'Niche', description: '', tags: [], parentId: 'parent' })
    write(locs, 'noted', passage())
    write(locs, 'linked', passage())
    // Cleared by the DM (manual, no squares): no block, left alone.
    write(locs, 'empty', passage({ area: { squares: [], manual: true } }))
    // Its outline dropped (no area at all): deleted, unless used.
    write(locs, 'bare', passage({ area: undefined }))
    write(locs, 'bareUsed', passage({ area: undefined }))
    write(pcs, 'oren', { name: 'Oren', locationId: 'bareUsed' })

    // As on open: the root first, so the top-level passage and the one whose parent is gone are in it.
    const m = { ...meta }
    await migrateRootLocation(adv, m)
    const res = await migratePassages(adv, locs, m)
    expect(res.blocks).toBe(4)
    expect(res.dropped).toBe(1)
    expect(res.kept).toBe(7)
    for (const id of ['p1', 'p2', 'top', 'orphan', 'bare']) expect(existsSync(join(locs, `${id}.json`))).toBe(false)
    for (const id of ['renamed', 'keyed', 'described', 'fought', 'pc', 'npc', 'parent', 'noted', 'linked', 'empty', 'bareUsed']) expect(existsSync(join(locs, `${id}.json`))).toBe(true)
    const crypt = read(locs, 'crypt')
    expect(crypt.mapBlocks).toHaveLength(3)
    expect(crypt.mapBlocks[0]).toEqual({ id: 'old', squares: ['9: 9'] })
    expect(crypt.mapBlocks.slice(1).map((b: { squares: string[]; revealed?: boolean; manual?: boolean }) => ({ squares: b.squares, revealed: b.revealed, manual: b.manual }))).toEqual([
      { squares: ['3: 1..4'], revealed: true, manual: undefined },
      { squares: ['5: 1..2'], revealed: undefined, manual: true },
    ])
    const ids = crypt.mapBlocks.map((b: { id: string }) => b.id)
    expect(new Set(ids).size).toBe(3)
    // The top-level passage and the one whose parent is gone go on the root's map (their backups no use of them).
    expect(read(locs, m.rootLocationId!).mapBlocks.map((b: { squares: string[] }) => b.squares)).toEqual([['3: 1..4'], ['3: 1..4']])
    // Nothing left to do.
    expect(await migratePassages(adv, locs, m)).toEqual({ blocks: 0, dropped: 0, kept: 7 })
  })
})
