// The dashboard's panels (Dashboard.tsx lays them out; PlayPopouts.tsx shows any of them in a window of its own), each
// a stat block panel with a short noun for a title and same-size icons after it: Place (where the tab's group is: its
// banner, its description edited in place, its encounter with Start combat, its traps and treasure), Events (what can
// happen here, and the events pulled in), Notes (the event opened, an NPC, or a place opened for reference: the app's
// own panes), Nearby (where the group can go: Came from first), Cast (who is in the scene; with Party, Events and Nearby
// the tabs of one lists panel, lists.tsx) and Player window (what players see now). Every panel shows the focused tab.
// Lists: a click on a row (or Enter, j/k moving to it) selects it and shows it in Notes, as a preview: the next replaces
// it, so clicking through rows leaves one entry (@common/play `withNote`). A double click adds nothing to the click, but
// in Cast, where it puts someone on stage or takes them off (as Shift+click does).
// while the list has focus; a row's controls sit in fixed columns.

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Encounter, Location, Npc, PlayerInsert, StoryEvent } from '@common/types'
import { BLOCK_NAME, EVENT_BANDS, groupHistory, mapHolder, NEARBY_GROUPS, nearbyId, nearbySpot, sameNote, tabCast, tabEvents, tabName, tabNearby, type CastRow, type NearbyKind, type NearbyRow, type PlayTabRecord } from '@common/play'
import { exitsOfSpot, type Spot } from '@common/map-exits'
import { insertKey, playerShows, sideOf, type StageSide } from '@common/play-player'
import { hiddenAs } from '@common/known-as'
import { keyNeighbours, placeKey, placeLabel } from '@common/location-map'
import { eventLabel, whereOf } from '@common/story-events'
import { isActivePc } from '@common/rules/party'
import { useAdventureStore } from '../../stores/adventure-store'
import { togglePinned, unpinNote, usePins, usePlayStore, useStage, useTabPlayer, useTabView, type NotesEntry, type PanelId } from '../../stores/play-store'
import { Icon } from '../shared/Icon'
import { targetText } from '@common/rules/encounter-target'
import { PopoutButton } from '../shared/popped-pane'
import { RecordHeaderContext, RecordHeaderSlotsContext, useRecordHeader, useRecordHeaderSlots } from '../shared/record-header'
import { ListTabsContext } from './list-tabs'
import { KnownAsName } from '../shared/known-as'
import { OpenPageButton } from '../shared/view-only'
import { EntityOpenContext } from '../entities/entity-open'
import { entityKind } from '../entities/entity-kinds'
import { HoverCard } from '../entities/EntityLink'
import { RefName } from '../entities/place-ref'
import { Description, PlaceReference, placeRevealTitle } from '../adventure/location-pane'
import { EncounterSection, StartCombatContext, useRowPreviews } from '../adventure/location-encounters'
import { LocationTraps, SectionHeader } from '../adventure/location-rows'
import { TreasureList, usePlaceTreasure } from '../adventure/LocationTreasure'
import { moveNpcs, moveNpcsItems, movePcs, useEncounterFacts, useUnfoundWorth, worthText } from '../adventure/location-places'
import { PcChip } from '../adventure/location-pin'
import { Menu, type MenuItem } from '../adventure/location-menus'
import { openPlace } from '../adventure/open-place'
import { useLiveRecord, useParty } from '../treasure/treasure-data'
import { useEncounterXp } from '../rewards/encounter-xp'
import { moveGroup, openEvent, stepPlace } from './play-actions'
import { CombatToken } from '../combat/CombatToken'
import { NpcPane } from '../npc/NpcPane'
import { EventPane } from '../story/EventPane'
import { Dnd4eCreatureViewer } from '../creature/Dnd4eCreatureViewer'
import { kitViewCreature } from '../creature/kit-view'
import { useGlossary } from '../compendium/use-glossary'
import { PcSheetRows, sheetSubtitle } from '../adventure/PcSheet'
import { encounterRowName } from '@common/npcs'
import { CombatPcsDialog } from './combat-pcs'
import { Modal } from '../shared/Modal'
import { PlacePicker } from '../adventure/place-picker'
import { PlayerMiniature, usePlayerView } from './PlayerMiniature'
import { useStageLayout } from '@player/components/Stage'
import type { PlayerViewport } from '@player/components/viewport'

/** Inside a pop-out window: the panel is there, so it has no pop-out icon of its own. */
export const InWindowContext = createContext(false)

export const PANEL_TITLES: Record<PanelId, string> = { place: 'Place', events: 'Events', notes: 'Notes', nearby: 'Nearby', cast: 'Cast', party: 'Party', player: 'Player window', lists: 'Lists' }

/**
 * A panel: its title bar (`lead` at its left edge, the title, the pop-out icon and `actions` after it, `right` at the
 * right) and its body, which scrolls. `popout` replaces what its pop-out icon does (Notes: the note shown, in a window of
 * its own). `hosted`: the body is one pane shown as itself (no pane in pane): the pane's own title bar is the panel's,
 * in one fixed order (2026-12-01): `lead` before its name (Notes' Back), the pop-out icon first among its icons, then
 * the pane's "Open its page" arrow, then `actions` (Notes' pin and Pinned), then the pane's own (shared/record-header.tsx),
 * and the panel draws no title bar. Inside the lists panel (lists.tsx) its tab bar is the title (ListTabsContext),
 * `right` is left out (each tab has its count) and the pop-out icon pops out the whole lists panel.
 */
export function Panel({ id, title, lead, actions, right, children, onKeyDown, bodyRef, popout, hosted, fold }: {
  id: PanelId
  title?: React.ReactNode
  lead?: React.ReactNode
  actions?: React.ReactNode
  right?: React.ReactNode
  children: React.ReactNode
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void
  bodyRef?: React.Ref<HTMLDivElement>
  popout?: { onClick: () => void; disabled?: boolean; title: string }
  hosted?: boolean
  /** A click on its title bar (not on its icons) folds it to the title bar, or unfolds it (Place: Dashboard.tsx). */
  fold?: { folded: boolean; onToggle: () => void; key?: string }
}) {
  const inWindow = useContext(InWindowContext)
  const listTabs = useContext(ListTabsContext)
  const popId: PanelId = listTabs ? 'lists' : id
  const popped = usePlayStore(s => !!s.popped[popId])
  const slots = { lead, after: actions }
  if (popped && !inWindow) return (
    <section className={`stat-block-4e play-panel play-${id} play-placeholder`} data-panel={id}>
      <div className="sb-header"><span className="sb-name">{PANEL_TITLES[popId]}</span></div>
      <div className="play-panel-body play-placeholder-body">
        <span>In its own window</span>
        <button className="btn btn-sm play-bring-back" title="Close its window and show it here" onClick={() => usePlayStore.getState().unpop(popId)}>Bring it back</button>
      </div>
    </section>
  )
  const popoutIcon = !inWindow && (popout
    ? <PopoutButton onClick={popout.onClick} disabled={popout.disabled} title={popout.title} />
    : <PopoutButton onClick={() => usePlayStore.getState().pop(popId)} />)
  return (
    <section className={`stat-block-4e play-panel play-${id}${hosted ? ' play-hosted' : ''}${fold?.folded ? ' folded' : ''}`} data-panel={id}
      aria-expanded={fold ? !fold.folded : undefined}>
      {!hosted && <div className={`sb-header${fold ? ' play-foldable' : ''}`}
        title={fold ? `${fold.folded ? 'Unfold' : 'Fold'}${fold.key ? ` (${fold.key})` : ''}` : undefined}
        onClick={fold ? e => { if (!(e.target as HTMLElement).closest('button, a, input, [role="menu"]')) fold.onToggle() } : undefined}>
        {lead}
        {fold && <Icon name={fold.folded ? 'chevron-right' : 'chevron-down'} className="play-fold-mark" />}
        {listTabs ?? <span className="sb-name play-panel-title">{title ?? PANEL_TITLES[id]}</span>}
        <span className="sb-header-actions">{popoutIcon}{actions}</span>
        {!listTabs && right !== undefined && <span className="play-panel-right">{right}</span>}
      </div>}
      <div ref={bodyRef} className="play-panel-body" tabIndex={onKeyDown ? 0 : undefined} onKeyDown={onKeyDown}>
        {hosted
          ? <RecordHeaderContext.Provider value={popoutIcon || null}><RecordHeaderSlotsContext.Provider value={slots}>{children}</RecordHeaderSlotsContext.Provider></RecordHeaderContext.Provider>
          : children}
      </div>
    </section>
  )
}

/** A key a panel took itself (its Esc): the dashboard's own Esc leaves it be. */
const HANDLED = Symbol('play-handled')
export const handledHere = (e: KeyboardEvent) => !!(e as unknown as Record<symbol, boolean>)[HANDLED]
const handle = (e: React.KeyboardEvent) => { e.preventDefault(); (e.nativeEvent as unknown as Record<symbol, boolean>)[HANDLED] = true }

/** A band naming a group of rows (NPCs, Creatures, PCs; Connected, Inside, …). */
const Band = ({ children }: { children: React.ReactNode }) => <div className="play-band">{children}</div>

