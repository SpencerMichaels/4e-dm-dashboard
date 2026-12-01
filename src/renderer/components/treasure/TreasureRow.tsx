// One treasure as a row: found (or, for a quest's, granted), what it is (an item, or monetary treasure as text and gp),
// its value, where it is placed, and remove. Its level is derived (its quest's, its event's, its place's, or its Part's); shown in a level's
// plan, a slot of another level's plan gets the warning icon.
// Shared by the Story page's Part pane and the location page.

import type { Treasure, TreasureSlot } from '@common/types'
import type { ItemFacts } from '@common/rules/treasure'
import { Icon } from '../shared/Icon'
import { missingName } from '../shared/missing'
import { slotMismatch } from '@common/rules/rewards-overview'
import { placeLabel } from '@common/location-map'
import { WarningIcon } from '../adventure/level-warnings'
import { deleteTreasure, gp, slotMismatchText, useLiveTreasure, usePlaces } from './treasure-data'
import { useViewOnly } from '../shared/view-only'

const small = { fontSize: 'var(--font-size-xs)' }
const muted = { ...small, color: 'var(--muted)', whiteSpace: 'nowrap' as const }

export function TreasureRow({ treasure, facts, showPlace = true, slots, level }: {
  treasure: Treasure
  /** The item's facts (undefined for money; null when the item no longer exists). */
  facts?: ItemFacts | null
  showPlace?: boolean
  /** Empty slots this treasure could fill, for a slot picker (in a level's plan). */
  slots?: TreasureSlot[]
  /** The level whose plan it is shown in: a slot of another level's plan gets the warning icon (`slotMismatch`). */
  level?: number
}) {
  const [t, update] = useLiveTreasure(treasure)
  // On Home: whether it was found (play) and what it is; no inputs, pickers or remove.
  const viewOnly = useViewOnly()
  // A quest's reward is granted when it's done (grant.tsx), so it shows only whether it was; the Part pane's list
  // (where places show) keeps the checkbox, to correct a grant.
  const granted = !!t.questId && !showPlace
  const mismatch = level != null && slotMismatch(t, level)
  return (
    <div className="treasure-row sb-row" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      {granted
        ? <span className="treasure-granted" title={t.found ? 'Granted to the party' : 'Granted when its quest is done'} style={{ ...muted, display: 'inline-flex', width: 13, justifyContent: 'center' }}>
          {t.found && <Icon name="check" label="Granted" />}</span>
        : <input type="checkbox" checked={!!t.found} onChange={e => update({ found: e.target.checked || undefined })}
          title="The party has found this" aria-label="Found" />}
      {t.money && viewOnly ? <>
        <span style={{ ...small, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.money.text || 'Currency'}</span>
        <span style={muted}>{gp(t.money.gp)}</span>
      </> : t.money ? <>
        <input className="ghost" value={t.money.text} placeholder="Coins, gems, art objects…" aria-label="Monetary treasure"
          onChange={e => update({ money: { ...t.money!, text: e.target.value } })} style={{ ...small, flex: 1, minWidth: 0 }} />
        <input className="ghost" type="number" min={0} value={t.money.gp} aria-label="Value in gp" title="Value in gp"
          onChange={e => update({ money: { ...t.money!, gp: Math.max(0, Number(e.target.value) || 0) } })} style={{ ...small, width: 72, textAlign: 'right' }} />
        <span style={muted}>gp</span>
      </> : <>
        <span style={{ ...small, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
          {facts === undefined ? 'Loading…' : facts === null ? missingName('item', treasure.item ?? {}) : facts.name}
        </span>
        <span style={muted}>{facts ? facts.consumable ? `L${facts.level} · ${facts.priceGp != null ? gp(facts.priceGp) : 'no price'}` : `L${facts.level}${facts.rarity ? ' ' + facts.rarity : ''}` : ''}</span>
      </>}
      {mismatch && <WarningIcon icon="triangle-exclamation-point" text={slotMismatchText(t, level!)} />}
      {!viewOnly && slots && level != null && (slots.length > 0 || mismatch) && (!t.slot || mismatch) && <SlotPicker slots={slots} clear={mismatch}
        onPick={slot => update(slot ? { slot, slotLevel: level } : { slot: undefined, slotLevel: undefined })} />}
      {!viewOnly && showPlace && <PlacePicker treasure={t} onChange={update} />}
      {!viewOnly && <button onClick={() => void deleteTreasure(t.id)} title="Remove this treasure" aria-label="Remove this treasure"
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', display: 'inline-flex' }}><Icon name="x" /></button>}
    </div>
  )
}

/** Where a treasure is: unplaced, a place (a location), a story event, or a quest's reward. */
function PlacePicker({ treasure: t, onChange }: { treasure: Treasure; onChange: (patch: Partial<Treasure>) => void }) {
  const { locations, quests, events: stored, placeOf, frameOf, partOf } = usePlaces()
  const place = placeOf(t)
  const places = [...locations].sort((a, b) => a.name.localeCompare(b.name))
  const events = [...stored].sort((a, b) => a.name.localeCompare(b.name))
  const value = place ? `${place.kind[0]}:${place.id}` : ''
  return (
    <select className="ghost" value={value} aria-label="Placed in" title="Where the party finds it (a quest: its reward)"
      onChange={e => {
        const [kind, id] = e.target.value.split(':')
        const moved = { ...t, locationId: kind === 'l' ? id : undefined, eventId: kind === 'e' ? id : undefined, questId: kind === 'q' ? id : undefined }
        // Its Part is its new place's now; it keeps the one it had for a place (or none) without one, and a slot of
        // another Part's plan no longer applies.
        const level = frameOf(t)
        const next = { ...moved, partId: partOf(t)?.part.id }
        onChange({ ...next, ...(frameOf(next) !== level ? { slot: undefined, slotLevel: undefined } : {}) })
      }}
      style={{ ...small, maxWidth: 160, color: place ? 'inherit' : 'var(--muted)' }}>
      <option value="">Not placed</option>
      {places.length > 0 && <optgroup label="Locations">{places.map(l => <option key={l.id} value={`l:${l.id}`}>{placeLabel(l, locations)}</option>)}</optgroup>}
      {events.length > 0 && <optgroup label="Events">{events.map(ev => <option key={ev.id} value={`e:${ev.id}`}>{ev.name || 'Unnamed event'}</option>)}</optgroup>}
      {quests.length > 0 && <optgroup label="Quest rewards">{quests.map(q => <option key={q.id} value={`q:${q.id}`}>{q.name}</option>)}</optgroup>}
    </select>
  )
}

/** `clear`: its slot is another level's plan's; "Clear slot" takes it out. */
function SlotPicker({ slots, clear, onPick }: { slots: TreasureSlot[]; clear?: boolean; onPick: (key: string | undefined) => void }) {
  return (
    <select className="ghost" value="" aria-label="Fill a slot" title="Count this treasure as one of the level's slots"
      onChange={e => { if (e.target.value === '-') onPick(undefined); else if (e.target.value) onPick(e.target.value) }} style={{ ...small, maxWidth: 140, color: 'var(--muted)' }}>
      <option value="">{clear ? 'Another level\'s slot' : 'No slot'}</option>
      {clear && <option value="-">Clear slot</option>}
      {slots.map(s => <option key={s.key} value={s.key}>{s.label}{s.kind === 'item' ? ` (L${s.itemLevel})` : ` (${gp(s.gp ?? 0)})`}</option>)}
    </select>
  )
}
