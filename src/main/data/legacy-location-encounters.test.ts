import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateLocationEncounters } from './legacy-location-encounters'

const dir = mkdtempSync(join(tmpdir(), 'legacy-location-encounters-'))
const locations = join(dir, 'locations')
const encounters = join(dir, 'encounters')
mkdirSync(locations)
mkdirSync(encounters)
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const read = (d: string, id: string) => JSON.parse(readFileSync(join(d, `${id}.json`), 'utf8'))
const write = (d: string, id: string, patch = {}) => writeFileSync(join(d, `${id}.json`), JSON.stringify({ id, name: id, createdAt: '', updatedAt: '', ...patch }))

describe('location encounters migration', () => {
  it('keeps the first encounter and its variants, named after the location, and unlinks the rest', async () => {
    write(locations, 'vault', { name: 'The Vault', tags: [], encounterIds: ['fight', 'fight-8', 'bridge'] })
    write(locations, 'empty', { name: 'Empty', tags: [], encounterIds: [] })
    write(locations, 'done', { name: 'Done', tags: [] })
    write(encounters, 'fight', { creatures: [], locationId: 'vault', variantGroup: 'g' })
    write(encounters, 'fight-8', { creatures: [], locationId: 'vault', variantGroup: 'g' })
    write(encounters, 'bridge', { creatures: [], locationId: 'vault', challenges: [{ challengeId: 'c' }] })
    write(encounters, 'stray', { creatures: [], locationId: 'vault' })
    write(encounters, 'elsewhere', { creatures: [], locationId: 'done' })
    expect(await migrateLocationEncounters(locations, encounters)).toBe(2)
    expect(read(locations, 'vault').encounterIds).toBeUndefined()
    expect(read(locations, 'empty').encounterIds).toBeUndefined()
    expect(read(encounters, 'fight')).toMatchObject({ locationId: 'vault', name: 'The Vault' })
    expect(read(encounters, 'fight-8')).toMatchObject({ locationId: 'vault', name: 'The Vault' })
    expect(read(encounters, 'bridge').locationId).toBeUndefined()
    expect(read(encounters, 'bridge').name).toBe('bridge')
    expect(read(encounters, 'stray').locationId).toBeUndefined()
    expect(read(encounters, 'elsewhere')).toMatchObject({ locationId: 'done', name: 'elsewhere' })
    // A second open finds nothing to do.
    expect(await migrateLocationEncounters(locations, encounters)).toBe(0)
  })
})
