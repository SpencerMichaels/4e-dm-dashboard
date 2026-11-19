// The location page's left column: the places directly in this one, as pins on its map or as a table (one choice for
// every location, remembered in this window), in one box filling the column under the banner either way, so switching
// moves nothing and the page never scrolls. The map zooms (wheel, around the pointer; + - and 0 to fit while it has
// focus; the icons in its bottom right corner) and pans (drag on empty map), opening fitted; it turns in quarter turns
// (stored, `mapRotation`). Click selects (the right pane shows it), double click (or Enter) opens its page, right click
// opens its menu (location-menus.tsx). Pins: Shift+drag moves one (a plain drag never does), as does Move pin in its
// menu; Ctrl+Z puts the last move back; double click on the map's background makes a place there, its name typed at
// once; places not on the map wait in a strip along the box's top, to be dragged on. PC chips drag onto a pin or a row
// to move that PC there. Pins keep their screen size at any zoom; their positions are image coordinates
// (@common/location-map: toScreen, toImage). Connections (location-connections.tsx) are lines between pins, under them,
// and stubs to places off the map; Shift+right drag from a pin to another connects them (released anywhere else, or
// Esc, it doesn't), and a Shift+right click with no drag opens the pin's menu as a right click does.

import { useContext, useEffect, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { duplicateKeys, fitView, isDuplicateKey, keyLabel, parseKey, toImage, toScreen, zoomAt, type MapView } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useImage } from '../../hooks/use-image'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { InPlaceText } from '../shared/InPlaceText'
import { DragGrip, useDragReorder } from '../shared/drag-reorder'
import { Icon } from '../shared/Icon'
import { WarningIcon } from './level-warnings'
import { MapImage, MapPin, SKETCH_SIZE, useBoxSize, useImageSize } from './location-pin'
import { EncounterCell, PcChips, draggedPc, pinPcs, useActivePcs, useEncounterFacts, useUnfoundWorth, worthText } from './location-places'
import { ConnectedTo, ConnectionActionsContext, ConnectionLayer } from './location-connections'

export type Pos = { x: number; y: number }

/** The place a page shows: a location, or the adventure's top level (`id` undefined). */
export interface Here {
  id: string | undefined
  name: string
  location?: Location
  mapImageId?: string
  mapSketch?: boolean
  mapRotation?: number
  keyPrefix?: string
  /** Its parent's id and name (none at the top level; the adventure's for a top-level place). */
  up?: { id: string | undefined; name: string }
}

export const hasMap = (here: Pick<Here, 'mapImageId' | 'mapSketch'>) => !!here.mapImageId || !!here.mapSketch

const VIEW_KEY = 'location-places-view'

/** Map or table: one choice for every location, remembered in this window (a convenience). */
export function usePlacesView(): ['map' | 'table', () => void] {
  const [view, setView] = useState<'map' | 'table'>(() => { try { return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'map' } catch { return 'map' } })
  const toggle = () => setView(v => {
    const next = v === 'map' ? 'table' : 'map'
    try { localStorage.setItem(VIEW_KEY, next) } catch { /* not remembered */ }
    return next
  })
  return [view, toggle]
}

export interface PlacesProps {
  here: Here
  /** The places directly in it (placesIn). */
  places: Location[]
  view: 'map' | 'table'
  selectedId: string | null
  onSelect: (id: string | null) => void
  onOpen: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
  /** Right click on the map's background: its map items. */
  onMapMenu: (x: number, y: number) => void
  /** Move pin: the place whose pin goes where the map is clicked next. */
  placing: string | null
  /** The place whose name is being typed (a new one). */
  renamingId: string | null
  onRenameEnd: () => void
  onSave: (place: Location, patch: Partial<Location>) => void
  /** A pin moved (Shift+drag, Move pin, or dropped from the tray): from where, for Ctrl+Z. */
  onMoved: (place: Location, pos: Pos | undefined) => void
  onNewAt: (pos: Pos) => void
  onNewPlace: () => void
  onSetMap: (patch: { mapImageId?: string; mapSketch?: boolean; mapRotation?: number }) => void
  /** Turn the map a quarter turn clockwise. */
  onRotate: () => void
  /** A blank sketch for its places (not at the adventure's top level, which takes a map image). */
  canSketch: boolean
  shift: boolean
  onBack?: () => void
  /** The connection shown in the pane (highlighted on the map). */
  selectedConnectionId: string | null
  /** Shift+right drag from one pin to another. */
  onConnect: (a: string, b: string) => void
  /** A row of the table dragged by its grip from `from` to `to`: the keys renumber (keysAfterDrop). */
  onReorder?: (from: number, to: number) => void
  /** A new letter for this map's keys (a place's map; the top level has none). */
  onKeyPrefix?: (letter: string) => void
}

