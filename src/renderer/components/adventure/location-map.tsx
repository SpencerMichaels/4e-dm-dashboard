// The location page's left column: the places directly in this one, as pins on its map or as a table (one choice for
// every location, remembered in this window), in one box filling the column under the banner either way, so switching
// moves nothing and the page never scrolls. The map zooms (wheel or pinch, around the pointer; + - and 0 to fit while
// it has focus; the icons in its bottom right corner) and pans (a middle-button drag, a touchpad's three-finger tap then drag),
// opening fitted; it turns in quarter turns (stored, `mapRotation`). The pointer grammar (shared/pointer-drag.ts): click
// selects (the right pane shows it), double click (or Enter) opens its page, right click opens its menu
// (location-menus.tsx) on release; a left drag on a pin moves it (past a few pixels of slack, so a click stays a click),
// as does Move pin in its menu; a left drag on the empty map does nothing; Ctrl+Z puts the last move back; double click
// on the map's background makes a place there, its name typed at once; places not on the map wait in a strip along the
// box's top, drawn as their pins, to be dragged on. NPC chips drag onto a pin, a row or a room to move that NPC there;
// where the PCs are is play, so their chips (dragged the same way), the PCs standing at the map's own place (not in a
// room: `HolderChips`, in the box's bottom left corner) and the exits' arrows show only on Play's Map window (`party`). Pins'
// markers are sized with the map, their positions image coordinates (@common/location-map: toScreen, toImage).
// Connections (location-connections.tsx) are lines between pins, under them, and stubs to places off the map; a right
// drag from a pin to another connects them, as does a drag from a selected pin's link handle (released anywhere else,
// or Esc, nothing); a left drag on a line bends it.
// Rooms on a battle map (location-areas.tsx), sets of the map's grid squares, are drawn under them: a click selects the
// room's place, a double click opens it, a right click opens its menu. The map's blocks (floor no place has, no pin)
// are drawn the same way: a click selects the block, a right click opens its menu. The rooms view (the brush in the
// corner tools, on a map with an image, or Paint squares in a menu) is where everything about rooms is: Find rooms and
// Grid… above the brush, and painting, every room and block filled in its colour (@common/area-colors: no two
// touching ones alike) over the grid; while it is on it owns the left drag: a drag starting in a room or block extends
// it (each square crossed is its), one starting on an empty square adds to the room or block selected (a new block with
// none), a right drag (or a right click) erases (each square crossed is left empty); a click selects; the middle button
// pans; the hint names the square under the pointer's owner, else what is selected. Play's Map window is for viewing: a
// left drag there does nothing, and no pin is linked.

import { useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Location, MapBlock, MapOpenings } from '@common/types'
import { duplicateKeys, imageMatrix, isDuplicateKey, keyLabel, parseKey, toImage, toScreen } from '@common/location-map'
import { cellAt, cellBox, cellKey, cellsAlong, ownerOf, type Cell, type MapGrid } from '@common/map-grid'
import { blockIdOf, blockKey, isBlockKey, mapAreas, newBlockId } from '@common/map-blocks'
import { colorAreas } from '@common/area-colors'
import { useAdventureStore } from '../../stores/adventure-store'
import { useImage } from '../../hooks/use-image'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { InPlaceText } from '../shared/InPlaceText'
import { DragGrip, useDragReorder } from '../shared/drag-reorder'
import { Icon } from '../shared/Icon'
import { WarningIcon } from './level-warnings'
import { MapImage, MapPin, SKETCH_SIZE, useImageSize, usePinLabels, type ChipLayout } from './location-pin'
import { KEY_RING, MARKER_MIN_PX, markerImageSize, pinScreenSizes } from '@common/pin-size'
import type { Placement } from '@common/label-placement'
import { MapTools, useMapView, type Pos } from './use-map-view'
import { EncounterCell, PlaceChips, chipDragged, chipNodes, dropChip, pinNpcs, pinPcs, useActivePcs, useEncounterFacts, useUnfoundWorth, worthText } from './location-places'
import { ConnectedTo, ConnectionActionsContext, ConnectionLayer } from './location-connections'
import { blockEnd } from '@common/location-connections'
import { AreaLayer, GridLines, MeasureLayer, OpeningMarks, SeedMarks, blockText, paintPreview, usePrintedKeySize, type MeasureState } from './location-areas'
import { useViewOnly } from '../shared/view-only'
import { BlockChips, ExitLayer, type ExitGroup } from './location-exits'
import { DRAG_SLACK, MENU_SLACK, followPress, pressIgnored, windowOf } from '../shared/pointer-drag'
import type { Spot } from '@common/map-exits'
import { byName } from '@common/npcs'

export type { Pos }

/** The place a page shows (the adventure's root at its top level), and its map. */
export interface Here {
  id: string
  name: string
  location: Location
  mapImageId?: string
  mapSketch?: boolean
  mapRotation?: number
  /** Its map's grid (a battle map's squares), when found or set. */
  mapGrid?: MapGrid
  /** Its map's blocks (floor no place has, @common/map-blocks). */
  mapBlocks?: MapBlock[]
  keyPrefix?: string
  /** Its parent's id and name (none for the root). */
  up?: { id: string; name: string }
}

