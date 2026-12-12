// A location's page, one level of the adventure's places at a time (location-tree.ts, location-map.ts): the place to
// read and run at the table. The adventure's top level is its root, a place like any other (`Adventure.rootLocationId`:
// the setting, with its own name, description and map), shown when no location is named. A banner (its image, the
// path of places holding it, its name; icons after the name: map or table, ⋯; what players see is
// the dashboard's, @common/play-player), then at the left the places in it, as pins on its map or as a table
// (location-map.tsx), and at the right one location at a time (location-pane.tsx): this one, or the place selected.
// Only a container (a map, or places inside it; the root) has a page: a room opened is selected on its container's
// (open-place.ts), and its menu offers the ways to give it one (Add map image…, Sketch layout, New place inside).
// No edit mode: text is edited in place by double click, pins move by a plain drag (shared/pointer-drag.ts), a menu (right click, or ⋯)
// holds the rest. Esc steps back one thing at a time: a field, a menu or dialog, a picker, Move pin, the selection.
// Delete removes what is selected: a connection at once, a place after the menu's confirm, a trap or treasure
// of this location shown in the pane.
// Connections between places (location-connections.tsx) are drawn on the map, made by a right drag from a pin to another, a
// selected pin's link handle or Connect to…,
// and shown in the pane when selected.
// Where things go: the banner's icons are frequent actions on this location (map or table); its ⋯ holds occasional
// changes to it (banner, map image, renumber, rotate); the map's corner tools are about
// the map in front of you: the view (zoom, fit, rotate) and the rooms view.
// Rooms on a battle map (location-areas.tsx), squares of the map's grid, all in the rooms view (the brush in the map's
// corner tools, on a map with an image, or Paint squares in a place's or block's menu): Find rooms and Grid… above the
// brush while it is open, and painting (every area in its colour, a drag extending the one it starts in or, from an
// empty square, the one selected, a right drag erasing); Add a room part here… in a place's menu. Find rooms starts
// from scratch, replacing every area and block on the map, and asks first when the DM has painted any since.
// The map's blocks (floor no place has, @common/map-blocks) are selected like places, leaving the pane as it is; their
// menu holds Hidden, Make a place and Delete (Del too).

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Location, MapBlock } from '@common/types'
import { hasPage, pageFor, parentOf } from '@common/location-tree'
import { addMapImage, newPlaceInside, openPlace, sketchLayout } from './open-place'
import { keysAfterDrop, nextKey, nextKeyPrefix, nextRotation, placesIn, readingOrder, renumberChanges, keyLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useImage } from '../../hooks/use-image'
import { generateId } from '@common/utils/id'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { Modal } from '../shared/Modal'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { deleteTreasure, useLiveRecord } from '../treasure/treasure-data'
import { trapKey } from './EncounterTraps'
import { LocationPath, moveNpcsItems } from './location-places'
import { PlacesBox, hasMap, usePlacesView, type Here, type MapPatch, type Pos } from './location-map'
import { LocationPane, type PaneMode } from './location-pane'
import { Menu, type MenuItem } from './location-menus'
import { ConnectionActionsContext, connectPlaces, connectionMenu, type ConnectionActions } from './location-connections'
import { blockEnd, blockMadePlace, parseEnd } from '@common/location-connections'
import { partMenuItem } from './location-part'
import { markMenuItems } from '../story/level-mark'
import { GridPanel, addRoomPart, blockToPlace, detectGrid, findRoomsOnMap, measureOnMap, paintOnMap, undoPaint, type Blocks, type MeasureState, type PaintUndo } from './location-areas'
import { applyMeasure, otherCount, type Measure } from '@common/grid-measure'
import { blockIdOf, isBlockKey, paintedOnMap, revealAllOnMap, withBlocksRevealed, type RevealAll } from '@common/map-blocks'
import { type Cell, type MapGrid } from '@common/map-grid'
import { useStory } from '../../hooks/use-story'
import '../creature/statblock.css'
import './location-map.css'

const now = () => new Date().toISOString()
const countText = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
const saveLocation = (l: Location, patch: Partial<Location>) => window.api.entity.save('location', { ...l, ...patch, updatedAt: now() })

/**
 * A location's page; without `locationId`, the adventure's root (its top level). Only a container has one
 * (`pageFor`): a view still naming a room (an old view, or a place whose map or places just went) shows the page
 * holding it with it selected.
 */
export function LocationEditor({ locationId, selectId, selectBlock, rename, n }: { locationId?: string; selectId?: string; selectBlock?: string; rename?: boolean; n?: number }) {
  const id = useAdventureStore(s => locationId ?? s.adventure?.rootLocationId)
  const locations = useAdventureStore(s => s.locations)
  const page = id ? pageFor(locations, id) : undefined
  const stored = page && locations.find(l => l.id === page.pageId)
  if (!page || !stored) return <div style={{ color: 'var(--muted)', padding: 'var(--space-6)' }}>This location no longer exists.</div>
  return page.selectId
    ? <PlacePage key={stored.id} stored={stored} selectId={page.selectId} />
    : <PlacePage key={stored.id} stored={stored} selectId={selectId} selectBlock={selectBlock} rename={rename} n={n} />
}

