// The location page's right pane: always one location. With nothing selected, this page's own: its name, its
// description (double click to edit in place), then only the sections it has (its encounter or skill challenge, traps,
// treasure), quiet + buttons for the kinds it has none of and a + in the header of those it has. With a place
// selected, its summary (key, name, open and Hidden in its header with its encounter's level; its banner, description,
// then one icon-led line per fact it has: encounter, treasure, PCs, NPCs here, events here, connections, what is inside;
// a room, with no page of its own (open-place.ts), its quiet + Map image, Sketch layout and + Place inside, which give it one). A connection selected shows its own pane,
// and Connect to… its picker (location-connections.tsx). A + opens a picker in the pane (the compendium
// lists; click previews, double click adds), and a row of this location's encounter, traps or treasure shows its stat
// block here too; Esc, or a click on the map or the table outside its places, goes back to this location. A click on an
// NPC's link in the pane shows the NPC's pane in its place (Esc back, as for a stat block).

import { useEffect, useRef, useState } from 'react'
import type { Encounter, Location, Treasure } from '@common/types'
import { contentsLine, ownName, type EncounterContents } from '@common/encounter-name'
import { plannedByTarget } from '@common/rules/encounter-target'
import { isSkillChallenge } from '@common/rules/rewards'
import { treasureShare } from '@common/rules/treasure'
import { parseKey, pcPlace, pcsWithin, placeLabel, placesIn } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useImage } from '../../hooks/use-image'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { NotesEditor } from '../entities/NotesEditor'
import { useRecordList } from '../compendium/RecordList'
import { CHALLENGE_KIND, ITEM_KIND, TRAP_KIND } from '../compendium/record-kinds'
import { useGlossary } from '../compendium/use-glossary'
import { Dnd4eCreatureViewer } from '../creature/Dnd4eCreatureViewer'
import { kitViewCreature } from '../creature/kit-view'
import { createTreasure, gp, levelTreasure, useLiveRecord, useParty, usePlaces } from '../treasure/treasure-data'
import { useFrames } from '../../hooks/use-story'
import { PartLine } from './location-part'
import { useItemFacts } from '../treasure/item-refs'
import { useEncounterXp } from '../rewards/encounter-xp'
import { ItemPreview, RecordSelector, challengeRefOf, itemRefOf, trapRefOf, type SelectorPick } from './EncounterSelectors'
import { TrapPreview, trapKey } from './EncounterTraps'
import { TreasureList, usePlaceTreasure } from './LocationTreasure'
import { ChallengePreview, createChallenge } from './SkillChallenges'
import { LocationTraps, SectionHeader, addChallengeHere, attachEncounter, createLocationEncounter, useLocationEncounter, type LocationDetail } from './location-rows'
import { DifficultyPill, EncounterPickPreview, EncounterSection, EncounterSelector, useUnplacedEncounters } from './location-encounters'
import { useActivePcs, useEncounterFacts, useUnfoundWorth, worthText } from './location-places'
import { PcChip } from './location-pin'
import { connectionsAt, endExists } from '@common/location-connections'
import { hasPage } from '@common/location-tree'
import { addMapImage, newPlaceInside, sketchLayout } from './open-place'
import type { Here } from './location-map'
import { ConnectPicker, ConnectedTo, ConnectionPane, useConnections } from './location-connections'
import { EntityOpenContext } from '../entities/entity-open'
import { NpcPane } from '../npc/NpcPane'
import { NpcsHere } from '../npc/npc-host'
import { EventsHere, useEventsHere } from '../story/events-here'
import { windowOf } from '../shared/host-window'
import { NoRecordHeader, useRecordHeader, useRecordHeaderSlots } from '../shared/record-header'
import { usePopoutStore } from '../../stores/popout-store'
import { useViewOnly } from '../shared/view-only'
import '../creature/statblock.css'

