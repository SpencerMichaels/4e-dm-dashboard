// The dashboard's windows of their own, mounted by AppShell so they outlive Home (as the Story and NPC panes' do) and
// close with the adventure: any panel popped out (its pop-out icon), the Party panel (Party, or p) and the map (Map, or
// m). Each follows the focused tab. Closing a panel's window brings it back into the dashboard.

import { useState } from 'react'
import type { Location } from '@common/types'
import { nextRotation, placesIn } from '@common/location-map'
import { tabName } from '@common/play'
import { isActivePc } from '@common/rules/party'
import { useAdventureStore } from '../../stores/adventure-store'
import { useFocusedTab, usePlayStore, type PanelId, type PopoutId } from '../../stores/play-store'
import { PoppedPane } from '../shared/popped-pane'
import { PlacesBox, hasMap, type Here } from '../adventure/location-map'
import { Menu, type MenuItem } from '../adventure/location-menus'
import { Party } from './party'
import { CastPanel, EventsPanel, InWindowContext, NearbyPanel, NotesPanel, PANEL_TITLES, PlacePanel, PlayerPanel, movePcsItems, useTabMap } from './panels'
import { moveGroup } from './play-actions'
import '../creature/statblock.css'
import '../adventure/location-map.css'
import '../story/story.css'
import '../npc/npc.css'
import './play.css'

const PANELS: PanelId[] = ['place', 'notes', 'events', 'nearby', 'cast', 'player']

export function PlayPopouts() {
  const popped = usePlayStore(s => s.popped)
  const close = (id: PopoutId) => usePlayStore.getState().unpop(id)
  return <>
    {PANELS.filter(id => popped[id]).map(id => <PanelWindow key={id} id={id} onClosed={() => close(id)} />)}
    {popped.party && (
      <PoppedPane popKey="play-party" title="Party" className="play-window" width={720} height={420} onClosed={() => close('party')}>
        <Party />
      </PoppedPane>
    )}
    {popped.map && <MapWindow onClosed={() => close('map')} />}
  </>
}

function PanelWindow({ id, onClosed }: { id: PanelId; onClosed: () => void }) {
  const tab = useFocusedTab()
  const pcs = useAdventureStore(s => s.playerCharacters)
  const locations = useAdventureStore(s => s.locations)
  const title = tab ? `${PANEL_TITLES[id]} · ${tabName(tab, pcs, locations)}` : PANEL_TITLES[id]
  return (
    <PoppedPane popKey={`play-${id}`} title={title} className="play-window" onClosed={onClosed}>
      <InWindowContext.Provider value>
        {tab && <div className="play-window-panel">
          {id === 'place' ? <PlacePanel tab={tab} />
            : id === 'notes' ? <NotesPanel tab={tab} />
            : id === 'events' ? <EventsPanel tab={tab} />
            : id === 'nearby' ? <NearbyPanel tab={tab} />
            : id === 'cast' ? <CastPanel tab={tab} />
            : <PlayerPanel tab={tab} />}
        </div>}
      </InWindowContext.Provider>
    </PoppedPane>
  )
}

const now = () => new Date().toISOString()
const saveLocation = (l: Location, patch: Partial<Location>) => window.api.entity.save('location', { ...l, ...patch, updatedAt: now() })

/**
 * The map showing the focused tab's place, as the Location page draws it (pins, connections, rooms; zoom and pan): its
 * own map when it has one, else the one holding it, with it selected. Click selects, double click opens a place in the
 * tab's Notes for reference, a right click moves PCs there; PC chips drag onto pins as on the Location page.
 */
function MapWindow({ onClosed }: { onClosed: () => void }) {
  const tab = useFocusedTab()
  const held = useTabMap(tab)
  const holder = useAdventureStore(s => held ? s.locations.find(l => l.id === held.holderId) : undefined)
  return (
    <PoppedPane popKey="play-map" title={holder ? `Map · ${holder.name}` : 'Map'} className="play-window play-map-window" width={900} height={680} onClosed={onClosed}>
      {holder && tab && <MapBody key={`${holder.id}:${held?.selectId ?? ''}`} holder={holder} selectId={held?.selectId} tabId={tab.id} />}
    </PoppedPane>
  )
}

function MapBody({ holder, selectId, tabId }: { holder: Location; selectId?: string; tabId: string }) {
  const locations = useAdventureStore(s => s.locations)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const [selected, setSelected] = useState<string | null>(selectId ?? null)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const places = placesIn(locations, holder.id)
  const here: Here = {
    id: holder.id, name: holder.name, location: holder, mapImageId: holder.mapImageId, mapSketch: holder.mapSketch, mapRotation: holder.mapRotation,
    mapGrid: holder.mapGrid, mapBlocks: holder.mapBlocks, keyPrefix: holder.keyPrefix,
  }
  const tab = usePlayStore(s => s.tabs.find(t => t.id === tabId))
  const open = (id: string) => usePlayStore.getState().openNotes(tabId, { kind: 'place', id })
  const nothing = () => {}
  return (
    <div className="play-map-body">
      <div className="stat-block-4e play-map-title"><div className="sb-header"><span className="sb-name">{holder.name || 'Unnamed location'}</span></div></div>
      <PlacesBox compact here={here} places={places} view={hasMap(holder) ? 'map' : 'table'}
        selectedId={selected} onSelect={setSelected} onOpen={open}
        onMenu={(id, x, y) => setMenu({ x, y, items: [
          { label: 'Open', icon: 'file-text', title: 'Show it in Notes for reference', onSelect: () => open(id) },
          ...(tab?.pcs.length ? [{ label: 'Move this group here', icon: 'map-pin', onSelect: () => moveGroup(tab, id) } as MenuItem] : []),
          ...movePcsItems(id, pcs.filter(isActivePc), locations),
        ] })}
        onMapMenu={nothing} placing={null} seeding={null} onSeed={nothing}
        blocks={holder.mapBlocks ?? []} selectedBlock={null} onSelectBlock={nothing} onBlockMenu={nothing}
        painting={false} onPaint={nothing} onTogglePaint={nothing} onFindRooms={nothing} onGrid={nothing} gridShown={null} busy={false}
        renamingId={null} onRenameEnd={nothing} onSave={(l, patch) => void saveLocation(l, patch)} onMoved={nothing}
        onNewAt={nothing} onNewPlace={nothing} onSetMap={nothing} shift={false} onRotate={() => void saveLocation(holder, { mapRotation: nextRotation(holder.mapRotation) || undefined })}
        selectedConnectionId={null} onConnect={nothing} onKeyPrefix={nothing} />
      {menu && <Menu x={menu.x} y={menu.y} label="Place" items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}