/** Everything a tab shows, derived from the adventure (@common/play). */
export function useTabFacts(tab: PlayTabRecord | undefined) {
  const locations = useAdventureStore(s => s.locations)
  const events = useAdventureStore(s => s.events)
  const encounters = useAdventureStore(s => s.encounters)
  const npcs = useAdventureStore(s => s.npcs)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const connections = useAdventureStore(s => s.connections)
  // The event open in Notes: its people are in the scene (2026-12-01: not everyone every listed event names).
  const openId = usePlayStore(s => { const v = tab ? s.views[tab.id] : undefined; const top = v?.notes[v.notes.length - 1]; return top?.kind === 'event' ? top.id : undefined })
  const parts = useAdventureStore(s => s.parts)
  const arcs = useAdventureStore(s => s.arcs)
  const links = useAdventureStore(s => s.eventLinks)
  const rootId = useAdventureStore(s => s.adventure?.rootLocationId)
  return useMemo(() => {
    if (!tab) return null
    const place = locations.find(l => l.id === tab.placeId)
    const pulled = (tab.pulled ?? []).filter(id => events.some(e => e.id === id))
    // The place's encounter, and the pulled events' (they happen here now).
    const fights = [
      ...encounters.filter(e => e.locationId === tab.placeId),
      ...encounters.filter(e => e.eventId && pulled.includes(e.eventId)),
    ]
    const cast = tabCast({
      placeId: tab.placeId, locations, npcs, placeNotes: '', events: events.filter(e => e.id === openId || pulled.includes(e.id)),
      encounters: fights, pcs: tab.pcs, added: tab.cast, pcNames: Object.fromEntries(pcs.map(p => [p.id, p.name])),
    })
    const group = pcs.filter(p => tab.pcs.includes(p.id))
    const spot: Spot = { placeId: tab.placeId, ...(tab.blockId && { blockId: tab.blockId }) }
    const history = groupHistory(group, locations, spot)
    // The exits of where it stands on a battle map: the rooms and blocks it opens into (@common/map-exits).
    const exits = exitsOfSpot(locations, connections, spot)?.exits ?? []
    const castNpcs = cast.flatMap(r => r.kind === 'npc' ? npcs.filter(n => n.id === r.id) : [])
    // Nearby reads the notes of the place, of its own events, of the pulled ones and of the one open in Notes (not
    // of the Nearby events, which come from Nearby).
    const own = events.filter(e => e.where?.includes(tab.placeId) || pulled.includes(e.id) || e.id === openId)
    const nearby = tabNearby({
      placeId: tab.placeId, blockId: tab.blockId, locations, connections, history, exits,
      notes: [{ text: place?.description ?? '' }, ...own.map(e => ({ text: e.notes ?? '', event: e.name || `Event ${e.number}` }))], castNpcs,
    })
    const rows = tabEvents(events, { locations, placeId: tab.placeId, rootId, pulled, open: openId, links, nearby, parts, arcs })
    return { place, events: rows, fights, cast, history, nearby, name: tabName(tab, pcs, locations) }
  }, [tab, locations, events, encounters, npcs, pcs, connections, parts, arcs, links, openId, rootId])
}


/** Start combat from a tab: only its group joins, and the fight is at its place (its banner the Player window's background). */
export function TabCombat({ tab, children }: { tab: PlayTabRecord; children: React.ReactNode }) {
  // A tab with no PCs asks which active PCs join (combat-pcs.tsx); Cancel starts nothing (false).
  const [asking, setAsking] = useState<{ resolve: (pcIds: string[] | null) => void } | null>(null)
  const start = async (e: Encounter) => {
    const pcIds = tab.noPcs ? await new Promise<string[] | null>(resolve => setAsking({ resolve })) : tab.pcs
    setAsking(null)
    if (!pcIds) return false
    await window.api.combat.init(e.id, { pcIds, placeId: tab.placeId })
  }
  return (
    <StartCombatContext.Provider value={start}>
      {children}
      {asking && <CombatPcsDialog onStart={ids => asking.resolve(ids)} onCancel={() => asking.resolve(null)} />}
    </StartCombatContext.Provider>
  )
}

/** A list's j/k (and the arrows), Enter, Ctrl+Enter and Shift+Enter, while it has focus. The lists pass their preview as `select` too: j/k show the row in Notes. */
export function listKeys(ids: string[], selected: string | undefined, select: (id: string) => void, open: (id: string) => void, ctrlOpen?: (id: string) => void, shiftOpen?: (id: string) => void) {
  return (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.metaKey) return
    const i = selected ? ids.indexOf(selected) : -1
    if (!e.ctrlKey && (e.key === 'j' || e.key === 'ArrowDown')) { e.preventDefault(); if (ids.length) select(ids[Math.min(ids.length - 1, i + 1)]) }
    else if (!e.ctrlKey && (e.key === 'k' || e.key === 'ArrowUp')) { e.preventDefault(); if (ids.length) select(ids[Math.max(0, i - 1)]) }
    else if (e.key === 'Enter' && selected && ids.includes(selected)) {
      e.preventDefault()
      if (e.ctrlKey) ctrlOpen?.(selected); else if (e.shiftKey) shiftOpen?.(selected); else open(selected)
    }
  }
}

/** Keeps the selected row in view (j/k). */
export function useScrollToSelected(box: React.RefObject<HTMLDivElement | null>, selected: string | undefined) {
  useEffect(() => { box.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(selected ?? '')}"]`)?.scrollIntoView({ block: 'nearest' }) }, [selected])
}

// ── Place ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Where the group is: its banner, its description (double click edits it), its encounter (the Location page's section:
 * the builder, and Start combat for this group here), its traps, its treasure. Its name (and key) in the title; after
 * it, the Map window (m) and its page.
 */
export function PlacePanel({ tab, folded, onFold }: { tab: PlayTabRecord; folded?: boolean; onFold?: () => void }) {
  const stored = useAdventureStore(s => s.locations.find(l => l.id === tab.placeId))
  const fold = onFold ? { folded: !!folded, onToggle: onFold, key: 'z' } : undefined
  if (!stored) return <Panel id="place" fold={fold}><div className="play-empty">This place no longer exists</div></Panel>
  return <PlaceBody key={stored.id} stored={stored} tab={tab} fold={fold} />
}

function PlaceBody({ stored, tab, fold }: { stored: Location; tab: PlayTabRecord; fold?: { folded: boolean; onToggle: () => void; key?: string } }) {
  const [place, save] = useLiveRecord(stored, 'location')
  const locations = useAdventureStore(s => s.locations)
  const treasure = usePlaceTreasure({ locationId: place.id })
  const worth = worthText(useUnfoundWorth().get(place.id))
  const open = notesOpener(tab.id)
  // The map players would see: its own, else the one holding it.
  const holder = [mapHolder(locations, place.id)].find(h => { const l = h && locations.find(x => x.id === h.holderId); return !!(l?.mapImageId || l?.mapSketch) })
  // What this tab shows players (@common/play-player: always its place's art, or its map; an event's banner until it moves).
  const events = useAdventureStore(s => s.events)
  const tabPlayer = useTabPlayer(tab.id)
  const shows = playerShows(tabPlayer, tab.placeId, locations, events)
  const aroundParty = tabPlayer?.fit === 'party'
  const showsMap = !!holder && shows.map === holder.holderId
  // Shown to players or hidden (moving active PCs here reveals it, main's `revealedByMove`): state, so Play may change it. Not the top level, which has no pin.
  const isRoot = useAdventureStore(s => s.adventure?.rootLocationId) === place.id || !place.parentId
  const hiddenTitle = placeRevealTitle(place.revealed, tab.pcs.length > 0)
  // One fixed order (2026-12-01): pop-out, its page, the Map window, the map on the Player window, the reveal (none at the top level: last, so it leaves no gap).
  return (
    <Panel id="place" fold={fold} right={<PlaceSteps tab={tab} />}
      title={<><RefName name={place.name || 'Unnamed location'} refKey={placeKey(place, locations) || undefined} />{tab.blockId && <span className="play-muted play-place-block"> · {BLOCK_NAME}</span>}</>}
      actions={<>
        <button className="sb-icon-btn play-place-page" aria-label="Open its page" title="Locations page" onClick={() => openPlace(place.id)}><Icon name="arrow-right" /></button>
        <button className="sb-icon-btn play-map-open" aria-label="Map window" title="Map window (m)" onClick={() => usePlayStore.getState().pop('map')}><Icon name="map" /></button>
        <button className="sb-icon-btn play-place-show-map" aria-label="Map on Player window" aria-pressed={showsMap} disabled={!holder}
          title={!holder ? 'No map' : showsMap ? 'Map on Player window (click: art)' : 'Map on Player window'}
          onClick={() => { if (holder) void window.api.play.player({ kind: 'view', view: showsMap ? 'banner' : 'map' }, tab.id) }}><Icon name="monitor-play" /></button>
        {/* How the map is framed (2026-12-02): around the party, or all; only while the map shows (else its slot, unseen). */}
        {showsMap
          ? <button className="sb-icon-btn play-place-fit" aria-label="Around the party" aria-pressed={aroundParty} title={aroundParty ? 'Around the party (click: all)' : 'Around the party'}
              onClick={() => toggleFit(tab.id, !aroundParty)}><Icon name="locate" /></button>
          : <span className="sb-icon-btn play-place-fit-slot" aria-hidden="true" style={{ visibility: 'hidden' }}><Icon name="locate" /></span>}
        {/* Its icon the state (eye: shown, eye-off: hidden), no pressed tint: one reveal pattern. */}
        {!isRoot && <button className="sb-icon-btn play-place-hidden" aria-label={hiddenTitle} title={hiddenTitle}
          onClick={() => save({ revealed: place.revealed ? undefined : true })}><Icon name={place.revealed ? 'eye' : 'eye-off'} /></button>}
      </>}>
      <EntityOpenContext.Provider value={open}>
        <TabCombat tab={tab}>
          {/* Without a description, Place is its title bar and facts (written on its page). */}
          {!!place.description?.trim() && <Description className="location-summary-prose play-place-notes" value={place.description} onChange={description => save({ description })} />}
          <div className="play-sections">
            <EncounterSection location={place} editing={false} />
            {!!place.traps?.length && (
              <div className="stat-block-4e play-traps">
                <SectionHeader title="Traps" />
                <LocationTraps location={place} onLocation={save} editing={false} />
              </div>
            )}
            {treasure.length > 0 && (
              <div className="stat-block-4e play-treasure">
                <SectionHeader title="Treasure">{worth && <span className="play-section-right" title="Not yet found">{worth}</span>}</SectionHeader>
                <TreasureList place={{ locationId: place.id }} selectedId={null} onSelect={() => {}} />
              </div>
            )}
          </div>
        </TabCombat>
      </EntityOpenContext.Provider>
    </Panel>
  )
}

