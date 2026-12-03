// One treasure as a row: found (or, for a quest's, granted), what it is (an item, or monetary treasure as text and gp),
// its level, kind and value, where it is placed, and remove: in fixed columns under one header (`TreasureHeader`), the
// cells holding only values (a row alone, in a slot of a level's plan, names each value in its tooltip). Its level is
// derived (its quest's, its event's, its place's, or its Part's); shown in a level's plan, a slot of another level's
// plan gets the warning icon.
// Shared by the Story page's Part pane, an event's pane and a quest's reward.

import type { Treasure, TreasureSlot } from '@common/types'
import type { ItemFacts } from '@common/rules/treasure'
import { Icon } from '../shared/Icon'
import { missingName } from '../shared/missing'
import { slotMismatch } from '@common/rules/rewards-overview'
import { placeLabel } from '@common/location-map'
import { WarningIcon } from '../adventure/level-warnings'
import { deleteTreasure, gp, slotMismatchText, useLiveTreasure, usePlaces } from './treasure-data'
import { useViewOnly } from '../shared/view-only'
import { useAdventureStore } from '../../stores/adventure-store'
import { withHolder } from '@common/treasure-holders'
import { CarriedBy } from './carried-by'

const small = { fontSize: 'var(--font-size-xs)' }
const muted = { ...small, color: 'var(--muted)', whiteSpace: 'nowrap' as const }
const figures = { ...muted, textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' }
const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }
const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

/**
 * The columns of a list of treasure rows: found, Treasure, Lvl, Kind, Value, then a slot picker (in a level's plan), a
 * place picker and remove where they apply. The values' widths are fixed (the name and pickers share the rest), so rows
 * line up with their header and, where a row stands alone (in a slot of a level's plan), with every other slot's row.
 */
export type TreasureColumns = { slot?: boolean; place?: boolean; remove?: boolean }
const columnsOf = ({ slot, place, remove }: TreasureColumns) =>
  ['16px', 'minmax(5em, 1fr)', '24px', '64px', '72px', slot && 'minmax(0, 0.5fr)', place && 'minmax(0, 0.7fr)', remove && '16px'].filter(Boolean).join(' ')
const gridOf = (c: TreasureColumns) => ({ display: 'grid', gridTemplateColumns: columnsOf(c), columnGap: 'var(--space-2)', alignItems: 'center' })

/** The columns a row (and its list's header) has, from the row's props: a slot picker, a place picker, remove (none on Play). */
export const treasureColumns = ({ slots, showPlace = true, viewOnly }: { slots?: unknown; showPlace?: boolean; viewOnly: boolean }): TreasureColumns =>
  ({ slot: !viewOnly && !!slots, place: !viewOnly && showPlace, remove: !viewOnly })

/** The header over a list of treasure rows: each column named once (full names in tooltips). */
export function TreasureHeader(c: TreasureColumns) {
  return (
    <div className="sb-columns treasure-columns" role="row" style={gridOf(c)}>
      <span title="Found by the party" />
      <span>Treasure</span>
      <span title="Item level" style={{ textAlign: 'right' }}>Lvl</span>
      <span title="Rarity, or Consumable or Currency">Kind</span>
      <span title="Money, or a consumable's price" style={{ textAlign: 'right' }}>Value</span>
      {c.slot && <span title="The slot of this level's plan it fills">Slot</span>}
      {c.place && <span title="Where the party finds it (a quest: its reward)">Where</span>}
      {c.remove && <span />}
    </div>
  )
}

