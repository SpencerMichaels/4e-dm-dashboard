// A level's treasure plan (`levels/<n>.json`), shown in a Part's pane as "Level N's plan" for each level the Part spans
// (usually one) and shared by every Part at that level: how its treasure is budgeted (DMG parcels, RC rolls, or free),
// its slots with the treasure filling each, Suggest for the empty ones, and the treasure at that level outside the
// slots. Levels are derived, so a treasure filling a slot remembers whose plan it is (`slotLevel`); one a level mark
// has since moved to another level fills no slot here and gets the warning icon. Treasure added here with no place is
// the Part's own when the level is the Part's entry level (else another Part's entered at that level; with none, only
// treasure placed at that level shows). The Rewards page only counts it.

import type { Treasure, TreasureMode, TreasureSlot } from '@common/types'
import { MODE_LABELS, rollRcLevel, treasureShare } from '@common/rules/treasure'
import { fillsSlot, slotMismatch } from '@common/rules/rewards-overview'
import { useViewOnly } from '../shared/view-only'
import type { PartInfo } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useFrames } from '../../hooks/use-story'
import { ItemSearch, randomItem, useItemChoices, useItemFacts } from '../treasure/item-refs'
import { TreasureHeader, TreasureRow, treasureColumns } from '../treasure/TreasureRow'
import { createTreasure, gp, levelTreasure, planMode, saveLevelPlan, saveTreasure, useLevelPlan, usePlaces } from '../treasure/treasure-data'

const small = { fontSize: 'var(--font-size-xs)' }