/**
 * The previous / next place by key on the map holding the tab's place (`keyNeighbours`: its keyed siblings in key order,
 * a best guess at where the group goes next), at the right end of Place's title bar: a click (`,` / `.`) moves the group
 * there (a tab with no PCs goes there itself, play-actions `stepPlace`). Fixed slots (2026-12-01): two columns of one
 * width, so at an end (or without a key) the missing one's slot stays, unseen, and the other doesn't shift.
 */
function PlaceSteps({ tab }: { tab: PlayTabRecord }) {
  const locations = useAdventureStore(s => s.locations)
  const { prev, next } = keyNeighbours(locations, tab.placeId)
  // Each names where it goes ("Old Chapel (H3)"): the DM clicks it knowing where (2026-12-01).
  const step = (dir: -1 | 1, to: Location | undefined) => {
    const side = dir < 0 ? 'prev' : 'next'
    if (!to) return <span className={`play-place-step-slot play-place-${side}-slot`} aria-hidden="true" />
    const label = placeLabel(to, locations)
    return (
      <button className={`play-place-step play-place-${side}`} aria-label={label} title={`${label} (${dir < 0 ? ',' : '.'})`}
        onClick={() => stepPlace(tab, to.id)}>
        {dir < 0 && <Icon name="chevron-left" />}<span className="play-place-step-name">{label}</span>{dir > 0 && <Icon name="chevron-right" />}
      </button>
    )
  }
  // On a block (a passage) the keyed places are no guess at where it goes: its exits are (the map's arrows, Nearby).
  if (tab.blockId) return <span className="play-place-steps play-place-slots">{step(-1, undefined)}{step(1, undefined)}</span>
  if (!prev && !next) return null
  return <span className="play-place-steps play-place-slots">{step(-1, prev)}{step(1, next)}</span>
}

/** The focused tab's previous (-1) or next (1) place by key (`,` and `.` on Play): as the Place panel's chevrons. */
export function stepFocusedPlace(dir: -1 | 1) {
  const p = usePlayStore.getState()
  const tab = p.tabs.find(t => t.id === p.focused) ?? p.tabs[0]
  if (!tab || tab.blockId) return
  const n = keyNeighbours(useAdventureStore.getState().locations, tab.placeId)
  const to = dir < 0 ? n.prev : n.next
  if (to) stepPlace(tab, to.id)
}

/** Links in the dashboard only show things: an NPC, an event, a place or a PC in this tab's Notes (play-actions `openEvent`); anything else opens its page. */
export function notesOpener(tabId: string) {
  return (kind: string, id: string) => {
    if (kind !== 'npc' && kind !== 'event' && kind !== 'location' && kind !== 'pc') return false
    if (kind === 'event') openEvent(tabId, id)
    else usePlayStore.getState().openNotes(tabId, { kind: kind === 'location' ? 'place' : kind, id })
    return true
  }
}

// ── Events ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Done, or not: saved at once (Ctrl+Z on Play puts it back). */
export const setDone = (ev: StoryEvent, done: boolean) => {
  const now = useAdventureStore.getState().events.find(e => e.id === ev.id) ?? ev
  return window.api.entity.save('event', { ...now, done: done || undefined, updatedAt: new Date().toISOString() })
}

/**
 * What can happen here, in bands (@common/play tabEvents): Here (its Where is this place), Pulled in (marked, × lets
 * one go), Around (in a place holding this one, named muted at the right), Next (a "leads to" link away from one of those or the event open in Notes), Nearby (at a Nearby place,
 * named muted at the right). Each row: number, name (its When), where (Around, Nearby), its encounter's level and difficulty, Done.
 */
export function EventsPanel({ tab }: { tab: PlayTabRecord }) {
  const facts = useTabFacts(tab)
  const view = useTabView(tab.id)
  const locations = useAdventureStore(s => s.locations)
  const box = useRef<HTMLDivElement>(null)
  useScrollToSelected(box, view.event)
  if (!facts) return null
  const ids = facts.events.map(r => r.event.id)
  const bands = EVENT_BANDS.filter(b => facts.events.some(r => r.band === b.band))
  // In this tab's Notes, wherever it happens (play-actions `openEvent`), as a preview (a click, Enter, j/k).
  const open = (id: string) => openEvent(tab.id, id, true)
  const letGo = (id: string) => usePlayStore.getState().patchTab(tab.id, { pulled: (tab.pulled ?? []).filter(x => x !== id) })
  // The place an Around or Nearby event happens at: its name and key ("Sitting Room (A8)"), a place directly inside this one its name alone.
  const name = (id: string, inside: boolean) => {
    const l = locations.find(x => x.id === id)
    if (!l) return '?'
    return inside ? l.name || 'Unnamed location' : placeLabel(l, locations)
  }
  const BAND_TIPS: Record<string, string> = { here: 'Happens here', pulled: 'Pulled into this tab', around: 'Happens in a place holding this one', next: 'Next in the story: linked to an event here, pulled in or open in Notes', nearby: 'Happens at a nearby place' }
  return (
    <Panel id="events" right={<span title="Click shows one in Notes; j / k move">{ids.length}</span>} bodyRef={box} onKeyDown={listKeys(ids, view.event, open, open)}>
      {!ids.length && <div className="play-empty" title="Events are listed when they happen here or at a nearby place, or follow one of those in the story; the quick search (/) pulls one in">Nothing here</div>}
      {/* The columns named once (labels stay out of the cells): Lvl is its encounter's level and difficulty. */}
      {ids.length > 0 && <div className="sb-columns play-event-columns">
        <span className="play-event-number" title="Its number in its Part">#</span>
        <span title="The event (its When after it)">Event</span>
        <span />
        <span className="play-encounter-head" title="Its encounter's level and difficulty (a skill challenge: the mountain)">Lvl</span>
        <span className="play-cell" title="Done"><Icon name="check" label="Done" /></span>
        <span />
      </div>}
      <div className="play-rows" role="list">
        {bands.map(b => <div key={b.band} className={`play-event-band play-event-band-${b.band}`}>
        <Band>{b.label}</Band>
        <div className="striped-rows">
        {facts.events.filter(r => r.band === b.band).map(({ event: e, at, atKind, pulled, band }) => (
          <div key={e.id} role="listitem" data-row={e.id} className={`sb-list-row play-row play-event${e.done ? ' done' : ''}`} aria-selected={view.event === e.id}
            title={[eventLabel(e), BAND_TIPS[band], at && `${band === 'around' ? 'in' : 'at'} ${name(at, atKind === 'inside')}`, e.when && `When: ${e.when}`].filter(Boolean).join(' · ')}
            onClick={() => open(e.id)}>
            <span className="play-event-number">{e.number}</span>
            <span className="play-event-name">
              {pulled && <span className="play-pulled" title="Pulled into this tab"><Icon name="arrow-down-to-line" label="Pulled in" /></span>}
              {e.name || 'Unnamed event'}
              {e.when && <span className="play-muted play-when"> · {e.when}</span>}
            </span>
            <span className="play-event-at">{at && name(at, atKind === 'inside')}</span>
            <EventEncounter eventId={e.id} />
            <span className="play-cell" onClick={x => x.stopPropagation()} onDoubleClick={x => x.stopPropagation()}>
              <input type="checkbox" className="play-done" checked={!!e.done} aria-label="Done" title={e.done ? 'Done (click to undo)' : 'Done'} onChange={() => void setDone(e, !e.done)} />
            </span>
            <span className="play-cell" onDoubleClick={x => x.stopPropagation()}>
              {pulled && <button className="play-icon-btn play-let-go" aria-label="Let it go" title="Let it go (out of this tab)" onClick={x => { x.stopPropagation(); letGo(e.id) }}><Icon name="x" /></button>}
            </span>
          </div>
        ))}
        </div>
        </div>)}
      </div>
    </Panel>
  )
}

/**
 * An event's encounter at a glance, in the Lvl column (its header names it: no label in the cell): its level and a dot
 * in its difficulty's color; a skill challenge standing alone its level and a mountain icon (the sidebar's climber).
 */
function EventEncounter({ eventId }: { eventId: string }) {
  const xp = useEncounterXp()
  const party = useParty()
  const f = useEncounterFacts({ eventId }, xp, party)
  if (!f) return <span />
  return (
    <span className="play-encounter" title={f.target != null ? `${targetText(f.target)}${f.difficulty ? `, ${f.difficulty.label}` : ''}` : `${f.alone ? 'Skill challenge' : 'Encounter'}${f.level != null ? `: level ${f.level}` : ''}${f.difficulty ? `, ${f.difficulty.label}` : ''}${f.encounter.done ? ' (done)' : ''}`}>
      {/* A target's (nothing in it yet, @common/rules/encounter-target): a hollow dot, as its pill is. */}
      {f.alone ? <Icon name="mountain" label="Skill challenge" /> : f.difficulty && <span className={`play-dot${f.target != null ? ' target' : ''}`}
        style={f.target != null ? { border: `1.5px solid ${f.difficulty.color}`, background: 'transparent', boxSizing: 'border-box' } : { background: f.difficulty.color }} />}
      <span className="play-encounter-level">{f.level ?? ''}</span>
    </span>
  )
}

/** Each place button keeps at least this width before the last ones go into "+N". */
const EVENT_PLACE_MIN = 64

/**
 * At the right end of an event's title bar on Play: a button per place its Where names other than the tab's place,
 * styled as Place's previous / next place ("Mill (H4)", faintly bordered, truncating): a click moves the tab's group
 * there as those do (play-actions `stepPlace`: history, the Player window, the arrival rule; a tab with no PCs goes
 * there itself). The DM moves the group; opening an event never does (2026-12-01). The event's name truncates first,
 * then these; when they would get narrower than EVENT_PLACE_MIN, the last ones go into a "+N" menu.
 */
