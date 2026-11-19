// One-time conversion of legacy adventure creatures (the app's `Creature` with a `statBlock` record)
// to kit monster records, run when an adventure opens. Artwork moves to the record's `art`, the
// published entry a clone came from to `basedOn`. The original file is kept beside the record as
// `_legacy-<id>.json` (files starting with "_" are not listed as entities).

import { join } from 'path'
import type { Monster } from '@kit'
import type { AdventureRecord, Creature, RecordArt } from '@common/types'
import { newRecord } from '@common/adventure-records'
import { monsterToCreature } from '@common/authoring/legacy'
import { draftOf, editorModel, monsterFromEditor, monsterToEditor, withDraftNodes } from '@common/authoring/creature-editor-adapter'
import { entryToPower, toEditorEntry } from '@common/authoring/power-adapter'
import { convertMonster } from '../../../tools/content/convert/monster'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

const ctx = (by: string) => ({ provenance: { origin: 'parser' as const, at: new Date(0).toISOString(), by } })

/**
 * A legacy creature's stat block as a kit monster: the content converter for the stat rows, with
 * each power's text taken from the editor fields (the converter reads hit, miss, and effect only from
 * printed text, which stored creatures lack).
 */
export function statBlockToMonster(c: Creature): Monster {
  const sb = { ...c.statBlock } as Record<string, any>
  // The creature editor stores senses, languages, and equipment as lists; the parser as text.
  if (Array.isArray(sb.senses)) sb.senses = sb.senses.join(', ')
  if (Array.isArray(sb.languages)) sb.languages = sb.languages.join(', ')
  if (Array.isArray(sb.equipment)) sb.equipment = sb.equipment.join(', ')
  const m = convertMonster(c.id, { name: c.name, hp: c.maxHp || c.hp || sb.hp, statBlock: sb }, ctx('adventure-creature'))
  const actions = ((sb.actions ?? []) as any[]).filter(a => a.entryType !== 'trait' && a.entryType !== 'aura')
  m.powers = m.powers.map((p, i) => actions[i]?.printed ? p : entryToPower(p, {}, toEditorEntry(actions[i])))
  return m
}

/**
 * The kit monster for a legacy creature. A Workshop creature carries its kit content; if its stat
 * block was edited on the Creatures page afterwards (which changed only the stat block), those edits
 * are applied onto the kit content field by field, so kit-only mechanics survive and the edits win.
 */
export function creatureToMonster(c: Creature): Monster {
  if (!c.authoredContent) return statBlockToMonster(c)
  const kit = { ...structuredClone(c.authoredContent), id: c.id }
  // Edits are found by diffing editor models, so unchanged fields make no changes, even where an older
  // projection wrote them differently. The stored stat block is tagged with the kit entries' positions.
  const d = draftOf(kit)
  const edited = structuredClone({ ...c, hp: c.maxHp || c.hp })
  ;(edited.statBlock as any).actions ??= []
  withDraftNodes(edited, d)
  // The projection joins notes into the description; an unedited one stays the kit's own.
  const stored = (c.statBlock as any).description
  const description = stored === monsterToCreature(kit, c.id).statBlock.description || stored === savedDescription(kit) ? kit.description : undefined
  return monsterFromEditor(kit, monsterToEditor(kit), editorModel(edited, description))
}

/** The description a Workshop save wrote before the projection showed conditional defenses and save notes. */
function savedDescription(m: Monster): string {
  const notes = m.speed.notes
  return [m.description, notes ? `Movement: ${notes}` : '', ...(m.skillNotes ?? []), m.regeneration?.text ?? '', ...[...m.resist, ...m.vulnerable].filter(x => x.text || x.note).map(x => `${x.type}: ${x.text ?? ''} ${x.note ?? ''}`)].filter(Boolean).join('\n')
}

/** A legacy creature as a kit monster record. */
export function legacyCreatureToRecord(c: Creature): AdventureRecord<Monster> {
  const now = new Date().toISOString()
  const record = newRecord(c.id, creatureToMonster(c), c.createdAt ?? now, c.compendiumId ? `published/creature/${c.compendiumId}` : undefined)
  record.updatedAt = c.updatedAt ?? now
  const art: RecordArt = { ...(c.imageId ? { imageId: c.imageId } : {}), ...(c.tokenImageId ? { tokenImageId: c.tokenImageId } : {}), ...(c.tokenCrop ? { tokenCrop: c.tokenCrop } : {}) }
  if (Object.keys(art).length) record.art = art
  return record
}

/** Converts every legacy creature file in an adventure's creatures folder; returns how many were converted. */
export async function migrateLegacyCreatures(creaturesDir: string): Promise<number> {
  let converted = 0
  for (const file of await listJsonFiles(creaturesDir)) {
    const path = join(creaturesDir, file)
    const value = await readJson<Creature | AdventureRecord<Monster>>(path)
    if (!value || 'content' in value) continue
    await atomicWriteJson(join(creaturesDir, `_legacy-${file}`), value)
    await atomicWriteJson(path, legacyCreatureToRecord(value))
    converted++
  }
  return converted
}
