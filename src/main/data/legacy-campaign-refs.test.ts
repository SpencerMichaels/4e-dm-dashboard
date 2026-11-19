import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateCampaignRefs } from './legacy-campaign-refs'

const dir = mkdtempSync(join(tmpdir(), 'legacy-campaign-refs-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
const enc = (id: string, creatures: unknown[]) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, name: id, creatures }))

describe('campaign template and theme refs', () => {
  it('renames campaign:<id> to adventure:<id>, leaving other refs alone', async () => {
    enc('old', [
      { creatureId: 'a', count: 1, monsterTemplates: ['campaign:t1', 'Lich', 'library:t2'], monsterTheme: { name: 'campaign:th', level: 3 } },
      { compendiumId: 'b', count: 2 },
    ])
    enc('new', [{ creatureId: 'a', count: 1, monsterTemplates: ['adventure:t1'], monsterTheme: { name: 'library:th' } }])
    expect(await migrateCampaignRefs(dir)).toBe(1)
    expect(read('old.json').creatures).toEqual([
      { creatureId: 'a', count: 1, monsterTemplates: ['adventure:t1', 'Lich', 'library:t2'], monsterTheme: { name: 'adventure:th', level: 3 } },
      { compendiumId: 'b', count: 2 },
    ])
    expect(read('new.json').creatures[0].monsterTemplates).toEqual(['adventure:t1'])
    expect(await migrateCampaignRefs(dir)).toBe(0)
  })
})