function PlacePage({ stored, selectId, selectBlock, rename, n }: { stored: Location; selectId?: string; selectBlock?: string; rename?: boolean; n?: number }) {
  // Edits go on the latest version at once (a broadcast older than the last edit is ignored), so typing never jumps back.
  const [location, save] = useLiveRecord(stored, 'location')
  const locations = useAdventureStore(s => s.locations)
  const parentId = parentOf(locations, location)
  const parent = parentId ? locations.find(l => l.id === parentId) : undefined
  const here: Here = {
    id: location.id, name: location.name, location, mapImageId: location.mapImageId, mapSketch: location.mapSketch, mapRotation: location.mapRotation, mapGrid: location.mapGrid, mapBlocks: location.mapBlocks, keyPrefix: location.keyPrefix,
    ...(parent && { up: { id: parent.id, name: parent.name } }),
  }
  // A new map (where there was none) gets a letter for its keys; a map replaced keeps the letter it had, or none (the
  // root's map often has none: its places' keys show alone, as the top level's always did).
  const setMap = (patch: MapPatch) =>
    save({ ...patch, ...(!location.keyPrefix && !hasMap(location) && (patch.mapImageId || patch.mapSketch) && { keyPrefix: nextKeyPrefix(locations, location.id, location.name) }) })
  return <LocationPage here={here} bannerImageId={location.sceneImageId} selectId={selectId} selectBlock={selectBlock} rename={rename} n={n} onSaveHere={save} onSetMap={setMap} />
}

type MenuState = { kind: 'place'; id: string; x: number; y: number } | { kind: 'block'; id: string; x: number; y: number } | { kind: 'page'; x: number; y: number; mapOnly?: boolean } | { kind: 'connection'; id: string; x: number; y: number }

