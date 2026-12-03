// The location page's encounter (location-rows.tsx): its section in the right pane, and the Encounters picker (its + Encounter),
// which lists the adventure's encounters that no location has, like the compendium lists the other pickers show: double click
// makes it the location's encounter (shown with its name; the one it replaces stays in the adventure). Another
// location's encounter is not offered: it belongs there.

import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { Encounter, EncounterCreature, EncounterRowPreview, Location } from '@common/types'
import { challengeLevel, challengeXp, isSkillChallenge } from '@common/rules/rewards'
import { useFrames } from '../../hooks/use-story'
import { EncounterPlan } from '../story/level-chip'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { Icon } from '../shared/Icon'
import { VirtualizedList } from '../shared/VirtualizedList'
import { RecordCount } from '../compendium/RecordList'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useChallengeFacts } from '../challenge/challenge-refs'
import { useTrapRows } from './EncounterTraps'
import { useTrapMissing } from '../trap/trap-refs'
import { missingName } from '../shared/missing'
import { StandaloneChallenge } from './SkillChallenges'
import { SectionHeader, detachEncounter, useEventEncounter, useLocationEncounter, type LocationDetail } from './location-rows'
import { encounterDifficulty, encounterLevel, levelDifficulty, type DifficultyInfo } from '../creature/dnd4e-utils'
import { plannedByTarget, targetText } from '@common/rules/encounter-target'
import { InPlaceText } from '../shared/InPlaceText'
import { encounterName, ownName, useEncounterHolders } from './encounter-name'
import { ListHeader, ListRow, PlainNumber, RowCells, RowName, kindCell, mutedCell, totalCell } from './encounter-rows'
import { encounterRowName } from '@common/npcs'
import { useViewOnly } from '../shared/view-only'

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

/**
 * How Start combat starts an encounter here: by default every active PC joins and main picks the background; the
 * dashboard's tabs (components/play/) start it for their group at their place. false: the DM cancelled (a tab with no
 * PCs asks who joins) and nothing started.
 */
export const StartCombatContext = createContext<((encounter: Encounter) => Promise<void | false>) | null>(null)

/**
 * An encounter's difficulty for the party it's planned for, a pill in the builder's difficulty bar color for it (DMG p. 56).
 * A target's (an empty encounter planned by its target level, @common/rules/encounter-target) is hollow, dashed in that
 * color: what it is meant to be, not what it holds. `title`: its tooltip (a target's says so by default).
 */
export function DifficultyPill({ difficulty, title }: { difficulty: { label: string; color: string; target?: boolean; encounterLevel?: number }; title?: string }) {
  const target = !!difficulty.target
  return <span className={`location-encounter-difficulty${target ? ' target' : ''}`}
    title={title ?? (target && difficulty.encounterLevel != null ? targetText(difficulty.encounterLevel) : undefined)}
    style={{ padding: target ? '0 5px' : '0 6px', borderRadius: 999, fontSize: 10, fontWeight: 700, letterSpacing: '0.02em', fontFamily: 'var(--font-ui)',
      ...(target ? { border: `1px dashed ${difficulty.color}`, color: difficulty.color } : { background: difficulty.color, color: 'var(--on-fill)' }) }}>{difficulty.label}</span>
}

/** The adventure's encounters that no location or event has, by name (the Encounters tab's rows). */
export function useUnplacedEncounters() {
  const encounters = useAdventureStore(s => s.encounters)
  return useMemo(() => encounters.filter(e => !e.locationId && !e.eventId).sort((a, b) => a.name.localeCompare(b.name)), [encounters])
}