function EventPlaces({ tab, event }: { tab: PlayTabRecord; event: StoryEvent }) {
  const locations = useAdventureStore(s => s.locations)
  const places = whereOf(event, locations).filter(id => id !== tab.placeId).flatMap(id => locations.filter(l => l.id === id))
  const box = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(0)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  // How many fit, for this header width and these places (all again when either changes, then one fewer while one is too narrow).
  const sig = `${width}|${places.map(l => l.id).join()}`
  const [fit, setFit] = useState({ sig, n: places.length })
  const n = fit.sig === sig ? Math.min(fit.n, places.length) : places.length
  useEffect(() => {
    const header = box.current?.parentElement
    if (!header) return
    const win = header.ownerDocument.defaultView ?? window
    const ro = new win.ResizeObserver(() => setWidth(Math.round(header.clientWidth)))
    ro.observe(header)
    return () => ro.disconnect()
  }, [places.length > 0])
  useLayoutEffect(() => {
    const narrow = [...(box.current?.querySelectorAll<HTMLElement>('.play-event-place') ?? [])].some(b => {
      const name = b.querySelector<HTMLElement>('.play-place-step-name')
      return b.getBoundingClientRect().width < EVENT_PLACE_MIN && !!name && name.scrollWidth > name.clientWidth
    })
    if (n > 1 && narrow) setFit({ sig, n: n - 1 })
    else if (fit.sig !== sig) setFit({ sig, n })
  })
  if (!places.length) return null
  const go = (id: string) => stepPlace(tab, id)
  const rest = places.slice(n)
  return (
    <span ref={box} className="play-place-steps play-event-places">
      {places.slice(0, n).map(l => {
        const label = placeLabel(l, locations)
        return <button key={l.id} className="play-place-step play-event-place" data-id={l.id} aria-label={label} title={label} onClick={() => go(l.id)}>
          <Icon name="map-pin" /><span className="play-place-step-name">{label}</span>
        </button>
      })}
      {rest.length > 0 && <button className="play-place-step play-event-places-more" aria-haspopup="menu" aria-expanded={!!menu} aria-label={`${rest.length} more places`}
        title={rest.map(l => placeLabel(l, locations)).join(', ')}
        onMouseDown={e => e.stopPropagation()}
        onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu(m => m ? null : { x: r.left, y: r.bottom + 4 }) }}>+{rest.length}</button>}
      {menu && <Menu x={menu.x} y={menu.y} label="Places" onClose={() => setMenu(null)}
        items={rest.map((l): MenuItem => ({ label: placeLabel(l, locations), icon: 'map-pin', className: 'play-event-place-item', onSelect: () => go(l.id) }))} />}
    </span>
  )
}

// ── Notes ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Each kind of note's icon (the Pinned menu). */
export const NOTE_ICONS: Record<NotesEntry['kind'], string> = { event: 'zap', npc: 'user', place: 'landmark', pc: 'user-round', creature: 'swords' }

/** A note's short name: an event's number and name, an NPC's or PC's name, a place's name and key, a creature's row name. */
export function useNoteName(entry: NotesEntry | undefined): string {
  const events = useAdventureStore(s => s.events)
  const npcs = useAdventureStore(s => s.npcs)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const locations = useAdventureStore(s => s.locations)
  const encounter = useAdventureStore(s => entry?.kind === 'creature' ? s.encounters.find(e => e.id === entry.id.slice(0, entry.id.lastIndexOf(':'))) : undefined)
  const index = entry?.kind === 'creature' ? Number(entry.id.slice(entry.id.lastIndexOf(':') + 1)) : -1
  const row = encounter?.creatures[index]
  const rows = useMemo(() => row ? [row] : [], [row])
  const previews = useRowPreviews(rows)
  if (!entry) return ''
  switch (entry.kind) {
    case 'event': { const e = events.find(x => x.id === entry.id); return e ? eventLabel(e) : 'Missing event' }
    case 'npc': return npcs.find(x => x.id === entry.id)?.name || 'Unnamed NPC'
    case 'pc': return pcs.find(x => x.id === entry.id)?.name || 'Unnamed PC'
    case 'place': { const l = locations.find(x => x.id === entry.id); return l ? placeLabel(l, locations) : 'Missing place' }
    case 'creature': { const p = previews?.[0]; return row && p ? encounterRowName(row, p) : row?.overrideName || 'Creature' }
  }
  return ''
}

const NoteName = ({ entry }: { entry: NotesEntry }) => <>{useNoteName(entry)}</>

/**
 * What a note shows, for a tab (its links, Start combat and the map pin act for it): the event in its pane, an NPC's
 * pane, a place opened for reference, a creature's stat block, a PC's sheet; each for viewing (Play is: no editing
 * controls, its page by its arrow, shared/view-only.tsx). `body` is the note; `back` calls `onBack`.
 * `hosted`: it shows as a pane of its own (one with a title bar), which the panel shows as itself; else a message.
 */
function useNoteView(tab: PlayTabRecord | undefined, entry: NotesEntry | undefined, onBack: () => void, open: (kind: string, id: string) => boolean) {
  const events = useAdventureStore(s => s.events)
  const back = onBack
  const event = entry?.kind === 'event' ? events.find(e => e.id === entry.id) : undefined
  const exists = useAdventureStore(s => entry?.kind === 'npc' ? s.npcs.some(n => n.id === entry.id) : entry?.kind === 'place' ? s.locations.some(l => l.id === entry.id) : true)
  // Creatures and PCs always draw a title bar (a missing one says so under it).
  const hosted = !!entry && exists && (entry.kind !== 'event' || !!event)
  const moveHere = tab && entry?.kind === 'place' && entry.id !== tab.placeId && tab.pcs.length > 0 && (
    <button className="sb-icon-btn play-move-here" aria-label="Move here" title="Move here (Ctrl+Enter)" onClick={() => moveGroup(tab, entry.id)}><Icon name="map-pin" /></button>
  )
  const note = !entry ? <div className="play-empty" title="Click an event, a place in Nearby, someone in Cast or a PC in Party; links in it show here">Nothing open</div>
    : entry.kind === 'npc' ? <NpcPane key={entry.id} id={entry.id} onGone={onBack} />
    : entry.kind === 'creature' ? <CreatureBlock key={entry.id} id={entry.id} tabId={tab?.id} />
    : entry.kind === 'pc' ? <PcBlock key={entry.id} id={entry.id} tabId={tab?.id} />
    : entry.kind === 'place' ? <PlaceReference key={entry.id} id={entry.id} onOpen={id => openPlace(id)} actions={moveHere} />
    : !event ? <div className="play-empty">This event no longer exists</div>
    : <EventPane key={event.id} event={event} onGo={id => open('event', id)} onMenu={() => {}} places={tab && <EventPlaces tab={tab} event={event} />} />
  const body = <EntityOpenContext.Provider value={open}>{tab ? <TabCombat tab={tab}>{note}</TabCombat> : note}</EntityOpenContext.Provider>
  return { body, back, hosted }
}

/**
 * The event opened (its pane, as the Story page's: Done, its menu, Where, Leads to…), an NPC's pane, a place opened
 * for reference (its summary, with the map pin that moves the group there), or someone opened from Cast or the stage
 * (an NPC's pane, a creature's stat block, a PC's sheet; a creature or PC with its stage toggle). Links in it only
 * show things here; Esc (or the back arrow) steps back. Its title bar, one fixed order in every note (2026-12-01): Back
 * at its left edge, before the note's name; then the pop-out icon (this note in a window of its own, which stays on it),
 * the note's "Open its page" arrow, the pin (pinned notes are every tab's) and right after it Pinned (▾: a menu of the
 * pinned notes, then this tab's recently viewed: Alt+1-9 shows the nth pinned), then the note's own icons. Showing a
 * note, it shows it as itself: the note's title bar is the panel's (no pane in pane); with nothing open, "Notes".
 */
export function NotesPanel({ tab }: { tab: PlayTabRecord }) {
  const view = useTabView(tab.id)
  const top = view.notes[view.notes.length - 1]
  const pins = usePins()
  const [pinMenu, setPinMenu] = useState<{ x: number; y: number } | null>(null)
  const note = useNoteView(tab, top, () => usePlayStore.getState().backNotes(tab.id), notesOpener(tab.id))
  const pinned = !!top && pins.some(p => sameNote(p, top))
  return (
    <Panel id="notes" hosted={note.hosted} popout={{ onClick: () => top && usePlayStore.getState().popNote(top), disabled: !top, title: 'Pop out' }}
      lead={view.notes.length > 0 && <span className="sb-header-actions play-notes-lead"><button className="sb-icon-btn play-notes-back" aria-label="Back" title="Back (Esc)" onClick={note.back}><Icon name="arrow-left" /></button></span>}
      actions={<span className="play-pin-split">
      <button className="sb-icon-btn play-notes-pin" aria-pressed={pinned} aria-label={pinned ? 'Unpin' : 'Pin'} disabled={!top}
        title={pinned ? 'Pinned (click: unpin)' : 'Pin'} onClick={() => top && void togglePinned(top)}><Icon name="pin" /></button>
      <button className="sb-icon-btn play-notes-pinned" aria-label="Pinned" aria-haspopup="menu" aria-expanded={!!pinMenu}
        title="Pinned and recent (Alt+1-9)"
        onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setPinMenu(m => m ? null : { x: r.left, y: r.bottom + 4 }) }}><Icon name="chevron-down" /></button>
    </span>}
      onKeyDown={e => {
        if (e.defaultPrevented) return
        if (e.key === 'Escape') { handle(e); note.back() }
        // A place opened for reference: Ctrl+Enter moves the group there.
        else if (e.key === 'Enter' && e.ctrlKey && top?.kind === 'place') { e.preventDefault(); moveGroup(tab, top.id) }
      }}>
      <div className="play-notes-body" data-notes={top ? `${top.kind}:${top.id}` : ''}>{note.body}</div>
      {pinMenu && <PinnedMenu x={pinMenu.x} y={pinMenu.y} pins={pins} recent={(view.recent ?? []).filter(r => !sameNote(r, top) && !pins.some(p => sameNote(p, r)))}
        onOpen={entry => usePlayStore.getState().openNotes(tab.id, entry)} onClose={() => setPinMenu(null)} />}
    </Panel>
  )
}

/** How many recently viewed notes the Pinned menu lists. */
const RECENT_IN_MENU = 5

/**
 * The Pinned menu: the pinned notes (icon by kind, short name; × or Delete unpins, the menu staying open), then, past a
 * rule, the tab's recently viewed notes, newest first. Choosing one shows it in Notes. j/k or the arrows, Enter.
 */