/** A change to a page's map (on the place holding it). */
export type MapPatch = { mapImageId?: string; mapSketch?: boolean; mapRotation?: number; mapGrid?: MapGrid; mapBlocks?: MapBlock[]; mapOpenings?: MapOpenings }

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
  /** Add a room part here: the place whose room part is filled from where the map is clicked next. */
  seeding: string | null
  onSeed: (pos: Pos) => void
  /** The map's blocks (@common/map-blocks). */
  blocks: MapBlock[]
  selectedBlock: string | null
  onSelectBlock: (id: string) => void
  onBlockMenu: (id: string, x: number, y: number) => void
  /** The rooms view (painting squares): the rooms and blocks in colours, a drag extending the one it starts in (or the one selected, or a new block), a right drag erasing. */
  painting: boolean
  /** A stroke: onto a place's id or a block's key (@common/map-blocks `blockKey`, a new block when none has its id); no target: erased. */
  onPaint: (target: string | null, cells: Cell[], add: boolean) => void
  onTogglePaint: () => void
  /** The rooms view's tools: Find rooms (from scratch every time) and Grid…. */
  onFindRooms: () => void
  onGrid: () => void
  /** The grid's lines are shown (painting, or Grid… open): which lattice is being adjusted, if any. */
  gridShown: { region?: number } | null
  /** Grid… (over the map's bottom left corner). */
  gridPanel?: ReactNode
  /** Grid… › Measure: on, a drag on the map (left button) across squares of the drawn grid measures it. */
  measure?: MeasureState | null
  /** Finding rooms (the map waits). */
  busy: boolean
  /** The place whose name is being typed (a new one). */
  renamingId: string | null
  onRenameEnd: () => void
  onSave: (place: Location, patch: Partial<Location>) => void
  /** A pin moved (dragged, Move pin, or dropped from the tray): from where, for Ctrl+Z. */
  onMoved: (place: Location, pos: Pos | undefined) => void
  onNewAt: (pos: Pos) => void
  onNewPlace: () => void
  onSetMap: (patch: MapPatch) => void
  /** Turn the map a quarter turn clockwise (none on Play: a map's rotation is detail, for the Location page). */
  onRotate?: () => void
  onBack?: () => void
  /** The connection shown in the pane (highlighted on the map). */
  selectedConnectionId: string | null
  /** A right drag (or the link handle's drag) from one end to another: pins' place ids, or blocks' keys (`blockEnd`). */
  onConnect: (a: string, b: string) => void
  /** The link handle clicked: Connect to… from that place. */
  onConnectTo?: (id: string) => void
  /** A row of the table dragged by its grip from `from` to `to`: the keys renumber (keysAfterDrop). */
  onReorder?: (from: number, to: number) => void
  /** A new letter for this map's keys. */
  onKeyPrefix: (letter: string) => void
  /** Where the PCs are (Play's Map window: play state, never the Locations page's): their chips on pins, rows and
   * blocks, dragged to move them, and those at this map's own place in its corner. */
  party?: boolean
  /** Shown away from its page (the dashboard's Map window): no + Place, key letter or map buttons. */
  compact?: boolean
  /** The groups whose exits show as arrows (those standing in a room or on a block of this map; location-exits.tsx). */
  exitGroups?: ExitGroup[]
  /** An exit's arrow clicked: the group goes there. */
  onExit?: (group: ExitGroup, to: Spot) => void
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
  const viewOnly = useViewOnly()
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
        {!map && !props.compact && <>
          <button className="btn btn-sm location-map-sketch" onClick={() => props.onSetMap({ mapSketch: true })} title="Lay out its places on a blank canvas">Sketch layout</button>
          <button className="btn btn-sm location-map-add" onClick={async () => { const id = await window.api.image.importDialog(); if (id) props.onSetMap({ mapImageId: id }) }}
            title="A map image of this place, seen from above: its places are pins on it">+ Map image</button>
        </>}
        {map && !showTable && unplaced.length > 0 && <span className="location-tray" aria-label="Unplaced places">
          {unplaced.map(p => <TrayPin key={p.id} place={p} here={here} viewOnly={viewOnly} onSelect={props.onSelect} onOpen={props.onOpen} onMenu={props.onMenu} selected={props.selectedId === p.id} />)}
        </span>}
      </div>
      {!props.compact && <span className="location-map-corner" onDoubleClick={e => e.stopPropagation()}>
        {map && <KeyLetter here={here} onChange={props.onKeyPrefix} />}
        <button className="btn btn-sm location-new-place" onClick={props.onNewPlace}
          title={map ? 'A new place in this one (or double click the map where it is)' : 'A new place in this one'}>+ Place</button>
      </span>}
      {props.party && <HolderChips here={here} blocksShown={!showTable && !!here.mapGrid} />}
    </div>
  )
}

/**
 * Who stands at the map's own place itself, in none of its rooms or places (the PCs at the House of Night, not in a
 * room of its map): their chips in the box's bottom left corner, "Not in a room", so they never read as being in the
 * room a pin of theirs would be near. Draggable onto a pin, a row or a room like any chip. Those on one of its blocks
 * are drawn on the block instead (BlockChips), when the map shows its blocks.
 */
function HolderChips({ here, blocksShown }: { here: Here; blocksShown: boolean }) {
  const pcs = useActivePcs()
  const npcs = useAdventureStore(s => s.npcs)
  const blocks = new Set((here.mapBlocks ?? []).map(b => b.id))
  const onBlock = (blockId: string | undefined) => blocksShown && !!blockId && blocks.has(blockId)
  const theirs = pcs.filter(pc => pc.locationId === here.id && !onBlock(pc.blockId))
    .map(pc => ({ id: pc.id, name: pc.name || '?', color: pc.color, imageId: pc.tokenImageId, inside: false }))
  const them = npcs.filter(n => n.locationId === here.id && !onBlock(n.blockId)).sort(byName)
    .map(n => ({ id: n.id, name: n.name || '?', imageId: n.tokenImageId, inside: false, dead: n.dead }))
  if (!theirs.length && !them.length) return null
  const names = [...theirs, ...them].map(c => c.name).join(', ')
  return (
    <div className="location-holder-chips" onDoubleClick={e => e.stopPropagation()}
      title={`${names}: at ${here.name || 'this place'} itself, in no room or place on its map (drag a chip onto one, or right click one: Move PCs)`}>
      <span className="party-chips-inline"><PlaceChips pcs={theirs} npcs={them} draggable max={6} /></span>
      <span className="location-holder-chips-text">Not in a room</span>
    </div>
  )
}