function LocationPage({ here, bannerImageId, selectId, selectBlock: selectBlockId, rename, n, onSaveHere, onSetMap }: {
  here: Here
  bannerImageId?: string
  selectId?: string
  /** A block of its map selected (a connection's end followed here). */
  selectBlock?: string
  rename?: boolean
  n?: number
  onSaveHere: (patch: Partial<Location>) => void
  onSetMap: (patch: MapPatch) => void
}) {
  const locations = useAdventureStore(s => s.locations)
  const story = useStory()
  const setView = useUiStore(s => s.setView)
  const [view, toggleView] = usePlacesView()
  const places = useMemo(() => placesIn(locations, here.id), [locations, here.id])
  const [selectedId, setSelectedId] = useState<string | null>(selectId ?? null)
  const selected = (selectedId && places.find(l => l.id === selectedId)) || null
  // The map's blocks (floor no place has): the one selected (a place or a block, never both), and the latest list
  // (saved at once, before its broadcast comes back), for painting and Find rooms.
  const [selectedBlock, setSelectedBlock] = useState<string | null>(selectBlockId ?? null)
  const blockList = here.mapBlocks ?? []
  const block = (selectedBlock && blockList.find(b => b.id === selectedBlock)) || null
  const blocksNow = useRef(blockList)
  const blocksProp = useRef(here.mapBlocks)
  if (here.mapBlocks !== blocksProp.current) { blocksProp.current = here.mapBlocks; blocksNow.current = blockList }
  const blocks: Blocks = {
    get list() { return blocksNow.current },
    save: list => { blocksNow.current = list; onSetMap({ mapBlocks: list.length ? list : undefined }) },
  }
  const [mode, setMode] = useState<PaneMode>({ kind: 'here' })
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [placing, setPlacing] = useState<string | null>(null)
  // Add a room part here: the place whose room part is filled from the next click on the map.
  const [seeding, setSeeding] = useState<string | null>(null)
  // Painting squares (the rooms and blocks in colours, a drag extending the one it starts in); Grid… open (the lattice
  // adjusted, and the grid as it was, for Cancel; Measure on, the box it last measured and whether its count is asked).
  const [painting, setPainting] = useState(false)
  const [gridEdit, setGridEdit] = useState<{ region: number; before: MapGrid | undefined; measuring?: boolean; box?: Measure | null; ask?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  // Find rooms asking before it replaces what the DM painted (how many rooms and blocks).
  const [replacing, setReplacing] = useState<{ rooms: number; blocks: number } | null>(null)
  // What went wrong (Find rooms found nothing, a room not found), in a dialog.
  const [notice, setNotice] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(rename && selectId ? selectId : null)
  const [renumbering, setRenumbering] = useState(false)
  // Hide all / Show all on this map, asking first: what it would change.
  const [revealing, setRevealing] = useState<{ reveal: boolean; change: RevealAll } | null>(null)
  const [deleting, setDeleting] = useState<Location | null>(null)
  // What Ctrl+Z puts back: a pin move (the place and where it was), a table drop (the keys it changed, as they were),
  // a paint, or Hide all / Show all (each place's and block's shown state before).
  const undo = useRef<({ id: string; pos: Pos | undefined } | { keys: { id: string; key: string | undefined }[] } | { paint: PaintUndo } | { reveal: RevealAll })[]>([])
  const map = hasMap(here)
  const table = !map || view === 'table'

  // Selecting (or deselecting: a click on the map or the table outside its places) closes a picker or a stat block in the pane.
  const select = (id: string | null) => { setSelectedId(id); setSelectedBlock(null); setMode({ kind: 'here' }) }
  const selectBlock = (id: string) => { setSelectedId(null); setSelectedBlock(id); setMode({ kind: 'here' }) }
  // This page opened again (a link to a room here, or to the page itself): that room selected, or none.
  const firstView = useRef(true)
  useEffect(() => {
    if (firstView.current) { firstView.current = false; return }
    if (selectBlockId) selectBlock(selectBlockId)
    else select(selectId ?? null)
    if (rename && selectId) setRenamingId(selectId)
  }, [selectId, selectBlockId, n])
  // Opening a place (double click, Enter, Open): a container's page; a room (no page: pageFor) is selected here.
  const open = (id: string) => { const l = latest(id); if (l && !hasPage(useAdventureStore.getState().locations, l)) select(id); else openPlace(id) }
  const back = () => here.up && setView({ type: 'location', locationId: here.up.id, selectId: here.id })
  // Connections: an end on this map is selected; any other is shown selected on the map holding it (a block's end: on
  // its holder's map, the block selected).
  const connectionActions: ConnectionActions = {
    follow: key => {
      const end = parseEnd(key)
      if (end.blockId) {
        if (end.placeId === here.id) selectBlock(end.blockId)
        else setView({ type: 'location', locationId: end.placeId, selectBlock: end.blockId, n: Date.now() })
        return
      }
      const id = end.placeId
      if (places.some(p => p.id === id)) { select(id); return }
      const l = latest(id)
      if (l) setView({ type: 'location', locationId: parentOf(useAdventureStore.getState().locations, l) ?? id, selectId: id })
    },
    select: (id, note) => { setSelectedId(null); setSelectedBlock(null); setMode({ kind: 'connection', id, ...(note && { note: Date.now() }) }) },
    menu: (id, x, y) => setMenu({ kind: 'connection', id, x, y }),
  }
  const connect = async (a: string, b: string) => { const c = await connectPlaces(a, b); if (c) connectionActions.select(c.id) }
  // Connect to… from an end: a place (its id) or a block (its key, `blockEnd`), selected meanwhile.
  const connectFrom = (id: string) => {
    const end = parseEnd(id)
    setSelectedId(end.blockId || id === here.id ? null : id)
    setSelectedBlock(end.blockId ?? null)
    setMode({ kind: 'connect', from: id })
  }
  const latest = (id: string) => useAdventureStore.getState().locations.find(l => l.id === id)
  const create = async (patch: Partial<Location>) => {
    const l: Location = { id: generateId(), name: 'New Location', description: '', tags: [], createdAt: now(), updatedAt: now(), parentId: here.id, ...patch }
    await window.api.entity.save('location', l as unknown as Record<string, unknown>)
    setSelectedId(l.id)
    setSelectedBlock(null)
    setMode({ kind: 'here' })
    setRenamingId(l.id)
  }
  const newAt = (pos: Pos) => void create({ key: nextKey(places), mapPos: pos })
  const newPlace = () => void create({ key: nextKey(places) })
  const moved = (place: Location, pos: Pos | undefined) => { undo.current.push({ id: place.id, pos }); setPlacing(null) }
  // A row dragged in the table: the keys renumber (keysAfterDrop); Ctrl+Z puts them back.
  const reorder = (from: number, to: number) => {
    const changes = keysAfterDrop(places, from, to)
    if (!changes.length) return
    undo.current.push({ keys: changes.map(c => ({ id: c.place.id, key: c.from })) })
    for (const c of changes) void saveLocation(latest(c.place.id) ?? c.place, { key: c.to })
  }
  const pickImage = async (field: 'sceneImageId') => { const id = await window.api.image.importDialog(); if (id) onSaveHere({ [field]: id }) }
  const rotate = () => onSetMap({ mapRotation: nextRotation(here.mapRotation) || undefined })
  const pickMap = async () => { const id = await window.api.image.importDialog(); if (id) onSetMap({ mapImageId: id, mapSketch: undefined, mapGrid: undefined, mapBlocks: undefined, mapOpenings: undefined }) }
  // Rooms on the map image (location-areas.tsx): found from the pins (from scratch), painted or erased, a part added from a click.
  // A paint's undo restores the squares and blocks as they were before it, so anything else that rewrites them (Find
  // rooms, a room part, the grid, Make a place, Hidden) forgets the paints before it: an undo then would
  // put back a stale state over the new one (the DM's G11 swapped with its hallway, 2026-11-20).
  const forgetPaints = () => { undo.current = undo.current.filter(u => !('paint' in u)) }
  const saveGrid = (mapGrid: MapGrid) => { forgetPaints(); onSetMap({ mapGrid }) }
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try { await new Promise(r => setTimeout(r, 30)); await work() }
    catch (e) { setNotice(`Could not read the map: ${(e as Error).message}`) }
    finally { setBusy(false) }
  }
  const currentPlaces = () => placesIn(useAdventureStore.getState().locations, here.id)
  // Find rooms replaces every area and block on the map: what the DM painted since the last one, after asking.
  const findRoomsHere = (asked = false) => {
    const mapId = here.mapImageId
    const painted = paintedOnMap(currentPlaces(), blocks.list)
    if (!asked && (painted.rooms || painted.blocks)) { setReplacing(painted); return }
    setReplacing(null)
    forgetPaints()
    if (mapId) void run(async () => {
      const found = await findRoomsOnMap(mapId, currentPlaces(), here.mapGrid, blocks, saveGrid, mapOpenings => onSetMap({ mapOpenings }))
      if (found === null) setNotice('No grid found on this map: set one with Grid….')
      else if (!found) setNotice('No rooms found on this map.')
    })
  }
  const seedRoom = (pos: Pos) => {
    const l = seeding ? latest(seeding) : undefined
    const mapId = here.mapImageId
    setSeeding(null)
    forgetPaints()
    if (l && mapId) void run(async () => { if (!await addRoomPart(mapId, l, pos, currentPlaces(), here.mapGrid, blocks, saveGrid)) setNotice('No room found there.') })
  }
  // The map's grid, found if it has none yet (a guess to adjust when none shows: then Grid… opens).
  const ensureGrid = async (): Promise<boolean> => {
    if (here.mapGrid || !here.mapImageId) return !!here.mapGrid
    let ok = false
    await run(async () => {
      const { grid, found } = await detectGrid(here.mapImageId!)
      saveGrid(grid)
      if (found) ok = true
      else setGridEdit({ region: 0, before: undefined })
    })
    return ok
  }
  // The rooms view (the brush, or Paint squares in a menu: with that place or block selected): a stroke extends the
  // room or block it starts in (from an empty square, the one selected, else a new block), selecting it, or erases.
  // Without a grid yet it shows Find rooms and Grid…, which find or set one.
  const startPainting = (target?: { place: string } | { block: string }) => {
    if (target && 'place' in target) select(target.place)
    else if (target) selectBlock(target.block)
    setPlacing(null)
    setSeeding(null)
    setPainting(true)
  }
  const togglePaint = () => { if (painting) { setPainting(false); if (gridEdit) setGridEdit(null) } else startPainting() }
  const paint = (target: string | null, cells: Cell[], add: boolean) => {
    void paintOnMap(target, cells, add, currentPlaces(), blocks).then(before => {
      if (before.places.length || before.blocks) undo.current.push({ paint: before })
    })
    if (target && isBlockKey(target)) selectBlock(blockIdOf(target))
    else if (target) select(target)
  }
  // A block: Hidden, Make a place (its squares become a new place's, named at once), Delete (Ctrl+Z puts it back).
  const blockHidden = (id: string) => { forgetPaints(); blocks.save(blocks.list.map(b => b.id === id ? { ...b, revealed: b.revealed ? undefined : true } : b)) }
  // Hide all / Show all on this map (the page's ⋯): the shown state of every place directly on it and every block,
  // set (`states` each as it should be); Ctrl+Z sets them back. Places on other maps (sub-maps) keep theirs.
  const setReveals = (states: RevealAll) => {
    forgetPaints()
    if (states.blocks.length) blocks.save(withBlocksRevealed(blocks.list, new Map(states.blocks.map(b => [b.id, b.revealed]))))
    for (const p of states.places) { const l = latest(p.id); if (l) void saveLocation(l, { revealed: p.revealed || undefined }) }
  }
  const revealAll = (reveal: boolean) => revealAllOnMap(locations, here.id, blocks.list, reveal)
  const applyRevealAll = (reveal: boolean) => {
    const change = revealAll(reveal)
    setRevealing(null)
    if (!change.places.length && !change.blocks.length) return
    undo.current.push({ reveal: change })
    setReveals({ places: change.places.map(p => ({ id: p.id, revealed: reveal || undefined })), blocks: change.blocks.map(b => ({ id: b.id, revealed: reveal || undefined })) })
  }
  const deleteBlock = (id: string) => {
    const before = blocks.list
    if (!before.some(b => b.id === id)) return
    blocks.save(before.filter(b => b.id !== id))
    undo.current.push({ paint: { places: [], blocks: before } })
    if (selectedBlock === id) setSelectedBlock(null)
  }
  const makePlace = (id: string) => {
    const b = blocks.list.find(x => x.id === id)
    if (!b || !here.mapImageId || !here.mapGrid) return
    const mapId = here.mapImageId, grid = here.mapGrid
    setPainting(false)
    forgetPaints()
    void run(async () => {
      const l = await blockToPlace(b, here.id, mapId, grid, blocks)
      // The connections ending on the block end on the new place.
      for (const c of blockMadePlace(useAdventureStore.getState().connections, here.id, id, l.id)) await window.api.entity.save('connection', { ...c, updatedAt: now() } as unknown as Record<string, unknown>)
      setSelectedBlock(null)
      setSelectedId(l.id)
      setMode({ kind: 'here' })
      setRenamingId(l.id)
    })
  }
  // Grid… (the rooms view's): pressed again, it closes as Done does.
  const openGrid = async () => {
    if (gridEdit) { setGridEdit(null); return }
    const before = here.mapGrid
    // None yet: found first (or a guess, Grid… then opening by itself).
    if (!before) { if (await ensureGrid()) setGridEdit({ region: 0, before: undefined }); return }
    setGridEdit({ region: 0, before })
  }
  // Grid… › Measure: a drag across squares of the drawn grid sets the lattice under it (its count from the lines, else
  // typed in the field under the box); Measure then ends, the box and its count shown until the next one.
  const setMeasured = (m: Measure, across: number, down: number) => {
    const grid = here.mapGrid
    if (!grid) return
    const out = applyMeasure(grid, m, across, down)
    saveGrid(out.grid)
    setGridEdit(g => g && { ...g, region: out.region, measuring: false, box: { ...m, across, down }, ask: false })
  }
  const measure: MeasureState | null = gridEdit && here.mapImageId ? {
    on: !!gridEdit.measuring,
    box: gridEdit.box ?? null,
    ask: !!gridEdit.ask,
    onDrag: (a, b, reach) => {
      const id = here.mapImageId!
      void run(async () => {
        const m = await measureOnMap(id, a, b, reach)
        if (m.across && m.down) setMeasured(m, m.across, m.down)
        else setGridEdit(g => g && { ...g, box: m, ask: true })
      })
    },
    onCount: n => {
      const m = gridEdit.box
      if (!m) return
      const across = m.x1 - m.x0 >= m.y1 - m.y0
      setMeasured(m, across ? n : otherCount(m, n, false), across ? otherCount(m, n, true) : n)
    },
    onCancelAsk: () => setGridEdit(g => g && { ...g, box: null, ask: false }),
  } : null
  const redetectGrid = () => { if (here.mapImageId) void run(async () => { const { grid, found } = await detectGrid(here.mapImageId!); if (found) saveGrid(grid); else setNotice('No grid found on this map.') }) }

  // Where a new place's name is typed: its row in the table, its pin on the map, else its summary.
  const renamingAt = (() => {
    const l = renamingId ? latest(renamingId) : undefined
    if (!l) return null
    return table ? 'row' : l.mapPos ? 'pin' : 'summary'
  })()

  // Delete (nothing typed in, no menu or dialog open): what is selected goes. A connection at once (its ends stay); a
  // place as its menu's Delete does, after the confirm; a block at once (Ctrl+Z puts it back); this location's trap or
  // treasure shown in the pane.
  const deleteSelected = (): boolean => {
    if (mode.kind === 'connection') { void window.api.entity.delete('connection', mode.id); setMode({ kind: 'here' }); return true }
    if (mode.kind === 'detail') {
      const { detail } = mode
      if (detail.kind === 'trap' && detail.key.startsWith('here:trap:')) {
        const rest = (here.location.traps ?? []).filter(t => trapKey(t) !== trapKey(detail.ref))
        onSaveHere({ traps: rest.length ? rest : undefined })
      } else if (detail.kind === 'item' && detail.key.startsWith('treasure:')) void deleteTreasure(detail.key.slice('treasure:'.length))
      else return false
      setMode({ kind: 'here' })
      return true
    }
    if (mode.kind === 'here' && block) { deleteBlock(block.id); return true }
    const l = mode.kind === 'here' && selectedId ? latest(selectedId) : undefined
    if (l) { setDeleting(l); return true }
    return false
  }

  // The page's keys: Esc steps back (Move pin, a picker or stat block, the selection), Enter opens the selected place,
  // Ctrl+Z puts the last pin move back, the context menu key (or Shift+F10) opens a focused place's menu.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (menu || renumbering || revealing || deleting || notice || replacing) return
    if (e.key === 'Escape' && gridEdit) {
      e.preventDefault()
      // One thing per press: the count asked, Measure, then Grid… itself (the grid put back).
      if (gridEdit.ask) setGridEdit({ ...gridEdit, box: null, ask: false })
      else if (gridEdit.measuring) setGridEdit({ ...gridEdit, measuring: false })
      else { onSetMap({ mapGrid: gridEdit.before }); setGridEdit(null) }
      return
    }
    const t = e.target as HTMLElement
    const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable
    if (e.key === 'Escape') {
      if (typing && !t.closest('.location-picker')) return
      if (seeding) setSeeding(null)
      else if (painting) setPainting(false)
      else if (placing) setPlacing(null)
      else if (mode.kind !== 'here') setMode({ kind: 'here' })
      else if (selectedId || selectedBlock) { setSelectedId(null); setSelectedBlock(null) }
      else return
      e.preventDefault()
      return
    }
    if (typing) return
    if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) { if (deleteSelected()) e.preventDefault(); return }
    const focused = t.closest?.('.location-page [data-id]') as HTMLElement | null
    if (e.key === 'Enter' && !t.closest('button, a')) {
      const id = focused?.dataset.id ?? selectedId
      if (id) { e.preventDefault(); open(id) }
    } else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const last = undo.current.pop()
      if (last && 'paint' in last) { e.preventDefault(); void undoPaint(last.paint, blocks); return }
      if (last && 'reveal' in last) { e.preventDefault(); setReveals(last.reveal); return }
      if (last && 'keys' in last) {
        e.preventDefault()
        for (const k of last.keys) { const l = latest(k.id); if (l) void saveLocation(l, { key: k.key }) }
        return
      }
      const l = last && latest(last.id)
      if (l && last) { e.preventDefault(); void saveLocation(l, { mapPos: last.pos }) }
    } else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && focused?.dataset.id) {
      e.preventDefault()
      const r = focused.getBoundingClientRect()
      setMenu({ kind: 'place', id: focused.dataset.id, x: r.left + r.width / 2, y: r.bottom })
    } else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && painting && (selectedId || selectedBlock)) {
      // Painting (a right click erases there): the selected place's or block's menu, at its pin or the map's middle.
      e.preventDefault()
      const pin = selectedId ? document.querySelector(`.location-map .map-pin[data-id="${CSS.escape(selectedId)}"]`) : null
      const r = (pin ?? document.querySelector('.location-map'))?.getBoundingClientRect()
      const x = r ? r.left + r.width / 2 : innerWidth / 2, y = r ? (pin ? r.bottom : r.top + r.height / 2) : innerHeight / 2
      setMenu(selectedId ? { kind: 'place', id: selectedId, x, y } : { kind: 'block', id: selectedBlock!, x, y })
    }
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => onKey.current(e)
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  const placeMenu = (id: string): MenuItem[] => {
    const l = latest(id)
    if (!l) return []
    // A room has no page: in its place, the three ways to make it a container (each opening the page it then has).
    const container = hasPage(locations, l)
    return [
      ...(container ? [{ label: `Open ${l.name || 'it'}`, icon: 'arrow-right', hint: 'Enter', onSelect: () => open(id) } as MenuItem] : []),
      ...(!container ? leafItems(l) : []),
      // Each NPC not there, with where they are (where the PCs are is Play's: its Map window moves them).
      ...moveNpcsItems(id, useAdventureStore.getState().npcs, locations),
      // Visible or hidden to players is the eye's (Player window sends are the monitor's): a checked item.
      ...([{ label: 'Hidden', icon: 'eye-off', checked: !l.revealed, title: 'Hidden from players (a hidden place shows on the Player window\'s map while PCs are there)', separated: true, onSelect: () => void saveLocation(l, { revealed: l.revealed ? undefined : true }) } as MenuItem]),
      { label: 'Connect to…', icon: 'link', title: 'A way from here to another place (or a right drag to a pin)', onSelect: () => connectFrom(id) },
      partMenuItem(l, locations, story, patch => void saveLocation(l, patch)),
      ...markMenuItems('place', id, l.levelMark, 'pane', () => select(id)),
      ...(l.mapPos && map && !table ? [{ label: 'Move pin', icon: 'move', onSelect: () => { select(id); setPlacing(id) } } as MenuItem] : []),
      ...(l.mapPos ? [{ label: 'Remove from map', icon: 'map-pin-off', onSelect: () => { undo.current.push({ id, pos: l.mapPos }); void saveLocation(l, { mapPos: undefined }) } } as MenuItem] : []),
      ...roomItems(l),
      { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, separated: true, onSelect: () => setDeleting(l) },
    ]
  }
  const leafItems = (l: Location): MenuItem[] => [
    { label: 'Add map image…', icon: 'image', title: 'A map of it, seen from above: it gets a page of its own', onSelect: () => void addMapImage(l) },
    { label: 'Sketch layout', icon: 'square-dashed', title: 'A blank canvas for places inside it: it gets a page of its own', onSelect: () => void sketchLayout(l) },
    { label: 'New place inside', icon: 'map-pin-plus-inside', title: 'A place inside it (a room in a building): it gets a page of its own', onSelect: () => void newPlaceInside(l) },
  ]
  // A place's room on the map image: Paint squares, Add a room part here… (a click on the map).
  const roomItems = (l: Location): MenuItem[] => {
    const items: MenuItem[] = [
      // Only on a battle map: one with a grid (Find rooms or Grid… gave it one).
      ...(here.mapImageId && here.mapGrid && !table ? [{ label: 'Paint squares', icon: 'paintbrush', title: 'The rooms and blocks in colours: drag from one to extend it, right drag to erase (Esc ends)', onSelect: () => void startPainting({ place: l.id }) }] : []),
      ...(here.mapImageId && here.mapGrid && !table && l.mapPos ? [{ label: 'Add a room part here…', icon: 'paint-bucket', title: 'Another room of its key: fill it from where you click next on the map', onSelect: () => { select(l.id); setPlacing(null); setPainting(false); setSeeding(l.id) } }] : []),
    ]
    return items.map((item, i) => i === 0 ? { ...item, separated: true } : item)
  }
  // A block's menu: Hidden, Paint squares, Make a place, Delete.
  const blockMenu = (id: string): MenuItem[] => {
    const b = blocks.list.find(x => x.id === id)
    if (!b) return []
    return [
      { label: 'Hidden', icon: 'eye-off', checked: !b.revealed, title: 'Hidden from players', onSelect: () => blockHidden(id) },
      ...(here.mapImageId && here.mapGrid && !table ? [{ label: 'Paint squares', icon: 'paintbrush', title: 'The rooms and blocks in colours: drag from one to extend it, right drag to erase (Esc ends)', onSelect: () => void startPainting({ block: id }) }] : []),
      { label: 'Connect to…', icon: 'link', title: 'A way from this passage to a place (stairs, a door)', onSelect: () => connectFrom(blockEnd(here.id, id)) },
      { label: 'Make a place', icon: 'map-pin-plus', title: 'A place of its own, with these squares', onSelect: () => makePlace(id) },
      { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, separated: true, onSelect: () => deleteBlock(id) },
    ]
  }
  const pageMenu = (mapOnly?: boolean): MenuItem[] => [
    ...(!mapOnly ? [
      { label: bannerImageId ? 'Replace banner' : 'Add banner', icon: 'image', title: 'Its banner, also the Player window\'s background', onSelect: () => void pickImage('sceneImageId') },
      ...(bannerImageId ? [{ label: 'Remove banner', icon: 'image-off', onSelect: () => onSaveHere({ sceneImageId: undefined }) }] : []),
    ] : []),
    ...(!mapOnly ? [{ label: 'Connect to…', icon: 'link', title: 'A way from here to another place', onSelect: () => connectFrom(here.location.id) } as MenuItem] : []),
    ...(!mapOnly ? [partMenuItem(here.location, locations, story, onSaveHere), ...markMenuItems('place', here.location.id, here.location.levelMark, 'pane', () => select(null))] : []),
    ...[
      { label: here.mapImageId ? 'Replace map' : 'Add map', icon: 'image', title: 'A map of this place, seen from above: its places are pins on it', separated: !mapOnly, onSelect: () => void pickMap() },
      ...(map ? [{ label: 'Remove map', icon: 'image-off', onSelect: () => onSetMap({ mapImageId: undefined, mapSketch: undefined, mapRotation: undefined, mapGrid: undefined, mapBlocks: undefined, mapOpenings: undefined }) }] : []),
      ...(map ? [{ label: 'Rotate', icon: 'rotate-cw', title: 'Turn the map a quarter turn clockwise', onSelect: rotate }] : []),
      ...(map ? [{ label: 'Renumber', icon: 'hash', title: 'Number the places on the map in reading order', onSelect: () => setRenumbering(true) }] : []),
      // Resetting the fog of war: every room, pin and block of this map at once (never the places on other maps).
      ...(map ? ([false, true] as const).map((reveal, i): MenuItem => {
        const change = revealAll(reveal)
        const none = !change.places.length && !change.blocks.length
        return {
          label: reveal ? 'Show all on this map' : 'Hide all on this map', icon: reveal ? 'eye' : 'eye-off', separated: i === 0, disabled: none,
          title: none ? (reveal ? 'Everything here is shown' : 'Nothing here is shown') : reveal ? 'Show every place and passage on this map to players' : 'Hide every place and passage on this map from players',
          onSelect: () => setRevealing({ reveal, change }),
        }
      }) : []),
    ],
  ]

  const deletingInside = deleting ? locations.filter(l => l.parentId === deleting.id).length : 0
  const menuConnection = menu?.kind === 'connection' ? useAdventureStore.getState().connections.find(c => c.id === menu.id) : undefined
  const paneProps = {
    here, selected, mode, onMode: setMode, onSelect: select, onOpen: open, onSave: saveLocation, onSaveHere,
    renamingId: renamingAt === 'summary' ? renamingId : null, onRenameEnd: () => setRenamingId(null),
  }
  return (
    // The banner stays put, reaching the window's edges (the main area neither pads nor scrolls this page,
    // AppShell.module.css); nothing under it scrolls but the right pane (the map zooms and pans in its box, the table scrolls inside it).
    <ConnectionActionsContext.Provider value={connectionActions}>
    <div className="location-page" style={{ height: '100%', padding: 'var(--space-6) var(--space-6) 0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <LocationBanner here={here} imageId={bannerImageId} onRename={name => onSaveHere({ name })} table={table} onToggleView={() => { setPainting(false); setGridEdit(null); toggleView() }}
        onMenu={(x, y) => setMenu({ kind: 'page', x, y })} />
      <div className="location-body" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 'var(--space-3)', paddingTop: 'var(--space-3)', paddingBottom: 'var(--space-6)' }}>
        <>
              <div className="location-main" style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <PlacesBox here={here} places={places} view={view} selectedId={selectedId} onSelect={select} onOpen={open}
                  onMenu={(id, x, y) => { select(id); setMenu({ kind: 'place', id, x, y }) }} onMapMenu={(x, y) => setMenu({ kind: 'page', x, y, mapOnly: true })}
                  placing={placing} seeding={seeding} onSeed={seedRoom} busy={busy}
                  blocks={blockList} selectedBlock={selectedBlock} onSelectBlock={selectBlock} onBlockMenu={(id, x, y) => { selectBlock(id); setMenu({ kind: 'block', id, x, y }) }}
                  painting={painting} onPaint={paint} onTogglePaint={togglePaint} onFindRooms={() => findRoomsHere()} onGrid={() => void openGrid()} gridShown={gridEdit ? { region: gridEdit.region } : painting ? {} : null}
                  gridPanel={gridEdit && here.mapGrid ? <GridPanel grid={here.mapGrid} region={gridEdit.region} onRegion={region => setGridEdit({ ...gridEdit, region })}
                    onChange={saveGrid} onDone={() => setGridEdit(null)} onCancel={() => { onSetMap({ mapGrid: gridEdit.before }); setGridEdit(null) }} onDetect={redetectGrid}
                    measuring={!!gridEdit.measuring} onMeasure={() => setGridEdit({ ...gridEdit, measuring: !gridEdit.measuring, box: null, ask: false })} /> : undefined} measure={measure} renamingId={renamingAt === 'row' || renamingAt === 'pin' ? renamingId : null} onRenameEnd={() => setRenamingId(null)}
                  onSave={(l, patch) => void saveLocation(latest(l.id) ?? l, patch)} onMoved={moved} onNewAt={newAt} onNewPlace={newPlace}
                  onSetMap={onSetMap} onRotate={rotate} onBack={here.up ? back : undefined}
                  selectedConnectionId={mode.kind === 'connection' ? mode.id : null} onConnect={(a, b) => void connect(a, b)} onConnectTo={connectFrom}
                  onKeyPrefix={keyPrefix => onSaveHere({ keyPrefix })} onReorder={reorder} />
              </div>
              <div className="location-side" style={{ flex: '0 1 520px', minWidth: 360, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <LocationPane {...paneProps} />
              </div>
        </>
      </div>
      {menu && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label={menu.kind === 'place' ? 'Place' : menu.kind === 'block' ? 'Block' : menu.kind === 'connection' ? 'Connection' : 'Location'}
        items={menu.kind === 'place' ? placeMenu(menu.id) : menu.kind === 'block' ? blockMenu(menu.id) : menu.kind === 'connection' ? (menuConnection ? connectionMenu(menuConnection, connectionActions) : []) : pageMenu(menu.mapOnly)} />}
      {notice && <Modal title="Rooms" onClose={() => setNotice(null)} maxWidth={420} footer={<button className="btn btn-primary" autoFocus onClick={() => setNotice(null)}>OK</button>}>
        <p style={{ margin: 0 }}>{notice}</p>
      </Modal>}
      {renumbering && <RenumberDialog places={places} prefix={here.keyPrefix} onClose={() => setRenumbering(false)} />}
      {revealing && (
        <ConfirmDialog title={revealing.reveal ? 'Show all' : 'Hide all'} confirmLabel={revealing.reveal ? 'Show' : 'Hide'} danger={false}
          message={`${revealing.reveal ? 'Show' : 'Hide'} ${[revealing.change.places.length && countText(revealing.change.places.length, 'room'), revealing.change.blocks.length && countText(revealing.change.blocks.length, 'passage')].filter(Boolean).join(' and ')} ${revealing.reveal ? 'to' : 'from'} players?`}
          onConfirm={() => applyRevealAll(revealing.reveal)} onCancel={() => setRevealing(null)} />
      )}
      {replacing && (
        <ConfirmDialog title="Find rooms" confirmLabel="Find rooms" danger={false}
          message={`Find rooms replaces the squares you painted on ${[replacing.rooms && countText(replacing.rooms, 'room'), replacing.blocks && countText(replacing.blocks, 'block')].filter(Boolean).join(' and ')}.`}
          onConfirm={() => findRoomsHere(true)} onCancel={() => setReplacing(null)} />
      )}
      {deleting && (
        <ConfirmDialog
          message={`Delete "${deleting.name}"? This cannot be undone.${deletingInside ? ` The ${deletingInside === 1 ? 'place' : `${deletingInside} places`} inside it move to ${here.name}.` : ''}`}
          onConfirm={async () => { await window.api.entity.delete('location', deleting.id); if (selectedId === deleting.id) setSelectedId(null); setDeleting(null) }}
          onCancel={() => setDeleting(null)} />
      )}
    </div>
    </ConnectionActionsContext.Provider>
  )
}

/** Renumber: what would change (the map's places in reading order), then Renumber. */
function RenumberDialog({ places, prefix, onClose }: { places: Location[]; prefix: string | undefined; onClose: () => void }) {
  const changes = renumberChanges(places)
  const placed = new Set(readingOrder(places.filter(p => p.mapPos)).map(p => p.id))
  const apply = async () => {
    for (const c of changes) await saveLocation(c.place, { key: c.to })
    onClose()
  }
  return (
    <Modal title={`Renumber${prefix ? ` ${prefix}` : ''} keys`} onClose={onClose} maxWidth={440} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      {changes.length > 0 && <button className="btn btn-primary location-renumber-apply" autoFocus onClick={() => void apply()}>Renumber</button>}
    </>}>
      {changes.length
        ? <div className="location-renumber">
            <p style={{ margin: 0 }}>In reading order, top to bottom, left to right:</p>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {changes.map(c => <li key={c.place.id}>{keyLabel(c.from, prefix) || '–'} → <b>{keyLabel(c.to, prefix)}</b> {c.place.name}{placed.has(c.place.id) ? '' : <span style={{ color: 'var(--muted)' }}> (not on the map)</span>}</li>)}
            </ul>
          </div>
        : <p style={{ margin: 0 }}>The keys already run in reading order.</p>}
    </Modal>
  )
}

