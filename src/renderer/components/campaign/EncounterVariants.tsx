// The form that adds a variant of an encounter (the same encounter planned for another party: a level and a size): a
// copy with each creature row's level adjustment shifted by the difference in level (`makeVariant`). The builder's
// party dropdown lists the variants and opens this form with its last option, Add variant….

import { useState } from 'react'
import type { Encounter } from '@common/types'
import { makeVariant, variantsOf, type PartyNow } from '@common/rules/encounter-variants'
import { encounterFrame, encounterPartySize } from '@common/rules/rewards'
import { generateId } from '@common/utils/id'
import { useCampaignStore } from '../../stores/campaign-store'
import { useUiStore } from '../../stores/ui-store'

export function EncounterVariants({ encounter, frame, party, formOpen, onCloseForm, onSave }: {
  encounter: Encounter
  /** The party this encounter is planned for (its own level and size, else the party's now). */
  frame: { level: number | undefined; size: number }
  /** The active party now: the default frame. */
  party: PartyNow
  formOpen: boolean
  onCloseForm: () => void
  /** Saves this encounter (it joins the group when its first variant is made). */
  onSave: (patch: Partial<Encounter>) => void
}) {
  const encounters = useCampaignStore(s => s.encounters)
  const setView = useUiStore(s => s.setView)
  const [level, setLevel] = useState('')
  const [size, setSize] = useState('')
  const variants = variantsOf(encounter, encounters, party)
  if (!formOpen) return null

  const frameKey = (l: number | undefined, s: number) => `${l}/${s}`
  const taken = new Set(variants.map(v => frameKey(encounterFrame(v, party.level), encounterPartySize(v, party.size))))
  // Empty fields keep this encounter's level or size.
  const target = { level: level ? Number(level) : frame.level ?? 0, size: size ? Number(size) : frame.size }
  const validNumbers = Number.isInteger(target.level) && target.level >= 1 && target.level <= 30 && Number.isInteger(target.size) && target.size >= 1 && target.size <= 12
  const exists = taken.has(frameKey(target.level, target.size))
  const valid = frame.level != null && validNumbers && !exists
  const create = async () => {
    if (!valid) return
    const { variant, original } = makeVariant(encounter, target, { level: frame.level!, size: frame.size }, generateId(), new Date().toISOString())
    onSave({ level: original.level, partySize: original.partySize, variantGroup: original.variantGroup })
    await window.api.entity.save('encounter', variant as unknown as Record<string, unknown>)
    // A variant keeps its original's location (`locationId`, copied).
    setLevel('')
    setSize('')
    onCloseForm()
    setView({ type: 'encounter', encounterId: variant.id })
  }
  const keys = (e: React.KeyboardEvent) => { if (e.key === 'Enter') void create(); if (e.key === 'Escape') onCloseForm() }

  return (
    <div className="encounter-variants sb-row" style={{ gap: 4, alignItems: 'center', fontSize: 'var(--font-size-xs)', borderBottom: '1px solid var(--sb-separator)' }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        Add a variant for
        <input className="ghost" type="number" min={1} max={12} value={size} placeholder={String(frame.size)} aria-label="Variant party size" title="Party size (empty: this encounter's)"
          onChange={e => setSize(e.target.value)} onKeyDown={keys} style={{ width: '4ch', textAlign: 'center' }} />
        PCs at level
        <input className="ghost" type="number" min={1} max={30} value={level} placeholder={frame.level != null ? String(frame.level) : ''} autoFocus aria-label="Variant level" title="Level (empty: this encounter's)"
          onChange={e => setLevel(e.target.value)} onKeyDown={keys} style={{ width: '4ch', textAlign: 'center' }} />
        <button className="btn btn-sm" onClick={() => void create()} disabled={!valid}
          title={frame.level == null ? 'Give this encounter a level first' : exists ? 'There is a variant for that party already' : 'Copy this encounter for that party: each creature adjusted by the difference in level (for a different size, rebalance it with the budget)'}>Create</button>
        <button className="btn btn-sm" onClick={onCloseForm}>Cancel</button>
      </span>
    </div>
  )
}
