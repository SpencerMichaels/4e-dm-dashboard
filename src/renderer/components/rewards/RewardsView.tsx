// The Rewards page: an overview of experience and treasure by level, like Play a view of records kept
// elsewhere. Levels are derived (@common/story-levels), so the table has a row per level from the lowest to the highest
// anything derives, its content bucketed by derived level (`rewardsByLevel`): the Parts touching it (links to their
// storylines, where they are built), XP per PC earned and planned (every encounter at that level, an event's, a
// place's or one in neither, and every quest) against what the next level takes (PHB p. 29), magic items and gold as
// found / placed / budget (the budget from the level's plan, `levels/<n>.json`, for the party size the adventure is
// designed for), and encounters done / planned. Treasure filling a slot of another level's plan gets the warning icon;
// what follows the party (a When event's) is counted at its derived level and says so. The selected level's pane only
// corrects outcomes: an encounter or quest done (offering its treasure, as ending a combat does), a treasure found.

import { useMemo, useState } from 'react'
import type { Encounter, Quest, Treasure } from '@common/types'
import { MODE_LABELS } from '@common/rules/treasure'
import { isSkillChallenge, QUEST_KIND_LABELS, questXp } from '@common/rules/rewards'
import { rewardsByLevel, slotMismatch, type FoundPlacedBudget, type LevelOverview, type LevelRewards } from '@common/rules/rewards-overview'
import { currentPart, partLabel, partTitle, type PartInfo } from '@common/story'
import type { DerivedLevel } from '@common/story-levels'
import { levelsText } from '../story/StoryPanes'
import { eventLabel, frontier, storyOrder } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { openPlace } from '../adventure/open-place'
import { useFrames } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { missingName } from '../shared/missing'
import { useItemFacts } from '../treasure/item-refs'
import { gp, slotMismatchText, useLiveRecord, useLiveTreasure, useParty, usePlaces } from '../treasure/treasure-data'
import { SectionHeader } from '../adventure/location-rows'
import { WarningIcon } from '../adventure/level-warnings'
import { useActivePcs } from '../adventure/location-places'
import { companionsOf } from '@common/npcs'
import { isActivePc } from '@common/rules/party'
import { xpShares } from '@common/rules/companions'
import { useEncounterXp } from './encounter-xp'
import { QuestEvent } from './Quests'
import '../creature/statblock.css'
import { askGrant, askGrantEncounter } from '../treasure/grant'
import { CarriedBy } from '../treasure/carried-by'
import { plannedByTarget, targetText } from '@common/rules/encounter-target'
import { encounterName, useEncounterHolders } from '../adventure/encounter-name'
import { placeLabel } from '@common/location-map'
import { PlaceName } from '../entities/place-ref'