/**
 * The map's key letter ("T" of T1, T2, …), before + Place: double click to change it (one letter, A-Z, upper-cased;
 * anything else puts it back). Places store their numbers alone, so their keys follow. A new map takes a letter no
 * other map has (nextKeyPrefix), but any letter may be shared: books reuse them (a town's A-F, a manor's A1-A17).
 */
function KeyLetter({ here, onChange }: { here: Here; onChange: (letter: string) => void }) {
  const letter = here.keyPrefix ?? ''
  return (
    <span className="location-key-letter">
      <InPlaceText className="location-key" value={letter} label="Key letter" title={`Key letter${letter ? ` (${letter}1, ${letter}2, …)` : ''}: double click to change`}
        shown={letter || <span style={{ color: 'var(--muted)' }}>–</span>}
        onCommit={text => { const c = text.toUpperCase(); if (/^[A-Z]$/.test(c)) onChange(c) }} />
    </span>
  )
}

/** A place from the tray being dragged onto the map. */
const trayDrag: { id: string | null } = { id: null }

function PlaceMap(props: PlacesProps) {
  const { here, places, selectedId, onSelect, onOpen, onMenu, onMapMenu, placing, seeding, onMoved, onNewAt, onSave, painting } = props
  const grid = here.mapGrid
  // On Play (the Map window) the map is for viewing: no pin moved, dropped from the tray or linked (shared/view-only.tsx).
  const viewOnly = useViewOnly()
  const url = useImage(here.mapImageId)
  const loaded = useImageSize(url)
  const size = here.mapImageId ? loaded : SKETCH_SIZE
  const rotation = here.mapRotation ?? 0
  const box = useRef<HTMLDivElement>(null)
  // The view (zoom and pan): fitted until the DM zooms or pans, and again when the map, its turn or (while fitted) the box changes.
  const mapView = useMapView(box, size, rotation, `${here.id}:${here.mapImageId}:${size?.w}x${size?.h}:${rotation}`)
  const { shown, panned, startPan } = mapView
  const [dragOver, setDragOver] = useState(false)
  // A pin being dragged: where it shows until it is dropped (then saved once).
  const [moving, setMoving] = useState<{ id: string; pos: Pos } | null>(null)
  const pcs = useActivePcs()
  const npcs = useAdventureStore(s => s.npcs)
  const locations = useAdventureStore(s => s.locations)
  const dups = duplicateKeys(places)
  const local = (x: number, y: number) => { const r = box.current!.getBoundingClientRect(); return { x: x - r.left, y: y - r.top } }
  const imageAt = (x: number, y: number): Pos | null => {
    if (!shown || !size) return null
    const p = toImage(local(x, y), size, rotation, shown)
    return p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 ? null : { x: round(p.x), y: round(p.y) }
  }
  // A right drag from a pin or a block (or a left drag from a selected pin's link handle): a dashed line follows the
  // pointer, the pin under it ringed; released over another pin, a room's floor or a block (2026-12-11: stairs often
  // start or end in a hallway), they're connected; anywhere else, or Esc, nothing. A right press that doesn't move is a
  // right click: the map opens the pin's (or block's) menu on its release (useMapView). Ends are a place's id or a
  // block's key (@common/location-connections `blockEnd`).
  const [linking, setLinking] = useState<{ from: string; to: Pos; over: string | null } | null>(null)
  const startLink = (e: React.PointerEvent, from: string) => {
    if (!shown || !size) return
    e.stopPropagation()
    if (e.button === 0) e.preventDefault()
    const win = windowOf(e.currentTarget)
    const endAt = (x: number, y: number) => {
      const id = (win.document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('.location-map .map-pin')?.dataset.id
      const owner = !id && grid ? ownerOf(areasNow, cellAt(grid, imagePx(x, y))) : null
      const end = id ?? (owner ? isBlockKey(owner) ? blockEnd(here.id, blockIdOf(owner)) : owner : null)
      return end && end !== from ? end : null
    }
    followPress(e, {
      slack: e.button === 2 ? MENU_SLACK : DRAG_SLACK,
      onMove: ev => setLinking({ from, to: local(ev.clientX, ev.clientY), over: endAt(ev.clientX, ev.clientY) }),
      onDrop: ev => { setLinking(null); const to = endAt(ev.clientX, ev.clientY); if (to) props.onConnect(from, to) },
      onCancel: () => setLinking(null),
    })
  }
  // A left drag on a pin moves it: the marker's centre (the place's point) follows the pointer, in the map's own window;
  // released, it is saved once and selected (Ctrl+Z puts it back).
  // On a map image the pin is grabbed by its label (or the key): the point keeps its offset from the pointer (no jump).
  const startMove = (e: React.PointerEvent, place: Location) => {
    if (!place.mapPos || !shown || !size || pressIgnored(e)) return
    let last: Pos | null = null
    const press = local(e.clientX, e.clientY), point = toScreen(place.mapPos, size, rotation, shown)
    const grab = ringed ? { x: point.x - press.x, y: point.y - press.y } : { x: 0, y: 0 }
    followPress(e, {
      onMove: ev => {
        const p = local(ev.clientX, ev.clientY)
        const at = toImage({ x: p.x + grab.x, y: p.y + grab.y }, size, rotation, shown)
        last = { x: round(clamp(at.x)), y: round(clamp(at.y)) }
        setMoving({ id: place.id, pos: last })
      },
      onDrop: () => { if (last) { onMoved(place, place.mapPos); onSave(place, { mapPos: last }); onSelect(place.id) } setMoving(null) },
      onCancel: () => setMoving(null),
    })
  }
  // The pins on the screen, and where their labels go (clear of each other and of every marker; usePinLabels).
  // Markers and chips are sized with the map (@common/pin-size: a grid square, the printed keys' size, a share of a
  // sketch), labels at screen size. On a map image (2026-12-11) nothing is drawn over the printed key: its name label
  // sits just under it (r: half the printed key's size, measured round the pins, else the marker's size over KEY_RING,
  // the key the ring was drawn round), the label the handle; connections end at that radius, short of the key.
  const ringed = !!here.mapImageId
  const keySize = usePrintedKeySize(here.mapImageId, useMemo(() => places.flatMap(p => p.mapPos ? [p.mapPos] : []), [places]), ringed)
  const sizing = { grid: ringed ? grid : undefined, keySize, sketch: !ringed }
  const pins = shown && size ? places.filter(p => p.mapPos).map(p => {
    const pos = moving?.id === p.id ? moving.pos : p.mapPos!
    const marker = markerImageSize(sizing, size, pos)
    const s = pinScreenSizes(marker, shown.scale)
    const r = ringed ? Math.max(MARKER_MIN_PX / 2, (keySize ?? marker / KEY_RING) * shown.scale / 2) : s.marker / 2
    return { place: p, at: toScreen(pos, size, rotation, shown), r, chip: s.chip, pcs: props.party ? pinPcs(locations, pcs, p.id) : [], npcs: pinNpcs(locations, npcs, p.id) }
  }) : []
  // A printed pin named nothing has no label (its key is printed on the map) unless it has no key either, or is being named.
  const unlabelled = (p: Location) => ringed && !p.name.trim() && !!p.key && props.renamingId !== p.id
  const labels = usePinLabels(() => box.current, pins.map(({ place: p, at, r, chip, pcs: ps, npcs: ns }) => ({ id: p.id, at, r, name: p.name, key: ringed ? undefined : p.key, printed: ringed, chips: { pcs: ps.length, npcs: ns.length, chip }, pinned: props.renamingId === p.id })))
  const radiusOf = (id: string) => pins.find(p => p.place.id === id)?.r
  const actions = useContext(ConnectionActionsContext)
  // Painting squares: a stroke's squares (shown as they will be) until the button is released, then saved at once. A
  // left drag extends the area it starts in (from an empty square: the room or block selected, else a new block), a
  // right drag erases; without moving, a left click selects what is there and a right click erases its square.
  const [stroke, setStroke] = useState<{ cells: Cell[]; target: string | null; add: boolean } | null>(null)
  const frame = shown && size ? { w: size.w, h: size.h, matrix: imageMatrix(size, rotation, shown) } : null
  const areasNow = useMemo(() => mapAreas(places, props.blocks), [places, props.blocks])
  const imagePx = (x: number, y: number) => { const p = toImage(local(x, y), size!, rotation, shown!); return { x: p.x * size!.w, y: p.y * size!.h } }
  // Only squares on the image.
  const onImage = (c: Cell) => { const b = cellBox(grid!, c); return b.x1 > 0 && b.y1 > 0 && b.x0 < size!.w && b.y0 < size!.h }
  // What a stroke from an empty square paints into: the place or block selected on this map.
  const selectedTarget = selectedId && places.some(p => p.id === selectedId) ? selectedId
    : props.selectedBlock && props.blocks.some(b => b.id === props.selectedBlock) ? blockKey(props.selectedBlock) : null
  const startPaint = (e: React.PointerEvent) => {
    if (!painting || !grid || !shown || !size || (e.button !== 0 && e.button !== 2)) return
    if ((e.target as HTMLElement).closest('.location-map-tools, .location-map-strip, .location-map-corner, .location-map-up, .grid-panel')) return
    e.preventDefault()
    e.stopPropagation()
    const add = e.button === 0
    let last = imagePx(e.clientX, e.clientY)
    const first = cellAt(grid, last)
    const owner = ownerOf(areasNow, first)
    const target = add ? owner ?? selectedTarget ?? blockKey(newBlockId(props.blocks.map(b => b.id))) : null
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    const cells = new Map<string, Cell>()
    const take = (cs: Cell[]) => {
      for (const c of cs) if (onImage(c)) cells.set(cellKey(c), c)
      if (moved || !add) setStroke({ cells: [...cells.values()], target, add })
    }
    take([first])
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return
      moved = true
      const p = imagePx(ev.clientX, ev.clientY)
      take(cellsAlong(grid, last, p))
      last = p
    }
    const up = (ev: PointerEvent) => {
      if (ev.button !== e.button) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setStroke(null)
      if (add && !moved) {
        if (!owner) onSelect(null)
        else if (isBlockKey(owner)) props.onSelectBlock(blockIdOf(owner))
        else onSelect(owner)
        return
      }
      if (cells.size) props.onPaint(target, [...cells.values()], add)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // Grid… › Measure: a left drag draws a box (the screen's), measured on release (a drag of a few pixels is none).
  const measure = props.measure
  const [measuring, setMeasuring] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const startMeasure = (e: React.PointerEvent) => {
    if (!measure || !shown || !size || e.button !== 0) return
    if ((e.target as HTMLElement).closest('.location-map-tools, .location-map-strip, .location-map-corner, .location-map-up, .grid-panel, .grid-measure-label')) return
    e.preventDefault()
    e.stopPropagation()
    const s = local(e.clientX, e.clientY), from = { x: e.clientX, y: e.clientY }
    let to = from
    const move = (ev: PointerEvent) => {
      to = { x: ev.clientX, y: ev.clientY }
      const p = local(ev.clientX, ev.clientY)
      setMeasuring({ x0: Math.min(s.x, p.x), y0: Math.min(s.y, p.y), x1: Math.max(s.x, p.x), y1: Math.max(s.y, p.y) })
    }
    const up = (ev: PointerEvent) => {
      if (ev.button !== 0) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setMeasuring(null)
      if (Math.hypot(to.x - from.x, to.y - from.y) < 6) return
      // Snapped within about ten screen pixels of where the pointer went down and up.
      measure.onDrag(imagePx(from.x, from.y), imagePx(to.x, to.y), 10 / shown.scale)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // The measured box's bottom left corner on the screen (for its count), whichever way the map is turned.
  const measureCorner = (() => {
    const b = measure?.box
    if (!b || !shown || !size) return null
    const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => toScreen({ x: x / size.w, y: y / size.h }, size, rotation, shown))
    // Kept inside the map's box (the count's field is about 180 by 30 pixels).
    const r = box.current?.getBoundingClientRect()
    const x = Math.min(...pts.map(p => p.x)), y = Math.max(...pts.map(p => p.y))
    return r ? { x: Math.max(4, Math.min(x, r.width - 184)), y: Math.max(4, Math.min(y, r.height - 34)) } : { x, y }
  })()
  const preview = stroke ? paintPreview(places, props.blocks, stroke.target, stroke.cells, stroke.add) : null
  // Each area's colour while painting, kept from one edit to the next while it stays apart from its neighbours'.
  const lastColors = useRef<Map<string, number>>(new Map())
  const colors = useMemo(() => {
    if (!painting) return null
    const areas = new Map(areasNow)
    for (const [k, v] of preview ?? []) areas.set(k, v)
    return (lastColors.current = colorAreas(areas, lastColors.current))
  }, [painting, areasNow, preview])
  // The square under the pointer while painting: whose it is, in the hint.
  const [hover, setHover] = useState<Cell | null>(null)
  const trackHover = (e: React.PointerEvent) => {
    if (!painting || !grid || !shown || !size) return
    const c = cellAt(grid, imagePx(e.clientX, e.clientY))
    const next = onImage(c) ? c : null
    if ((next && cellKey(next)) !== (hover && cellKey(hover))) setHover(next)
  }
  const ownerText = (owner: string) => {
    if (isBlockKey(owner)) return blockText(areasNow.get(owner)?.length ?? 0)
    const p = places.find(x => x.id === owner)
    return p ? `${keyLabel(p.key, here.keyPrefix)} ${p.name || 'Unnamed location'}`.trim() : null
  }
  // The rooms view's hint: whose the square under the pointer is, else what a stroke from an empty square paints into.
  const hintText = (() => {
    if (!painting) return null
    if (!grid) return 'No grid: Find rooms or Grid…'
    if (hover) { const owner = ownerOf(areasNow, hover); return owner ? ownerText(owner) : 'Empty' }
    return selectedTarget ? `Painting ${ownerText(selectedTarget)}` : 'Rooms'
  })()
  const selectedPlace = selectedId ? places.find(p => p.id === selectedId) : undefined
  return (
    <div ref={box} tabIndex={0} aria-label="Map" className={`location-map${placing || seeding ? ' placing' : ''}${painting ? ' painting' : ''}${measure?.on ? ' measuring' : ''}${props.busy ? ' busy' : ''}${dragOver ? ' dragover' : ''}${linking ? ' linking' : ''}${moving ? ' moving' : ''}${viewOnly ? ' view-only' : ''}${mapView.panClass}`}
      style={{ position: 'absolute', inset: 0 }}
      data-scale={shown?.scale} data-x={shown?.x} data-y={shown?.y} data-rotation={rotation}
      // A middle-button drag pans before anything else takes the press (painting, a pin).
      onPointerDownCapture={e => { startPan(e); if (!e.isPropagationStopped()) { if (measure?.on) startMeasure(e); else startPaint(e) } }}
      // A left drag on the empty map (or one a pin, a line or a tool didn't take) does nothing: not even the click it ends in.
      onPointerDown={e => { if (e.button === 0 && !(e.target as HTMLElement).closest('button, input, select, textarea, [contenteditable="true"]')) followPress(e, { onMove: () => {} }) }}
      onClickCapture={mapView.onClickCapture}
      onPointerMove={painting ? trackHover : undefined}
      onPointerLeave={painting ? () => setHover(null) : undefined}
      onClick={e => {
        if (painting) return
        if (panned.current) { panned.current = false; return }
        if ((e.target as HTMLElement).closest('.location-map-strip, .location-map-tools')) return
        if (seeding) { const at = imageAt(e.clientX, e.clientY); if (at) props.onSeed(at); return }
        if (placing) {
          const p = places.find(x => x.id === placing), at = imageAt(e.clientX, e.clientY)
          if (p && at) { onMoved(p, p.mapPos); onSave(p, { mapPos: at }); props.onSelect(placing) }
          return
        }
        onSelect(null)
      }}
      onDoubleClick={e => {
        if (placing || seeding || painting || (e.target as HTMLElement).closest('.map-pin, .map-area, button, .location-map-strip, .map-connection, .map-connection-label, .grid-panel')) return
        const at = imageAt(e.clientX, e.clientY)
        if (at) onNewAt(at)
      }}
      onKeyDown={mapView.onKeyDown}
      onContextMenu={e => { e.preventDefault(); if (!painting) onMapMenu(e.clientX, e.clientY) }}
      onDragOver={e => { if (trayDrag.id) { e.preventDefault(); setDragOver(true) } else if (chipDragged() && grid) e.preventDefault() }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        setDragOver(false)
        // A chip dropped on a room (or a block) of a battle map, away from its pin: it moves there, as onto its pin.
        if (chipDragged()) {
          e.preventDefault()
          const owner = grid && shown && size ? ownerOf(areasNow, cellAt(grid, imagePx(e.clientX, e.clientY))) : null
          if (owner && isBlockKey(owner)) dropChip(here.id, blockIdOf(owner))
          else if (owner) dropChip(owner)
          else dropChip(null)
          return
        }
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
      {frame && <AreaLayer places={places} blocks={props.blocks} selectedBlock={props.selectedBlock} onSelectBlock={props.onSelectBlock} onBlockMenu={props.onBlockMenu} grid={grid}
        linkTarget={linking?.over ?? null} onBlockPress={viewOnly ? undefined : (id, e) => { if (e.button === 2) startLink(e, blockEnd(here.id, id)) }} frame={frame} selectedId={selectedId} panned={panned} passive={!!placing || !!seeding || painting} preview={preview} colors={colors}
        onSelect={onSelect} onOpen={onOpen} onMenu={onMenu} />}
      {frame && grid && props.gridShown && <GridLines grid={grid} frame={frame} region={props.gridShown.region} />}
      {frame && painting && <SeedMarks place={selectedPlace} frame={frame} />}
      {frame && painting && grid && <OpeningMarks openings={here.location.mapOpenings} grid={grid} frame={frame} />}
      {frame && measure && measureCorner && <MeasureLayer measure={measure} frame={frame} corner={measureCorner} />}
      {measuring && <div className="grid-measure-drag" style={{ left: measuring.x0, top: measuring.y0, width: measuring.x1 - measuring.x0, height: measuring.y1 - measuring.y0 }} />}
      {shown && size && <ConnectionLayer parentId={here.id} selectedId={props.selectedConnectionId} panned={panned} img={size} grid={grid} taken={labels.taken} radiusOf={radiusOf}
        posOf={p => p.mapPos ? (moving?.id === p.id ? moving.pos : p.mapPos) : null}
        project={pos => toScreen(pos, size, rotation, shown)} unproject={at => toImage(at, size, rotation, shown)}
        draft={linking && { from: linking.from, to: linking.to }} onSelect={id => actions.select(id)} onMenu={actions.menu} onFollow={actions.follow} />}
      {pins.map(({ place: p, at, r, chip, pcs: ps, npcs: ns }) => {
        return <Pin key={p.id} place={p} at={at} r={r} printed={ringed} noLabel={unlabelled(p)} chip={chip} chipLayout={labels.chips.get(p.id) ?? null} labelAt={labels.placed.get(p.id)} prefix={here.keyPrefix} dup={isDuplicateKey(dups, p.key)} selected={selectedId === p.id}
          pcs={ps} npcs={ns} renaming={props.renamingId === p.id} onRenameEnd={props.onRenameEnd} onSave={onSave} linkTarget={linking?.over === p.id}
          handle={!viewOnly && selectedId === p.id && !placing && !seeding && !painting && !linking && !moving}
          onHandleDown={e => startLink(e, p.id)} onHandleClick={() => props.onConnectTo?.(p.id)}
          onPointerDown={e => { if (viewOnly) return; if (e.button === 2) startLink(e, p.id); else if (e.button === 0) startMove(e, p) }}
          onClick={e => { e.stopPropagation(); if (!placing) onSelect(p.id) }}
          onDoubleClick={e => { e.stopPropagation(); onOpen(p.id) }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); if (!linking) onMenu(p.id, e.clientX, e.clientY) }} />
      })}
      {frame && grid && shown && size && <BlockChips holder={here.location} blocks={props.blocks} grid={grid} frame={{ size, rotation, view: shown }} party={!!props.party} />}
      {frame && grid && shown && size && props.exitGroups && props.onExit && !painting && !placing && !seeding && !measure?.on && !linking && (
        <ExitLayer holder={here.location} places={places} grid={grid} frame={{ size, rotation, view: shown }} groups={props.exitGroups} onMove={props.onExit} />
      )}
      {placing && <span className="location-map-placing" style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', zIndex: 3, background: 'var(--surface)', border: '1px solid var(--border)', padding: '2px 8px', fontSize: 12 }}>
        {places.find(p => p.id === placing)?.name}: click where it goes (Esc cancels)</span>}
      {seeding && <span className="location-map-placing" style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', zIndex: 3, background: 'var(--surface)', border: '1px solid var(--border)', padding: '2px 8px', fontSize: 12 }}>
        {places.find(p => p.id === seeding)?.name}: click inside the room (Esc cancels)</span>}
      {painting && <span className="location-map-placing location-map-painting" title={PAINT_HELP[0].toUpperCase() + PAINT_HELP.slice(1)}
        style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', zIndex: 3, background: 'var(--surface)', border: '1px solid var(--border)', padding: '2px 8px', fontSize: 12 }}>
        {measure?.on ? 'Measure: drag corner to corner' : hintText} (Esc ends)</span>}
      {props.gridPanel}
      <MapTools view={mapView} onRotate={props.onRotate}>
        {/* The rooms view's own tools, above its brush (which stays put). */}
        {here.mapImageId && painting && <>
          <button className="location-map-tool location-find-rooms" onClick={props.onFindRooms} disabled={props.busy} aria-label="Find rooms"
            title="Find rooms: each pin gets the squares of its room, the floor left becomes blocks (replaces every room and block here)">
            <Icon name="wand-sparkles" /></button>
          <button className={`location-map-tool location-grid-item${props.gridShown?.region !== undefined ? ' pressed' : ''}`} onClick={props.onGrid} aria-label="Grid"
            title="Grid…: nudge the map's squares when they're off">
            <Icon name="grid-3x3" /></button>
        </>}
        {here.mapImageId && !props.compact && <button className={`location-map-tool location-paint${painting ? ' pressed' : ''}`} aria-pressed={painting} aria-label="Rooms"
          onClick={props.onTogglePaint} title={painting ? 'Rooms (Esc ends)' : 'Rooms'}>
          <Icon name="paintbrush" />
        </button>}
      </MapTools>
    </div>
  )
}

/** What painting does, in its tooltips. */
export const PAINT_HELP = 'drag from a room or block to extend it, from an empty square into the one selected (a new block with none); right drag to erase; click to select; middle drag pans; Ctrl+Z undoes (Esc ends)'
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const round = (n: number) => Math.round(n * 10000) / 10000


/** A key as shown ("C3"), with a warning when another place on the map has it too. */
function KeyText({ place, prefix, dup, letterOnly }: { place: Location; prefix: string | undefined; dup: boolean; /** Only the warning and the map's letter (the number being edited after it). */ letterOnly?: boolean }) {
  const label = keyLabel(place.key, prefix)
  return <>{dup && <WarningIcon icon="triangle-exclamation-point" text={`Two places on this map are ${label}: give one of them another key`} />}{letterOnly ? prefix : label}</>
}

function Pin({ place, at, r, printed, noLabel, chip, chipLayout, prefix, dup, selected, pcs, npcs, renaming, onRenameEnd, onSave, linkTarget, labelAt, handle, onHandleDown, onHandleClick, ...handlers }: {
  place: Location
  /** Where its label goes (usePinLabels). */
  labelAt: Placement | undefined
  /** Its marker's centre (the place's point) in the map's box, in pixels, and its radius on the screen (on a map image half its printed key). */
  at: Pos
  r: number
  /** On a map image (2026-12-11): nothing over its printed key, its label its name alone, the label the handle. */
  printed: boolean
  /** No label (a printed pin named nothing: its printed key shows it), only the hit box over the key. */
  noLabel: boolean
  /** Its chips' size on the screen (null: a count) and their layout. */
  chip: number | null
  chipLayout: ChipLayout | null
  prefix: string | undefined
  dup: boolean
  selected: boolean
  pcs: ReturnType<typeof pinPcs>
  npcs: ReturnType<typeof pinNpcs>
  renaming: boolean
  onRenameEnd: () => void
  onSave: (place: Location, patch: Partial<Location>) => void
  /** The pin a connection being drawn would end at. */
  linkTarget: boolean
  /** Its link handle shows (selected, on the Location page): dragged onto another pin it connects them, clicked Connect to…. */
  handle: boolean
  onHandleDown: (e: React.PointerEvent) => void
  onHandleClick: () => void
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onPointerDown' | 'onClick' | 'onDoubleClick' | 'onContextMenu'>) {
  const xp = useEncounterXp()
  const party = useParty()
  const enc = useEncounterFacts(place.id, xp, party)
  const [dropping, setDropping] = useState(false)
  const label = keyLabel(place.key, prefix)
  const name = place.name || 'Unnamed location'
  // A reference, "Sitting Room (A8)": a printed pin's tooltip (its label is its name alone).
  const ref = label ? `${name} (${label})` : name
  // The link handle: at a printed pin's label's right end (the label is the pin), else at the marker's rim, top right.
  const shownLabel = printed && !noLabel && labelAt && labelAt.form !== 'none' ? labelAt.rect : null
  const handleAt = shownLabel ? { x: shownLabel.x + shownLabel.w - at.x + 11, y: shownLabel.y + shownLabel.h / 2 - at.y } : { x: (r + 11) * Math.SQRT1_2, y: -(r + 11) * Math.SQRT1_2 }
  return (
    <MapPin id={place.id} name={name} x={at.x} y={at.y} r={r} printed={printed} noLabel={noLabel} className={printed && !place.name.trim() ? 'unnamed' : undefined} faceImageId={place.sceneImageId ?? place.mapImageId}
      faceText={label || (place.name.trim()[0] ?? '?').toUpperCase()} hidden={!place.revealed} selected={selected} droptarget={dropping || linkTarget}
      tabIndex={0} role="button" aria-label={`${label ? label + ' ' : ''}${place.name}`} title={!place.revealed ? 'Hidden from players' : undefined}
      keyText={label && !printed ? <KeyText place={place} prefix={prefix} dup={dup} /> : undefined} fullText={printed ? ref : `${label ? label + ' ' : ''}${name}`} labelAt={labelAt}
      label={renaming ? <InPlaceText value={place.name} autoEdit label="Name" onCommit={name => { if (name) onSave(place, { name }) }} onEditEnd={onRenameEnd} /> : printed && dup ? <><WarningIcon icon="triangle-exclamation-point" text={`Two places on this map are ${label}: give one of them another key`} />{name}</> : undefined}
      badge={enc?.difficulty ? { color: enc.difficulty.color, title: `Encounter: level ${enc.level}, ${enc.difficulty.label}`, hollow: 'target' in enc.difficulty && !!enc.difficulty.target } : enc ? { color: 'var(--muted)', title: enc.alone ? 'Skill challenge' : 'Encounter' } : undefined}
      chips={chipNodes(pcs, npcs, chip, true)} chipLayout={chipLayout} chipNames={[...pcs, ...npcs].map(c => c.name).join(', ')}
      onDragOver={e => { if (chipDragged()) { e.preventDefault(); setDropping(true) } }}
      onDragLeave={() => setDropping(false)}
      onDrop={e => { setDropping(false); if (chipDragged()) { e.preventDefault(); e.stopPropagation(); dropChip(place.id) } }}
      extra={handle && <LinkHandle at={handleAt} onPointerDown={onHandleDown} onClick={onHandleClick} />}
      {...handlers} />
  )
}

/** The places as a table: key, name, encounter (level and difficulty), treasure not yet found, the NPCs (and on Play the PCs) there, the places connected to it. */
function PlacesTable({ here, places, selectedId, onSelect, onOpen, onMenu, renamingId, onRenameEnd, onSave, onReorder, party: withPcs }: PlacesProps) {
  // Rows drag by the grip before their key (clicks, double clicks and the menu stay the row's).
  const drag = useDragReorder(places.length, onReorder)
  const xp = useEncounterXp()
  const party = useParty()
  const worth = useUnfoundWorth()
  const pcs = useActivePcs()
  const npcs = useAdventureStore(s => s.npcs)
  const locations = useAdventureStore(s => s.locations)
  const dups = duplicateKeys(places)
  const [dropOn, setDropOn] = useState<string | null>(null)
  return (
    <div className="location-table" role="grid" aria-label="Places">
      <div className="sb-columns" role="row"><span>Key</span><span>Name</span><span title="Its encounter's level and difficulty">Encounter (level)</span><span title="Not yet found">Treasure</span><span title={withPcs ? 'The PCs and NPCs there' : 'The NPCs there'}>Who</span><span>Connected</span></div>
      {places.length === 0
        ? <div className="location-empty">No places</div>
        : <div className="striped-rows">
            {places.map((p, i) => {
              const inside = locations.filter(l => l.parentId === p.id).length
              const here_ = withPcs ? pinPcs(locations, pcs, p.id) : []
              const npcsHere = pinNpcs(locations, npcs, p.id)
              return (
                <div key={p.id} {...drag?.row(i)} role="row" tabIndex={0} data-id={p.id} aria-selected={selectedId === p.id}
                  className={`sb-list-row location-row${dropOn === p.id ? ' droptarget' : ''}`}
                  onClick={() => onSelect(p.id)} onDoubleClick={() => onOpen(p.id)}
                  onContextMenu={e => { e.preventDefault(); onMenu(p.id, e.clientX, e.clientY) }}
                  onDragOver={e => { if (chipDragged()) { e.preventDefault(); setDropOn(p.id) } }}
                  onDragLeave={() => setDropOn(d => d === p.id ? null : d)}
                  onDrop={e => { setDropOn(null); if (chipDragged()) { e.preventDefault(); dropChip(p.id) } }}>
                  <span className="location-key-cell" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <DragGrip drag={drag} index={i} />
                    <InPlaceText className="location-key" value={p.key ?? ''} label="Key" title="Double click to change the key"
                      prefix={p.key ? <KeyText place={p} prefix={here.keyPrefix} dup={isDuplicateKey(dups, p.key)} letterOnly /> : undefined}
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
                  <span className="party-chips-inline">{here_.length || npcsHere.length ? <PlaceChips pcs={here_} npcs={npcsHere} draggable max={5} /> : null}</span>
                  <span className="location-row-connected" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}><ConnectedTo id={p.id} terse none={<span style={{ color: 'var(--muted)' }}>–</span>} /></span>
                </div>
              )
            })}
          </div>}
    </div>
  )
}

/**
 * A selected pin's or card's link handle, at its rim (top right): dragged (left) onto another it connects them; clicked,
 * Connect to…. A same-size control over the map, its offset from the object's centre in pixels.
 */
export function LinkHandle({ at, onPointerDown, onClick, style }: { at: Pos; onPointerDown: (e: React.PointerEvent) => void; onClick: () => void; style?: React.CSSProperties }) {
  return (
    <button className="link-handle" aria-label="Connect" title="Connect: drag onto another (click: Connect to…)" style={{ left: at.x, top: at.y, ...style }}
      onPointerDown={e => { if (e.button === 0) onPointerDown(e) }}
      onClick={e => { e.stopPropagation(); onClick() }} onDoubleClick={e => e.stopPropagation()}>
      <Icon name="link" />
    </button>
  )
}

/** The tray's pins' marker radius (screen pixels). */
const TRAY_R = 13

/**
 * A place not on the map, in the tray along the box's top: drawn as its pin would be on this map (on a map image its
 * label alone, its key before its name as no key is printed under it; on a sketch its face, its name under it); a plain
 * drag puts it on the map (HTML drag and drop: the map's drop). Click selects it, double click opens it, right click
 * opens its menu.
 */
function TrayPin({ place: p, here, viewOnly, selected, onSelect, onOpen, onMenu }: { place: Location; here: Here; viewOnly: boolean; selected: boolean; onSelect: (id: string) => void; onOpen: (id: string) => void; onMenu: (id: string, x: number, y: number) => void }) {
  const label = keyLabel(p.key, here.keyPrefix)
  const name = p.name || 'Unnamed location'
  const printed = !!here.mapImageId
  const tip = `${label ? `${name} (${label})` : name}${viewOnly ? '' : ': drag onto the map'}`
  return (
    <span className="location-tray-place" draggable={!viewOnly} data-id={p.id} title={tip}
      onDragStart={e => { trayDrag.id = p.id; e.dataTransfer.setData('text/plain', p.name); e.dataTransfer.effectAllowed = 'move' }}
      onDragEnd={() => { trayDrag.id = null }}
      onClick={() => onSelect(p.id)} onDoubleClick={() => onOpen(p.id)}
      onContextMenu={e => { e.preventDefault(); onMenu(p.id, e.clientX, e.clientY) }}>
      <MapPin id={p.id} name={name} x={0} y={0} r={TRAY_R} printed={printed} hit={false} faceImageId={p.sceneImageId ?? p.mapImageId}
        faceText={label || (p.name.trim()[0] ?? '?').toUpperCase()} hidden={!p.revealed} selected={selected}
        keyText={label || undefined} fullText={tip} />
    </span>
  )
}