function PinnedMenu({ x, y, pins, recent, onOpen, onClose }: { x: number; y: number; pins: NotesEntry[]; recent: NotesEntry[]; onOpen: (entry: NotesEntry) => void; onClose: () => void }) {
  const items: MenuItem[] = [
    ...(pins.length ? pins.map((p, i) => ({
      label: <NoteName entry={p} />, icon: NOTE_ICONS[p.kind], hint: i < 9 ? `Alt+${i + 1}` : undefined, className: 'play-pin-item',
      onSelect: () => onOpen(p), onRemove: () => void unpinNote(p), removeLabel: 'Unpin',
    } as MenuItem)) : [{ label: 'Nothing pinned', icon: 'pin', title: 'The pin in the Notes title bar pins what it shows', className: 'play-pin-none' }]),
    ...recent.slice(0, RECENT_IN_MENU).map((r, i) => ({
      label: <NoteName entry={r} />, icon: NOTE_ICONS[r.kind], separated: i === 0, className: 'play-recent-item', title: 'Recently viewed in this tab',
      onSelect: () => onOpen(r),
    } as MenuItem)),
  ]
  return <Menu x={x} y={y} label="Pinned" items={items} onClose={onClose} />
}

/**
 * A note in a window of its own (PlayPopouts.tsx): it stays on its note. Its links, Start combat and the map pin act for
 * the focused tab (a link shows in that tab's Notes).
 */
export function NoteWindowBody({ entry, onGone }: { entry: NotesEntry; onGone: () => void }) {
  const tabs = usePlayStore(s => s.tabs)
  const focused = usePlayStore(s => s.focused)
  const tab = tabs.find(t => t.id === focused) ?? tabs[0]
  const open = (kind: string, id: string) => tab ? notesOpener(tab.id)(kind, id) : false
  const note = useNoteView(tab, entry, onGone, open)
  return (
    <div className="play-note-window" data-note={`${entry.kind}:${entry.id}`}>
      {note.body}
    </div>
  )
}

// ── Nearby ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const NEARBY_ICONS: Record<NearbyKind, string> = { 'came-from': 'undo-2', exit: 'door-open', connection: 'link', inside: 'layers', linked: 'file-text', npc: 'user', map: 'map' }

/** The Move PCs ▸ submenu, as the Location page's: All PCs, then each PC not there with where they are. */
export function movePcsItems(placeId: string, pcs: { id: string; name: string; color?: string; locationId?: string }[], locations: Location[]): MenuItem[] {
  const away = pcs.filter(pc => pc.locationId !== placeId)
  const where = (pc: { locationId?: string }) => { const l = pc.locationId ? locations.find(x => x.id === pc.locationId) : undefined; return l ? placeLabel(l, locations) : undefined }
  if (!away.length) return []
  return [{
    label: 'Move PCs', icon: 'users', title: 'Double click: all PCs', onDoubleClick: () => void movePcs(pcs.map(pc => pc.id), placeId),
    submenu: [
      { label: 'All PCs', icon: 'users', onSelect: () => void movePcs(pcs.map(pc => pc.id), placeId) },
      ...away.map((pc, i): MenuItem => ({ label: pc.name || '?', dot: pc.color ?? 'var(--muted)', hint: where(pc) ? `in ${where(pc)}` : undefined, separated: i === 0, onSelect: () => void movePcs([pc.id], placeId) })),
    ],
  }]
}

/**
 * Where the group can go: Came from first (the place it left last; earlier ones behind the history icon), then the
 * exits of the room or block it stands in on a battle map (blocks read "Passage": a click only selects one), the
 * connections, the places inside, those the notes link, where the cast's NPCs are, and the neighbours on the
 * same map. The map pin in each row (or Ctrl+Enter) moves the group there; a click (or Enter, j/k) shows it in Notes
 * for reference; a right click, Move PCs ▸.
 */
export function NearbyPanel({ tab }: { tab: PlayTabRecord }) {
  const facts = useTabFacts(tab)
  const view = useTabView(tab.id)
  const locations = useAdventureStore(s => s.locations)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const active = pcs.filter(isActivePc)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const [hover, setHover] = useState<{ id: string; rect: DOMRect } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  useScrollToSelected(box, view.nearby)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const kind = entityKind('location')
  const hoverInfo = kind?.useInfo(hover?.id ?? '')
  if (!facts) return null
  const rows = facts.nearby
  const ids = rows.map(r => r.id)
  const rowOf = (id: string) => rows.find(r => r.id === id)
  const select = (id: string) => usePlayStore.getState().setView(tab.id, { nearby: id })
  // A block (a passage) has nothing to show in Notes: a click only selects it.
  const open = (id: string) => { select(id); if (!rowOf(id)?.block) usePlayStore.getState().openNotes(tab.id, { kind: 'place', id }, true) }
  const moveTo = (s: Spot) => moveGroup(tab, s.placeId, s.blockId)
  const move = (id: string) => { const r = rowOf(id); if (r) moveTo(nearbySpot(r)) }
  const group = tab.pcs.map(id => pcs.find(p => p.id === id)?.name || '?').join(', ')
  const earlier = facts.history.slice(1)
  const label = (s: Spot) => { const l = locations.find(x => x.id === s.placeId); return s.blockId ? `${BLOCK_NAME} · ${l?.name || '?'}` : l ? placeLabel(l, locations) : '?' }
  const rowMenu = (r: NearbyRow, x: number, y: number) => setMenu({ x, y, items: r.block
    ? [...(tab.pcs.length ? [{ label: `Move ${group}`, icon: 'map-pin', hint: 'Ctrl+Enter', onSelect: () => move(r.id) } as MenuItem] : [])]
    : [
      { label: 'Open', icon: 'file-text', hint: 'Enter', title: 'Show it in Notes for reference: nobody moves', onSelect: () => open(r.id) },
      ...(tab.pcs.length ? [{ label: `Move ${group}`, icon: 'map-pin', hint: 'Ctrl+Enter', onSelect: () => move(r.id) } as MenuItem] : []),
      ...movePcsItems(r.id, active, locations),
      ...moveNpcsItems(r.id, useAdventureStore.getState().npcs, locations),
    ] })
  const Card = kind?.Card
  const groups = NEARBY_GROUPS.filter(g => g.kind !== 'came-from' && rows.some(r => r.kind === g.kind))
  const row = (r: (typeof rows)[number]) => {
    const l = locations.find(x => x.id === (r.block?.placeId ?? r.id))
    const block = r.block && l?.mapBlocks?.find(b => b.id === r.block!.blockId)
    const here = active.filter(p => r.block ? p.locationId === r.block.placeId && p.blockId === r.block.blockId : p.locationId === r.id && !p.blockId)
    const shown = block ? !!block.revealed : !!l?.revealed
    return (
      <div key={r.id} role="listitem" data-row={r.id} className={`sb-list-row play-row play-nearby-row play-nearby-${r.kind}${r.block ? ' play-nearby-block' : ''}`} aria-selected={view.nearby === r.id}
        title={r.block ? [`${BLOCK_NAME} on the map of ${l?.name || '?'}`, ...r.why].join(' · ') : r.why.join(' · ')}
        onClick={() => open(r.id)}
        onContextMenu={e => { e.preventDefault(); rowMenu(r, e.clientX, e.clientY) }}
        onMouseEnter={e => { if (r.block) return; const rect = e.currentTarget.getBoundingClientRect(); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setHover({ id: r.id, rect }), 400) }}
        onMouseLeave={() => { window.clearTimeout(timer.current); setHover(null) }}>
        <span className="play-row-icon"><Icon name={NEARBY_ICONS[r.kind]} /></span>
        <span className="play-nearby-name">
          {r.kind === 'came-from' && <span className="play-muted">Came from: </span>}
          {r.block ? BLOCK_NAME : l ? <RefName name={l.name || 'Unnamed location'} refKey={placeKey(l, locations) || undefined} /> : '?'}
          {r.kind !== 'came-from' && r.why[0] !== NEARBY_GROUPS.find(g => g.kind === r.kind)?.label && r.why[0] !== 'Exit' && <span className="play-muted"> · {r.why[0]}</span>}
        </span>
        <span className="party-chips-inline">{here.map(pc => <PcChip key={pc.id} pc={{ id: pc.id, name: pc.name || '?', color: pc.color, imageId: pc.tokenImageId, inside: false }} />)}</span>
        <span className="play-cell">{(block || l) && !shown && <span className="play-hidden" title="Hidden from players"><Icon name="eye-off" label="Hidden" /></span>}</span>
        <span className="play-cell">
          {tab.pcs.length > 0 && <button className="play-icon-btn play-move" aria-label="Move here" title={`Move ${group} here (Ctrl+Enter)`}
            onClick={e => { e.stopPropagation(); move(r.id) }} onDoubleClick={e => e.stopPropagation()}><Icon name="map-pin" /></button>}
        </span>
      </div>
    )
  }
  return (
    <Panel id="nearby"
      actions={<button className="sb-icon-btn play-history" aria-label="Where they were" aria-haspopup="menu" disabled={!earlier.length}
        title={earlier.length ? 'Where this group was before, newest first' : 'Nowhere earlier'}
        onMouseDown={e => e.stopPropagation()}
        onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4, items: earlier.map(s => s.blockId
          ? { label: label(s), icon: 'map-pin', title: 'Select it in Nearby when listed (the map pin there moves them)', onSelect: () => select(nearbyId(s)) }
          : { label: label(s), icon: 'map-pin', title: 'Show it in Notes (the map pin there moves them)', onSelect: () => open(s.placeId) }) }) }}>
        <Icon name="rotate-ccw-clock" /></button>}
      bodyRef={box} onKeyDown={listKeys(ids, view.nearby, open, open, move)}>
      {!rows.length && <div className="play-empty">Nowhere nearby</div>}
      <div className="play-rows" role="list">
        {rows.filter(r => r.kind === 'came-from').length > 0 && <div className="striped-rows">{rows.filter(r => r.kind === 'came-from').map(row)}</div>}
        {groups.map(g => <div key={g.kind}>
          <Band>{g.label}</Band>
          <div className="striped-rows">{rows.filter(r => r.kind === g.kind).map(row)}</div>
        </div>)}
      </div>
      {menu && <Menu x={menu.x} y={menu.y} label="Place" items={menu.items} onClose={() => setMenu(null)} />}
      {hover && Card && hoverInfo && box.current && (
        <HoverCard anchor={hover.rect} beside>
          <div className="sb-header"><span className="sb-name"><RefName name={hoverInfo.name} refKey={hoverInfo.refKey} /></span><span style={{ fontWeight: 'normal' }}>Location</span></div>
          <Card info={hoverInfo} />
        </HoverCard>
      )}
    </Panel>
  )
}

