// The Rewards page: an overview of experience and treasure by level, like the Home board a view of records kept
// elsewhere. Levels are derived (@common/story-levels): the table has a row per level from the adventure's start to the
// highest level anything derives (from a lower one when a mark is below the start; `partOverview`): XP per PC earned and planned against what the next level takes
// (PHB p. 29), magic items and gold as found / placed / budget (the budget from the level's plan, `levels/<n>.json`, for
// the party size the adventure is designed for), and encounters done / planned; the Parts touching the level link to
// their storylines, where they are built. The selected level's pane only corrects outcomes: an encounter or quest
// done (offering its treasure, as ending a combat does), a treasure found.

import { useMemo, useState } from 'react'
import type { Encounter, Quest, Treasure } from '@common/types'
import { MODE_LABELS } from '@common/rules/treasure'
import { isSkillChallenge, QUEST_KIND_LABELS, questXp } from '@common/rules/rewards'
import { partOverview, type FoundPlacedBudget, type PartOverview } from '@common/rules/rewards-overview'
import { currentPart, partLabel, partTitle, type PartInfo } from '@common/story'
import { levelsText } from '../story/StoryPanes'
import { eventLabel, storyPart } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useFrames } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { missingName } from '../shared/missing'
import { useItemFacts } from '../treasure/item-refs'
import { gp, levelTreasure, planMode, useLiveRecord, useLiveTreasure, useParty, usePlaces } from '../treasure/treasure-data'
import { SectionHeader } from '../adventure/location-rows'
import { WarningIcon } from '../adventure/level-warnings'
import { useActivePcs } from '../adventure/location-places'
import { useEncounterXp } from './encounter-xp'
import '../creature/statblock.css'
import { askGrant, askGrantEncounter } from '../treasure/grant'
import { encounterName, useEncounterHolders } from '../adventure/encounter-name'

const COLUMNS = 'max-content minmax(120px, 1.4fr) minmax(100px, 1fr) max-content max-content max-content max-content'
const small = { fontSize: 'var(--font-size-xs)' }
const muted = { color: 'var(--muted)' }
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const pcs = (n: number) => `${n} ${n === 1 ? 'PC' : 'PCs'}`
/** DMG p. 126: "Don't give out more than about three to five potions over the course of a level." */
const POTION_GUIDE = 5

interface LevelSummary {
  level: number
  /** The Parts whose levels include it, in reading order. */
  parts: PartInfo[]
  overview: PartOverview
  encounters: Encounter[]
  quests: Quest[]
  treasures: Treasure[]
  potions: number
  /** What the budget is: "DMG parcels for 5 PCs". */
  budgetNote: string
}