export function TreasureRow({ treasure, facts, showPlace = true, slots, level }: {
  treasure: Treasure
  /** The item's facts (undefined for money; null when the item no longer exists). */
  facts?: ItemFacts | null
  showPlace?: boolean
  /** Empty slots this treasure could fill, for a slot picker (in a level's plan); given, the row has a Slot column. */
  slots?: TreasureSlot[]
  /** The level whose plan it is shown in: a slot of another level's plan gets the warning icon (`slotMismatch`). */
  level?: number
}) {
  const [t, update] = useLiveTreasure(treasure)
  const npcs = useAdventureStore(s => s.npcs)
  // On Play: whether it was found (play) and what it is; no inputs, pickers or remove.
  const viewOnly = useViewOnly()
  // A quest's reward is granted when it's done (grant.tsx), so it shows only whether it was; the Part pane's list
  // (where places show) keeps the checkbox, to correct a grant.
  const granted = !!t.questId && !showPlace
  const mismatch = level != null && slotMismatch(t, level)
  const cols = treasureColumns({ slots, showPlace, viewOnly })
  // The values alone; each tooltip names its value (the header names the column, and a slot's row has none).
  const value = t.money ? gp(t.money.gp) : facts?.consumable ? facts.priceGp != null ? gp(facts.priceGp) : '–' : ''
  const kind = t.money ? 'Currency' : facts ? facts.consumable ? 'Consumable' : cap(facts.rarity ?? '') : ''
  return (
    <div className="treasure-row sb-row" style={gridOf(cols)}>
      {granted
        ? <span className="treasure-granted" title={t.found ? 'Granted to the party' : 'Granted when its quest is done'} style={{ ...muted, display: 'inline-flex', justifyContent: 'center' }}>
          {t.found && <Icon name="check" label="Granted" />}</span>
        : <input type="checkbox" checked={!!t.found} onChange={e => update({ found: e.target.checked || undefined })}
          title="The party has found this" aria-label="Found" style={{ margin: 0 }} />}
      <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
        {t.money && viewOnly
          ? <span className="treasure-name" style={{ ...small, ...ellipsis, flex: 1, minWidth: 0 }}>{t.money.text || 'Currency'}</span>
          : t.money
          ? <input className="ghost" value={t.money.text} placeholder="Coins, gems, art objects…" aria-label="Monetary treasure"
              onChange={e => update({ money: { ...t.money!, text: e.target.value } })} style={{ ...small, flex: 1, minWidth: 0 }} />
          : <span className="treasure-name" style={{ ...small, ...ellipsis, flex: 1, minWidth: 0, fontWeight: 600 }}>
              {facts === undefined ? 'Loading…' : facts === null ? missingName('item', treasure.item ?? {}) : facts.name}
            </span>}
        {mismatch && <WarningIcon icon="triangle-exclamation-point" text={slotMismatchText(t, level!)} />}
      </span>
      <span className="treasure-level" style={figures} title={facts ? `Level ${facts.level}` : undefined}>{facts ? facts.level : ''}</span>
      <span className="treasure-kind" style={{ ...muted, ...ellipsis, fontStyle: 'italic' }} title={kind ? `Kind: ${kind}` : undefined}>{kind}</span>
      {t.money && !viewOnly
        ? <span className="treasure-value" style={{ ...figures, display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 3 }}>
          <input className="ghost" type="number" min={0} value={t.money.gp} aria-label="Value in gp" title={`Value ${value}`}
            onChange={e => update({ money: { ...t.money!, gp: Math.max(0, Number(e.target.value) || 0) } })} style={{ ...small, width: 54, minWidth: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }} />
          gp</span>
        : <span className="treasure-value" style={figures} title={value === '–' ? 'No price' : value ? `Value ${value}` : undefined}>{value}</span>}
      {cols.slot && <span style={{ minWidth: 0 }}>{slots && level != null && (slots.length > 0 || mismatch) && (!t.slot || mismatch) && <SlotPicker slots={slots} clear={mismatch}
        onPick={slot => update(slot ? { slot, slotLevel: level } : { slot: undefined, slotLevel: undefined })} />}</span>}
      {/* One an NPC carries says so, the NPC a link (moving it is the NPC pane's: remove it there, add it elsewhere). */}
      {cols.place && <span style={{ minWidth: 0, display: 'flex' }}>{t.npcId && npcs.some(n => n.id === t.npcId)
        ? <CarriedBy npcId={t.npcId} style={small} /> : <PlacePicker treasure={t} onChange={update} />}</span>}
      {cols.remove && <button onClick={() => void deleteTreasure(t.id)} title="Remove this treasure" aria-label="Remove this treasure"
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', display: 'inline-flex', padding: 0 }}><Icon name="x" /></button>}
    </div>
  )
}

/** Where a treasure is: unplaced, a place (a location), a story event, a quest's reward, or carried by an NPC. */
function PlacePicker({ treasure: t, onChange }: { treasure: Treasure; onChange: (patch: Partial<Treasure>) => void }) {
  const { locations, quests, npcs: people, events: stored, placeOf, frameOf, partOf } = usePlaces()
  const npcs = [...people].filter(n => !n.dead || n.id === t.npcId).sort((a, b) => a.name.localeCompare(b.name))
  const place = placeOf(t)
  const places = [...locations].sort((a, b) => a.name.localeCompare(b.name))
  const events = [...stored].sort((a, b) => a.name.localeCompare(b.name))
  const value = place ? `${place.kind[0]}:${place.id}` : ''
  return (
    <select className="ghost" value={value} aria-label="Placed in" title="Where the party finds it (a quest: its reward)"
      onChange={e => {
        const [kind, id] = e.target.value.split(':')
        const moved = withHolder(t, kind === 'l' ? { locationId: id } : kind === 'e' ? { eventId: id } : kind === 'q' ? { questId: id } : kind === 'n' ? { npcId: id } : null)
        // Its Part is its new place's now; it keeps the one it had for a place (or none) without one, and a slot of
        // another Part's plan no longer applies.
        const level = frameOf(t)
        const next = { ...moved, partId: partOf(t)?.part.id }
        onChange({ ...next, ...(frameOf(next) !== level ? { slot: undefined, slotLevel: undefined } : {}) })
      }}
      style={{ ...small, width: '100%', color: place ? 'inherit' : 'var(--muted)' }}>
      <option value="">Not placed</option>
      {places.length > 0 && <optgroup label="Locations">{places.map(l => <option key={l.id} value={`l:${l.id}`}>{placeLabel(l, locations)}</option>)}</optgroup>}
      {events.length > 0 && <optgroup label="Events">{events.map(ev => <option key={ev.id} value={`e:${ev.id}`}>{ev.name || 'Unnamed event'}</option>)}</optgroup>}
      {quests.length > 0 && <optgroup label="Quest rewards">{quests.map(q => <option key={q.id} value={`q:${q.id}`}>{q.name}</option>)}</optgroup>}
      {npcs.length > 0 && <optgroup label="Carried by">{npcs.map(n => <option key={n.id} value={`n:${n.id}`}>{n.name || 'Unnamed NPC'}</option>)}</optgroup>}
    </select>
  )
}

/** `clear`: its slot is another level's plan's; "Clear slot" takes it out. */
function SlotPicker({ slots, clear, onPick }: { slots: TreasureSlot[]; clear?: boolean; onPick: (key: string | undefined) => void }) {
  return (
    <select className="ghost" value="" aria-label="Fill a slot" title="Count this treasure as one of the level's slots"
      onChange={e => { if (e.target.value === '-') onPick(undefined); else if (e.target.value) onPick(e.target.value) }} style={{ ...small, width: '100%', color: 'var(--muted)' }}>
      <option value="">{clear ? 'Another level\'s slot' : 'No slot'}</option>
      {clear && <option value="-">Clear slot</option>}
      {slots.map(s => <option key={s.key} value={s.key}>{s.label}{s.kind === 'item' ? ` (L${s.itemLevel})` : ` (${gp(s.gp ?? 0)})`}</option>)}
    </select>
  )
}