// ── Cast ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A Cast row's key, also who it is on the stage (@common/play-player `StageWho`). */
const castKey = (r: CastRow) => r.kind === 'creature' ? `creature:${r.encounterId}:${r.index}` : `${r.kind}:${r.id}`

/** Puts someone on the tab's stage (on the side with fewer people), or takes them off. */
const toggleStage = (tabId: string, who: string) => void window.api.play.player({ kind: 'stage', who }, tabId)

/** The side of the stage someone stands on (moving them there from the other, or onto the stage), or off it. */
const stageSideItems = (tabId: string, who: string, side: StageSide | undefined): MenuItem[] => [
  { label: 'Stage left', checked: side === 'left', title: 'On the left side of the stage, facing right', onSelect: () => void window.api.play.player({ kind: 'stage', who, side: 'left' }, tabId) },
  { label: 'Stage right', checked: side === 'right', title: 'On the right side of the stage, facing left', onSelect: () => void window.api.play.player({ kind: 'stage', who, side: 'right' }, tabId) },
]
const offStageItem = (tabId: string, who: string): MenuItem =>
  ({ label: 'Off stage', icon: 'x', hint: 'Shift+click', separated: true, onSelect: () => void window.api.play.player({ kind: 'unstage', who }, tabId) })

/** An NPC's name hidden from players (known as …) or revealed, everywhere at once (the stage's plate, every combat). */
const revealNpc = (id: string, revealed: boolean) => {
  const n = useAdventureStore.getState().npcs.find(x => x.id === id)
  if (n) void window.api.entity.save('npc', { ...n, nameRevealed: revealed || undefined, updatedAt: new Date().toISOString() })
}

/** Saves an NPC's state from Play (where it is going, hidden from players): play, not detail. */
const saveNpcState = (id: string, patch: Partial<Npc>) => {
  const n = useAdventureStore.getState().npcs.find(x => x.id === id)
  if (n) void window.api.entity.save('npc', { ...n, ...patch, updatedAt: new Date().toISOString() })
}

/**
 * An NPC's state in Cast's menu (play, so on Play): Move to… (a place picker), With the party (going with the tab's
 * first PC: it follows that PC from now on) or Leave the party.
 */
function castNpcItems(tab: PlayTabRecord, npc: Npc, pcName: (id: string) => string, onMoveTo: () => void): MenuItem[] {
  const lead = tab.pcs[0]
  return [
    { label: 'Move to…', icon: 'map-pin', title: 'Where they are now: pick a place (they leave this one)', onSelect: onMoveTo },
    ...(npc.with
      ? [{ label: 'Leave the party', icon: 'user-minus', title: `No longer going with ${pcName(npc.with)}`, onSelect: () => saveNpcState(npc.id, { with: undefined }) }]
      : lead ? [{ label: 'With the party', icon: 'users', title: `A companion: goes where ${pcName(lead)} goes, and fights on the party's side`, onSelect: () => saveNpcState(npc.id, { with: lead }) }] : []),
  ]
}

/**
 * A Cast row's menu: Open (in Notes), the side of the stage it stands on (or onto the stage on that side), Off stage
 * while on it, an NPC's state (`castNpcItems`), Remove from cast for an NPC added from the search (Del).
 */
const castMenu = (tabId: string, who: string, side: StageSide | undefined, remove: (() => void) | undefined, npcItems: MenuItem[] = []): MenuItem[] => [
  { label: 'Open', icon: 'file-text', hint: 'Enter', title: 'Show them in Notes', onSelect: () => openPerson(tabId, who, true) },
  ...stageSideItems(tabId, who, side).map((item, i) => i === 0 ? { ...item, separated: true } : item),
  ...(side ? [offStageItem(tabId, who)] : []),
  ...npcItems.map((item, i) => i === 0 ? { ...item, separated: true } : item),
  ...(remove ? [{ label: 'Remove from cast', icon: 'x', hint: 'Del', separated: true, title: 'Added from the search: take them out of this tab\'s cast', onSelect: remove }] : []),
]

/**
 * A portrait's menu on the stage preview: Speaking, the side it stands on, the name hidden from players (an NPC with a
 * known-as name: checked while hidden, again reveals it), Open (in Notes), Off stage.
 */
function portraitMenu(tabId: string, who: string, side: StageSide, speaking: boolean): MenuItem[] {
  const [kind, id] = who.split(':')
  const npc = kind === 'npc' ? useAdventureStore.getState().npcs.find(n => n.id === id) : undefined
  const hidden = !!npc && !!hiddenAs(npc)
  return [
    { label: 'Speaking', icon: 'message-square', checked: speaking, hint: 'Click', title: speaking ? 'Speaking (again: nobody)' : 'Make them speak', onSelect: () => void window.api.play.player({ kind: 'speak', who }, tabId) },
    ...stageSideItems(tabId, who, side).map((item, i) => i === 0 ? { ...item, separated: true } : item),
    ...(npc?.knownAs?.trim() ? [{ label: 'Name hidden', icon: 'eye-off', checked: hidden, separated: true,
      title: hidden ? `Players know them as ${npc.knownAs.trim()} (click: reveal the name)` : `Name revealed to players (click: hide it, as ${npc.knownAs.trim()})`,
      onSelect: () => revealNpc(npc.id, hidden) } as MenuItem] : []),
    { label: 'Open', icon: 'file-text', hint: 'Double click', separated: true, title: 'Show them in Notes', onSelect: () => openPerson(tabId, who) },
    offStageItem(tabId, who),
  ]
}

/** A row's token, with its stage slot as a badge at its bottom left while it is on stage. */
function StageToken({ slot, children }: { slot: number; children: React.ReactNode }) {
  return (
    <span className="play-token">
      {children}
      {slot >= 0 && <span className="play-slot-no" title={`On stage, slot ${slot + 1} (${slot + 1}: speaking, Shift+${slot + 1}: off)`}>{slot + 1}</span>}
    </span>
  )
}


/**
 * Who is in the scene: NPCs (here, linked in the notes, in the encounter, added), the encounter's creatures, this group's
 * PCs, then their companions (a band of their own). Columns: token (with its stage slot as a badge while on stage), name (and the name players
 * know), and at the right, muted, why it is there ("Here", "In Cellar"; 2026-12-01: no attitude, the pane has it); no icons (the
 * reveal and speaking are the stage portraits', a right click there). Shift+click (or Shift+Enter) puts someone on the
 * tab's stage or takes them off, as a double click does. A click (or Enter, j/k) shows them in Notes (an NPC's pane, a creature's stat block, a
 * PC's sheet; Esc there steps back), the list staying. A right click: Open, Stage left / right, Off stage, Remove from
 * cast (an NPC added from the search; Del with its row selected).
 */
export function CastPanel({ tab }: { tab: PlayTabRecord }) {
  const facts = useTabFacts(tab)
  const view = useTabView(tab.id)
  const npcs = useAdventureStore(s => s.npcs)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const encounters = useAdventureStore(s => s.encounters)
  const { stage, sides } = useStage(tab.id)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  // Move to…: the NPC being moved, its place picked in a dialog.
  const [moving, setMoving] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useScrollToSelected(box, view.cast)
  const pcName = (id: string) => pcs.find(p => p.id === id)?.name || 'a PC'
  const fights = facts?.fights ?? []
  if (!facts) return null
  const rows = facts.cast
  const ids = rows.map(castKey)
  const select = (key: string) => usePlayStore.getState().setView(tab.id, { cast: key })
  const open = (key: string) => openPerson(tab.id, key, true)
  const remove = (id: string) => usePlayStore.getState().patchTab(tab.id, { cast: (tab.cast ?? []).filter(x => x !== id) })
  // An NPC added from the search can be removed (its row's menu, or Del).
  const removable = (key: string) => { const r = rows.find(x => castKey(x) === key); return r?.kind === 'npc' && r.added ? () => remove(r.id) : undefined }
  const keys = listKeys(ids, view.cast, open, open, undefined, key => toggleStage(tab.id, key))
  const band = (kind: CastRow['kind'], label: string, companions = false) => {
    const these = rows.filter(r => r.kind === kind && (r.kind !== 'npc' || !!r.companion === companions))
    if (!these.length) return null
    return <div key={companions ? 'companions' : kind}>
      <Band>{label}</Band>
      <div className="striped-rows">{these.map(r => {
        const key = castKey(r)
        const slot = stage.indexOf(key)
        const common = {
          role: 'listitem', 'data-row': key, 'data-slot': slot >= 0 ? slot + 1 : undefined, 'aria-selected': view.cast === key,
          // Shift+click stages (no text selection), opening nothing; a plain click shows them in Notes.
          onMouseDown: (e: React.MouseEvent) => { if (e.shiftKey) e.preventDefault() },
          onClick: (e: React.MouseEvent) => { if (e.shiftKey) { select(key); toggleStage(tab.id, key) } else open(key) },
          // A double click stages (its first click has shown them in Notes); with Shift, its clicks did.
          onDoubleClick: (e: React.MouseEvent) => { if (!e.shiftKey) toggleStage(tab.id, key) },
          onContextMenu: (e: React.MouseEvent) => {
            e.preventDefault(); select(key)
            const n = r.kind === 'npc' ? npcs.find(x => x.id === r.id) : undefined
            setMenu({ x: e.clientX, y: e.clientY, items: castMenu(tab.id, key, slot >= 0 ? sideOf({ sides }, key) : undefined, removable(key), n ? castNpcItems(tab, n, pcName, () => setMoving(n.id)) : []) })
          },
        }
        if (r.kind === 'npc') {
          const n = npcs.find(x => x.id === r.id)
          if (!n) return null
          return (
            <div key={key} {...common} className={`sb-list-row play-row play-cast-row play-cast-npc${n.dead ? ' dead' : ''}${r.companion ? ' play-cast-companion' : ''}`}>
              <StageToken slot={slot}><CombatToken name={n.name || '?'} imageId={n.imageId} tokenImageId={n.tokenImageId} hp={1} maxHp={1} size={24} hideHpRing /></StageToken>
              <span className="play-cast-name">{n.name || 'Unnamed'} <KnownAsName of={n} className="play-known-as" /></span>
              <span className="play-cast-why">{r.why}</span>
            </div>
          )
        }
        if (r.kind === 'creature') {
          const e = encounters.find(x => x.id === r.encounterId)
          return <CreatureRow key={key} rowProps={common} why={r.why} encounter={fights.find(f => f.id === r.encounterId) ?? e} index={r.index} count={r.count} slot={slot} />
        }
        const pc = pcs.find(p => p.id === r.id)
        if (!pc) return null
        return (
          <div key={key} {...common} className="sb-list-row play-row play-cast-row play-cast-pc">
            <StageToken slot={slot}><CombatToken name={pc.name || '?'} imageId={pc.imageId} tokenImageId={pc.tokenImageId} hp={1} maxHp={1} size={24} hideHpRing={!!pc.color} solidRingColor={pc.color} /></StageToken>
            <span className="play-cast-name">{pc.name || 'Unnamed'}{pc.playerName && <span className="play-muted"> ({pc.playerName})</span>}</span>
            <span />
          </div>
        )
      })}</div>
    </div>
  }
  return (
    <Panel id="cast" right={<span title="Click shows someone in Notes; j / k move; double click, Shift+click or Shift+Enter puts someone on stage or takes them off">{rows.length}</span>} bodyRef={box}
      onKeyDown={e => {
        const r = view.cast ? removable(view.cast) : undefined
        if (e.key === 'Delete' && r && e.target === e.currentTarget) { e.preventDefault(); r() }
        else keys(e)
      }}>
      <div className="play-rows" role="list">
        {band('npc', 'NPCs')}
        {band('creature', 'Creatures')}
        {band('pc', 'PCs')}
        {band('npc', 'Companions', true)}
      </div>
      {menu && <Menu x={menu.x} y={menu.y} label="Cast" items={menu.items} onClose={() => setMenu(null)} />}
      {moving && <MoveNpcDialog npc={npcs.find(n => n.id === moving)} onClose={() => setMoving(null)} />}
    </Panel>
  )
}

