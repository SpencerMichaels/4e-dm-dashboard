import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateEncounterVariants } from './legacy-encounter-variants'

const dir = mkdtempSync(join(tmpdir(), 'legacy-encounter-variants-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const read = (id: string) => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))
const write = (id: string, patch = {}) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, name: id, creatures: [], tags: [], createdAt: '', updatedAt: '', ...patch }))

describe('encounter variants migration', () => {
  it('drops the groups, keeping each original at its location and unlinking the other variants', async () => {
    write('fight', { locationId: 'vault', variantGroup: 'fight', level: 8, createdAt: '2026-01-02' })
    write('fight-9', { locationId: 'vault', variantGroup: 'fight', level: 9, createdAt: '2026-01-01' })
    // A group without an encounter of its id keeps its oldest.
    write('road-old', { locationId: 'road', variantGroup: 'g', createdAt: '2026-01-01' })
    write('road-new', { locationId: 'road', variantGroup: 'g', createdAt: '2026-01-03' })
    write('plain', { locationId: 'bridge' })
    expect(await migrateEncounterVariants(dir)).toBe(4)
    expect(read('fight')).toMatchObject({ locationId: 'vault', level: 8 })
    expect(read('fight').variantGroup).toBeUndefined()
    expect(read('fight-9').locationId).toBeUndefined()
    expect(read('fight-9')).toMatchObject({ name: 'fight-9', level: 9 })
    expect(read('road-old').locationId).toBe('road')
    expect(read('road-new').locationId).toBeUndefined()
    expect(read('plain').locationId).toBe('bridge')
    // A second open finds nothing to do.
    expect(await migrateEncounterVariants(dir)).toBe(0)
  })
})