const BANNER_HEIGHT = 180

/**
 * The banner: its image (also the Player window's background) about 180px tall with the path and the name over a dark
 * gradient at its foot, or a plain name bar without one. Double click the name to rename. Icons, same size, right after
 * the name: map or table (with a map), ⋯ (images, the map,
 * Renumber; also on a right click). No party state: where the PCs are is Play's. Nothing under it scrolls, so it keeps its height.
 */
function LocationBanner({ here, imageId, onRename, table, onToggleView, onMenu }: {
  here: Here
  imageId?: string
  onRename: (name: string) => void
  table: boolean
  onToggleView: () => void
  onMenu: (x: number, y: number) => void
}) {
  const url = useImage(imageId)
  const location = here.location
  const map = hasMap(here)
  const name = <InPlaceText className="sb-name location-name" value={location.name} label="Location name" title="Double click to rename" placeholder="Unnamed location"
    onCommit={n => { if (n) onRename(n) }} style={url ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } : undefined} />
  const icons = (
    <span className="sb-header-actions location-banner-icons" style={url ? { margin: 0, flexShrink: 0, fontFamily: 'var(--font-ui)', textShadow: 'none', filter: 'drop-shadow(0 1px 2px var(--overlay))' } : undefined}>
      {map && <button className="sb-icon-btn location-view-toggle" onClick={onToggleView} aria-label={table ? 'Show the map' : 'Show as a table'}
        title={table ? 'Show the map' : 'Show the places as a table'}><Icon name={table ? 'map' : 'table'} /></button>}
      <button className="sb-icon-btn location-more" aria-label="More" aria-haspopup="menu" title="Images, the map, keys"
        onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4) }}><Icon name="ellipsis" /></button>
    </span>
  )
  const contextMenu = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a, button, [contenteditable]')) return; e.preventDefault(); onMenu(e.clientX, e.clientY) }
  if (!url) return (
    <div className="stat-block-4e location-banner" style={{ flexShrink: 0 }} onContextMenu={contextMenu}>
      <div className="sb-header" style={{ gap: 6 }}><LocationPath location={location} style={{ opacity: 0.75 }} />{name}{icons}</div>
    </div>
  )
  const bleed = 'var(--space-6)'
  return (
    <div className="stat-block-4e location-banner" onContextMenu={contextMenu} style={{ position: 'relative', flexShrink: 0, height: BANNER_HEIGHT, overflow: 'hidden', margin: `calc(-1 * ${bleed}) calc(-1 * ${bleed}) 0`, border: 'none', borderRadius: 0, background: `center / cover no-repeat url("${url}")` }}>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, transparent 40%, var(--overlay))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 8, display: 'flex', alignItems: 'flex-start', color: 'var(--on-dark)', fontFamily: 'var(--font-display)', fontSize: 'var(--font-size-2xl)', fontWeight: 600, textShadow: '0 1px 3px var(--overlay)', whiteSpace: 'nowrap', overflow: 'hidden', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <LocationPath location={location} style={{ flexWrap: 'nowrap' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, width: '100%' }}>{name}{icons}</span>
      </div>
    </div>
  )
}