/** Move to…: where an NPC is now, picked from every place (its path, searched by name or key); main keeps where it came from. */
function MoveNpcDialog({ npc, onClose }: { npc: Npc | undefined; onClose: () => void }) {
  if (!npc) return null
  return (
    <Modal title={`Move ${npc.name || 'Unnamed'} to…`} onClose={onClose} minWidth={420} maxWidth={560}>
      <PlacePicker cls="play-move-npc" chosen={npc.locationId ? [npc.locationId] : []} chosenLabel="Where they are now"
        onPick={id => { void moveNpcs([npc.id], id); onClose() }} onNone={npc.locationId ? () => { void moveNpcs([npc.id], null); onClose() } : undefined}
        noneTitle="No place" onClose={onClose} />
    </Modal>
  )
}

/** An encounter creature's row: its token, its name (as the builder names it: an override, else its creature's), its count. */
function CreatureRow({ rowProps, encounter, index, count, slot, why }: { why: string; rowProps: Record<string, unknown>; encounter: Encounter | undefined; index: number; count: number; slot: number }) {
  const previews = useRowPreviews(encounter?.creatures ?? [])
  const p = previews?.[index]
  const ec = encounter?.creatures[index]
  const name = (p && ec && encounterRowName(ec, p)) || ec?.overrideName || (previews ? 'Missing creature' : 'Loading…')
  return (
    <div {...rowProps} className="sb-list-row play-row play-cast-row play-cast-creature">
      <StageToken slot={slot}><CombatToken name={name} imageId={p?.imageId} tokenImageId={p?.tokenImageId} hp={1} maxHp={1} size={24} hideHpRing /></StageToken>
      <span className="play-cast-name">{count > 1 ? `${count}× ` : ''}{name}{p?.monster && <span className="play-muted"> · L{p.monster.level} {p.monster.role ?? ''}</span>}</span>
      <span className="play-cast-why">{why}</span>
    </div>
  )
}

/**
 * Opens someone in Cast (or on the stage) in the tab's Notes: an NPC's pane, a creature's stat block, a PC's sheet;
 * their Cast row selected. `preview`: from Cast's rows (a click, Enter, j/k), replacing a preview on top of Notes.
 */
export function openPerson(tabId: string, who: string, preview = false) {
  const p = usePlayStore.getState()
  p.setView(tabId, { cast: who })
  const at = who.indexOf(':')
  const kind = who.slice(0, at), id = who.slice(at + 1)
  if (kind === 'npc' || kind === 'pc' || kind === 'creature') p.openNotes(tabId, { kind, id }, preview)
}

/** A creature's or a PC's stage toggle in its title bar (an NPC's is its pane's monitor), for the tab (else none). */
function StageToggle({ tabId, who }: { tabId?: string; who: string }) {
  const onStage = useStage(tabId).stage.includes(who)
  if (!tabId) return null
  return <button className="sb-icon-btn play-notes-stage" aria-pressed={onStage} aria-label={onStage ? 'Take off stage' : 'Put on stage'}
    title={onStage ? 'On stage (click: off)' : 'Put on stage'} onClick={() => toggleStage(tabId, who)}><Icon name="monitor" /></button>
}

/** Notes' Back, before a note's name (its host's lead slot), for a note drawing its own title bar. */
function NoteLead() {
  const { lead } = useRecordHeaderSlots()
  return lead ? <>{lead}</> : null
}

/** A note's title bar with nothing more to show (a creature still loading or gone): its host's icons all the same. */
function BareNote({ cls, name, children }: { cls: string; name: string; children: React.ReactNode }) {
  const host = useRecordHeader()
  const { after } = useRecordHeaderSlots()
  return (
    <div className={`stat-block-4e ${cls}`}>
      <div className="sb-header"><NoteLead /><span className="sb-name">{name}</span>{(host || after) && <span className="sb-header-actions">{host}{after}</span>}</div>
      <div className="play-empty">{children}</div>
    </div>
  )
}

/**
 * An encounter creature's stat block (`id`: "<encounterId>:<row index>"), as the builder resolves its row; in its title
 * bar, in the notes' one order: its host's pop-out, its encounter in the builder, its host's pin and Pinned, its stage toggle.
 */
function CreatureBlock({ id, tabId }: { id: string; tabId?: string }) {
  const at = id.lastIndexOf(':')
  const encounter = useAdventureStore(s => s.encounters.find(e => e.id === id.slice(0, at)))
  const index = Number(id.slice(at + 1))
  const previews = useRowPreviews(encounter?.creatures ?? [])
  const { tooltip } = useGlossary()
  const host = useRecordHeader()
  const slots = useRecordHeaderSlots()
  const p = previews?.[index]
  const ec = encounter?.creatures[index]
  if (!p || !ec) return <BareNote cls="play-creature" name="Creature">{previews || !encounter ? 'Missing creature' : 'Loading…'}</BareNote>
  return (
    <div className="play-creature">
      <RecordHeaderContext.Provider value={<>{host}
        <OpenPageButton view={{ type: 'encounter', encounterId: id.slice(0, at) }} title="Encounter builder" className="play-creature-page" />
        {slots.after}<StageToggle tabId={tabId} who={`creature:${id}`} /></>}>
        <RecordHeaderSlotsContext.Provider value={{ lead: slots.lead }}>
          <Dnd4eCreatureViewer creature={kitViewCreature(p.monster, p.attribution, { id: 'selected', name: encounterRowName(ec, p) })}
            tooltip={tooltip} compendiumId={ec.compendiumId} />
        </RecordHeaderSlotsContext.Provider>
      </RecordHeaderContext.Provider>
    </div>
  )
}

/** A PC: its name and player, and its imported sheet's rows (as the PCs page shows them); its page by the arrow. */
function PcBlock({ id, tabId }: { id: string; tabId?: string }) {
  const pc = useAdventureStore(s => s.playerCharacters.find(p => p.id === id))
  const host = useRecordHeader()
  const { after } = useRecordHeaderSlots()
  if (!pc) return <BareNote cls="play-pc" name="PC">This PC no longer exists</BareNote>
  const sheet = pc.sheet
  return (
    <div className="stat-block-4e play-pc">
      <div className="sb-header">
        <NoteLead />
        <span className="sb-name" title={pc.name || 'Unnamed'}>{pc.name || 'Unnamed'}</span>
        <span className="sb-header-actions">
          {host}
          <OpenPageButton view={{ type: 'entity-list', entityType: 'player-character', id }} title="PCs page" className="play-pc-page" />
          {after}
          <StageToggle tabId={tabId} who={`pc:${id}`} />
        </span>
      </div>
      <div className="sb-row"><span>{[sheet ? sheetSubtitle(sheet) : pc.level != null ? `Level ${pc.level}` : '', pc.playerName && `played by ${pc.playerName}`].filter(Boolean).join(', ') || 'No sheet'}</span></div>
      {sheet ? <PcSheetRows sheet={sheet} /> : <div className="sb-row play-muted"><span>No sheet imported</span></div>}
    </div>
  )
}

