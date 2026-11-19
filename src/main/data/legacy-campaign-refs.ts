// Campaigns were renamed Adventures (2026-11-19). An encounter row names an adventure's own template or
// theme as "adventure:<record id>"; rows saved before then say "campaign:<record id>". When an adventure
// opens, its encounters' old refs are rewritten in place (the prefix alone changes).

import { join } from 'path'
import type { Encounter } from '@common/types'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

const OLD = 'campaign:'
const renamed = (ref: string) => ref.startsWith(OLD) ? 'adventure:' + ref.slice(OLD.length) : ref

/** Migrates the encounters in `encounterDir`. Returns how many changed. */
export async function migrateCampaignRefs(encounterDir: string): Promise<number> {
  let changed = 0
  for (const file of await listJsonFiles(encounterDir)) {
    const path = join(encounterDir, file)
    const e = await readJson<Encounter>(path)
    if (!e?.creatures?.some(c => c.monsterTemplates?.some(t => t.startsWith(OLD)) || c.monsterTheme?.name.startsWith(OLD))) continue
    const creatures = e.creatures.map(c => ({
      ...c,
      ...(c.monsterTemplates ? { monsterTemplates: c.monsterTemplates.map(renamed) } : {}),
      ...(c.monsterTheme ? { monsterTheme: { ...c.monsterTheme, name: renamed(c.monsterTheme.name) } } : {}),
    }))
    await atomicWriteJson(path, { ...e, creatures })
    changed++
  }
  return changed
}