/** Level `level`'s plan, in `info`'s pane. `plain`: under a header of its own, so without its label. */
export function PartTreasure({ info, level = info.level, plain }: { info: PartInfo; level?: number; plain?: boolean }) {
  const treasures = useAdventureStore(s => s.treasures)
  const { partySize, story } = useFrames()
  const facts = useItemFacts()
  const choices = useItemChoices()
  const { placeOf, frameOf } = usePlaces()
  // Where treasure added here with no place goes: a Part entered at this level (this one first).
  const owner = info.level === level ? info.part : story.parts.find(p => p.level === level)?.part
  const plan = useLevelPlan(level)
  const s = levelTreasure(level, plan, treasures, partySize, t => t.item ? facts(t.item) : undefined, t => !!placeOf(t), frameOf)
  const mode = planMode(plan)
  const filling = (slot: TreasureSlot) => s.treasures.find(t => t.slot === slot.key && fillsSlot(t, level, [slot]))
  const emptySlots = s.slots.filter(x => !filling(x))
  const others = s.treasures.filter(t => !fillsSlot(t, level, s.slots))
  // A Slot column while the plan has slots (or a row fills another level's, to clear it).
  const slotColumn = s.slots.length > 0 || others.some(t => slotMismatch(t, level))
  const viewOnly = useViewOnly()
  const kindOf = (t: Treasure) => treasureShare(t, t.item ? facts(t.item) : undefined, level).item ? 'item' : 'money'
  const add = (patch: Partial<Treasure>) => owner ? createTreasure({ partId: owner.id, ...patch, ...(patch.slot ? { slotLevel: level } : {}) }) : Promise.resolve()

  const setMode = (m: TreasureMode) => void saveLevelPlan(level, { ...plan?.treasure, mode: m })
  const roll = async () => {
    const slotted = s.treasures.filter(t => t.slot?.startsWith('rc:'))
    if (slotted.length && !window.confirm('Roll this level\'s treasures again? The treasure in the old slots stays, outside the slots.')) return
    await saveLevelPlan(level, { mode: 'rc', rolled: rollRcLevel(level, partySize) })
    for (const t of slotted) await saveTreasure({ ...t, slot: undefined, slotLevel: undefined })
  }
  const suggest = async () => {
    for (const slot of emptySlots) {
      if (slot.kind === 'money') await add({ slot: slot.key, money: slotMoney(slot) })
      else {
        const item = randomItem(choices, slot.itemLevel!, slot.rarity)
        if (item) await add({ slot: slot.key, item })
      }
    }
  }


  return <>
      <div className="treasure-plan" style={plain ? undefined : { borderTop: '1px solid var(--sb-separator)' }}>
        <div className="sb-row" style={{ gap: 8, alignItems: 'center', ...small }}>
          {!plain && <b className="sb-label">Treasure</b>}
          <select className="ghost" value={mode} onChange={e => setMode(e.target.value as TreasureMode)} aria-label="Budget" title={`How level ${level}'s treasure is budgeted (shared by the Parts at that level)`}>
            {(Object.keys(MODE_LABELS) as TreasureMode[]).map(m => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
          </select>
          <span style={{ flex: 1, color: 'var(--muted)' }}>{modeNote(mode, partySize, s.slots.length)}{s.slots.length > 0 ? ` · ${s.slots.length - emptySlots.length} filled` : ''}</span>
          {mode === 'rc' && <button className="btn btn-sm" onClick={() => void roll()} title="Roll ten treasures on the RC's Treasure by Party Level table">{plan?.treasure?.rolled ? 'Roll again' : 'Roll'}</button>}
          {owner && emptySlots.length > 0 && <button className="btn btn-sm" onClick={() => void suggest()} title="Fill the empty slots: money as given, items at random from those of the slot's level">Suggest</button>}
        </div>
      </div>

      {s.slots.length > 0 && (
        <div className="treasure-slots" role="list" aria-label="Slots" style={{ borderTop: '1px solid var(--sb-separator)' }}>
          {s.slots.map(slot => {
            const t = filling(slot)
            return (
              <div key={slot.key} role="listitem" className="treasure-slot" data-slot={slot.key} style={{ borderBottom: '1px solid var(--sb-separator)' }}>
                <div className="sb-row" style={{ gap: 6, alignItems: 'center', ...small }}>
                  <b style={{ minWidth: 70 }}>{slot.label}</b>
                  <span style={{ flex: 1, color: 'var(--muted)' }}>
                    {slot.kind === 'item' ? `Magic item, level ${slot.itemLevel}${slot.rarity ? ` (${slot.rarity})` : ''}` : `${gp(slot.gp ?? 0)}${slot.text ? `: ${slot.text}` : ''}`}
                  </span>
                  {t
                    ? <button className="btn btn-sm" onClick={() => void saveTreasure({ ...t, slot: undefined, slotLevel: undefined })} title="Take this treasure out of the slot (it stays at this level)">Empty slot</button>
                    : !owner
                      ? <span style={{ color: 'var(--muted)' }} title={`No Part is entered at level ${level}: treasure placed at this level (in a place or event) fills it, by its row's slot picker`}>Empty</span>
                    : slot.kind === 'item'
                      ? <ItemSearch level={slot.itemLevel} onAdd={item => void add({ slot: slot.key, item })} placeholder="+ Pick an item…" style={{ width: 200 }} />
                      : <button className="btn btn-sm" onClick={() => void add({ slot: slot.key, money: slotMoney(slot) })}>+ Add</button>}
                </div>
                {t && <TreasureRow treasure={t} facts={t.item ? facts(t.item) : undefined} level={level} />}
              </div>
            )
          })}
        </div>
      )}

      <div className="treasure-others" style={{ borderTop: '1px solid var(--sb-separator)' }}>
        <div className="sb-row" style={{ justifyContent: 'space-between', gap: 6 }}>
          <b className="sb-label">{s.slots.length ? 'Other treasure' : 'Treasure'}</b>
          {owner && <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
            <ItemSearch level={level} onAdd={item => void add({ item })} style={{ flex: 1, maxWidth: 220 }} />
            <button className="btn btn-sm" onClick={() => void add({ money: { text: '', gp: 0 } })} title="Add coins, gems, or art objects">+ Currency</button>
          </span>}
        </div>
        {others.length > 0 && <TreasureHeader {...treasureColumns({ slots: slotColumn, viewOnly })} />}
        {others.map(t => <TreasureRow key={t.id} treasure={t} facts={t.item ? facts(t.item) : undefined} level={level} slots={slotColumn ? emptySlots.filter(x => x.kind === kindOf(t)) : undefined} />)}
        {others.length === 0 && <div style={{ ...small, color: 'var(--muted)', padding: '2px var(--space-2)' }}>{s.slots.length ? 'Treasure outside the slots shows here; it counts toward the bars too.' : 'No treasure at this level yet.'}</div>}
      </div>
  </>
}


/** A money slot's treasure: what was rolled, or (a DMG parcel) its value in coins, the first way each parcel is printed. */
const slotMoney = (slot: TreasureSlot) => ({ text: slot.text ?? gp(slot.gp ?? 0), gp: slot.gp ?? 0 })

function modeNote(mode: TreasureMode, partySize: number, slots: number): string {
  const pcs = `${partySize} ${partySize === 1 ? 'PC' : 'PCs'}`
  if (mode === 'dmg') return `${slots} parcels for ${pcs} (DMG p. 125-129${partySize === 5 ? '' : '; the lists are for five, p. 125 adjusts them'})`
  if (mode === 'rc') return `Ten rolled treasures for ${pcs} (RC p. 298-302${partySize === 5 ? '' : '; rolls are ±2 per PC off five'})`
  return 'No slots; the bars compare with the DMG budget'
}
