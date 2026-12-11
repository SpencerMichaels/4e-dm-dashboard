// The dashboard's windows of their own, mounted by AppShell so they outlive Play (as the Story and NPC panes' do) and
// close with the adventure: any panel popped out (its pop-out icon: Place, the Player window, or the lists panel whole)
// and the map (Map, or m). Each follows the focused tab. Closing a panel's window brings it back into the dashboard. A
// note popped out (the Notes panel's pop-out icon) has a window of its own that stays on it, any number of them,
// arranged by the DM's window manager; each closes with its window, with the adventure, or when its thing is deleted.

import { useEffect, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { placesIn } from '@common/location-map'
import { tabName } from '@common/play'
import { isActivePc } from '@common/rules/party'
import { useAdventureStore } from '../../stores/adventure-store'
import { noteLive, useFocusedTab, usePlayStore, useTabView, type NotesEntry, type PanelId, type PopoutId } from '../../stores/play-store'
import { PoppedPane } from '../shared/popped-pane'
import { PlacesBox, hasMap, type Here } from '../adventure/location-map'
import { Menu, type MenuItem } from '../adventure/location-menus'
import { InWindowContext, NoteWindowBody, PANEL_TITLES, PlacePanel, PlayerPanel, movePcsItems, useNoteName, useTabMap } from './panels'
import { LIST_TITLES, ListsPanel } from './lists'
import { moveGroup } from './play-actions'
import { moveNpcsItems } from '../adventure/location-places'
import type { ExitGroup } from '../adventure/location-exits'
import type { Spot } from '@common/map-exits'
import { ViewOnlyContext } from '../shared/view-only'
import '../creature/statblock.css'
import '../adventure/location-map.css'
import '../story/story.css'
import '../npc/npc.css'
import './play.css'

// Notes pops out note by note (NoteWindow), never as a panel following the focused tab.
const PANELS: PanelId[] = ['place', 'player', 'lists']

export function PlayPopouts() {
  const popped = usePlayStore(s => s.popped)
  const notes = usePlayStore(s => s.noteWindows)
  const close = (id: PopoutId) => usePlayStore.getState().unpop(id)
  // Play's windows are for viewing too (shared/view-only.tsx).
  return <ViewOnlyContext.Provider value>
    {PANELS.filter(id => popped[id]).map(id => <PanelWindow key={id} id={id} onClosed={() => close(id)} />)}
    {popped.map && <MapWindow onClosed={() => close('map')} />}
    {notes.map(n => <NoteWindow key={`${n.kind}:${n.id}`} entry={n} />)}
  </ViewOnlyContext.Provider>
}

function PanelWindow({ id, onClosed }: { id: PanelId; onClosed: () => void }) {
  const tab = useFocusedTab()
  const pcs = useAdventureStore(s => s.playerCharacters)
  const locations = useAdventureStore(s => s.locations)
  // The lists panel's window is named by the list it shows.
  const list = useTabView(tab?.id).list ?? 'cast'
  const what = id === 'lists' ? LIST_TITLES[list] : PANEL_TITLES[id]
  const title = tab ? `${what} · ${tabName(tab, pcs, locations)}` : what
  return (
    <PoppedPane popKey={`play-${id}`} title={title} className="play-window" onClosed={onClosed}>
      <InWindowContext.Provider value>
        {tab && <div className="play-window-panel">
          {id === 'place' ? <PlacePanel tab={tab} />
            : id === 'lists' ? <ListsPanel tab={tab} />
            : <PlayerPanel tab={tab} />}
        </div>}
      </InWindowContext.Provider>
    </PoppedPane>
  )
}

const now = () => new Date().toISOString()
const saveLocation = (l: Location, patch: Partial<Location>) => window.api.entity.save('location', { ...l, ...patch, updatedAt: now() })

/**
 * The map showing the focused tab's place, as the Location page draws it (pins, connections, rooms): its own map when it
 * has one, else the one holding it, with it selected. For viewing (Play): zoom, fit and pan (a middle drag, a touchpad's three-finger tap then drag; a left drag does nothing),
 * no Rotate, pin moves or other edits (its detail is the Location page's). Click selects, double click opens a place in
 * the tab's Notes for reference, a right click moves PCs there (Move this group here, Move PCs ▸); PC chips drag onto
 * pins, rows and rooms (where PCs are is play: only here, never on the Locations page), and those at the map's own
 * place, in none of its rooms, stand in its bottom left corner ("Not in a room"). The
 * tab's group, standing in a room or on a block of the map, has an arrow at each exit (location-exits.tsx): a click
 * moves it there. A right click on a room or a block shows or hides it from players (state, so Play may: 2026-12-02).
 */
function MapWindow({ onClosed }: { onClosed: () => void }) {
  const tab = useFocusedTab()
  const held = useTabMap(tab)
  const holder = useAdventureStore(s => held ? s.locations.find(l => l.id === held.holderId) : undefined)
  return (
    <PoppedPane popKey="play-map" title={holder ? `Map · ${holder.name}` : 'Map'} className="play-window play-map-window" width={900} height={680} onClosed={onClosed}>
      {holder && tab && <MapBody key={holder.id} holder={holder} selectId={held?.selectId} tabId={tab.id} />}
    </PoppedPane>
  )
}

function MapBody({ holder, selectId, tabId }: { holder: Location; selectId?: string; tabId: string }) {
  const locations = useAdventureStore(s => s.locations)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const tab = usePlayStore(s => s.tabs.find(t => t.id === tabId))
  const [selected, setSelected] = useState<string | null>(selectId ?? null)
  const [selectedBlock, setSelectedBlock] = useState<string | null>(tab?.blockId && tab.placeId === holder.id ? tab.blockId : null)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  // The group moving within this map selects where it went, the map staying mounted, so the DM's zoom and pan stay
  // (2026-12-11: keyed on the group's place too, every exit's click fitted the map again).
  const spot = `${selectId ?? ''}:${tab?.placeId === holder.id ? tab?.blockId ?? '' : ''}`
  const lastSpot = useRef(spot)
  useEffect(() => {
    if (spot === lastSpot.current) return
    lastSpot.current = spot
    setSelected(selectId ?? null)
    setSelectedBlock(tab?.blockId && tab.placeId === holder.id ? tab.blockId : null)
  }, [spot])
  const places = placesIn(locations, holder.id)
  const here: Here = {
    id: holder.id, name: holder.name, location: holder, mapImageId: holder.mapImageId, mapSketch: holder.mapSketch, mapRotation: holder.mapRotation,
    mapGrid: holder.mapGrid, mapBlocks: holder.mapBlocks, keyPrefix: holder.keyPrefix,
  }
  const open = (id: string) => usePlayStore.getState().openNotes(tabId, { kind: 'place', id })
  const select = (id: string | null) => { setSelected(id); setSelectedBlock(null) }
  const selectBlock = (id: string) => { setSelected(null); setSelectedBlock(id) }
  // The tab's group: where it stands, for its exits' arrows.
  const exitGroups: ExitGroup[] = tab?.pcs.length ? [{ pcs: tab.pcs, spot: { placeId: tab.placeId, ...(tab.blockId && { blockId: tab.blockId }) } }] : []
  const moveHere = (to: Spot): MenuItem[] => tab?.pcs.length ? [{ label: 'Move this group here', icon: 'map-pin', onSelect: () => moveGroup(tab, to.placeId, to.blockId) }] : []
  // Shown to players or hidden: the reveal pattern's icon is the state (eye shown, eye-off hidden), checked while shown.
  const shownItem = (shown: boolean, set: (shown: boolean) => void): MenuItem => ({ label: 'Shown to players', icon: shown ? 'eye' : 'eye-off', checked: shown, onSelect: () => set(!shown) })
  const latestHolder = () => useAdventureStore.getState().locations.find(l => l.id === holder.id) ?? holder
  const setBlockShown = (id: string, shown: boolean) => {
    const h = latestHolder()
    void saveLocation(h, { mapBlocks: (h.mapBlocks ?? []).map(b => b.id !== id ? b : shown ? { ...b, revealed: true } : (({ revealed: _r, ...rest }) => rest)(b)) })
  }
  const nothing = () => {}
  return (
    <div className="play-map-body">
      <div className="stat-block-4e play-map-title"><div className="sb-header"><span className="sb-name">{holder.name || 'Unnamed location'}</span></div></div>
      <PlacesBox compact party here={here} places={places} view={hasMap(holder) ? 'map' : 'table'}
        selectedId={selected} onSelect={select} onOpen={open}
        onMenu={(id, x, y) => {
          const place = useAdventureStore.getState().locations.find(l => l.id === id)
          setMenu({ x, y, items: [
            { label: 'Open', icon: 'file-text', title: 'Show it in Notes for reference', onSelect: () => open(id) },
            ...moveHere({ placeId: id }),
            ...(place ? [shownItem(!!place.revealed, shown => void saveLocation(place, { revealed: shown ? true : undefined }))] : []),
            ...movePcsItems(id, pcs.filter(isActivePc), locations),
            ...moveNpcsItems(id, useAdventureStore.getState().npcs, locations),
          ] })
        }}
        onMapMenu={nothing} placing={null} seeding={null} onSeed={nothing}
        blocks={holder.mapBlocks ?? []} selectedBlock={selectedBlock} onSelectBlock={selectBlock}
        onBlockMenu={(id, x, y) => {
          selectBlock(id)
          const block = holder.mapBlocks?.find(b => b.id === id)
          setMenu({ x, y, items: [...moveHere({ placeId: holder.id, blockId: id }), ...(block ? [shownItem(!!block.revealed, shown => setBlockShown(id, shown))] : [])] })
        }}
        painting={false} onPaint={nothing} onTogglePaint={nothing} onFindRooms={nothing} onGrid={nothing} gridShown={null} busy={false}
        renamingId={null} onRenameEnd={nothing} onSave={(l, patch) => void saveLocation(l, patch)} onMoved={nothing}
        onNewAt={nothing} onNewPlace={nothing} onSetMap={nothing}
        selectedConnectionId={null} onConnect={nothing} onKeyPrefix={nothing}
        exitGroups={exitGroups} onExit={(_g, to) => { if (tab) moveGroup(tab, to.placeId, to.blockId) }} />
      {menu && <Menu x={menu.x} y={menu.y} label="Place" items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}

/**
 * A note in a window of its own, staying on it (not following Notes): its title the note's name, its bounds remembered
 * per kind of note. It closes with its window, and when its thing is deleted.
 */
function NoteWindow({ entry }: { entry: NotesEntry }) {
  const name = useNoteName(entry)
  const close = () => usePlayStore.getState().closeNote(entry)
  // Its thing deleted (an event from its own menu, an NPC elsewhere): the window goes.
  const live = useAdventureStore(() => noteLive(entry))
  useEffect(() => { if (!live) close() })
  if (!live) return null
  return (
    <PoppedPane popKey={`play-note:${entry.kind}:${entry.id}`} boundsKey={`play-note-${entry.kind}`} title={name} className="play-window play-note-popout"
      width={entry.kind === 'place' ? 520 : 480} height={720} onClosed={close}
      onKey={e => e.key === 'Escape'}>
      <NoteWindowBody entry={entry} onGone={close} />
    </PoppedPane>
  )
}
