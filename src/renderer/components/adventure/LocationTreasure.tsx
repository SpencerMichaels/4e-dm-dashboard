// A place's treasure (a location's or an event's), as a list like the encounter's creature list (encounter-rows.tsx):
// a column header, striped rows on the same columns, click selects (an item previews on the right), x or Delete
// removes. An item shows its level, rarity (or Consumable) and price; money shows its description (double click to
// rename, like a creature) and its gp (an input, like a creature's count). Each has whether it was found, a toggle like
// a trap's eye (End Combat and a Done mark grant its encounter's place's treasure, treasure/grant.tsx). Items are added
// from the page's Treasure picker (location-pane.tsx), currency (`money`) from + Currency in its header. Its level frame is the location's Part's (`treasureFrame`),
// set by the location's Part line, not per row.

import type { Treasure } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { Icon } from '../shared/Icon'
import { missingName } from '../shared/missing'
import { GhostNumberInput } from '../shared/GhostNumberInput'
import { useItemFacts } from '../treasure/item-refs'
import { deleteTreasure, saveTreasure } from '../treasure/treasure-data'
import { useViewOnly } from '../shared/view-only'
import { ListHeader, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell } from './encounter-rows'

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

export type TreasurePlace = { locationId: string }

/** The treasure placed in a location or an event, oldest first. */
export const usePlaceTreasure = (place: TreasurePlace) => {
  const treasures = useAdventureStore(s => s.treasures)
  return treasures
    .filter(t => t.locationId === place.locationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function TreasureList({ place, selectedId, onSelect, empty = 'Add items from the list below, or + Currency' }: {
  place: TreasurePlace
  /** What the empty list says. */
  empty?: string
  selectedId: string | null
  onSelect: (id: string | null) => void
}) {
  const here = usePlaceTreasure(place)
  const facts = useItemFacts()
  // On Home: whether each was found (play); no gp input or remove.
  const viewOnly = useViewOnly()
  const xs = { fontSize: 'var(--font-size-xs)' }
  return <>
    {here.length > 0 && <ListHeader labels={['Name', 'Lvl', 'Kind', 'gp', '', '']} />}
    <div className="striped-rows encounter-treasure-rows" style={{ borderTop: here.length ? 'none' : '1px solid var(--sb-separator)' }}>
      {here.length === 0 ? (
        <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>{empty}</div>
      ) : here.map(t => {
        const selected = selectedId === t.id
        const f = t.item ? facts(t.item) : undefined
        const update = (patch: Partial<Treasure>) => void saveTreasure({ ...t, ...patch })
        return (
          <ListRow key={t.id} className="treasure-row" selected={selected} onSelect={() => onSelect(selected ? null : t.id)}>
            <RowCells>
              {t.money
                ? <RowName name={t.money.text} placeholder="Currency" onRename={text => update({ money: { ...t.money!, text: text ?? '' } })} />
                : <RowName name={f === undefined ? 'Loading…' : f === null ? missingName('item', t.item!) : f.name} />}
              {t.money ? <span /> : <PlainNumber value={f?.level} />}
              {(() => { const kind = t.money ? 'Currency' : f ? (f.consumable ? 'Consumable' : cap(f.rarity ?? '')) : ''; return <span style={kindCell} title={kind}>{kind}</span> })()}
              {t.money && viewOnly
                ? <span style={mutedCell}>{t.money.gp.toLocaleString('en-US')}</span>
                : t.money
                ? <span onClick={e => e.stopPropagation()}>
                  <GhostNumberInput value={t.money.gp} min={0} onChange={v => update({ money: { ...t.money!, gp: v ?? 0 } })} style={{ width: 44, textAlign: 'left', ...xs }} />
                </span>
                : <span style={mutedCell}>{f?.priceGp != null ? f.priceGp.toLocaleString('en-US') : ''}</span>}
              <span />
              <span />
              <span style={controlsCell} onClick={e => e.stopPropagation()}>
                <button aria-pressed={!!t.found} aria-label={t.found ? 'Found' : 'Not found'}
                    title={t.found ? 'The party has found this (click to undo)' : 'Not found yet (click when the party finds it)'}
                    onClick={() => update({ found: !t.found || undefined })}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex', color: 'var(--text)', opacity: t.found ? 0.8 : 0.4 }}>
                    <Icon name={t.found ? 'circle-check' : 'circle'} /></button>
                {!viewOnly && <RemoveButton label="Remove this treasure" onClick={() => { void deleteTreasure(t.id); if (selected) onSelect(null) }} />}
              </span>
            </RowCells>
          </ListRow>
        )
      })}
    </div>
  </>
}
