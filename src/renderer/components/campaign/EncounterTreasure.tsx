// The treasure of an encounter or a location in treasure mode, as a list like the encounter's creature list
// (encounter-rows.tsx): a column header, striped rows on the same columns, click selects (an item previews on the
// right), x or Delete removes. An item shows its level, rarity (or Consumable) and price; money shows its description
// (double click to rename, like a creature) and its gp (an input, like a creature's count). An encounter's treasure is
// granted when the encounter ends (treasure/grant.tsx): a granted one shows a check. Items are added from the Items
// list below; money from + Money. A location's treasure has what an encounter's takes from its place: its level frame
// (a stepper in the count column, since a location has no level, `treasureFrame`) and whether it was found (a toggle
// like a trap's eye, since nothing ends there to grant it).

import type { Treasure } from '@common/types'
import { useCampaignStore } from '../../stores/campaign-store'
import { Icon } from '../shared/Icon'
import { missingName } from '../shared/missing'
import { GhostNumberInput } from '../shared/GhostNumberInput'
import { useItemFacts } from '../treasure/item-refs'
import { deleteTreasure, saveTreasure } from '../treasure/treasure-data'
import { LevelStepper, ListHeader, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell } from './encounter-rows'

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

export type TreasurePlace = { encounterId: string } | { locationId: string }

/** The treasure placed in an encounter or a location, oldest first. */
export const usePlaceTreasure = (place: TreasurePlace) => {
  const treasures = useCampaignStore(s => s.treasures)
  return treasures
    .filter(t => 'encounterId' in place ? t.encounterId === place.encounterId : t.locationId === place.locationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
export const useEncounterTreasure = (encounterId: string) => usePlaceTreasure({ encounterId })

export function EncounterTreasureList({ encounterId, ...rest }: { encounterId: string; selectedId: string | null; onSelect: (id: string | null) => void }) {
  return <TreasureList place={{ encounterId }} {...rest} />
}

export function TreasureList({ place, selectedId, onSelect, empty = 'Add items from the list below, or + Money' }: {
  place: TreasurePlace
  /** What the empty list says. */
  empty?: string
  selectedId: string | null
  onSelect: (id: string | null) => void
}) {
  const here = usePlaceTreasure(place)
  const atLocation = 'locationId' in place
  const facts = useItemFacts()
  const xs = { fontSize: 'var(--font-size-xs)' }
  return <>
    {here.length > 0 && <ListHeader labels={['Name', 'Lvl', 'Kind', 'gp', atLocation ? 'For' : '', '']} />}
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
                ? <RowName name={t.money.text} placeholder="Money" onRename={text => update({ money: { ...t.money!, text: text ?? '' } })} />
                : <RowName name={f === undefined ? 'Loading…' : f === null ? missingName('item', t.item!) : f.name} />}
              {t.money ? <span /> : <PlainNumber value={f?.level} />}
              {(() => { const kind = t.money ? 'Money' : f ? (f.consumable ? 'Consumable' : cap(f.rarity ?? '')) : ''; return <span style={kindCell} title={kind}>{kind}</span> })()}
              {t.money
                ? <span onClick={e => e.stopPropagation()}>
                  <GhostNumberInput value={t.money.gp} min={0} onChange={v => update({ money: { ...t.money!, gp: v ?? 0 } })} style={{ width: 44, textAlign: 'left', ...xs }} />
                </span>
                : <span style={mutedCell}>{f?.priceGp != null ? f.priceGp.toLocaleString('en-US') : ''}</span>}
              {atLocation
                ? <LevelStepper level={t.level} adjusted={false} canDown={t.level > 1} canUp={t.level < 30}
                  title="The party level it's planned for (the Rewards page counts it at that level)"
                  onStep={d => update({ level: Math.min(30, Math.max(1, t.level + d)), slot: undefined })} />
                : <span />}
              <span />
              <span style={controlsCell} onClick={e => e.stopPropagation()}>
                {atLocation
                  ? <button aria-pressed={!!t.found} aria-label={t.found ? 'Found' : 'Not found'}
                    title={t.found ? 'The party has found this (click to undo)' : 'Not found yet (click when the party finds it)'}
                    onClick={() => update({ found: !t.found || undefined })}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex', color: 'var(--text)', opacity: t.found ? 0.8 : 0.4 }}>
                    <Icon name={t.found ? 'circle-check' : 'circle'} /></button>
                  : t.found && <span className="treasure-granted" title="Granted to the party" style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon name="check" label="Granted" /></span>}
                <RemoveButton label="Remove this treasure" onClick={() => { void deleteTreasure(t.id); if (selected) onSelect(null) }} />
              </span>
            </RowCells>
          </ListRow>
        )
      })}
    </div>
  </>
}
