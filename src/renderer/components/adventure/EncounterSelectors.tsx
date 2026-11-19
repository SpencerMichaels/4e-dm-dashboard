// The encounter builder's selectors, as tabs under the encounter: Monsters (the creature search), NPCs (npc/NpcSelector.tsx), Traps and Skill
// challenges (the compendium pages' lists: published, Shared and adventure entries). Click previews on the right; double
// click adds to the encounter (a creature row, a trap row, a skill challenge row). The location page's pickers (location-pane.tsx) add
// Encounters and Items (its treasure; an encounter holds none, its place does).

import { useEffect, useState } from 'react'
import type { Item } from '@kit'
import type { EncounterChallenge, EncounterCreature, ItemRef, TrapRef } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLibraryStore } from '../../stores/library-store'
import { ItemStatblock } from '../item/ItemStatblock'
import { RecordListPanel, type RecordListState } from '../compendium/RecordList'
import type { RecordRow } from '../compendium/RecordCompendium'

/** The selector tabs: the builder's (monsters, traps, challenges) and the location page's (encounters, traps, challenges, items). */
export type SelectorTab = 'monsters' | 'npcs' | 'encounters' | 'traps' | 'items' | 'challenges'
/** The builder's tabs (NPCs: rows naming an NPC); the location page's have Encounters in place of Monsters. */
export const BUILDER_TABS: { key: SelectorTab; label: string }[] = [{ key: 'monsters', label: 'Monsters' }, { key: 'npcs', label: 'NPCs' }, { key: 'traps', label: 'Traps' }, { key: 'challenges', label: 'Skill challenges' }]

/** What the builder previews from a selector: a trap, a skill challenge or an item, by reference (`key` identifies the row). */
export type SelectorPick = { kind: 'npc'; ref: EncounterCreature; key: string } | { kind: 'trap'; ref: TrapRef; key: string } | { kind: 'challenge'; ref: EncounterChallenge; key: string } | { kind: 'item'; ref: ItemRef & { itemLevel: number }; key: string }

const rowKey = (r: RecordRow) => `${r.custom ? (r.library ? 'library' : 'adventure') : 'published'}:${r.id}`
export const trapRefOf = (r: RecordRow): TrapRef => r.custom ? (r.library ? { libraryId: r.id } : { trapId: r.id }) : { compendiumId: r.id }
export const challengeRefOf = (r: RecordRow): EncounterChallenge => r.custom ? (r.library ? { libraryId: r.id } : { challengeId: r.id }) : { compendiumId: r.id }
/** An item row as treasure: its lowest version. */
export const itemRefOf = (r: RecordRow): ItemRef & { itemLevel: number } => ({ ...(r.custom ? (r.library ? { libraryId: r.id } : { itemId: r.id }) : { compendiumId: r.id }), itemLevel: r.level })

/** The tabs, above the lists in the builder (`style` places them elsewhere: the location page's, on a list's count line, where none is selected while its list is closed). */
export function SelectorTabs({ tab, onTab, tabs = BUILDER_TABS, label = 'Add to the encounter', style }: { tab: SelectorTab | null; onTab: (t: SelectorTab) => void; tabs?: { key: SelectorTab; label: string }[]; label?: string; style?: React.CSSProperties }) {
  return (
    <div className="encounter-selector-tabs" role="tablist" aria-label={label} style={{ display: 'flex', gap: 4, flexShrink: 0, marginBottom: -8, ...style }}>
      {tabs.map(t => <button key={t.key} role="tab" aria-selected={tab === t.key} className={`btn btn-sm${tab === t.key ? ' btn-primary' : ''}`} onClick={() => onTab(t.key)}>{t.label}</button>)}
    </div>
  )
}

/** A row of a Traps, Skill challenges or Items list as what it previews. */
export const recordPick = (kind: 'trap' | 'challenge' | 'item', r: RecordRow): SelectorPick =>
  kind === 'trap' ? { kind, ref: trapRefOf(r), key: rowKey(r) } : kind === 'challenge' ? { kind, ref: challengeRefOf(r), key: rowKey(r) } : { kind, ref: itemRefOf(r), key: rowKey(r) }

/** A Traps, Skill challenges or Items list: click picks it for the preview, double click adds it. `footer`, `style`: as `RecordListPanel`'s. */
export function RecordSelector({ list, pick, onPick, onAdd, kind, headerExtra, footer, style }: {
  list: RecordListState
  pick: SelectorPick | null
  onPick: (p: SelectorPick) => void
  onAdd: (r: RecordRow) => void
  kind: 'trap' | 'challenge' | 'item'
  headerExtra?: React.ReactNode
  footer?: React.ReactNode
  style?: React.CSSProperties
}) {
  const toPick = (r: RecordRow) => recordPick(kind, r)
  return (
    <RecordListPanel list={list} className={`stat-block-4e record-compendium encounter-selector encounter-selector-${kind}s`}
      style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12, ...style }}
      isActive={r => pick?.kind === kind && pick.key === rowKey(r)}
      onSelect={r => onPick(toPick(r))} onActivate={r => onAdd(r)} headerExtra={headerExtra} footer={footer} />
  )
}

/** An item's stat block by reference: an adventure or Library record, or a published item. */
export function ItemPreview({ item }: { item: ItemRef }) {
  const records = useAdventureStore(s => s.items)
  const library = useLibraryStore(s => s.items)
  const [published, setPublished] = useState<Item | null>(null)
  useEffect(() => {
    let cancelled = false
    setPublished(null)
    if (item.compendiumId) void window.api.compendium.kitGet('item', item.compendiumId).then((i: Item | null) => { if (!cancelled) setPublished(i) })
    return () => { cancelled = true }
  }, [item.compendiumId])
  const content = item.itemId ? records.find(r => r.id === item.itemId)?.content : item.libraryId ? library.find(r => r.id === item.libraryId)?.content : published
  return content ? <ItemStatblock item={content} /> : null
}