export type PickerKind = 'encounter' | 'trap' | 'challenge' | 'treasure'
export type PaneMode = { kind: 'here' } | { kind: 'picker'; what: PickerKind } | { kind: 'detail'; detail: LocationDetail }
  /** A connection; `note` (a time, a fresh one each Note…) makes its note editable at once. */
  | { kind: 'connection'; id: string; note?: number }
  /** Connect to…: a place to connect `from` to. */
  | { kind: 'connect'; from: string }
  /** An NPC, its link clicked in the pane (Esc goes back). */
  | { kind: 'npc'; id: string }

/**
 * A description edited in place: read as formatted text; double click makes it editable where it is (a faint tint, no
 * box), Esc puts back what it was, and clicking away keeps it. Empty, it says so.
 */
export function Description({ value, onChange, className, style, autoEdit, empty = 'No description', placeholder, label = 'Description' }: {
  value: string
  onChange: (markdown: string) => void
  className?: string
  style?: React.CSSProperties
  /** Editable at once (Note… in a connection's menu). */
  autoEdit?: boolean
  /** What it says when empty. */
  empty?: string
  placeholder?: string
  label?: string
}) {
  const [editing, setEditing] = useState(!!autoEdit)
  const before = useRef(value)
  const box = useRef<HTMLDivElement>(null)
  const start = () => { before.current = value; setEditing(true) }
  useEffect(() => { if (editing) box.current?.querySelector<HTMLElement>('.ProseMirror')?.focus() }, [editing])
  // A click anywhere else keeps it (as leaving it does).
  useEffect(() => {
    if (!editing) return
    const away = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!box.current?.contains(t) && !t.closest?.('.link-box, .entity-suggest')) setEditing(false) }
    const win = windowOf(box.current)
    win.addEventListener('pointerdown', away, true)
    return () => win.removeEventListener('pointerdown', away, true)
  }, [editing])
  return (
    <div ref={box} className={`location-description${editing ? ' editing' : ''}${className ? ' ' + className : ''}`} style={style}
      title={editing ? undefined : 'Double click to edit'}
      onDoubleClick={() => { if (!editing) start() }}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.stopPropagation()
        if (value !== before.current) onChange(before.current)
        setEditing(false)
      }}
      onBlur={e => {
        const to = e.relatedTarget as HTMLElement | null
        if (to && (box.current?.contains(to) || to.closest('.link-box, .entity-suggest'))) return
        setEditing(false)
      }}>
      {!editing && !value.trim()
        ? <div className="location-description-empty" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>{empty}</div>
        : <NotesEditor value={value} onChange={onChange} editable={editing} label={label}
            placeholder={placeholder ?? 'Describe the place, and note what is here. @ links a location, an encounter, a creature…'} />}
    </div>
  )
}

export interface PaneProps {
  here: Here
  /** The selected place in it, if any. */
  selected: Location | null
  mode: PaneMode
  onMode: (mode: PaneMode) => void
  onSelect: (id: string | null) => void
  onOpen: (id: string) => void
  onSave: (place: Location, patch: Partial<Location>) => void
  /** The page's own location changed. */
  onSaveHere: (patch: Partial<Location>) => void
  /** The place whose name is being typed in the summary. */
  renamingId: string | null
  onRenameEnd: () => void
}

export function LocationPane(props: PaneProps) {
  const { mode, onMode } = props
  // A click on an NPC's link in the pane (a description, a note, NPCs here) shows the NPC's pane in its place.
  const inPlace = (kind: string, id: string) => { if (kind !== 'npc') return false; onMode({ kind: 'npc', id }); return true }
  return (
    <EntityOpenContext.Provider value={inPlace}>
      {mode.kind === 'npc' ? <NpcPane id={mode.id} onGone={() => onMode({ kind: 'here' })} onPopout={() => { usePopoutStore.getState().popNpc(mode.id); onMode({ kind: 'here' }) }} /> : <PaneContent {...props} />}
    </EntityOpenContext.Provider>
  )
}