/**
 * The left column: the map or the table in one box filling the column. Over it, in a top row that stays put whichever
 * shows: the back arrow (top left), the places not on the map (a strip right of it, map only) or the map buttons (no
 * map), and + Place (top right). The table scrolls inside, under that row.
 */
export function PlacesBox(props: PlacesProps) {
  const { here, places, view, onBack } = props
  const map = hasMap(here)
  const showTable = !map || view === 'table'
  const unplaced = places.filter(p => !p.mapPos)
  return (
    <div className={`stat-block-4e location-places-box${here.up ? ' has-up' : ''}`} style={{ position: 'relative', flex: '1 1 0', minHeight: 0, overflow: 'hidden' }}>
      {showTable
        // A click in the table's box outside its rows deselects, as one on the empty map does.
        ? <div className="location-table-box" style={{ position: 'absolute', inset: '44px 0 0 0', overflowY: 'auto' }}
            onClick={e => { if (!(e.target as HTMLElement).closest('.location-row')) props.onSelect(null) }}><PlacesTable {...props} /></div>
        : <PlaceMap {...props} />}
      {here.up && (
        <button className="location-map-up" onClick={onBack} onDoubleClick={e => e.stopPropagation()} aria-label={`Back to ${here.up.name}`} title={`Back to ${here.up.name}`}>
          <Icon name="arrow-left" />
        </button>
      )}
      <div className="location-map-strip" style={{ left: here.up ? 44 : 8 }} onDoubleClick={e => e.stopPropagation()}>
        {!map && <>
          {props.canSketch && <button className="btn btn-sm location-map-sketch" onClick={() => props.onSetMap({ mapSketch: true })} title="Lay out its places on a blank canvas">Sketch layout</button>}
          <button className="btn btn-sm location-map-add" onClick={async () => { const id = await window.api.image.importDialog(); if (id) props.onSetMap({ mapImageId: id }) }}
            title="A map image of this place, seen from above: its places are pins on it">+ Map image</button>
        </>}
        {map && !showTable && unplaced.length > 0 && <span className="location-tray">
          <span style={{ color: 'var(--muted)' }}>Unplaced:</span>
          {unplaced.map(p => (
            <span key={p.id} className="location-tray-place" draggable data-id={p.id} title="Drag onto the map"
              onDragStart={e => { trayDrag.id = p.id; e.dataTransfer.setData('text/plain', p.name); e.dataTransfer.effectAllowed = 'move' }}
              onDragEnd={() => { trayDrag.id = null }}
              onClick={() => props.onSelect(p.id)} onDoubleClick={() => props.onOpen(p.id)}
              onContextMenu={e => { e.preventDefault(); props.onMenu(p.id, e.clientX, e.clientY) }}>
              {p.key && <b style={{ color: 'var(--danger)' }}>{keyLabel(p.key, here.keyPrefix)} </b>}{p.name || 'Unnamed location'}
            </span>
          ))}
        </span>}
      </div>
      <span className="location-map-corner" onDoubleClick={e => e.stopPropagation()}>
        {map && props.onKeyPrefix && <KeyLetter here={here} onChange={props.onKeyPrefix} />}
        <button className="btn btn-sm location-new-place" onClick={props.onNewPlace}
          title={map ? 'A new place in this one (or double click the map where it is)' : 'A new place in this one'}>+ Place</button>
      </span>
    </div>
  )
}

/**
 * The map's key letter ("T" of T1, T2, …), before + Place: double click to change it (one letter, A-Z, upper-cased;
 * anything else puts it back). Places store their numbers alone, so their keys follow. Letters are picked distinct
 * across the adventure (nextKeyPrefix) so a key names one place; one another map has too is flagged, as a key used twice is.
 */
