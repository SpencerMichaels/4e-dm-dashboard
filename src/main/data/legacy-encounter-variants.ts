// Encounters could have level variants (copies planned for other parties, sharing `variantGroup`) until 2026-11-18.
// When an adventure opens, each group comes apart: every variant stays in the adventure as an encounter of its own, and
// the group's original (the encounter whose id is the group's, else the oldest) keeps its location; the others, which
// shared it, lose it, since a location has one encounter. `variantGroup` is dropped.

import { join } from 'path'
import type { Encounter } from '@common/types'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

type Legacy = Encounter & { variantGroup?: string }

/** Migrates the encounters in `encounterDir`. Returns how many changed. */
export async function migrateEncounterVariants(encounterDir: string): Promise<number> {
  const all: { path: string; e: Legacy }[] = []
  for (const file of await listJsonFiles(encounterDir)) {
    const e = await readJson<Legacy>(join(encounterDir, file))
    if (e && 'variantGroup' in e) all.push({ path: join(encounterDir, file), e })
  }
  const original = new Map<string, string>()
  for (const { e } of [...all].sort((a, b) => (a.e.createdAt ?? '').localeCompare(b.e.createdAt ?? ''))) {
    const group = e.variantGroup
    if (group && (e.id === group || !original.has(group))) original.set(group, e.id)
  }
  for (const { path, e } of all) {
    const { variantGroup, ...next } = e
    if (variantGroup && original.get(variantGroup) !== e.id) delete next.locationId
    await atomicWriteJson(path, next)
  }
  return all.length
}