function PaneContent(props: PaneProps) {
  const { here, selected, mode, onMode } = props
  const back = () => onMode({ kind: 'here' })
  if (mode.kind === 'connection') return <PaneConnection id={mode.id} note={mode.note} onGone={back} />
  if (mode.kind === 'connect') return <PaneConnect from={mode.from} onDone={back} />
  if (selected) return <PlaceSummary {...props} place={selected} />
  if (mode.kind === 'picker') return <PanePicker location={here.location} what={mode.what} onClose={back} onSaveHere={props.onSaveHere} />
  if (mode.kind === 'detail') return (
    <div className="stat-block-4e location-detail" style={{ fontSize: 12 }}><DetailView detail={mode.detail} /></div>
  )
  return <HereView {...props} location={here.location} />
}

function PaneConnection({ id, note, onGone }: { id: string; note?: number; onGone: () => void }) {
  const connection = useAdventureStore(s => s.connections.find(c => c.id === id))
  // Removed (here or elsewhere): back to this location. A new one shows once its broadcast arrives.
  const seen = useRef(false)
  if (connection) seen.current = true
  useEffect(() => { if (!connection && seen.current) onGone() }, [!connection])
  return connection ? <ConnectionPane connection={connection} editNote={note} /> : null
}

/** Connect to… from an end: a place's id or a block's key (a block's menu). */
function PaneConnect({ from, onDone }: { from: string; onDone: () => void }) {
  const there = useAdventureStore(s => endExists(s.locations, from))
  useEffect(() => { if (!there) onDone() }, [there])
  return there ? <ConnectPicker from={from} onDone={onDone} /> : null
}

/** A row's stat block: a creature, trap or skill challenge of the encounter, a trap here, an item of the treasure. */
function DetailView({ detail }: { detail: LocationDetail }) {
  const { tooltip } = useGlossary()
  switch (detail.kind) {
    case 'trap': return <TrapPreview row={detail.ref} />
    case 'creature': return <Dnd4eCreatureViewer creature={kitViewCreature(detail.preview.monster, detail.preview.attribution, { id: 'selected', name: detail.name })}
      tooltip={tooltip} compendiumId={detail.compendiumId} />
    case 'challenge': return <ChallengePreview challenge={detail.ref} level={detail.level} />
    case 'item': return <ItemPreview item={detail.ref} />
    case 'encounter': return <EncounterPickPreview encounter={detail.encounter} />
    case 'pick': {
      const p = detail.pick
      return p.kind === 'trap' ? <TrapPreview row={p.ref} /> : p.kind === 'challenge' ? <ChallengePreview challenge={p.ref} /> : <ItemPreview item={p.ref} />
    }
    case 'money': return null
  }
}

