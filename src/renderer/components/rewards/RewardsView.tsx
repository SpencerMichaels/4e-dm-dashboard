// The Rewards page: experience and treasure by Part (one level each, @common/story). Like the Home board it shows
// records kept elsewhere in one place: encounters (in a place, at its Part's level; in none, at their own Part's), quests
// and treasure (placed in a location or a quest, or in neither with a Part of its own), against each Part's budget: the
// XP the next level takes (PHB p. 29) and the treasure mode the DM picks for the Part: DMG parcels (slots derived from
// the level and the adventure's party size), RC rolls (rolled treasures as slots), or free (no slots; the bars use the
// DMG's numbers as a guide). Suggest fills the empty slots: money as rolled or printed, items at random from those of
// the slot's level. "+ Part" adds the next level's Part (the Story page, later, does the rest).

import { useMemo, useState } from 'react'
import type { Encounter, Part, Treasure, TreasureMode, TreasureSlot } from '@common/types'
import { MODE_LABELS, rollRcLevel, treasureShare, type ItemFacts, type TreasureTally } from '@common/rules/treasure'
import { isSkillChallenge, questXp, xpToNextLevel } from '@common/rules/rewards'
import { currentPart, partLabel, partOwnName, partTitle, type PartInfo } from '@common/story'
import { eventLabel } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useAdventureActions } from '../../hooks/use-adventure'
import { useFrames } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { ItemSearch, randomItem, useItemChoices, useItemFacts } from '../treasure/item-refs'
import { TreasureRow } from '../treasure/TreasureRow'
import { createTreasure, gp, levelTreasure, planMode, savePart, saveTreasure, useParty, usePlaces } from '../treasure/treasure-data'
import { RewardsMeter } from './RewardsMeter'
import { useEncounterXp } from './encounter-xp'
import { QuestSection } from './Quests'
import '../creature/statblock.css'
import { askGrantEncounter } from '../treasure/grant'
import { encounterName, holdersNow, useEncounterHolders } from '../adventure/encounter-name'

const LIST_COLUMNS = 'max-content 1fr 1fr 1fr max-content'
const small = { fontSize: 'var(--font-size-xs)' }

/** "Level 4 · The Old Chapel"; a Part with no name of its own shows its number ("Level 4 · Part 2"). */
export const partRowLabel = (p: PartInfo) => `Level ${p.level} · ${partOwnName(p.part) ?? partLabel(p)}`

interface LevelSummary {
  level: number
  info: PartInfo
  encounters: Encounter[]
  /** XP per PC from the Part's encounters and quests (each divided among the adventure's party size), and the part already earned (done). */
  xpPerPc: number
  earnedPerPc: number
  slots: TreasureSlot[]
  budget: { items: number; gp: number }
  tally: TreasureTally
  treasures: Treasure[]
}

