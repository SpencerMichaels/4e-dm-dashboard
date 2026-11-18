// The encounter's treasure in treasure mode, as a list like its creature list (encounter-rows.tsx): a column
// header, striped rows on the same columns, click selects (an item previews on the right), x or Delete removes.
// An item shows its level, rarity (or Consumable) and price; money shows its description (double click to rename,
// like a creature) and its gp (an input, like a creature's count). A treasure is granted when the encounter ends
// (treasure/grant.tsx): a granted one shows a check. Items are added from the Items list below; money from + Money.

import type { Treasure } from '@common/types'
import { useCampaignStore } from '../../stores/campaign-store'
import { Icon } from '../shared/Icon'
import { GhostNumberInput } from '../shared/GhostNumberInput'
import { useItemFacts } from '../treasure/item-refs'
import { deleteTreasure, saveTreasure } from '../treasure/treasure-data'
import { ListHeader, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell } from './encounter-rows'

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

/** The treasure placed in an encounter, oldest first. */
export const useEncounterTreasure = (encounterId: string) => {
  const treasures = useCampaignStore(s => s.treasures)
  return treasures.filter(t => t.encounterId === encounterId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function EncounterTreasureList({ encounterId, selectedId, onSelect }: {
  encounterId: string
  selectedId: string | null
  onSelect: (id: string | null) => void
}) {
  const here = useEncounterTreasure(encounterId)
  const facts = useItemFacts()
  const xs = { fontSize: 'var(--font-size-xs)' }
  return <>
    {here.length > 0 && <ListHeader labels={['Name', 'Lvl', 'Kind', 'gp', '', '']} />}
    <div className="striped-rows encounter-treasure-rows" style={{ borderTop: here.length ? 'none' : '1px solid var(--sb-separator)' }}>
      {here.length === 0 ? (
        <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>Add items from the list below, or + Money</div>
      ) : here.map(t => {
        const selected = selectedId === t.id
        const f = t.item ? facts(t.item) : undefined
        const update = (patch: Partial<Treasure>) => void saveTreasure({ ...t, ...patch })
        return (
          <ListRow key={t.id} className="treasure-row" selected={selected} onSelect={() => onSelect(selected ? null : t.id)}>
            <RowCells>
              {t.money
                ? <RowName name={t.money.text} placeholder="Money" selected={selected} onRename={text => update({ money: { ...t.money!, text: text ?? '' } })} />
                : <RowName name={f === undefined ? 'Loading…' : f === null ? 'This item no longer exists' : f.name} selected={selected} />}
              {t.money ? <span /> : <PlainNumber value={f?.level} />}
              {(() => { const kind = t.money ? 'Money' : f ? (f.consumable ? 'Consumable' : cap(f.rarity ?? '')) : ''; return <span style={kindCell} title={kind}>{kind}</span> })()}
              {t.money
                ? <span onClick={e => e.stopPropagation()}>
                  <GhostNumberInput value={t.money.gp} min={0} onChange={v => update({ money: { ...t.money!, gp: v ?? 0 } })} style={{ width: 44, textAlign: 'left', ...xs }} />
                </span>
                : <span style={mutedCell}>{f?.priceGp != null ? f.priceGp.toLocaleString('en-US') : ''}</span>}
              <span />
              <span />
              <span style={controlsCell}>
                {t.found && <span className="treasure-granted" title="Granted to the party" style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon name="check" label="Granted" /></span>}
                <RemoveButton label="Remove this treasure" onClick={() => { void deleteTreasure(t.id); if (selected) onSelect(null) }} />
              </span>
            </RowCells>
          </ListRow>
        )
      })}
    </div>
  </>
}