/** The adventure's encounters that no location or event has. `footer`, `style`: as the record lists'. */
export function EncounterSelector({ pickId, onPick, onAdd, headerExtra, footer, style }: {
  pickId: string | null
  onPick: (encounter: Encounter) => void
  onAdd: (encounter: Encounter) => void
  headerExtra?: React.ReactNode
  footer?: React.ReactNode
  style?: React.CSSProperties
}) {
  const frames = useFrames()
  const xp = useEncounterXp()
  const [search, setSearch] = useState('')
  const unplaced = useUnplacedEncounters()
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return unplaced.filter(e => !q || encounterName(e, []).toLowerCase().includes(q))
  }, [unplaced, search])
  const cols = '1fr 60px 34px'
  return (
    <div className="stat-block-4e record-compendium encounter-selector encounter-selector-encounters" style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12, ...style }}>
      <div className="sb-header" style={{ flexShrink: 0 }}>
        <input className="ghost sb-name" value={search} placeholder="Search..." aria-label="Search encounters" onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }} />
        {headerExtra && <span style={{ display: 'flex', alignItems: 'baseline', gap: 4, whiteSpace: 'nowrap' }}>{headerExtra}</span>}
      </div>
      <div className="record-columns" style={{ gridTemplateColumns: cols }}>
        <span>Name</span><span>XP</span><span>Level</span>
      </div>
      {rows.length === 0
        ? <div className="record-empty">{unplaced.length ? 'No matching encounters' : 'Every encounter has a location'}</div>
        : <VirtualizedList items={rows} renderRow={e => (
          <div className={`record-row${e.id === pickId ? ' active' : ''}`} style={{ gridTemplateColumns: cols }}
            onClick={() => onPick(e)} onDoubleClick={() => onAdd(e)} title="Double-click to make it this location's encounter">
            <span className="record-name">{encounterName(e, [])}</span>
            <span className="record-cell">{xp[e.id]?.toLocaleString('en-US') ?? ''}</span>
            <span>{frames.encounterFrame(e) ?? ''}</span>
          </div>
        )} />}
      <RecordCount footer={footer}>{`${rows.length.toLocaleString()} of ${unplaced.length.toLocaleString()}`}</RecordCount>
    </div>
  )
}

/** A creature row's adjusted monster, as combat would build it (main). */
export function useRowPreviews(rows: EncounterCreature[]): (EncounterRowPreview | null)[] | null {
  const [previews, setPreviews] = useState<(EncounterRowPreview | null)[] | null>(null)
  const key = JSON.stringify(rows)
  // Rows naming an NPC follow it.
  const npcs = useAdventureStore(s => s.npcs)
  useEffect(() => {
    let cancelled = false
    void Promise.all(rows.map(r => window.api.combat.previewRow(r) as Promise<EncounterRowPreview | null>)).then(p => { if (!cancelled) setPreviews(p) })
    return () => { cancelled = true }
  }, [key, npcs])
  return previews
}

/**
 * The location's encounter as a section of its page, with no name of its own (it follows the location's): the party it's
 * planned for and its XP, then a skill challenge standing alone where it runs (statblock, counter, Done), or
 * what a fight holds as the builder's rows, read only. Its header has same-size icons after its title, like an
 * entry's Edit: edit it in the builder, Start Combat, and (`editing`) unlink. Without one there is no section (the
 * pane has + Encounter). `onToggle` collapses it from its header; with `onSelect` its rows select for the pane. With
 * `event`, `location` is a story event and the section is its encounter's (the Story page's event pane).
 */