// ── Player window ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * What players see for the focused tab (@common/play-player: each tab keeps its own, and the Player window shows the
 * focused one's), as a live miniature of the Player window (PlayerMiniature: its own components, fed the same
 * player-safe state, at its size and scaled down; while it is closed, what it would show). Over it the stage's inserts,
 * where they stand (`useStageLayout`, as on the Player window), each with its slot number: drag one to reorder. Clear
 * stage (x) is an icon in the title bar. At the right, what the tab shows (a place, a map, an event's banner), in words.
 */
export function PlayerPanel({ tab }: { tab: PlayTabRecord }) {
  const view = usePlayerView()
  const player = useTabPlayer(tab.id)
  const locations = useAdventureStore(s => s.locations)
  const place = (id: string | undefined) => { const l = id ? locations.find(x => x.id === id) : undefined; return l ? placeLabel(l, locations) : undefined }
  const events = useAdventureStore(s => s.events)
  const shows = playerShows(player, tab.placeId, locations, events)
  const map = place(shows.map)
  const shown = place(shows.banner)
  const ev = shows.event ? events.find(e => e.id === shows.event) : undefined
  const event = ev && (ev.name || 'Unnamed event')
  const what = map ? `Map: ${map}` : event ? `Event: ${event}` : shown ?? 'Nothing shown'
  const closed = view && !view.size ? 'Closed: what it would show. ' : ''
  const whatTitle = closed + (map ? `This tab shows players the map of ${map}, following the group as it moves`
    : event ? `This tab shows players the banner of the event ${event}, until the group moves (then its new place's art)`
    : shown ? `This tab shows players the art of ${shown}, following the group as it moves` : 'This tab\'s group is in no place')
  const stage = player?.stage ?? []
  return (
    <Panel id="player" right={<span className="play-player-what" data-closed={closed ? '' : undefined} title={whatTitle}>{what}</span>}
      actions={<><button className="sb-icon-btn play-player-show" aria-label="Show the Player window" title="Show the Player window (it opens if closed)"
        onClick={() => void window.api.playerWindow.show()}><Icon name="monitor" /></button>
      <button className="sb-icon-btn play-clear-stage" disabled={!stage.length} aria-label="Clear stage" title="Clear stage (x)"
        onClick={() => void window.api.play.player({ kind: 'clear-stage' }, tab.id)}><Icon name="user-x" /></button></>}>
      <div className="play-thumb" title={`${closed}What players see now. Shift+click someone in Cast to put them on stage. A portrait: click speaks, Shift+click takes off, double click opens, drag reorders (1-9 speak, Shift+1-9 off)`}>
        <PlayerMiniature view={view} overlay={size => <StagePreview tabId={tab.id} stage={stage} sides={player?.sides} speaking={player?.speaking}
          size={size} inserts={view?.scene.stage} />} />
      </div>
    </Panel>
  )
}

/** The name the DM knows someone on stage by (the real one, with the known-as name players see). */
function useStageNames() {
  const npcs = useAdventureStore(s => s.npcs)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const encounters = useAdventureStore(s => s.encounters)
  return (who: string) => {
    const [kind, id, index] = who.split(':')
    if (kind === 'npc') { const n = npcs.find(x => x.id === id); return n ? [n.name || 'Unnamed', hiddenAs(n) && `players: ${hiddenAs(n)}`].filter(Boolean).join(', ') : 'Missing NPC' }
    if (kind === 'pc') return pcs.find(x => x.id === id)?.name || 'Missing PC'
    const ec = encounters.find(e => e.id === id)?.creatures[Number(index)]
    return ec?.overrideName || ec?.knownAs || 'A creature'
  }
}

/** How long a click on the stage preview waits for a second press (a double click opens instead). */
const DOUBLE_CLICK_MS = 300

/**
 * The stage over the thumbnail: a box where each insert stands, its slot number at its foot; drag one sideways to
 * reorder (an accent line marks where it goes; Esc cancels), across the middle to move it to the other side. A click
 * makes one speak (again: nobody), Shift+click takes it off, double click opens it in Notes; a drag is never a click.
 * A right click opens its menu: Speaking, Stage left / right, Name hidden (an NPC with a known-as name), Open, Off stage.
 */
function StagePreview({ tabId, stage, sides: sideMap, speaking, size, inserts }: { tabId: string; stage: string[]; sides?: Record<string, StageSide>; speaking?: string
  /** The Player window's size, and what its stage shows (its art), so each box stands where the miniature draws its insert. */
  size: PlayerViewport; inserts?: readonly PlayerInsert[] }) {
  const box = useRef<HTMLDivElement>(null)
  const nameOf = useStageNames()
  const [drag, setDrag] = useState<{ who: string; x0: number; at: number; moved: boolean } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; who: string } | null>(null)
  const dragRef = useRef(drag)
  dragRef.current = drag
  // The click after a drag's release is the drag's, not a click. A plain click waits out a double click's second
  // press, so a double click (open) never makes someone speak and stop.
  const dragged = useRef(false)
  const clickTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(clickTimer.current), [])
  const click = (e: React.MouseEvent, who: string) => {
    if (dragged.current) { dragged.current = false; return }
    if (e.detail > 1) return
    window.clearTimeout(clickTimer.current)
    if (e.shiftKey) void window.api.play.player({ kind: 'unstage', who }, tabId)
    else clickTimer.current = window.setTimeout(() => void window.api.play.player({ kind: 'speak', who }, tabId), DOUBLE_CLICK_MS)
  }
  const open = (e: React.MouseEvent, who: string) => {
    window.clearTimeout(clickTimer.current)
    if (dragged.current) { dragged.current = false; return }
    if (!e.shiftKey) openPerson(tabId, who)
  }
  const sides = stage.map(w => sideOf({ sides: sideMap }, w))
  const shownArt = new Map((inserts ?? []).map(i => [i.key, i.imageId]))
  const lay = useStageLayout(stage.map((who, i) => ({ imageId: shownArt.get(insertKey(who)), side: sides[i], speaking: who === speaking })), size)
  // Where a dragged insert would go: its index among the others, by where their centres are; dropped across the middle
  // from where it stands, onto the side of the half it lands in.
  const others = (who: string) => lay.filter((_, j) => stage[j] !== who).map(p => p.x)
  const slotAt = (fraction: number, who: string) => others(who).filter(x => x < fraction).length
  const sideAt = (fraction: number, who: string): StageSide => {
    const i = stage.indexOf(who)
    return (lay[i].x < 0.5) !== (fraction < 0.5) ? (fraction < 0.5 ? 'left' : 'right') : sides[i]
  }
  useEffect(() => {
    if (!drag) return
    const win = box.current?.ownerDocument.defaultView ?? window
    const fraction = (clientX: number) => { const r = box.current!.getBoundingClientRect(); return (clientX - r.left) / Math.max(1, r.width) }
    const move = (e: PointerEvent) => { const d = dragRef.current; if (d) setDrag({ ...d, at: fraction(e.clientX), moved: d.moved || Math.abs(e.clientX - d.x0) > 3 }) }
    const up = (e: PointerEvent) => {
      const d = dragRef.current
      setDrag(null)
      if (!d?.moved && Math.abs(e.clientX - (d?.x0 ?? e.clientX)) <= 3) return
      dragged.current = true
      const at = fraction(e.clientX)
      const to = slotAt(at, d!.who), side = sideAt(at, d!.who)
      if (to !== stage.indexOf(d!.who) || side !== sides[stage.indexOf(d!.who)]) void window.api.play.player({ kind: 'move-insert', who: d!.who, to, side }, tabId)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setDrag(null) } }
    win.addEventListener('pointermove', move)
    win.addEventListener('pointerup', up)
    win.addEventListener('keydown', key, true)
    return () => { win.removeEventListener('pointermove', move); win.removeEventListener('pointerup', up); win.removeEventListener('keydown', key, true) }
  }, [drag?.who, stage.join(), sides.join()])
  // The drop line: between the two others the dragged one would go between.
  let line: number | undefined
  if (drag?.moved) {
    const xs = others(drag.who)
    const to = slotAt(drag.at, drag.who)
    const ws = lay.filter((_, j) => stage[j] !== drag.who).map(p => p.width)
    line = !xs.length ? undefined : to === 0 ? xs[0] - ws[0] / 2 : to >= xs.length ? xs[xs.length - 1] + ws[xs.length - 1] / 2 : (xs[to - 1] + xs[to]) / 2
  }
  return (
    <div ref={box} className="play-stage-preview">
      {stage.map((who, i) => (
        <div key={who} className={`play-insert${who === speaking ? ' speaking' : ''}${drag?.who === who && drag.moved ? ' dragging' : ''}`} data-who={who} data-slot={i + 1} data-side={sides[i]}
          title={`${i + 1}. ${nameOf(who)}${who === speaking ? ' (speaking)' : ''}, stage ${sides[i]}\nClick: speaks (${i + 1}) · Shift+click: off (Shift+${i + 1}) · Double click: open · Right click: menu (reveal the name) · Drag: reorder, across the middle: other side`}
          style={{ left: `${(lay[i].x - lay[i].width / 2) * 100}%`, width: `${lay[i].width * 100}%`, height: `${lay[i].height * 100}%`, bottom: `${lay[i].strip * 100}%`, zIndex: lay[i].z }}
          onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); dragged.current = false; const r = box.current!.getBoundingClientRect(); setDrag({ who, x0: e.clientX, at: (e.clientX - r.left) / r.width, moved: false }) }}
          onClick={e => click(e, who)} onDoubleClick={e => open(e, who)}
          onContextMenu={e => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, who }) }}>
          <span className="play-slot-no">{i + 1}</span>
        </div>
      ))}
      {line !== undefined && <div className="play-stage-drop" style={{ left: `${line * 100}%` }} />}
      {menu && stage.includes(menu.who) && <Menu x={menu.x} y={menu.y} label="Stage" onClose={() => setMenu(null)}
        items={portraitMenu(tabId, menu.who, sides[stage.indexOf(menu.who)], speaking === menu.who)} />}
    </div>
  )
}

/** The Map window: the map showing the tab's place (its own, else the one holding it, with it selected). */
export function useTabMap(tab: PlayTabRecord | undefined) {
  const locations = useAdventureStore(s => s.locations)
  return tab ? mapHolder(locations, tab.placeId) : undefined
}


/** Frames the Player window's map around the tab's group, or all of it (`f` on Play, Place's toggle). */
export function toggleFit(tabId: string, party: boolean) {
  void window.api.play.player({ kind: 'fit', fit: party ? 'party' : 'all' }, tabId)
}