export function RewardsView({ initialLevel }: { initialLevel?: number }) {
  const treasures = useAdventureStore(s => s.treasures)
  const encounters = useAdventureStore(s => s.encounters)
  const quests = useAdventureStore(s => s.quests)
  const party = useParty()
  const frames = useFrames()
  const { story, partySize } = frames
  const facts = useItemFacts()
  const encounterXp = useEncounterXp()
  const { placeOf, frameOf: treasureFrameOf } = usePlaces()
  const [selected, setSelected] = useState<string | undefined>(() => (initialLevel != null ? story.atLevel(initialLevel) : undefined)?.part.id ?? currentPart(story, party.level)?.part.id)

  const summaries = useMemo(() => {
    const perPc = (e: Encounter) => (encounterXp[e.id] ?? 0) / partySize
    const questPerPc = (kind: Parameters<typeof questXp>[0], level: number) => questXp(kind, level, partySize) / partySize
    return story.parts.map((info): LevelSummary => {
      const l = info.level
      const { treasures: here, slots, budget, tally } = levelTreasure(l, info.part, treasures, partySize, t => t.item ? facts(t.item) : undefined, t => !!placeOf(t), treasureFrameOf)
      const fights = encounters.filter(e => frames.encounterPart(e)?.part.id === info.part.id)
      const own = quests.filter(q => q.partId === info.part.id)
      return {
        level: l, info, treasures: here, encounters: fights,
        xpPerPc: fights.reduce((sum, e) => sum + perPc(e), 0) + own.reduce((sum, q) => sum + questPerPc(q.kind, l), 0),
        earnedPerPc: fights.filter(e => e.done).reduce((sum, e) => sum + perPc(e), 0) + own.filter(q => q.done).reduce((sum, q) => sum + questPerPc(q.kind, l), 0),
        slots, budget, tally,
      }
    })
  }, [treasures, encounters, quests, encounterXp, partySize, story, frames, facts, placeOf, treasureFrameOf])
  const current = summaries.find(s => s.info.part.id === selected) ?? summaries[0]
  const noPart = encounters.filter(e => !frames.encounterPart(e))
  const addPart = async () => {
    const part = await window.api.story.addPart('end') as unknown as Part
    setSelected(part.id)
  }

  return (
    <div className="stat-block-4e compendium-split rewards-page">
      <div className="compendium-list" style={{ flex: '0 0 auto', minWidth: 380 }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <span className="sb-name" style={{ flex: 1 }}>Rewards</span>
          {/* The adventure's first level and the party size it's designed for, each changed by double click. */}
          <span className="rewards-design" style={{ fontSize: 'var(--font-size-xs)', fontWeight: 'normal', display: 'inline-flex', gap: 4, whiteSpace: 'nowrap' }}>
            From level <InPlaceText className="rewards-start-level" value={String(story.startLevel)} label="First level"
              title="The first Part's level; every Part moves with it (double click to change)"
              onCommit={t => { const n = Math.round(Number(t)); if (n >= 1 && n + story.parts.length - 1 <= 30) void window.api.adventure.update({ startLevel: n }) }} />
            · For <InPlaceText className="rewards-party-size" value={String(partySize)} label="Party size"
              title="The party size the adventure is designed for: budgets and difficulty use it (double click to change)"
              onCommit={t => { const n = Math.round(Number(t)); if (n >= 1 && n <= 12) void window.api.adventure.update({ partySize: n }) }} /> {partySize === 1 ? 'PC' : 'PCs'}
          </span>
        </div>
        <div className="sb-subheader" style={{ flexShrink: 0, minHeight: 18 }} aria-hidden />
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <div className="sb-columns" style={{ gridTemplateColumns: LIST_COLUMNS }}>
            <span>Part</span><span title="XP per PC from the Part's encounters and quests, of what the next level takes">XP per PC</span><span>Magic items</span><span>Currency</span><span>Treasure</span>
          </div>
          <div className="striped-rows" role="list">
            {summaries.map(s => {
              const items = s.tally.items.found + s.tally.items.placed + s.tally.items.planned
              const money = s.tally.gp.found + s.tally.gp.placed + s.tally.gp.planned
              const need = xpToNextLevel(s.level)
              const on = s === current
              return (
                <div key={s.info.part.id} role="listitem" className="sb-list-row rewards-level-row" aria-selected={on} onClick={() => setSelected(s.info.part.id)}
                  title={partTitle(s.info)}
                  style={{ gridTemplateColumns: LIST_COLUMNS, cursor: 'pointer', padding: '3px var(--space-2)', background: on ? 'var(--active)' : undefined, fontWeight: on ? 600 : undefined }}>
                  <span>{partRowLabel(s.info)}{s.level === party.level ? ' (party)' : ''}</span>
                  <span>{Math.round(s.xpPerPc).toLocaleString('en-US')}{need != null ? ` / ${need.toLocaleString('en-US')}` : ''}</span>
                  <span>{items} / {s.budget.items}</span>
                  <span>{gp(money)} / {gp(s.budget.gp)}</span>
                  <span style={{ color: 'var(--muted)' }}>{MODE_LABELS[planMode(s.info.part)]}</span>
                </div>
              )
            })}
          </div>
          {story.nextLevel <= 30 && (
            <div style={{ padding: 'var(--space-2)' }}>
              <button className="btn btn-sm rewards-add-part" onClick={() => void addPart()} title={`A new Part at level ${story.nextLevel}, after the last`}>+ Part</button>
            </div>
          )}
        </div>
        <div style={{ color: 'var(--muted)', padding: 'var(--space-2)', flexShrink: 0, fontSize: 'var(--font-size-xs)' }}>
          {encounters.length} {encounters.length === 1 ? 'encounter' : 'encounters'}; {treasures.length} {treasures.length === 1 ? 'treasure' : 'treasures'}, {treasures.filter(t => t.found).length} found
          {noPart.length > 0 && <span className="rewards-no-part" title={noPart.map(e => encounterName(e, holdersNow()) || 'Untitled').join('\n')}>; {noPart.length} {noPart.length === 1 ? 'encounter' : 'encounters'} in no Part</span>}
        </div>
      </div>

      <div className="compendium-preview">
        {current && <LevelPane key={current.info.part.id} summary={current} encounterXp={encounterXp} partySize={partySize} isPartyLevel={current.level === party.level} facts={facts}
          prev={summaries[summaries.indexOf(current) - 1]?.info.part.id} next={summaries[summaries.indexOf(current) + 1]?.info.part.id} onSelect={setSelected} />}
      </div>
    </div>
  )
}

function LevelPane({ summary: s, encounterXp, partySize, isPartyLevel, facts, prev, next, onSelect }: {
  summary: LevelSummary
  encounterXp: Record<string, number>
  partySize: number
  isPartyLevel: boolean
  facts: (item: Treasure['item']) => ItemFacts | null | undefined
  prev?: string
  next?: string
  onSelect: (partId: string) => void
}) {
  const choices = useItemChoices()
  const part = s.info.part
  const mode = planMode(part)
  const slotKeys = new Set(s.slots.map(x => x.key))
  const filling = (slot: TreasureSlot) => s.treasures.find(t => t.slot === slot.key)
  const emptySlots = s.slots.filter(x => !filling(x))
  const others = s.treasures.filter(t => !t.slot || !slotKeys.has(t.slot))
  const kindOf = (t: Treasure) => treasureShare(t, t.item ? facts(t.item) : undefined, s.level).item ? 'item' : 'money'
  const need = xpToNextLevel(s.level)
  const add = (patch: Partial<Treasure>) => createTreasure({ partId: part.id, ...patch })

  const setMode = (m: TreasureMode) => void savePart({ ...part, treasure: { ...part.treasure, mode: m } })
  const roll = async () => {
    const slotted = s.treasures.filter(t => t.slot?.startsWith('rc:'))
    if (slotted.length && !window.confirm('Roll this level\'s treasures again? The treasure in the old slots stays, outside the slots.')) return
    await savePart({ ...part, treasure: { mode: 'rc', rolled: rollRcLevel(s.level, partySize) } })
    for (const t of slotted) await saveTreasure({ ...t, slot: undefined })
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

  return (
    <div className="stat-block-4e rewards-level">
      <div className="sb-header" style={{ alignItems: 'center' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
          <span className="sb-name">Level {s.level}</span>
          <span className="sb-header-actions">
            <button className="sb-icon-btn" onClick={() => prev && onSelect(prev)} disabled={!prev} aria-label="Previous Part" title="Previous Part"><Icon name="chevron-left" /></button>
            <button className="sb-icon-btn" onClick={() => next && onSelect(next)} disabled={!next} aria-label="Next Part" title="Next Part"><Icon name="chevron-right" /></button>
          </span>
        </span>
        <span className="rewards-part-name" style={{ fontSize: 'var(--font-size-xs)', fontWeight: 'normal' }}>
          {partTitle(s.info)}{isPartyLevel ? ' · the party\'s level' : ''}
        </span>
      </div>
      <div className="sb-subheader" style={{ gap: 8, alignItems: 'center' }}>
        <span>For {partySize} {partySize === 1 ? 'PC' : 'PCs'}{need != null ? `; the next level takes ${need.toLocaleString('en-US')} XP per PC (PHB p. 29)` : ''}</span>
      </div>

      <RewardsMeter xp={need != null ? { perPc: s.xpPerPc, earnedPerPc: s.earnedPerPc, need } : undefined} tally={s.tally} budget={s.budget} budgetLabel={mode === 'free' ? 'DMG budget' : 'budget'} />

      <LevelEncounters partId={part.id} level={s.level} encounters={s.encounters} encounterXp={encounterXp} partySize={partySize} />

      <QuestSection partId={part.id} level={s.level} />

      <div className="treasure-plan" style={{ borderTop: '1px solid var(--sb-separator)' }}>
        <div className="sb-row" style={{ gap: 8, alignItems: 'center', ...small }}>
          <b className="sb-label">Treasure</b>
          <select className="ghost" value={mode} onChange={e => setMode(e.target.value as TreasureMode)} aria-label="Budget" title="How this Part's treasure is budgeted">
            {(Object.keys(MODE_LABELS) as TreasureMode[]).map(m => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
          </select>
          <span style={{ flex: 1, color: 'var(--muted)' }}>{modeNote(mode, partySize, s.slots.length)}</span>
          {mode === 'rc' && <button className="btn btn-sm" onClick={() => void roll()} title="Roll ten treasures on the RC's Treasure by Party Level table">{part.treasure?.rolled ? 'Roll again' : 'Roll'}</button>}
          {emptySlots.length > 0 && <button className="btn btn-sm" onClick={() => void suggest()} title="Fill the empty slots: money as given, items at random from those of the slot's level">Suggest</button>}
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
                    ? <button className="btn btn-sm" onClick={() => void saveTreasure({ ...t, slot: undefined })} title="Take this treasure out of the slot (it stays at this level)">Empty slot</button>
                    : slot.kind === 'item'
                      ? <ItemSearch level={slot.itemLevel} onAdd={item => void add({ slot: slot.key, item })} placeholder="+ Pick an item…" style={{ width: 200 }} />
                      : <button className="btn btn-sm" onClick={() => void add({ slot: slot.key, money: slotMoney(slot) })}>+ Add</button>}
                </div>
                {t && <TreasureRow treasure={t} facts={t.item ? facts(t.item) : undefined} />}
              </div>
            )
          })}
        </div>
      )}

      <div className="treasure-others" style={{ borderTop: '1px solid var(--sb-separator)' }}>
        <div className="sb-row" style={{ justifyContent: 'space-between', gap: 6 }}>
          <b className="sb-label">{s.slots.length ? 'Other treasure' : 'Treasure'}</b>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
            <ItemSearch level={s.level} onAdd={item => void add({ item })} style={{ flex: 1, maxWidth: 220 }} />
            <button className="btn btn-sm" onClick={() => void add({ money: { text: '', gp: 0 } })} title="Add coins, gems, or art objects">+ Currency</button>
          </span>
        </div>
        {others.map(t => <TreasureRow key={t.id} treasure={t} facts={t.item ? facts(t.item) : undefined} slots={emptySlots.filter(x => x.kind === kindOf(t))} />)}
        {others.length === 0 && <div style={{ ...small, color: 'var(--muted)', padding: '2px var(--space-2)' }}>{s.slots.length ? 'Treasure outside the slots shows here; it counts toward the bars too.' : 'No treasure at this level yet.'}</div>}
      </div>
    </div>
  )
}