const COLUMNS = 'max-content minmax(120px, 1.4fr) minmax(100px, 1fr) max-content max-content max-content max-content'
const SUBGRID = { gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'subgrid', columnGap: 'var(--space-4)' } as const
const small = { fontSize: 'var(--font-size-xs)' }
const muted = { color: 'var(--muted)' }
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const pcs = (n: number) => `${n} ${n === 1 ? 'PC' : 'PCs'}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** DMG p. 126: "Don't give out more than about three to five potions over the course of a level." */
const POTION_GUIDE = 5

interface LevelSummary extends LevelRewards {
  /** The Parts whose levels include it, in reading order. */
  parts: PartInfo[]
  /** What the budget is: "DMG parcels for 5 PCs". */
  budgetNote: string
}

/** "Follows the party: fought at the party's level (3 today), counted here at level 2". */
const followsText = (level: number, today: number | undefined) =>
  `Follows the party (a When event's, with no level mark): fought at the party's level${today != null ? ` (${today} today)` : ''}, counted here at level ${level}`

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
  // Companions going with the active PCs take a full share of the XP, never of the treasure (DMG2 p. 33).
  const npcs = useAdventureStore(s => s.npcs)
  const pcList = useAdventureStore(s => s.playerCharacters)
  const companions = useMemo(() => companionsOf(npcs, pcList.filter(isActivePc).map(p => p.id)).length, [npcs, pcList])
  const shares = xpShares(partySize, companions)
  const who = companions ? `${pcs(partySize)} and ${companions === 1 ? 'a companion' : `${companions} companions`} (each takes a full share, DMG2 p. 33)` : pcs(partySize)
  const facts = useItemFacts()
  const encounterXp = useEncounterXp()
  const setView = useUiStore(s => s.setView)
  const { placeOf } = usePlaces()
  // Where the story is: the levels of the frontier events in a Part (several Parts may be under way), with their Parts.
  const nowAt = useMemo(() => {
    const at = new Map<number, string[]>()
    const ahead = storyOrder(frontier(events, links).filter(e => !e.when?.trim() && story.byId(e.partId)), story.parts.map((p, i) => ({ id: p.part.id, order: i })))
    for (const e of ahead) {
      const level = story.levels.levelOf('event', e.id).level, part = partLabel(story.byId(e.partId)!)
      at.set(level, [...new Set([...(at.get(level) ?? []), part])])
    }
    return at
  }, [events, links, story])
  const levelPlans = useAdventureStore(s => s.levelPlans)
  const [selected, setSelected] = useState<number | undefined>(() => initialLevel ?? [...nowAt.keys()][0] ?? currentPart(story, activePcs.level)?.level)

  const summaries = useMemo(() => rewardsByLevel({
    levels: story.levels, parts: story.parts.map(p => ({ id: p.part.id, minLevel: p.minLevel, maxLevel: p.maxLevel })),
    encounters, quests, treasures, plans: levelPlans, partySize, companions, encounterXp,
    facts: x => x.item ? facts(x.item) : undefined, placed: x => !!placeOf(x),
  }).map((r): LevelSummary => ({
    ...r,
    parts: r.partIds.map(id => story.byId(id)!).filter(Boolean),
    budgetNote: `${r.mode === 'free' ? 'Free: the DMG parcels\' numbers' : MODE_LABELS[r.mode]} for ${pcs(partySize)}, the party size the adventure is designed for`,
  })), [treasures, encounters, quests, encounterXp, partySize, companions, story, facts, placeOf, levelPlans])
  const current = summaries.find(s => s.level === selected) ?? summaries[0]
  const openPart = (info: PartInfo) => setView({ type: 'story', partId: info.part.id })

  return (
    <div className="compendium-split rewards-page">
      <div className="stat-block-4e compendium-list rewards-overview" style={{ flex: '3 1 560px' }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <span className="sb-name" style={{ flex: 1 }}>Rewards</span>
          <span className="rewards-size" style={{ ...small, fontWeight: 'normal', whiteSpace: 'nowrap' }}
            title={`XP per PC and the treasure budgets are for the ${pcs(partySize)} the adventure is designed for (set on the Story page); ${today} active today${companions ? `. XP is shared with the ${companions === 1 ? 'companion' : `${companions} companions`} going with the party (a full share each; treasure ignores them: DMG2 p. 33)` : ''}`}>
            For {pcs(partySize)}{companions ? ` + ${companions === 1 ? '1 companion' : `${companions} companions`}` : ''}
          </span>
        </div>
        {/* One grid for the header and every row (subgrid), so the columns line up whatever a cell holds. */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', gridTemplateColumns: COLUMNS, columnGap: 'var(--space-4)', alignContent: 'start' }}>
          <div className="sb-columns" style={SUBGRID}>
            <span>Level</span><span>Parts</span>
            <span title="XP per PC: earned (done) solid, planned light, against what the next level takes (PHB p. 29)">XP per PC</span>
            <span title="Found / placed / budget">Magic items</span>
            <span title="Found / placed / budget">Gold</span>
            <span title="Done / planned">Encounters</span>
            <span />
          </div>
          <div className="striped-rows" role="list" style={{ ...SUBGRID, padding: 0, border: 'none' }}>
            {summaries.map(s => {
              const on = s === current
              const { level } = s
              const o = s.overview
              return (
                <div key={level} role="listitem" tabIndex={0} className="sb-list-row rewards-level-row" data-level={level} data-id={s.parts[0]?.part.id} aria-selected={on}
                  onClick={() => setSelected(level)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(level) } }}
                  style={{ ...SUBGRID, alignItems: 'center', cursor: 'pointer', padding: '3px var(--space-2)', background: on ? 'var(--active)' : undefined }}>
                  <span className="rewards-cell-level" title={`Level ${level}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{level}
                    {s.slotMismatches.length > 0 && <WarningIcon icon="triangle-exclamation-point"
                      text={`${plural(s.slotMismatches.length, 'treasure', 'treasures')} at level ${level} ${s.slotMismatches.length === 1 ? 'fills' : 'fill'} a slot of another level's plan (a level mark moved ${s.slotMismatches.length === 1 ? 'it' : 'them'}): empty the slot, or move the treasure back`} />}
                  </span>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.parts.length ? s.parts.map((p, i) => <span key={p.part.id}>{i > 0 && ', '}<a href="#" className="rewards-part-link" title={`Open ${partLabel(p)} on the Story page (${levelsText(p.minLevel, p.maxLevel)})`}
                      onClick={e => { e.preventDefault(); e.stopPropagation(); openPart(p) }}>{partTitle(p)}</a></span>)
                      : <span style={muted} title="No Part reaches this level">–</span>}
                  </span>
                  <XpBar xp={o.xp} level={level} />
                  <Counts className="rewards-cell-items" counts={o.items} level={level} budgetNote={s.budgetNote}
                    unit={n => n === 1 ? 'magic item' : 'magic items'} />
                  <Counts className="rewards-cell-gold" counts={o.gp} level={level} budgetNote={s.budgetNote} gp
                    note={s.potions > POTION_GUIDE ? <WarningIcon icon="triangle-exclamation-point" text={`${s.potions} potions at level ${level}: the DMG suggests about three to five a level (p. 126); fewer potions, or other treasure in their place`} /> : undefined} />
                  <span className="rewards-cell-encounters" title={`${o.encounters.done} of the ${o.encounters.planned} ${o.encounters.planned === 1 ? 'encounter' : 'encounters'} planned at level ${level} done${s.followsParty.encounters ? `; ${s.followsParty.encounters} ${s.followsParty.encounters === 1 ? 'follows' : 'follow'} the party (fought at its level, counted here)` : ''}`}>
                    {o.encounters.done} / {o.encounters.planned}
                  </span>
                  <span style={{ display: 'inline-flex', color: 'var(--accent)' }}>
                    {nowAt.has(level) && <span className="rewards-now" title={`Where the story is: its next ${nowAt.get(level)!.length === 1 ? 'event is' : 'events are'} in ${nowAt.get(level)!.join(', ')}`}><Icon name="map-pin" label="Where the story is" /></span>}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="compendium-preview" style={{ flex: '2 1 340px' }}>
        {current && <LevelPane key={current.level} summary={current} encounterXp={encounterXp} partySize={shares} who={who} onOpen={p => openPart(p)}
          prev={summaries[summaries.indexOf(current) - 1]?.level} next={summaries[summaries.indexOf(current) + 1]?.level} onSelect={setSelected} />}
      </div>
    </div>
  )
}