/** A section's + in its header (more of what it lists). */
function AddIcon({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="sb-icon-btn location-section-add" style={{ marginLeft: 'auto' }} aria-label={label} title={label}
    onClick={e => { e.stopPropagation(); onClick() }}><Icon name="plus" /></button>
}

/** This location's own: its description, then the sections it has, then + for the kinds it has none of. */
function HereView({ location, onMode, onSaveHere }: PaneProps & { location: Location }) {
  const encounter = useLocationEncounter(location.id)
  const treasure = usePlaceTreasure({ locationId: location.id })
  const unplaced = useUnplacedEncounters()
  const setView = useUiStore(s => s.setView)
  const hasNpcs = useAdventureStore(s => s.npcs.some(n => n.locationId === location.id))
  const eventsHere = useEventsHere(location.id)
  const select = (detail: LocationDetail | null) => { if (detail && detail.kind !== 'money') onMode({ kind: 'detail', detail }) }
  const picker = (what: 'encounter' | 'trap' | 'challenge' | 'treasure') => onMode({ kind: 'picker', what })
  const newEncounter = async () => { const e = await createLocationEncounter(location); setView({ type: 'encounter', encounterId: e.id }) }
  const hasChallenge = !!encounter && (isSkillChallenge(encounter) || !!encounter.challenges?.length)
  const adds = [
    // With encounters no location has, the picker (with New); otherwise a new one in the builder.
    !encounter && { key: 'encounter', label: '+ Encounter', title: 'A fight here, built in the encounter builder', onClick: () => unplaced.length ? picker('encounter') : void newEncounter() },
    !hasChallenge && { key: 'challenge', label: '+ Skill challenge', title: 'A skill challenge here', onClick: () => picker('challenge') },
    !location.traps?.length && { key: 'trap', label: '+ Trap', title: 'A trap or hazard here', onClick: () => picker('trap') },
    !treasure.length && { key: 'treasure', label: '+ Treasure', title: 'Treasure here', onClick: () => picker('treasure') },
  ].filter((a): a is { key: string; label: string; title: string; onClick: () => void } => !!a)
  return <>
    <div className="stat-block-4e location-here" style={{ flexShrink: 0 }}>
      <div className="sb-header"><span className="sb-name">{location.name || 'Unnamed location'}</span></div>
      <Description className="location-notes" value={location.description} onChange={description => onSaveHere({ description })}
        style={{ padding: 'var(--space-2) var(--space-3)', fontSize: 'var(--font-size-sm)' }} />
      <div className="location-facts-lines location-here-facts">
        <PartLine location={location} onSave={onSaveHere} />
        {hasNpcs && <Fact kind="npcs" icon="user" label="NPCs here"><NpcsHere locationId={location.id} /></Fact>}
        {eventsHere.length > 0 && <Fact kind="events" icon="zap" label="Events here"><EventsHere locationId={location.id} /></Fact>}
      </div>
    </div>
    <EncounterSection location={location} editing selectedKey={null} onSelect={select} />
    {!!location.traps?.length && (
      <div className="stat-block-4e location-traps-section" style={{ fontSize: 12, lineHeight: 1.5, flexShrink: 0 }}>
        <SectionHeader title="Traps"><AddIcon label="Add a trap" onClick={() => picker('trap')} /></SectionHeader>
        <LocationTraps location={location} onLocation={onSaveHere} editing selectedKey={null} onSelect={select} />
      </div>
    )}
    {treasure.length > 0 && (
      <div className="stat-block-4e location-treasure-list" style={{ fontSize: 12, lineHeight: 1.5, flexShrink: 0 }}>
        <SectionHeader title="Treasure"><AddIcon label="Add treasure" onClick={() => picker('treasure')} /></SectionHeader>
        <TreasureSummary locationId={location.id} />
        <TreasureList place={{ locationId: location.id }} selectedId={null}
          onSelect={id => { const t = treasure.find(x => x.id === id); if (t?.item) select({ key: `treasure:${t.id}`, kind: 'item', ref: t.item }) }} />
      </div>
    )}
    <OwnConnections id={location.id} onAdd={() => onMode({ kind: 'connect', from: location.id })} />
    {adds.length > 0 && (
      <div className="location-adds" style={{ flexShrink: 0, display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        {adds.map(a => <button key={a.key} className={`btn btn-sm location-add-${a.key}`} title={a.title} onClick={a.onClick}>{a.label}</button>)}
      </div>
    )}
  </>
}

/** This location's own connections (a building's door to the street), when it has any. */
function OwnConnections({ id, onAdd }: { id: string; onAdd: () => void }) {
  const connections = useConnections()
  const locations = useAdventureStore(s => s.locations)
  // Its own ends (a connection ending on a block of its map is the block's).
  if (!connectionsAt(connections, id, locations).length) return null
  return (
    <div className="stat-block-4e location-connections-section" style={{ fontSize: 12, lineHeight: 1.5, flexShrink: 0 }}>
      <SectionHeader title="Connected to"><AddIcon label="Connect to…" onClick={onAdd} /></SectionHeader>
      <div style={{ padding: 'var(--space-2) var(--space-3)' }}><ConnectedTo id={id} none={<span style={{ color: 'var(--muted)' }}>None</span>} /></div>
    </div>
  )
}

/**
 * The Treasure section's subheader: the treasure budget of this place's derived level (@common/story-levels), as the
 * Rewards page counts it (its level plan: DMG parcels, RC rolls, or the DMG budget when free), and this location's part
 * of it: its treasure at that level, magic items and currency as `treasureShare` counts them (consumables and items at
 * or below the level count as currency, at their price). Treasure here at other levels is left out, and counted after.
 */
function TreasureSummary({ locationId }: { locationId: string }) {
  const frames = useFrames()
  const treasures = useAdventureStore(s => s.treasures)
  const itemFacts = useItemFacts()
  const { placeOf, frameOf } = usePlaces()
  const level = frames.placeLevel(locationId)
  const plan = useAdventureStore(s => s.levelPlans.find(p => p.level === level))
  const facts = (t: Treasure) => t.item ? itemFacts(t.item) : undefined
  const { budget } = levelTreasure(level, plan, treasures, frames.partySize, facts, t => !!placeOf(t), frameOf)
  const here = treasures.filter(t => t.locationId === locationId)
  const atLevel = here.filter(t => frameOf(t) === level)
  const shares = atLevel.map(t => treasureShare(t, facts(t), level))
  const items = shares.filter(x => x.item).length
  const gold = shares.reduce((sum, x) => sum + x.gp, 0)
  const pct = (n: number, of: number) => of > 0 ? ` (${Math.round(n / of * 100)}%)` : ''
  const others = here.length - atLevel.length
  return (
    <div className="sb-subheader location-treasure-summary" style={{ gap: 8, flexWrap: 'wrap' }}>
      <span>Level {level}: {budget.items} magic {budget.items === 1 ? 'item' : 'items'}, {gp(budget.gp)}</span>
      <span style={{ whiteSpace: 'nowrap' }}>
        Here: {items} magic {items === 1 ? 'item' : 'items'}{pct(items, budget.items)}, {gp(gold)}{pct(gold, budget.gp)}
        {others > 0 && ` · +${others} for other levels`}
      </span>
    </div>
  )
}

const PICKER_TITLES: Record<PickerKind, string> = { encounter: 'Add an encounter', trap: 'Add a trap', challenge: 'Add a skill challenge', treasure: 'Add treasure' }

/** A + in the pane: the kind's list (click previews under it, double click adds and closes), with the way back in its header. */
function PanePicker({ location, what, onClose, onSaveHere }: { location: Location; what: PickerKind; onClose: () => void; onSaveHere: (patch: Partial<Location>) => void }) {
  const setView = useUiStore(s => s.setView)
  const [pick, setPick] = useState<SelectorPick | null>(null)
  const [encounterPick, setEncounterPick] = useState<string | null>(null)
  const trapList = useRecordList(TRAP_KIND)
  const itemList = useRecordList(ITEM_KIND)
  const challengeList = useRecordList(CHALLENGE_KIND)
  const unplaced = useUnplacedEncounters()
  const list: React.CSSProperties = { flex: '0 1 auto', maxHeight: '55%' }
  const done = (p: Promise<unknown> | void) => { void Promise.resolve(p).then(onClose) }
  const addTrap = (r: Parameters<typeof trapRefOf>[0]) => {
    const ref = trapRefOf(r)
    const traps = location.traps ?? []
    if (!traps.some(t => trapKey(t) === trapKey(ref))) onSaveHere({ traps: [...traps, ref] })
    onClose()
  }
  const encounter = encounterPick ? unplaced.find(e => e.id === encounterPick) : undefined
  return (
    <div className={`location-picker location-picker-${what}`} aria-label={PICKER_TITLES[what]} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minHeight: 0, flex: 1 }}>
      {what === 'encounter'
        ? <EncounterSelector pickId={encounterPick} onPick={e => setEncounterPick(e.id)} onAdd={e => done(attachEncounter(location, e))} style={list}
            headerExtra={<>
              <button className="btn btn-sm" title="A new encounter here, built in the encounter builder"
                onClick={async () => { const e = await createLocationEncounter(location); setView({ type: 'encounter', encounterId: e.id }) }}>New</button>
            </>} />
        : what === 'trap'
          ? <RecordSelector kind="trap" list={trapList} pick={pick} onPick={setPick} onAdd={addTrap} style={list} />
        : what === 'challenge'
          ? <RecordSelector kind="challenge" list={challengeList} pick={pick} onPick={setPick} style={list} onAdd={r => done(addChallengeHere(location, challengeRefOf(r)))}
              headerExtra={<>
                <button className="btn btn-sm" title="A new skill challenge in this adventure, here (it follows the party's level; edit it where it shows)"
                  onClick={async () => { const c = await createChallenge(); done(addChallengeHere(location, { challengeId: c.challengeId })) }}>New</button>
              </>} />
          : <RecordSelector kind="item" list={itemList} pick={pick} onPick={setPick} style={list}
              onAdd={r => done(createTreasure({ item: itemRefOf(r), locationId: location.id }))}
              headerExtra={<>
                <button className="btn btn-sm location-add-currency" title="Coins, gems, or art objects (double click its row to describe it)"
                  onClick={() => done(createTreasure({ money: { text: '', gp: 0 }, locationId: location.id }))}>+ Currency</button>
              </>} />}
      <div className="stat-block-4e location-detail" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', fontSize: 12 }}>
        {what === 'encounter'
          ? encounter && <EncounterPickPreview encounter={encounter} />
          : pick && <DetailView detail={{ key: `pick:${pick.key}`, kind: 'pick', pick }} />}
      </div>
    </div>
  )
}

/**
 * A place's reveal, as its eye toggle says it (the place summary's and the dashboard's Place panel's, 2026-12-01: one
 * reveal pattern, its icon the state): shown or hidden from players, and that a hidden one shows while PCs are there.
 */
export const placeRevealTitle = (revealed: boolean | undefined, pcsThere: boolean) =>
  revealed ? 'Shown to players' : `Hidden from players${pcsThere ? ' (shown while PCs are there)' : ''}`

/**
 * A place shown for reference away from its page (the dashboard's Notes): its summary, as a place selected on its
 * page shows it, with `actions` after its icons. `onOpen` opens its page.
 */
export function PlaceReference({ id, onOpen, actions }: { id: string; onOpen: (id: string) => void; actions?: React.ReactNode }) {
  const locations = useAdventureStore(s => s.locations)
  const place = locations.find(l => l.id === id)
  if (!place) return null
  const parent = place.parentId ? locations.find(l => l.id === place.parentId) : undefined
  const here = { id: parent?.id ?? place.id, name: parent?.name ?? '', location: parent ?? place, keyPrefix: parent?.keyPrefix }
  return <PlaceSummary here={here} place={place} onOpen={onOpen} renamingId={null} onRenameEnd={() => {}} actions={actions} />
}

/** The PCs grouped by where they are: those here first, then those in each place inside it. */
function pcGroups<P extends { locationId?: string }>(locations: readonly Location[], pcs: P[], id: string): { at: string; pcs: P[] }[] {
  const by = new Map<string, P[]>()
  for (const pc of pcs) { const at = pcPlace(locations, pc) ?? id; by.set(at, [...(by.get(at) ?? []), pc]) }
  return [...by].map(([at, pcs]) => ({ at, pcs })).sort((a, b) => Number(a.at !== id) - Number(b.at !== id))
}

/** One line of a place's summary: a small icon saying what it is (its tooltip), then the fact. */
function Fact({ kind, icon, label, children }: { kind: string; icon: string; label: string; children: React.ReactNode }) {
  return (
    <div className={`location-fact location-fact-${kind}`}>
      <span className="location-fact-icon" title={label}><Icon name={icon} label={label} /></span>
      <span className="location-fact-text">{children}</span>
    </div>
  )
}

/**
 * Its encounter in a line (contentsLine): its own name, then what it holds, the most XP first, as main resolves its rows
 * (one call for the encounter, again when it or what its rows name changes).
 */
function EncounterLine({ encounter: e }: { encounter: Encounter }) {
  const locations = useAdventureStore(s => s.locations)
  const creatures = useAdventureStore(s => s.creatures)
  const traps = useAdventureStore(s => s.traps)
  const challenges = useAdventureStore(s => s.challenges)
  const [contents, setContents] = useState<EncounterContents | null>(null)
  useEffect(() => {
    let cancelled = false
    void window.api.combat.encounterContents(e.id).then(c => { if (!cancelled) setContents(c) })
    return () => { cancelled = true }
  }, [e.id, e.updatedAt, creatures, traps, challenges, locations])
  return <>{contents ? contentsLine(contents, ownName(e, locations), e.done, plannedByTarget(e) ? e.targetLevel : undefined) : ownName(e, locations) ?? '…'}</>
}

/**
 * A selected place at a glance, its own page for anything more. Its header: key and name (edited in place),
 * the open icon, Hidden as an eye toggle (places), and its encounter's level and difficulty at the right. Then its
 * banner and description, and one line per fact it has, each led by an icon: its encounter, treasure not yet found,
 * the PCs there (on Play only), the NPCs whose place it is, the story events happening in it (their Where), its connections, the places inside it (and its map). Nothing is said of what it hasn't.
 */
function PlaceSummary({ here, place: stored, onOpen, renamingId, onRenameEnd, actions }: Pick<PaneProps, 'here' | 'onOpen' | 'renamingId' | 'onRenameEnd'> & { place: Location; /** More icons after its own (the dashboard's move here). */ actions?: React.ReactNode }) {
  // Edits go on the latest version at once (a broadcast older than the last edit is ignored), so typing never jumps back.
  const [place, save] = useLiveRecord(stored, 'location')
  // A host showing it as itself (the dashboard's Notes): its controls first among the title bar's icons.
  const host = useRecordHeader()
  const slots = useRecordHeaderSlots()
  // On Play: no editing controls; its page (or the one holding it) by the arrow.
  const viewOnly = useViewOnly()
  const locations = useAdventureStore(s => s.locations)
  const connections = useConnections()
  const pcs = useActivePcs()
  const xp = useEncounterXp()
  const party = useParty()
  const worth = useUnfoundWorth()
  const enc = useEncounterFacts(place.id, xp, party)
  const art = useImage(place.sceneImageId)
  const inside = placesIn(locations, place.id)
  const there = pcsWithin(locations, pcs, place.id)
  const hasMap = !!(place.mapImageId || place.mapSketch)
  // A room (no map, nothing inside) has no page: it is shown here, with the ways to give it one.
  const container = hasPage(locations, place)
  const treasure = worthText(worth.get(place.id))
  const connected = connectionsAt(connections, place.id, locations).length > 0
  const hasNpcs = useAdventureStore(s => s.npcs.some(n => n.locationId === place.id))
  const eventsHere = useEventsHere(place.id)
  const name = (id: string) => { const l = locations.find(x => x.id === id); return l ? placeLabel(l, locations) : '?' }
  const hiddenTitle = placeRevealTitle(place.revealed, there.length > 0)
  return (
    <NoRecordHeader>
    <div className="stat-block-4e location-summary" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }}>
        {slots.lead}
        <InPlaceText className="sb-name location-summary-key" value={place.key ?? ''} shown={place.key || '·'} ghost="·" prefix={place.key ? here.keyPrefix : undefined} label="Key" title="Double click to change the key" style={{ flex: 'none', minWidth: 0 }}
          onCommit={text => save({ key: parseKey(text, here.keyPrefix) })} />
        <InPlaceText className="sb-name location-summary-name" value={place.name} label="Name" title={viewOnly ? `${place.name || 'Unnamed'} (double click to rename)` : 'Double click to rename'} placeholder="Unnamed" style={{ flex: '0 1 auto', minWidth: 0 }}
          autoEdit={renamingId === place.id} onEditEnd={renamingId === place.id ? onRenameEnd : undefined}
          onCommit={name => { if (name) save({ name }) }} />
        {/* Right after the name, as an entry's controls are (key, name, icons; nothing centred). */}
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          {host}
          {(container || viewOnly) && <button className={`sb-icon-btn location-summary-open${viewOnly ? ' open-page' : ''}`} onClick={() => onOpen(place.id)} aria-label="Open its page"
            title={viewOnly ? 'Locations page' : 'Open its page (Enter, or double click)'}>
            <Icon name="arrow-right" /></button>}
          {slots.after}
          {/* Its icon the state (eye: shown, eye-off: hidden), no pressed tint: one reveal pattern. */}
          <button className="sb-icon-btn location-summary-hidden" aria-label={hiddenTitle} title={hiddenTitle}
            onClick={() => save({ revealed: place.revealed ? undefined : true })}><Icon name={place.revealed ? 'eye' : 'eye-off'} /></button>
          {actions}
        </span>
        {/* Its encounter's level and difficulty, as its section's header shows them. */}
        {/* On Play its level goes in the tooltip, so the name has room (its title bar keeps one line there). */}
        {enc?.level != null && <span className="location-encounter-level" style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: viewOnly ? 0 : undefined }}
          title={viewOnly ? `Encounter level ${enc.level}${enc.difficulty ? `, ${enc.difficulty.label}` : ''}` : undefined}>
          {(!viewOnly || !enc.difficulty) && <>Level {enc.level}</>}{enc.difficulty && <DifficultyPill difficulty={enc.difficulty} />}
        </span>}
      </div>
      {art && !viewOnly && <div className="location-summary-art" style={{ backgroundImage: `url("${art}")` }} />}
      <Description className="location-summary-prose" value={place.description} onChange={description => save({ description })} />
      <div className="location-facts-lines">
        <PartLine location={place} onSave={save} />
        {enc && <Fact kind="encounter" icon="swords" label="Encounter"><EncounterLine encounter={enc.encounter} /></Fact>}
        {treasure && <Fact kind="treasure" icon="coins" label="Treasure not yet found">{treasure}</Fact>}
        {/* Where the PCs are is play: on Play only (the Locations page is for reference and editing). */}
        {viewOnly && there.length > 0 && <Fact kind="pcs" icon="users" label="PCs">
          {pcGroups(locations, there, place.id).map(g => (
            <span key={g.at} className="location-fact-pcs-group" style={{ display: 'inline-flex', alignItems: 'center', marginRight: 8 }}>
              <span className="party-chips-inline">
                {g.pcs.map(pc => <PcChip key={pc.id} pc={{ id: pc.id, name: pc.name || '?', color: pc.color, imageId: pc.tokenImageId, inside: g.at !== place.id }} />)}
              </span>
              {g.at !== place.id && <span className="location-fact-pcs-in" style={{ color: 'var(--muted)', marginLeft: 4 }}>in {name(g.at)}</span>}
            </span>
          ))}
        </Fact>}
        {hasNpcs && <Fact kind="npcs" icon="user" label="NPCs here"><NpcsHere locationId={place.id} /></Fact>}
        {eventsHere.length > 0 && <Fact kind="events" icon="zap" label="Events here"><EventsHere locationId={place.id} /></Fact>}
        {connected && <Fact kind="connected" icon="link" label="Connected to"><span className="location-summary-connected"><ConnectedTo id={place.id} /></span></Fact>}
        {(inside.length > 0 || hasMap) && <Fact kind="inside" icon="layers" label="Inside">
          <a href="#" className="location-fact-inside-link" title={`Open ${place.name || 'it'}`} onClick={e => { e.preventDefault(); onOpen(place.id) }}>
            {inside.length ? `${inside.length} ${inside.length === 1 ? 'place' : 'places'}` : 'Map'}
          </a>
          {hasMap && inside.length > 0 && <span className="location-fact-map" title="It has a map" style={{ marginLeft: 6, color: 'var(--muted)' }}><Icon name="map" label="Map" /></span>}
        </Fact>}
      </div>
    </div>
    {/* A room: the ways to give it a page of its own (each opens it), as the pane's other quiet + buttons. */}
    {!container && !viewOnly && (
      <div className="location-summary-adds" style={{ flexShrink: 0, display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        <button className="btn btn-sm location-summary-add-map" title="A map image of it, seen from above: it gets a page of its own" onClick={() => void addMapImage(place)}>+ Map image</button>
        <button className="btn btn-sm location-summary-sketch" title="A blank canvas for places inside it: it gets a page of its own" onClick={() => void sketchLayout(place)}>Sketch layout</button>
        <button className="btn btn-sm location-summary-add-place" title="A place inside it (a room in a building): it gets a page of its own" onClick={() => void newPlaceInside(place)}>+ Place inside</button>
      </div>
    )}
    </NoRecordHeader>
  )
}