export function RewardsView({ initialLevel }: { initialLevel?: number }) {
  const treasures = useAdventureStore(s => s.treasures)
  const encounters = useAdventureStore(s => s.encounters)
  const quests = useAdventureStore(s => s.quests)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const activePcs = useParty()
  const today = useActivePcs().length
  const frames = useFrames()
  const { story, partySize } = frames
  const facts = useItemFacts()
  const encounterXp = useEncounterXp()
  const setView = useUiStore(s => s.setView)
  const { placeOf, frameOf: treasureFrameOf } = usePlaces()
  const now = storyPart(story, events, links)
  const levelPlans = useAdventureStore(s => s.levelPlans)
  const [selected, setSelected] = useState<number | undefined>(() => initialLevel ?? now?.level ?? currentPart(story, activePcs.level)?.level)

  const summaries = useMemo(() => Array.from({ length: story.levels.maxLevel - story.levels.minLevel + 1 }, (_, i) => story.levels.minLevel + i).map((level): LevelSummary => {
    const plan = levelPlans.find(p => p.level === level)
    const t = levelTreasure(level, plan, treasures, partySize, x => x.item ? facts(x.item) : undefined, x => !!placeOf(x), treasureFrameOf)
    const fights = encounters.filter(e => frames.encounterFrame(e) === level)
    const own = quests.filter(q => frames.questFrame(q) === level).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const mode = planMode(plan)
    return {
      level, parts: story.parts.filter(p => p.minLevel <= level && level <= p.maxLevel), encounters: fights, quests: own, treasures: t.treasures, potions: t.tally.potions,
      overview: partOverview({ level, partySize, encounters: fights.map(e => ({ done: e.done, xp: encounterXp[e.id] })), quests: own, tally: t.tally, budget: t.budget }),
      budgetNote: `${mode === 'free' ? 'Free: the DMG parcels\' numbers' : MODE_LABELS[mode]} for ${pcs(partySize)}, the party size the adventure is designed for`,
    }
  }), [treasures, encounters, quests, encounterXp, partySize, story, frames, facts, placeOf, treasureFrameOf, levelPlans])
  const current = summaries.find(s => s.level === selected) ?? summaries[0]
  const openPart = (info: PartInfo) => setView({ type: 'story', partId: info.part.id })

  return (
    <div className="compendium-split rewards-page">
      <div className="stat-block-4e compendium-list rewards-overview" style={{ flex: '3 1 560px' }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <span className="sb-name" style={{ flex: 1 }}>Rewards</span>
          <span className="rewards-size" style={{ ...small, fontWeight: 'normal', whiteSpace: 'nowrap' }}
            title={`XP per PC and the treasure budgets are for the ${pcs(partySize)} the adventure is designed for (set on the Story page); ${today} active today`}>
            For {pcs(partySize)}
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <div className="sb-columns" style={{ gridTemplateColumns: COLUMNS, columnGap: 'var(--space-4)' }}>
            <span>Level</span><span>Parts</span>
            <span title="XP per PC: earned (done) solid, planned light, against what the next level takes (PHB p. 29)">XP per PC</span>
            <span title="Found / placed / budget">Magic items</span>
            <span title="Found / placed / budget">Gold</span>
            <span title="Done / planned">Encounters</span>
            <span />
          </div>
          <div className="striped-rows" role="list">
            {summaries.map(s => {
              const on = s === current
              const { level } = s
              const o = s.overview
              return (
                <div key={level} role="listitem" tabIndex={0} className="sb-list-row rewards-level-row" data-level={level} data-id={s.parts[0]?.part.id} aria-selected={on}
                  onClick={() => setSelected(level)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(level) } }}
                  style={{ gridTemplateColumns: COLUMNS, columnGap: 'var(--space-4)', alignItems: 'center', cursor: 'pointer', padding: '3px var(--space-2)', background: on ? 'var(--active)' : undefined }}>
                  <span className="rewards-cell-level" title={`Level ${level}`}>{level}</span>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.parts.length ? s.parts.map((p, i) => <span key={p.part.id}>{i > 0 && ', '}<a href="#" className="rewards-part-link" title={`Open ${partLabel(p)} on the Story page (${levelsText(p.minLevel, p.maxLevel)})`}
                      onClick={e => { e.preventDefault(); e.stopPropagation(); openPart(p) }}>{partTitle(p)}</a></span>)
                      : <span style={muted} title="No Part reaches this level">–</span>}
                  </span>
                  <XpBar xp={o.xp} level={level} />
                  <Counts className="rewards-cell-items" counts={o.items} level={level} budgetNote={s.budgetNote}
                    unit={n => n === 1 ? 'magic item' : 'magic items'} />
                  <Counts className="rewards-cell-gold" counts={o.gp} level={level} budgetNote={s.budgetNote} gp
                    note={s.potions > POTION_GUIDE ? <WarningIcon icon="triangle-exclamation-point" text={`${s.potions} potions at level ${level}: the DMG suggests about three to five a level (p. 126)`} /> : undefined} />
                  <span className="rewards-cell-encounters" title={`${o.encounters.done} of the ${o.encounters.planned} ${o.encounters.planned === 1 ? 'encounter' : 'encounters'} planned at level ${level} done`}>
                    {o.encounters.done} / {o.encounters.planned}
                  </span>
                  <span style={{ display: 'inline-flex', color: 'var(--accent)' }}>
                    {now && s.parts.some(p => p.part.id === now.part.id) && now.level === level && <span className="rewards-now" title={`Where the story is: its next event is in ${partLabel(now)}`}><Icon name="map-pin" label="Where the story is" /></span>}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="compendium-preview" style={{ flex: '2 1 340px' }}>
        {current && <LevelPane key={current.level} summary={current} encounterXp={encounterXp} partySize={partySize} onOpen={p => openPart(p)}
          prev={summaries[summaries.indexOf(current) - 1]?.level} next={summaries[summaries.indexOf(current) + 1]?.level} onSelect={setSelected} />}
      </div>
    </div>
  )
}

/** XP per PC as a bar toward the next level: earned solid, planned light. */
function XpBar({ xp, level }: { xp: PartOverview['xp']; level: number }) {
  if (xp.need == null) return <span style={muted} title="Level 30 is the last">–</span>
  const pct = (n: number) => `${Math.min(100, (n / xp.need!) * 100)}%`
  return (
    <span className="rewards-xp" data-earned={xp.earned} data-planned={xp.planned} data-need={xp.need}
      title={`Earned ${num(xp.earned)}, planned ${num(xp.planned)} of ${num(xp.need)} XP per PC (level ${level} to ${level + 1}, PHB p. 29)`}
      style={{ display: 'block', position: 'relative', height: 10, minWidth: 90, background: 'var(--sb-row-alt)', border: '1px solid var(--sb-separator)' }}>
      <i style={{ position: 'absolute', inset: '0 auto 0 0', width: pct(xp.planned), background: 'color-mix(in srgb, var(--accent) 35%, transparent)' }} />
      <i style={{ position: 'absolute', inset: '0 auto 0 0', width: pct(xp.earned), background: 'var(--accent)' }} />
    </span>
  )
}

/** "40 / 340 / 720 gp", its tooltip saying what each number is. */
function Counts({ counts: c, level, budgetNote, gp: isGp, unit, note, className }: {
  counts: FoundPlacedBudget; level: number; budgetNote: string; gp?: boolean; unit?: (n: number) => string; note?: React.ReactNode; className: string
}) {
  const n = (v: number) => isGp ? gp(v) : `${num(v)} ${unit!(v)}`
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}
      title={`${n(c.found)} found by the party, ${isGp ? gp(c.placed) : num(c.placed)} placed in the plan, ${isGp ? gp(c.budget) : num(c.budget)} budgeted for level ${level} (${budgetNote})`}>
      {num(c.found)} / {num(c.placed)} / {num(c.budget)}{isGp ? ' gp' : ''}{note}
    </span>
  )
}