/** XP per PC as a bar toward the next level: earned solid, planned light. */
function XpBar({ xp, level }: { xp: LevelOverview['xp']; level: number }) {
  if (xp.need == null) return <span style={muted} title="Level 30 is the last">–</span>
  const pct = (n: number) => `${Math.min(100, (n / xp.need!) * 100)}%`
  return (
    <span className="rewards-xp" data-earned={xp.earned} data-planned={xp.planned} data-need={xp.need}
      title={`Planned ${num(xp.planned)} XP per PC (encounters ${num(xp.fromEncounters)}, quests ${num(xp.fromQuests)}), earned ${num(xp.earned)}; level ${level} to ${level + 1} takes ${num(xp.need)} (PHB p. 29)`}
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
function LevelPane({ summary: s, encounterXp, partySize, who, onOpen, prev, next, onSelect }: {
  summary: LevelSummary
  encounterXp: Record<string, number>
  /** XP shares: the PCs and their companions. */
  partySize: number
  /** Who shares it, in words. */
  who: string
  onOpen: (p: PartInfo) => void
  prev?: number
  next?: number
  onSelect: (level: number) => void
}) {
  const level = s.level
  return (
    <div className="rewards-level" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <div className="stat-block-4e" style={{ flexShrink: 0 }}>
        <div className="sb-header" style={{ alignItems: 'center', gap: 6 }}>
          <span className="sb-name">Level {level}</span>
          <span className="sb-header-actions">
            <button className="sb-icon-btn" onClick={() => prev != null && onSelect(prev)} disabled={prev == null} aria-label="Previous level" title="Previous level"><Icon name="chevron-left" /></button>
            <button className="sb-icon-btn" onClick={() => next != null && onSelect(next)} disabled={next == null} aria-label="Next level" title="Next level"><Icon name="chevron-right" /></button>
          </span>
          {s.parts.length > 0 && <span style={{ marginLeft: 'auto', ...small, fontWeight: 'normal', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {s.parts.map((p, i) => <span key={p.part.id}>{i > 0 && ', '}<a href="#" className="rewards-open-part" style={{ color: 'inherit' }}
              title={`Build ${partTitle(p)} on the Story page: its events, encounters, quests and level ${level}'s treasure plan`}
              onClick={e => { e.preventDefault(); onOpen(p) }}>{i === 0 ? 'Open ' : ''}{partLabel(p)}</a></span>)}
          </span>}
        </div>
      </div>

      <div className="stat-block-4e level-encounters" style={{ flexShrink: 0 }}>
        <SectionHeader title="Encounters" />
        {s.encounters.length > 0 && <PaneTable columns={ENCOUNTER_COLUMNS} header={<>
          <span /><span>Encounter</span><span title={`XP per PC, for the ${who}`} style={right}>XP each</span><span title="Its event or place">Where</span>
        </>}>
          {s.encounters.map(e => <EncounterRow key={e.id} encounter={e} xp={encounterXp[e.id]} partySize={partySize} who={who} />)}
        </PaneTable>}
        {s.encounters.length === 0 && <None />}
      </div>

      <div className="stat-block-4e level-quests" style={{ flexShrink: 0 }}>
        <SectionHeader title="Quests" />
        {s.quests.length > 0 && <PaneTable columns={QUEST_COLUMNS} header={<>
          <span /><span>Quest</span><span>Kind</span><span title={`XP per PC, for the ${who}`} style={right}>XP each</span>
        </>}>
          {s.quests.map(q => <QuestRow key={q.id} quest={q} level={level} partySize={partySize} />)}
        </PaneTable>}
        {s.quests.length === 0 && <None />}
      </div>

      <div className="stat-block-4e level-treasure" style={{ flexShrink: 0 }}>
        <SectionHeader title="Treasure" />
        {s.treasures.length > 0 && <PaneTable columns={TREASURE_COLUMNS} header={<>
          <span /><span>Treasure</span><span title="Item level" style={right}>Lvl</span><span title="Money, or a consumable's price" style={right}>Value</span><span title="Where it is, or the quest it rewards">Where</span>
        </>}>
          {[...s.treasures].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map(t => <TreasureLine key={t.id} treasure={t} level={level} />)}
        </PaneTable>}
        {s.treasures.length === 0 && <None />}
      </div>
    </div>
  )
}

const None = () => <div className="sb-row" style={{ ...small, ...muted }}>None</div>
// The pane's lists are tables: a header row names each column once, and the rows hold only values (one grid per
// list, the rows on its subgrid, so the columns line up whatever a cell holds).
const ENCOUNTER_COLUMNS = 'max-content minmax(0, 1fr) max-content minmax(0, 0.7fr)'
const QUEST_COLUMNS = 'max-content minmax(0, 1fr) max-content max-content'
const TREASURE_COLUMNS = 'max-content minmax(0, 1fr) max-content max-content minmax(0, 0.7fr)'
const PANE_SUBGRID = { gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'subgrid', columnGap: 'var(--space-2)' } as const
const right = { textAlign: 'right' as const }
const figures = { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' as const }
const rowStyle = { ...PANE_SUBGRID, alignItems: 'center', padding: '2px var(--space-2)', ...small }
const fill = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }
/** A name cell: the name, then its marks (a warning, what follows the party, its event). */
const nameCell = { display: 'flex', alignItems: 'center', gap: 'var(--space-2)', minWidth: 0 }

function PaneTable({ columns, header, children }: { columns: string; header: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: columns, columnGap: 'var(--space-2)' }}>
      <div className="sb-columns" role="row" style={PANE_SUBGRID}>{header}</div>
      <div className="striped-rows" role="list" style={{ ...PANE_SUBGRID, padding: 0, border: 'none' }}>{children}</div>
    </div>
  )
}

/** An encounter: done (marking it offers its place's or event's treasure, as ending its combat does), and where it is. */
function EncounterRow({ encounter: e, xp, partySize, who }: { encounter: Encounter; xp: number | undefined; partySize: number; who: string }) {
  const setView = useUiStore(s => s.setView)
  const locations = useAdventureStore(s => s.locations)
  const events = useAdventureStore(s => s.events)
  const holders = useEncounterHolders()
  const event = e.eventId ? events.find(x => x.id === e.eventId) : undefined
  const place = event ? undefined : locations.find(l => l.id === e.locationId)
  const name = encounterName(e, holders) || 'Untitled'
  const frames = useFrames()
  return (
    <div role="listitem" className="sb-list-row level-encounter-row" data-id={e.id} style={rowStyle}>
      <input type="checkbox" checked={!!e.done} aria-label="Done" title="The party has overcome this encounter (set when its combat ends)" style={{ margin: 0 }}
        onChange={async ev => {
          const done = ev.target.checked
          // Marking it done offers its treasure (Cancel leaves it as it was).
          if (done && await askGrantEncounter(e, `Grant treasure: ${name}`) === 'cancel') return
          void window.api.entity.save('encounter', { ...e, done: done || undefined, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>)
        }} />
      <span style={nameCell}>
        <span style={fill}>{name}{isSkillChallenge(e) ? ' (skill challenge)' : ''}</span>
        {/* Nothing in it yet: counted at its target's budget (@common/rules/encounter-target). */}
        {plannedByTarget(e) && <span className="level-encounter-target" title={`${targetText(e.targetLevel!)}: counted at its budget until it holds something`} style={{ ...muted, flexShrink: 0 }}>target L{e.targetLevel}</span>}
        <FollowsParty level={frames.encounterLevel(e)} />
      </span>
      <span style={{ ...muted, ...figures }} title={xp != null ? `${num(xp)} XP for the party, ${num(xp / partySize)} each for the ${who}` : undefined}>{xp != null ? num(xp / partySize) : ''}</span>
      <span>
        {event && <a href="#" className="level-encounter-event" title={`Its event: ${eventLabel(event)} (open it on the Story page)`}
          onClick={ev => { ev.preventDefault(); setView({ type: 'story', eventId: event.id }) }}>{eventLabel(event)}</a>}
        {place && <a href="#" className="level-encounter-place" title={`Its place: ${placeLabel(place, locations)} (open its page)`}
          onClick={ev => { ev.preventDefault(); openPlace(place.id) }}><PlaceName place={place} /></a>}
        {!event && !place && <span style={muted} title="In neither an event nor a place">–</span>}
      </span>
    </div>
  )
}

/** A quest: done (offering its reward). */
function QuestRow({ quest, level, partySize }: { quest: Quest; level: number; partySize: number }) {
  const [q, update] = useLiveRecord(quest, 'quest')
  const frames = useFrames()
  return (
    <div role="listitem" className="sb-list-row level-quest-row" data-id={q.id} style={rowStyle}>
      <input type="checkbox" checked={!!q.done} aria-label="Done" title="The party has completed this quest (offers its reward treasure)" style={{ margin: 0 }}
        onChange={async e => {
          const done = e.target.checked
          if (done && await askGrant({ questId: q.id }, `Grant the reward: ${q.name || 'the quest'}`) === 'cancel') return
          update({ done: done || undefined })
        }} />
      <span style={nameCell}>
        <span style={fill}>{q.name || 'Unnamed quest'}</span>
        <QuestEvent eventId={q.eventId} />
        <FollowsParty level={frames.questLevel(q)} />
      </span>
      <span style={{ ...muted, whiteSpace: 'nowrap' }}>{QUEST_KIND_LABELS[q.kind]}</span>
      <span style={{ ...muted, ...figures }}>{num(questXp(q.kind, level, partySize) / partySize)}</span>
    </div>
  )
}

/** A treasure: found, what it is, its value and where. */
function TreasureLine({ treasure, level }: { treasure: Treasure; level: number }) {
  const [t, update] = useLiveTreasure(treasure)
  const facts = useItemFacts()
  const { placeOf } = usePlaces()
  const item = t.item ? facts(t.item) : undefined
  const place = placeOf(t)
  const frames = useFrames()
  const what = t.money ? (t.money.text || 'Monetary treasure') : item === undefined ? 'Loading…' : item === null ? missingName('item', t.item ?? {}) : item.name
  const value = t.money ? gp(t.money.gp) : item?.consumable && item.priceGp != null ? gp(item.priceGp) : ''
  return (
    <div role="listitem" className="sb-list-row level-treasure-row" data-id={t.id} style={rowStyle}>
      <input type="checkbox" checked={!!t.found} aria-label="Found" title="The party has found this" style={{ margin: 0 }}
        onChange={e => update({ found: e.target.checked || undefined })} />
      <span style={nameCell}>
        <span style={{ ...fill, fontWeight: 600 }}>{what}</span>
        {slotMismatch(t, level) && <WarningIcon icon="triangle-exclamation-point" text={slotMismatchText(t, level)} />}
        <FollowsParty level={frames.treasureLevel(t)} />
      </span>
      <span style={{ ...muted, ...figures }}>{item ? item.level : ''}</span>
      <span style={{ ...muted, ...figures }}>{value}</span>
      {place?.kind === 'npc'
        ? <span style={{ ...muted, display: 'flex', minWidth: 0 }}><CarriedBy npcId={place.id} /></span>
        : <span style={{ ...muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          title={place ? `${place.kind === 'quest' ? 'The reward of' : 'In'} ${place.name || 'an unnamed ' + place.kind}` : 'Not placed yet'}>
          {place ? place.kind === 'quest' ? <><Icon name="gift" label="The reward of" style={{ verticalAlign: '-0.125em', marginRight: 3 }} />{place.name}</> : place.name : 'Not placed'}
        </span>}
    </div>
  )
}

/** A mark on what follows the party (a When event's, and what takes its level from one): counted here, fought at the party's level. */
function FollowsParty({ level }: { level: DerivedLevel }) {
  const today = useParty().level
  if (!level.followsParty) return null
  return <span className="rewards-follows-party" title={followsText(level.level, today)} style={{ ...muted, display: 'inline-flex', flexShrink: 0 }}>
    <Icon name="footprints" label="Follows the party" /></span>
}