function KeyLetter({ here, onChange }: { here: Here; onChange: (letter: string) => void }) {
  const locations = useAdventureStore(s => s.locations)
  const letter = here.keyPrefix ?? ''
  const other = letter ? locations.find(l => l.id !== here.id && l.keyPrefix?.toUpperCase() === letter.toUpperCase()) : undefined
  return (
    <span className="location-key-letter">
      {other && <WarningIcon icon="triangle-exclamation-point" text={`${other.name || 'Another place'}'s map has ${letter} too`} />}
      <InPlaceText className="location-key" value={letter} label="Key letter" title={`Key letter${letter ? ` (${letter}1, ${letter}2, …)` : ''}: double click to change`}
        shown={letter || <span style={{ color: 'var(--muted)' }}>–</span>}
        onCommit={text => { const c = text.toUpperCase(); if (/^[A-Z]$/.test(c)) onChange(c) }} />
    </span>
  )
}

/** A place from the tray being dragged onto the map. */
const trayDrag: { id: string | null } = { id: null }

const ZOOM_STEP = 1.25
/** How far the map zooms out and in, from its fitted scale. */
const ZOOM_MIN = 0.5
const ZOOM_MAX = 12

function PlaceMap(props: PlacesProps) {
  const { here, places, selectedId, onSelect, onOpen, onMenu, onMapMenu, placing, onMoved, onNewAt, onSave, shift } = props
  const url = useImage(here.mapImageId)
  const loaded = useImageSize(url)
  const size = here.mapImageId ? loaded : SKETCH_SIZE
  const rotation = here.mapRotation ?? 0
  const box = useRef<HTMLDivElement>(null)
  const boxSize = useBoxSize(box)
  const fitted = size && boxSize && boxSize.w > 0 && boxSize.h > 0 ? fitView(boxSize, size, rotation) : null
  // The view (zoom and pan): fitted until the DM zooms or pans, and again when the map, its turn or (while fitted) the box changes.
  const [view, setView] = useState<MapView | null>(null)
  const fitKey = `${here.id}:${here.mapImageId}:${size?.w}x${size?.h}:${rotation}`
  useEffect(() => setView(null), [fitKey])
  const shown = view ?? fitted
  const [dragOver, setDragOver] = useState(false)
  // A pin being Shift+dragged: where it shows until it is dropped (then saved once).
  const [moving, setMoving] = useState<{ id: string; pos: Pos } | null>(null)
  const panned = useRef(false)
  const pcs = useActivePcs()
  const locations = useAdventureStore(s => s.locations)
  const dups = duplicateKeys(places)
  const local = (x: number, y: number) => { const r = box.current!.getBoundingClientRect(); return { x: x - r.left, y: y - r.top } }
  const imageAt = (x: number, y: number): Pos | null => {
    if (!shown || !size) return null
    const p = toImage(local(x, y), size, rotation, shown)
    return p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 ? null : { x: round(p.x), y: round(p.y) }
  }
  const zoom = (factor: number, at?: Pos) => {
    if (!shown || !fitted || !boxSize) return
    setView(zoomAt(shown, factor, at ?? { x: boxSize.w / 2, y: boxSize.h / 2 }, fitted.scale * ZOOM_MIN, fitted.scale * ZOOM_MAX))
  }
  // The wheel zooms (a listener of its own: React's wheel listener can't stop the page scrolling).
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  useEffect(() => {
    const el = box.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomRef.current(Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top }) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  // A drag on the empty map pans it.
  const startPan = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.shiftKey || !shown || (e.target as HTMLElement).closest('.map-pin, button, .location-map-strip')) return
    const start = { x: e.clientX, y: e.clientY, view: shown }
    panned.current = false
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y
      if (!panned.current && Math.hypot(dx, dy) < 4) return
      panned.current = true
      setView({ ...start.view, x: start.view.x + dx, y: start.view.y + dy })
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // Shift+right drag from a pin: a line follows the pointer; released over another pin, they're connected. Without a
  // drag it opens the pin's menu (on Linux the menu event comes with the press, so the release opens it); either way
  // the menu event that follows the release (on Windows) is ignored.
  const [linking, setLinking] = useState<{ from: Location; to: Pos; over: string | null } | null>(null)
  const quietMenu = useRef(0)
  const startLink = (e: React.PointerEvent, place: Location): boolean => {
    if (e.button !== 2 || !e.shiftKey || !shown || !size) return false
    e.preventDefault()
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    const pinAt = (x: number, y: number) => {
      const id = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('.location-map .map-pin')?.dataset.id
      return id && id !== place.id ? id : null
    }
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return
      moved = true
      setLinking({ from: place, to: local(ev.clientX, ev.clientY), over: pinAt(ev.clientX, ev.clientY) })
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key, true)
      setLinking(null)
      quietMenu.current = Date.now()
    }
    const up = (ev: PointerEvent) => {
      if (ev.button !== 2) return
      end()
      if (!moved) { onMenu(place.id, ev.clientX, ev.clientY); return }
      const to = pinAt(ev.clientX, ev.clientY)
      if (to) props.onConnect(place.id, to)
    }
    // Esc drops it (before the page's Esc, which would deselect).
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); end() } }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key, true)
    return true
  }
  const startMove = (e: React.PointerEvent, place: Location) => {
    if (!e.shiftKey || e.button !== 0 || !place.mapPos || !shown || !size) return
    e.preventDefault()
    e.stopPropagation()
    // The marker's centre (the place's point) follows the pointer.
    let last: Pos | null = null
    const move = (ev: PointerEvent) => {
      const at = toImage(local(ev.clientX, ev.clientY), size, rotation, shown)
      last = { x: round(clamp(at.x)), y: round(clamp(at.y)) }
      setMoving({ id: place.id, pos: last })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (last) { onMoved(place, place.mapPos); onSave(place, { mapPos: last }) }
      setMoving(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const actions = useContext(ConnectionActionsContext)
  return (
    <div ref={box} tabIndex={0} aria-label="Map" className={`location-map${placing ? ' placing' : ''}${dragOver ? ' dragover' : ''}${shift ? ' shift' : ''}${linking ? ' linking' : ''}`}
      style={{ position: 'absolute', inset: 0 }}
      data-scale={shown?.scale} data-x={shown?.x} data-y={shown?.y} data-rotation={rotation}
      onPointerDown={startPan}
      onClick={e => {
        if (panned.current) { panned.current = false; return }
        if ((e.target as HTMLElement).closest('.location-map-strip, .location-map-tools')) return
        if (placing) {
          const p = places.find(x => x.id === placing), at = imageAt(e.clientX, e.clientY)
          if (p && at) { onMoved(p, p.mapPos); onSave(p, { mapPos: at }); props.onSelect(placing) }
          return
        }
        onSelect(null)
      }}
      onDoubleClick={e => {
        if (placing || (e.target as HTMLElement).closest('.map-pin, button, .location-map-strip, .map-connection, .map-connection-label')) return
        const at = imageAt(e.clientX, e.clientY)
        if (at) onNewAt(at)
      }}
      onKeyDown={e => {
        if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(ZOOM_STEP) }
        else if (e.key === '-') { e.preventDefault(); zoom(1 / ZOOM_STEP) }
        else if (e.key === '0') { e.preventDefault(); setView(null) }
      }}
      onContextMenu={e => { e.preventDefault(); onMapMenu(e.clientX, e.clientY) }}
      onDragOver={e => { if (trayDrag.id) { e.preventDefault(); setDragOver(true) } }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        setDragOver(false)
        const p = trayDrag.id && places.find(x => x.id === trayDrag.id)
        trayDrag.id = null
        const at = imageAt(e.clientX, e.clientY)
        if (!p || !at) return
        e.preventDefault()
        onMoved(p, p.mapPos)
        onSave(p, { mapPos: at })
        onSelect(p.id)
      }}>
      {shown && size && <MapImage url={here.mapImageId ? url : null} size={size} rotation={rotation} view={shown} />}
      {shown && size && boxSize && <ConnectionLayer parentId={here.id} box={boxSize} selectedId={props.selectedConnectionId} panned={panned} img={size}
        posOf={p => p.mapPos ? (moving?.id === p.id ? moving.pos : p.mapPos) : null}
        project={pos => toScreen(pos, size, rotation, shown)} unproject={at => toImage(at, size, rotation, shown)}
        draft={linking && { from: linking.from, to: linking.to }} onSelect={id => actions.select(id)} onMenu={actions.menu} onFollow={actions.follow} />}
      {shown && size && places.filter(p => p.mapPos).map(p => {
        const at = toScreen(moving?.id === p.id ? moving.pos : p.mapPos!, size, rotation, shown)
        return <Pin key={p.id} place={p} at={at} prefix={here.keyPrefix} dup={isDuplicateKey(dups, p.key)} selected={selectedId === p.id}
          pcs={pinPcs(locations, pcs, p.id)} renaming={props.renamingId === p.id} onRenameEnd={props.onRenameEnd} onSave={onSave} linkTarget={linking?.over === p.id}
          onPointerDown={e => { if (!startLink(e, p)) startMove(e, p) }}
          onClick={e => { e.stopPropagation(); if (!placing) onSelect(p.id) }}
          onDoubleClick={e => { e.stopPropagation(); onOpen(p.id) }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); if (!e.shiftKey && !linking && Date.now() - quietMenu.current > 250) onMenu(p.id, e.clientX, e.clientY) }} />
      })}
      {placing && <span className="location-map-placing" style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', zIndex: 3, background: 'var(--surface)', border: '1px solid var(--border)', padding: '2px 8px', fontSize: 12 }}>
        {places.find(p => p.id === placing)?.name}: click where it goes (Esc cancels)</span>}
      <span className="location-map-tools" onDoubleClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
        <button className="location-map-tool" onClick={props.onRotate} aria-label="Rotate" title="Turn the map a quarter turn clockwise"><Icon name="rotate-cw" /></button>
        <button className="location-map-tool" onClick={() => zoom(ZOOM_STEP)} aria-label="Zoom in" title="Zoom in (+)"><Icon name="zoom-in" /></button>
        <button className="location-map-tool" onClick={() => zoom(1 / ZOOM_STEP)} aria-label="Zoom out" title="Zoom out (-)"><Icon name="zoom-out" /></button>
        <button className="location-map-tool" onClick={() => setView(null)} aria-label="Fit" title="Fit the whole map (0)"><Icon name="maximize" /></button>
      </span>
    </div>
  )
}