export function EncounterSection({ location, event, editing, collapsed, onToggle, selectedKey, onSelect }: {
  location: Pick<Location, 'id' | 'name'>
  event?: boolean
  editing: boolean
  collapsed?: boolean
  onToggle?: () => void
  selectedKey?: string | null
  onSelect?: (detail: LocationDetail | null) => void
}) {
  const atPlace = useLocationEncounter(event ? '' : location.id)
  const atEvent = useEventEncounter(event ? location.id : '')
  const e = event ? atEvent : atPlace
  const frames = useFrames()
  const setView = useUiStore(s => s.setView)
  const startHere = useContext(StartCombatContext)
  // On Play: Start combat (play), no builder pencil (the pane's page is one arrow away).
  const viewOnly = useViewOnly()
  const xp = useEncounterXp()
  const holders = useEncounterHolders()
  // Its own name, double click to rename (cleared, it is called after the location or event again); unnamed, what it is, muted.
  const named = (title: string) => e && (
    <InPlaceText className="sb-name location-encounter-name" value={ownName(e, holders) ?? ''} label="Encounter name" title="Double click to name it (empty: called after where it is)"
      shown={ownName(e, holders) ?? <span style={{ opacity: 0.6, fontStyle: 'italic' }}>{title}</span>} ghost={title}
      onCommit={name => void window.api.entity.save('encounter', { ...e, name, updatedAt: new Date().toISOString() })} />
  )
  const header = (title: string, actions?: React.ReactNode, level?: number, difficulty?: DifficultyInfo) => (
    <SectionHeader title={title} titleNode={named(title)} collapsed={collapsed} onToggle={onToggle}>
      {actions}
      {/* Its encounter level, as the builder's header shows it (the level whose XP per PC is nearest its own). */}
      {level != null && <span className="location-encounter-level" style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        Level {level}
        {/* Its difficulty for the party it's planned for, a pill in the builder's difficulty bar color for it (DMG p. 56). */}
        {difficulty && <DifficultyPill difficulty={difficulty} />}
      </span>}
    </SectionHeader>
  )
  // No section without an encounter (its + Encounter is in the pane, location-pane.tsx).
  if (!e) return null
  // Its derived level (the party's now when it follows the party), for the adventure's party size.
  const frame = frames.runLevel(e)
  const size = frames.partySize
  const start = async () => {
    if (startHere) { if (await startHere(e) === false) return }
    else await window.api.combat.init(e.id)
    setView({ type: 'combat' })
  }
  const alone = isSkillChallenge(e)
  const total = xp[e.id] ?? 0
  // Holding nothing yet with a target level: the target's level and difficulty (a hollow pill), its budget the XP.
  const target = plannedByTarget(e) ? e.targetLevel! : undefined
  const difficulty = frame == null ? undefined : target != null ? { ...levelDifficulty(target, frame), target: true } : total > 0 ? encounterDifficulty(total, size, frame) : undefined
  return (
    <div className="stat-block-4e location-encounter encounter-summary">
      {header(alone ? 'Skill challenge' : 'Encounter', (
        <span className="sb-header-actions" onClick={ev => ev.stopPropagation()}>
          {!viewOnly && <button className="sb-icon-btn location-encounter-open" onClick={() => setView({ type: 'encounter', encounterId: e.id })} aria-label="Edit in the encounter builder"
            title="Edit it in the encounter builder (creatures, traps, skill challenges, treasure)"><Icon name="pencil" /></button>}
          {(e.creatures.length > 0 || (e.traps ?? []).length > 0) && <button className="sb-icon-btn location-encounter-start" onClick={() => void start()} aria-label="Start combat"
            title="Start combat with this encounter"><Icon name="play" /></button>}
          {editing && !event && <button className="sb-icon-btn" onClick={() => void detachEncounter(location.id)} aria-label="Unlink the encounter"
            title="Unlink the encounter from this location (it stays in the adventure)"><Icon name="unlink" /></button>}
        </span>
      ), target ?? (total > 0 ? encounterLevel(total, size) : undefined), difficulty)}
      <div className="sb-subheader" style={{ gap: 8 }}>
        <span>
          <EncounterPlan encounter={e} />
          {e.done ? ' · done' : ''}
        </span>
        <span style={{ whiteSpace: 'nowrap' }}>{xp[e.id] != null ? `${xp[e.id].toLocaleString('en-US')} XP` : ''}</span>
      </div>
      {/* Collapsed, its header and subheader stay (its party and XP). */}
      {!collapsed && (alone ? <StandaloneChallenge key={e.id} encounter={e} /> : <EncounterRows encounter={e} frame={frame} selectedKey={selectedKey} onSelect={onSelect} />)}
    </div>
  )
}

/**
 * What a fight holds, as the builder's rows read only (creatures as combat would build them, traps, skill challenges).
 * With `onSelect` (the location page), a click selects a row for the detail pane, and again deselects.
 */