/** The selected level: what happened (done, found), corrected here; built in its Part on the Story page. */
function LevelPane({ summary: s, encounterXp, partySize, onOpen, prev, next, onSelect }: {
  summary: LevelSummary
  encounterXp: Record<string, number>
  partySize: number
  onOpen: (p: PartInfo) => void
  prev?: number
  next?: number
  onSelect: (level: number) => void
}) {
  const level = s.level
  const first = s.parts[0]
  return (
    <div className="rewards-level" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <div className="stat-block-4e" style={{ flexShrink: 0 }}>
        <div className="sb-header" style={{ alignItems: 'center', gap: 6 }}>
          <span className="sb-name">Level {level}</span>
          <span className="sb-header-actions">
            <button className="sb-icon-btn" onClick={() => prev != null && onSelect(prev)} disabled={prev == null} aria-label="Previous level" title="Previous level"><Icon name="chevron-left" /></button>
            <button className="sb-icon-btn" onClick={() => next != null && onSelect(next)} disabled={next == null} aria-label="Next level" title="Next level"><Icon name="chevron-right" /></button>
          </span>
          {first && <a href="#" className="rewards-open-part" style={{ marginLeft: 'auto', ...small, fontWeight: 'normal', color: 'inherit' }}
            title={`Build ${partTitle(first)} on the Story page: its events, encounters, quests and treasure plan`}
            onClick={e => { e.preventDefault(); onOpen(first) }}>Open {partLabel(first)}</a>}
        </div>
      </div>

      <div className="stat-block-4e level-encounters" style={{ flexShrink: 0 }}>
        <SectionHeader title="Encounters" />
        <div className="striped-rows" role="list">
          {s.encounters.map(e => <EncounterRow key={e.id} encounter={e} xp={encounterXp[e.id]} partySize={partySize} />)}
        </div>
        {s.encounters.length === 0 && <None />}
      </div>

      <div className="stat-block-4e level-quests" style={{ flexShrink: 0 }}>
        <SectionHeader title="Quests" />
        <div className="striped-rows" role="list">
          {s.quests.map(q => <QuestRow key={q.id} quest={q} level={level} partySize={partySize} />)}
        </div>
        {s.quests.length === 0 && <None />}
      </div>

      <div className="stat-block-4e level-treasure" style={{ flexShrink: 0 }}>
        <SectionHeader title="Treasure" />
        <div className="striped-rows" role="list">
          {[...s.treasures].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map(t => <TreasureLine key={t.id} treasure={t} />)}
        </div>
        {s.treasures.length === 0 && <None />}
      </div>
    </div>
  )
}

const None = () => <div className="sb-row" style={{ ...small, ...muted }}>None</div>
const rowStyle = { display: 'flex', alignItems: 'center', gap: 'var(--space-2)', padding: '2px var(--space-2)', ...small }
const fill = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }

/** An encounter: done (marking it offers its place's or event's treasure, as ending its combat does), and where it is. */
function EncounterRow({ encounter: e, xp, partySize }: { encounter: Encounter; xp: number | undefined; partySize: number }) {
  const setView = useUiStore(s => s.setView)
  const locations = useAdventureStore(s => s.locations)
  const events = useAdventureStore(s => s.events)
  const holders = useEncounterHolders()
  const event = e.eventId ? events.find(x => x.id === e.eventId) : undefined
  const place = event ? undefined : locations.find(l => l.id === e.locationId)
  const name = encounterName(e, holders) || 'Untitled'
  return (
    <div role="listitem" className="sb-list-row level-encounter-row" data-id={e.id} style={rowStyle}>
      <input type="checkbox" checked={!!e.done} aria-label="Done" title="The party has overcome this encounter (set when its combat ends)" style={{ margin: 0 }}
        onChange={async ev => {
          const done = ev.target.checked
          // Marking it done offers its treasure (Cancel leaves it as it was).
          if (done && await askGrantEncounter(e, `Grant treasure: ${name}`) === 'cancel') return
          void window.api.entity.save('encounter', { ...e, done: done || undefined, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>)
        }} />
      <span style={fill}>{name}{isSkillChallenge(e) ? ' (skill challenge)' : ''}</span>
      {xp != null && <span style={{ ...muted, whiteSpace: 'nowrap' }} title={`${num(xp)} XP for the party, ${num(xp / partySize)} each for ${pcs(partySize)}`}>{num(xp / partySize)} XP each</span>}
      {event && <a href="#" className="level-encounter-event" title={`Its event: ${eventLabel(event)} (open it on the Story page)`}
        onClick={ev => { ev.preventDefault(); setView({ type: 'story', eventId: event.id }) }}>{eventLabel(event)}</a>}
      {place && <a href="#" className="level-encounter-place" title={`Its place: ${place.name} (open its page)`}
        onClick={ev => { ev.preventDefault(); setView({ type: 'location', locationId: place.id }) }}>{place.name}</a>}
      {!event && !place && <span style={muted} title="In neither an event nor a place">–</span>}
    </div>
  )
}

/** A quest: done (offering its reward). */
function QuestRow({ quest, level, partySize }: { quest: Quest; level: number; partySize: number }) {
  const [q, update] = useLiveRecord(quest, 'quest')
  return (
    <div role="listitem" className="sb-list-row level-quest-row" data-id={q.id} style={rowStyle}>
      <input type="checkbox" checked={!!q.done} aria-label="Done" title="The party has completed this quest (offers its reward treasure)" style={{ margin: 0 }}
        onChange={async e => {
          const done = e.target.checked
          if (done && await askGrant({ questId: q.id }, `Grant the reward: ${q.name || 'the quest'}`) === 'cancel') return
          update({ done: done || undefined })
        }} />
      <span style={fill}>{q.name || 'Unnamed quest'}</span>
      <span style={{ ...muted, whiteSpace: 'nowrap' }}>{QUEST_KIND_LABELS[q.kind]} · {num(questXp(q.kind, level, partySize) / partySize)} XP each</span>
    </div>
  )
}

/** A treasure: found, what it is, its value and where. */
function TreasureLine({ treasure }: { treasure: Treasure }) {
  const [t, update] = useLiveTreasure(treasure)
  const facts = useItemFacts()
  const { placeOf } = usePlaces()
  const item = t.item ? facts(t.item) : undefined
  const place = placeOf(t)
  const what = t.money ? (t.money.text || 'Monetary treasure') : item === undefined ? 'Loading…' : item === null ? missingName('item', t.item ?? {}) : item.name
  const value = t.money ? gp(t.money.gp) : item ? `L${item.level}${item.consumable && item.priceGp != null ? ` · ${gp(item.priceGp)}` : ''}` : ''
  return (
    <div role="listitem" className="sb-list-row level-treasure-row" data-id={t.id} style={rowStyle}>
      <input type="checkbox" checked={!!t.found} aria-label="Found" title="The party has found this" style={{ margin: 0 }}
        onChange={e => update({ found: e.target.checked || undefined })} />
      <span style={{ ...fill, fontWeight: 600 }}>{what}</span>
      <span style={{ ...muted, whiteSpace: 'nowrap' }}>{value}</span>
      <span style={{ ...muted, whiteSpace: 'nowrap', maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis' }}
        title={place ? `${place.kind === 'quest' ? 'The reward of' : 'In'} ${place.name || 'an unnamed ' + place.kind}` : 'Not placed yet'}>
        {place ? place.kind === 'quest' ? `Reward: ${place.name}` : place.name : 'Not placed'}
      </span>
    </div>
  )
}