const clamp = (n: number) => Math.max(0, Math.min(1, n))
const round = (n: number) => Math.round(n * 10000) / 10000


/** A key as shown ("C3"), with a warning when another place on the map has it too. */
function KeyText({ place, prefix, dup }: { place: Location; prefix: string | undefined; dup: boolean }) {
  const label = keyLabel(place.key, prefix)
  return <>{dup && <WarningIcon icon="triangle-exclamation-point" text={`Two places have ${label}`} />}{label}</>
}

function Pin({ place, at, prefix, dup, selected, pcs, renaming, onRenameEnd, onSave, linkTarget, ...handlers }: {
  place: Location
  /** Its marker's centre (the place's point) in the map's box, in pixels. */
  at: Pos
  prefix: string | undefined
  dup: boolean
  selected: boolean
  pcs: ReturnType<typeof pinPcs>
  renaming: boolean
  onRenameEnd: () => void
  onSave: (place: Location, patch: Partial<Location>) => void
  /** The pin a connection being drawn would end at. */
  linkTarget: boolean
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onPointerDown' | 'onClick' | 'onDoubleClick' | 'onContextMenu'>) {
  const xp = useEncounterXp()
  const party = useParty()
  const enc = useEncounterFacts(place.id, xp, party)
  const [dropping, setDropping] = useState(false)
  const label = keyLabel(place.key, prefix)
  return (
    <MapPin id={place.id} name={place.name || 'Unnamed location'} x={at.x} y={at.y} faceImageId={place.sceneImageId ?? place.mapImageId}
      faceText={label || (place.name.trim()[0] ?? '?').toUpperCase()} hidden={!place.revealed} selected={selected} droptarget={dropping || linkTarget}
      tabIndex={0} role="button" aria-label={`${label ? label + ' ' : ''}${place.name}`} title={!place.revealed ? 'Hidden from players' : undefined}
      keyText={label ? <span className="map-pin-key"><KeyText place={place} prefix={prefix} dup={dup} /></span> : undefined}
      label={renaming ? <InPlaceText value={place.name} autoEdit label="Name" onCommit={name => { if (name) onSave(place, { name }) }} onEditEnd={onRenameEnd} /> : undefined}
      badge={enc?.difficulty ? { color: enc.difficulty.color, title: `Encounter: level ${enc.level}, ${enc.difficulty.label}` } : enc ? { color: 'var(--muted)', title: enc.alone ? 'Skill challenge' : 'Encounter' } : undefined}
      pcs={pcs.length ? <PcChips pcs={pcs} draggable /> : null}
      onDragOver={e => { if (draggedPc.id) { e.preventDefault(); setDropping(true) } }}
      onDragLeave={() => setDropping(false)}
      onDrop={e => { setDropping(false); if (draggedPc.id) { e.preventDefault(); e.stopPropagation(); dropPc(place.id) } }}
      {...handlers} />
  )
}

/** The PC being dragged lands in a place. */
function dropPc(locationId: string) {
  const id = draggedPc.id
  draggedPc.id = null
  const pc = id && useAdventureStore.getState().playerCharacters.find(p => p.id === id)
  if (pc && pc.locationId !== locationId) void window.api.entity.save('player-character', { ...pc, locationId, updatedAt: new Date().toISOString() })
}

/** The places as a table: key, name, encounter (level and difficulty), treasure not yet found, the PCs there, the places connected to it. */
function PlacesTable({ here, places, selectedId, onSelect, onOpen, onMenu, renamingId, onRenameEnd, onSave, onReorder }: PlacesProps) {
  // Rows drag by the grip before their key (clicks, double clicks and the menu stay the row's).
  const drag = useDragReorder(places.length, onReorder)
  const xp = useEncounterXp()
  const party = useParty()
  const worth = useUnfoundWorth()
  const pcs = useActivePcs()
  const locations = useAdventureStore(s => s.locations)
  const dups = duplicateKeys(places)
  const [dropOn, setDropOn] = useState<string | null>(null)
  return (
    <div className="location-table" role="grid" aria-label="Places">
      <div className="sb-columns" role="row"><span>Key</span><span>Name</span><span>Encounter</span><span title="Not yet found">Treasure</span><span>PCs</span><span>Connected</span></div>
      {places.length === 0
        ? <div className="location-empty">No places</div>
        : <div className="striped-rows">
            {places.map((p, i) => {
              const inside = locations.filter(l => l.parentId === p.id && !l.event).length
              const here_ = pinPcs(locations, pcs, p.id)
              return (
                <div key={p.id} {...drag?.row(i)} role="row" tabIndex={0} data-id={p.id} aria-selected={selectedId === p.id}
                  className={`sb-list-row location-row${dropOn === p.id ? ' droptarget' : ''}`}
                  onClick={() => onSelect(p.id)} onDoubleClick={() => onOpen(p.id)}
                  onContextMenu={e => { e.preventDefault(); onMenu(p.id, e.clientX, e.clientY) }}
                  onDragOver={e => { if (draggedPc.id) { e.preventDefault(); setDropOn(p.id) } }}
                  onDragLeave={() => setDropOn(d => d === p.id ? null : d)}
                  onDrop={e => { setDropOn(null); if (draggedPc.id) { e.preventDefault(); dropPc(p.id) } }}>
                  <span className="location-key-cell" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <DragGrip drag={drag} index={i} />
                    <InPlaceText className="location-key" value={keyLabel(p.key, here.keyPrefix)} label="Key" title="Double click to change the key"
                      shown={<KeyText place={p} prefix={here.keyPrefix} dup={isDuplicateKey(dups, p.key)} />}
                      onCommit={text => onSave(p, { key: parseKey(text, here.keyPrefix) })} />
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {renamingId === p.id
                      ? <InPlaceText value={p.name} autoEdit label="Name" onCommit={name => { if (name) onSave(p, { name }) }} onEditEnd={onRenameEnd} />
                      : <span className="location-row-name">{p.name || 'Unnamed location'}</span>}
                    {inside > 0 && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · {inside} inside</span>}
                  </span>
                  <EncounterCell locationId={p.id} xp={xp} party={party} />
                  <span className="location-row-treasure" style={{ whiteSpace: 'nowrap', color: worth.get(p.id) ? undefined : 'var(--muted)' }}>{worthText(worth.get(p.id)) || '–'}</span>
                  <span className="party-chips-inline">{here_.length ? <PcChips pcs={here_} draggable /> : null}</span>
                  <span className="location-row-connected" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}><ConnectedTo id={p.id} terse none={<span style={{ color: 'var(--muted)' }}>–</span>} /></span>
                </div>
              )
            })}
          </div>}
    </div>
  )
}