function EncounterRows({ encounter: e, frame, selectedKey, onSelect }: {
  encounter: Encounter
  frame: number | undefined
  selectedKey?: string | null
  onSelect?: (detail: LocationDetail | null) => void
}) {
  const previews = useRowPreviews(e.creatures)
  const trapRows = useTrapRows(e.traps ?? [])
  const challengeFacts = useChallengeFacts()
  const missingTrap = useTrapMissing()
  const viewOnly = useViewOnly()
  const empty = !e.creatures.length && !(e.traps ?? []).length && !(e.challenges ?? []).length
  const row = (key: string, detail: LocationDetail | null, cells: React.ReactNode) => !onSelect ? <RowCells key={key}>{cells}</RowCells> : (
    <ListRow key={key} className="location-encounter-row" selected={selectedKey === key} onSelect={() => onSelect(selectedKey === key || !detail ? null : detail)}>
      <RowCells>{cells}</RowCells>
    </ListRow>
  )
  return <>
    {!empty && <ListHeader labels={['Name', 'Lvl', 'Role', 'XP', '×', 'Total']} />}
    <div className="striped-rows" style={{ borderTop: empty ? '1px solid var(--sb-separator)' : 'none' }}>
      {empty && <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>{viewOnly ? 'Nothing in it yet' : 'Nothing in it yet: build it in the encounter builder (the pencil)'}</div>}
      {e.creatures.map((ec, i) => {
        const p = previews?.[i]
        const m = p?.monster
        const name = (p && encounterRowName(ec, p)) || ec.overrideName || (previews ? missingName('creature', ec) : 'Loading…')
        const key = `enc:${e.id}:creature:${i}`
        return row(key, p ? { key, kind: 'creature', preview: p, name, compendiumId: ec.compendiumId } : null, <>
          <RowName name={name} />
          <PlainNumber value={m?.level} />
          <span style={mutedCell}>{m ? cap(m.role ?? '') : ''}</span>
          <span style={mutedCell}>{m?.xp.toLocaleString('en-US')}</span>
          <PlainNumber value={ec.count} />
          <span style={totalCell}>{m ? (m.xp * ec.count).toLocaleString('en-US') : ''}</span>
          <span />
        </>)
      })}
      {(e.traps ?? []).map((t, i) => {
        const info = trapRows[i]
        const key = `enc:${e.id}:trap:${i}`
        return row(key, { key, kind: 'trap', ref: t }, <>
          <RowName name={info?.name ?? (missingTrap(t) ? missingName('trap', t) : 'Loading…')} />
          <PlainNumber value={info?.level} />
          <span style={kindCell}>{info?.kind}</span>
          <span style={mutedCell}>{info?.xp.toLocaleString('en-US')}</span>
          <PlainNumber value={t.count} />
          <span style={totalCell}>{info ? (info.xp * t.count).toLocaleString('en-US') : ''}</span>
          <span />
        </>)
      })}
      {(e.challenges ?? []).map((c, i) => {
        const f = challengeFacts(c)
        const level = challengeLevel(c, f, frame)
        const key = `enc:${e.id}:challenge:${i}`
        return row(key, { key, kind: 'challenge', ref: c, level }, <>
          <RowName name={c.overrideName || f?.name || (f === null ? missingName('skill challenge', c) : 'Loading…')} />
          <PlainNumber value={level} />
          <span style={kindCell}>Challenge</span>
          <span style={mutedCell}>{f ? challengeXp(level, 1).toLocaleString('en-US') : ''}</span>
          <PlainNumber value={f?.complexity} />
          <span style={totalCell}>{f ? challengeXp(level, f.complexity).toLocaleString('en-US') : ''}</span>
          <span />
        </>)
      })}
    </div>
  </>
}

/** An encounter picked in the Encounters tab, for the detail pane: its name, the party it's planned for, its XP and its rows. */
export function EncounterPickPreview({ encounter: e }: { encounter: Encounter }) {
  const frames = useFrames()
  const xp = useEncounterXp()
  const frame = frames.runLevel(e)
  return (
    <div className="stat-block-4e location-encounter-pick">
      <div className="sb-header"><span className="sb-name">{encounterName(e, [])}</span></div>
      <div className="sb-subheader" style={{ gap: 8 }}>
        <span><EncounterPlan encounter={e} /></span>
        <span style={{ whiteSpace: 'nowrap' }}>{xp[e.id] != null ? `${xp[e.id].toLocaleString('en-US')} XP` : ''}</span>
      </div>
      <EncounterRows encounter={e} frame={frame} />
    </div>
  )
}