/**
 * The Part's encounters (its events', its places', or in none with it as their Part): each opens its editor; an event's
 * names its event, a link to it on the Story page.
 */
function LevelEncounters({ partId, level, encounters, encounterXp, partySize }: { partId: string; level: number; encounters: Encounter[]; encounterXp: Record<string, number>; partySize: number }) {
  const setView = useUiStore(s => s.setView)
  const locations = useAdventureStore(s => s.locations)
  const events = useAdventureStore(s => s.events)
  const holders = useEncounterHolders()
  const { createEncounter } = useAdventureActions()
  const add = async () => { const e = await createEncounter('New Encounter', partId); setView({ type: 'encounter', encounterId: e.id }) }
  return (
    <div className="level-encounters" style={{ borderTop: '1px solid var(--sb-separator)' }}>
      <div className="sb-row" style={{ justifyContent: 'space-between', gap: 6 }}>
        <b className="sb-label">Encounters</b>
        <button className="btn btn-sm" onClick={() => void add()} title={`A new encounter planned for level ${level}`}>+ New encounter</button>
      </div>
      <div className="striped-rows" role="list">
        {encounters.map(e => {
          const xp = encounterXp[e.id]
          const event = e.eventId ? events.find(x => x.id === e.eventId) : undefined
          const location = event ? undefined : locations.find(l => l.id === e.locationId)
          return (
            <div key={e.id} role="listitem" className="sb-list-row sb-row-link level-encounter-row" style={{ height: 22, display: 'flex', alignItems: 'center' }}>
              <input type="checkbox" checked={!!e.done} aria-label="Done" title="The party has overcome this encounter (set when its combat ends)" style={{ margin: '0 0 0 var(--space-2)' }}
                onChange={async ev => {
                  const done = ev.target.checked
                  // Marking it done offers its treasure (Cancel leaves it as it was).
                  if (done && await askGrantEncounter(e, `Grant treasure: ${encounterName(e, holders) || 'the encounter'}`) === 'cancel') return
                  void window.api.entity.save('encounter', { ...e, done: done || undefined, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>)
                }} />
              <button className="sb-row-button" onClick={() => setView({ type: 'encounter', encounterId: e.id })}
                style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{encounterName(e, holders) || 'Untitled'}{isSkillChallenge(e) ? ' (skill challenge)' : ''}</span>
                {location && <span style={{ color: 'var(--muted)' }}>{location.name}</span>}
                <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{xp != null ? `${xp.toLocaleString('en-US')} XP (${Math.round(xp / partySize).toLocaleString('en-US')} each for ${partySize} ${partySize === 1 ? 'PC' : 'PCs'})` : ''}</span>
              </button>
              {event && <button className="sb-icon-btn level-encounter-event" onClick={() => setView({ type: 'story', eventId: event.id })}
                aria-label={`Open the event ${event.name || 'Unnamed event'}`} title={`Its event: ${eventLabel(event)} (open it)`}
                style={{ marginRight: 'var(--space-2)' }}><Icon name="zap" /></button>}
            </div>
          )
        })}
      </div>
      {encounters.length === 0 && <div style={{ ...small, color: 'var(--muted)', padding: '2px var(--space-2)' }}>No encounters in this Part.</div>}
    </div>
  )
}

/** A money slot's treasure: what was rolled, or (a DMG parcel) its value in coins, the first way each parcel is printed. */
const slotMoney = (slot: TreasureSlot) => ({ text: slot.text ?? gp(slot.gp ?? 0), gp: slot.gp ?? 0 })

function modeNote(mode: TreasureMode, partySize: number, slots: number): string {
  const pcs = `${partySize} ${partySize === 1 ? 'PC' : 'PCs'}`
  if (mode === 'dmg') return `${slots} parcels for ${pcs} (DMG p. 125-129${partySize === 5 ? '' : '; the lists are for five, p. 125 adjusts them'})`
  if (mode === 'rc') return `Ten rolled treasures for ${pcs} (RC p. 298-302${partySize === 5 ? '' : '; rolls are ±2 per PC off five'})`
  return 'No slots; the bars compare with the DMG budget'
}
