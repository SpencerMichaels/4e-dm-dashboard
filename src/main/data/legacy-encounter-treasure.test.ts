import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateEncounterTreasure } from './legacy-encounter-treasure'

const root = mkdtempSync(join(tmpdir(), 'legacy-encounter-treasure-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const dirs = { treasure: join(root, 'treasure'), encounter: join(root, 'encounters'), location: join(root, 'locations') }
for (const d of Object.values(dirs)) mkdirSync(d)
const read = (dir: string, id: string) => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))
const write = (dir: string, id: string, data: object) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, createdAt: '', updatedAt: '', ...data }))
const migrate = () => migrateEncounterTreasure(dirs.treasure, dirs.encounter, dirs.location)

describe('encounter treasure migration', () => {
  it("moves an encounter's treasure to its place, making an event for an encounter without one", async () => {
    write(dirs.location, 'vault', { name: 'Vault', description: '', tags: [] })
    write(dirs.encounter, 'fight', { name: 'Fight', creatures: [], tags: [], locationId: 'vault', level: 8 })
    write(dirs.encounter, 'ambush', { name: 'Ambush', creatures: [], tags: [] })
    write(dirs.treasure, 'sword', { level: 5, item: { compendiumId: 'sword' }, encounterId: 'fight' })
    write(dirs.treasure, 'gold', { level: 3, money: { text: '40 gp', gp: 40 }, encounterId: 'ambush' })
    write(dirs.treasure, 'gem', { level: 3, money: { text: 'a gem', gp: 100 }, encounterId: 'ambush' })
    write(dirs.treasure, 'lost', { level: 2, money: { text: '5 gp', gp: 5 }, encounterId: 'deleted' })
    write(dirs.treasure, 'here', { level: 4, money: { text: '1 gp', gp: 1 }, locationId: 'vault' })
    expect(await migrate()).toBe(4)

    expect(read(dirs.treasure, 'sword')).toMatchObject({ locationId: 'vault', level: 8 })
    expect(read(dirs.treasure, 'sword').encounterId).toBeUndefined()
    // One event for the ambush, holding both of its treasures; the ambush is its encounter.
    const events = readdirSync(dirs.location).map(f => JSON.parse(readFileSync(join(dirs.location, f), 'utf8'))).filter(l => l.event)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ name: 'Ambush', event: true })
    expect(events[0].parentId).toBeUndefined()
    expect(read(dirs.encounter, 'ambush').locationId).toBe(events[0].id)
    expect(read(dirs.treasure, 'gold')).toMatchObject({ locationId: events[0].id, level: 3 })
    expect(read(dirs.treasure, 'gem').locationId).toBe(events[0].id)
    // Its encounter gone, a treasure stays unplaced.
    expect(read(dirs.treasure, 'lost').locationId).toBeUndefined()
    expect(read(dirs.treasure, 'lost').encounterId).toBeUndefined()
    expect(read(dirs.treasure, 'here')).toMatchObject({ locationId: 'vault', level: 4 })
    // A second open finds nothing to do.
    expect(await migrate()).toBe(0)
  })
})
