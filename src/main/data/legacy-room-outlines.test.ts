import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateRoomOutlines } from './legacy-room-outlines'

const dir = mkdtempSync(join(tmpdir(), 'legacy-room-outlines-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
const loc = (id: string, patch = {}) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, name: id, description: '', tags: [], createdAt: '', updatedAt: '', ...patch }))

describe('room outlines migration', () => {
  it('drops outline areas, keeping Hidden, passages and squares', async () => {
    const square = [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }, { x: 0.2, y: 0.2 }]
    loc('room', { parentId: 'map', key: '1', revealed: true, mapPos: { x: 0.15, y: 0.15 }, area: { points: square } })
    loc('cleared', { parentId: 'map', key: '2', area: { points: [], manual: true } })
    loc('passage', { name: 'Passage', parentId: 'map', mapPos: { x: 0.5, y: 0.5 }, area: { points: square } })
    loc('squares', { parentId: 'map', key: '3', area: { squares: ['4: 1..3'], manual: true } })
    loc('plain', { parentId: 'map', key: '4' })
    expect(await migrateRoomOutlines(dir)).toBe(3)
    expect(read('room.json')).toMatchObject({ key: '1', revealed: true, mapPos: { x: 0.15, y: 0.15 } })
    expect(read('room.json').area).toBeUndefined()
    expect(read('cleared.json').area).toBeUndefined()
    expect(read('passage.json')).toMatchObject({ name: 'Passage', mapPos: { x: 0.5, y: 0.5 } })
    expect(read('passage.json').area).toBeUndefined()
    expect(read('squares.json').area).toEqual({ squares: ['4: 1..3'], manual: true })
    expect(read('plain.json').area).toBeUndefined()
    // Once only.
    expect(await migrateRoomOutlines(dir)).toBe(0)
  })
})
