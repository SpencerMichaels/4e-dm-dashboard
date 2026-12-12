// Rooms on a battle map (the Location page's map), as squares of the map's grid (@common/map-grid). Find rooms gives
// each pinned place the squares of its room (from its pin and its `mapSeeds`, one more for each room its key names) and
// makes the floor no pin reached the map's blocks (@common/map-blocks: unnamed, not places, on this map alone;
// @common/room-areas, run here on the map image's pixels); the first run also finds the map's grid, saved on the place
// holding the map. Find rooms starts from scratch every time, replacing every area and block on the map (a block
// found again keeps its Hidden). The DM fixes what it got wrong by painting squares onto the selected place or block,
// or a new block, or erasing them (painted areas and blocks are `manual` until the next Find rooms, which asks before
// replacing them), or adds a room part from a click; a block becomes a place by Make a place. Grid… nudges the grid
// when it was found off, or sets it from a drag across squares of the drawn grid (Measure, @common/grid-measure).
// Areas and blocks are drawn faintly under the pins (hidden ones dashed, as hidden pins are) as the union of their
// squares; the grid itself shows only while painting or adjusting it.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Location, MapBlock, MapOpenings } from '@common/types'
import { encodeOpenings } from '@common/map-exits'
import { areaCells, cellBox, cellKey, decodeSquares, defaultGrid, encodeSquares, hasSquares, latticeOf, loopsPath, nudgeGrid, paintSquares, scaleGrid, squaresOutline, type Cell, type GridLattice, type MapGrid } from '@common/map-grid'
import { blockCells, blockKey, mapAreas, mapFromRooms, middlePoint, paintMap, placeFromBlock, seedsOf } from '@common/map-blocks'
import { findRooms, fitGrid, luminance, type RgbaImage } from '@common/room-areas'
import { printedKeySize } from '@common/pin-size'
import { measureGrid, type Measure } from '@common/grid-measure'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'
import { Icon } from '../shared/Icon'

/** The largest side a map is read at (the fill works smaller still). */
const READ_MAX = 2400

/** A map image's pixels, scaled down to READ_MAX at most, and the scale (pixels read per pixel of the image). */
export async function mapPixels(imageId: string): Promise<{ img: RgbaImage; k: number; w: number; h: number }> {
  const url = await window.api.image.get(imageId)
  if (!url) throw new Error('The map image is missing')
  const img = new Image()
  img.src = url
  await img.decode()
  const k = Math.min(1, READ_MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, w, h)
  const data = g.getImageData(0, 0, w, h)
  return { img: { data: data.data, width: w, height: h }, k: w / img.naturalWidth, w: img.naturalWidth, h: img.naturalHeight }
}

/** The grid of a map image (in its own pixels), found as Find rooms finds it; a guess the DM adjusts when none shows. */
export async function detectGrid(imageId: string): Promise<{ grid: MapGrid; found: boolean }> {
  const { img, k, w, h } = await mapPixels(imageId)
  const found = fitGrid(img)
  return found ? { grid: scaleGrid(found, 1 / k), found: true } : { grid: defaultGrid(w, h), found: false }
}

/** The last map read for Measure: its luminance at the read scale (one drag after another reads it once). */
let measured: { id: string; lum: Float32Array; w: number; h: number; k: number } | null = null

/**
 * Grid… › Measure: a drag from `a` to `b` (the image's pixels) across squares of the grid drawn on the map, its
 * corners snapped to the drawn lines within `reach` pixels and the squares counted (@common/grid-measure).
 */
export async function measureOnMap(imageId: string, a: { x: number; y: number }, b: { x: number; y: number }, reach: number): Promise<Measure> {
  if (measured?.id !== imageId) {
    const { img, k } = await mapPixels(imageId)
    measured = { id: imageId, lum: luminance(img), w: img.width, h: img.height, k }
  }
  const { lum, w, h, k } = measured
  const m = measureGrid(lum, w, h, { x: a.x * k, y: a.y * k }, { x: b.x * k, y: b.y * k }, reach * k)
  return { ...m, x0: m.x0 / k, y0: m.y0 / k, x1: m.x1 / k, y1: m.y1 / k }
}

const now = () => new Date().toISOString()
const save = (l: Location) => window.api.entity.save('location', { ...l, updatedAt: now() } as unknown as Record<string, unknown>)
const latest = (l: Location) => useAdventureStore.getState().locations.find(x => x.id === l.id) ?? l

/** The map's blocks and how to save them (on the place holding the map). */
export interface Blocks { list: MapBlock[]; save: (blocks: MapBlock[]) => void }

/**
 * Find rooms on a map, from scratch (@common/map-blocks `mapFromRooms`): every pinned place gets the squares of its room
 * from its pin and its `mapSeeds` (or loses its area when none is found, or it has no pin), painted and erased areas
 * too, and the floor left becomes the map's blocks, replacing every block there (one found again keeps its Hidden).
 * The map's grid is the one saved, else the one found (then saved by `saveGrid`); the open sides between its areas
 * (doorways, doors: @common/map-exits) are saved by `saveOpenings`. The number of rooms and blocks found; null when no
 * grid shows (the DM sets one with Grid…).
 */
export async function findRoomsOnMap(mapImageId: string, places: readonly Location[], grid: MapGrid | undefined, blocks: Blocks, saveGrid: (grid: MapGrid) => void, saveOpenings: (openings: MapOpenings) => void): Promise<number | null> {
  const { img, k } = await mapPixels(mapImageId)
  const res = findRooms(img, { seeds: places.flatMap(seedsOf), unkeyed: true, ...(grid && { grid: scaleGrid(grid, k) }) })
  if (!res.grid) return null
  if (!grid) saveGrid(scaleGrid(res.grid, 1 / k))
  const out = mapFromRooms(places, res.rooms, res.unkeyed.map(u => u.cells), blocks.list)
  const saves: Promise<unknown>[] = []
  for (const [id, squares] of out.areas) {
    const { area: _, ...rest } = latest(places.find(p => p.id === id)!)
    saves.push(save(squares ? { ...rest, area: { squares } } : rest))
  }
  if (JSON.stringify(out.blocks) !== JSON.stringify(blocks.list)) blocks.save(out.blocks)
  saveOpenings(encodeOpenings(res.openings.right, res.openings.down))
  await Promise.all(saves)
  return out.found
}

/** A map image's own size (its pixels), as the page shows it. */
export async function imageSize(imageId: string): Promise<{ w: number; h: number } | null> {
  const url = await window.api.image.get(imageId)
  if (!url) return null
  const img = new Image()
  img.src = url
  await img.decode()
  return { w: img.naturalWidth, h: img.naturalHeight }
}

/**
 * Add a room part from a point (a place whose key names another room): the point is kept as one of its seeds, and the
 * room there filled into its squares, the other places' squares and the DM's blocks kept as they are (a block Find
 * rooms made gives up the squares the room takes). False when no room was found there.
 */
export async function addRoomPart(mapImageId: string, place: Location, at: { x: number; y: number }, places: readonly Location[], grid: MapGrid | undefined, blocks: Blocks, saveGrid: (grid: MapGrid) => void): Promise<boolean> {
  const { img, k } = await mapPixels(mapImageId)
  const others = places.filter(p => p.id !== place.id)
  const res = findRooms(img, {
    seeds: [{ id: place.id, ...at }, ...others.filter(p => !hasSquares(p)).flatMap(seedsOf)],
    fixed: [...places.flatMap(areaCells), ...blocks.list.filter(b => b.manual).flatMap(blockCells)],
    ...(grid && { grid: scaleGrid(grid, k) }),
  })
  const cells = res.rooms.get(place.id)
  if (!res.grid || !cells?.length) return false
  if (!grid) saveGrid(scaleGrid(res.grid, 1 / k))
  const l = latest(place)
  const squares = encodeSquares([...areaCells(l), ...cells])
  const taken = paintMap([], blocks.list, place.id, cells, true)
  if (taken.blocks) blocks.save(taken.blocks)
  await save({ ...l, mapSeeds: [...(l.mapSeeds ?? []), at], area: { ...l.area, squares } })
  return true
}

/** What a paint (or a block's deletion) changed, as it was: for Ctrl+Z (`undoPaint`). */
export interface PaintUndo { places: Location[]; blocks: MapBlock[] | null }

/**
 * Paint squares onto a place or a block (`target`: a place's id, or @common/map-blocks `blockKey`, a new block when no
 * block has its id), taking them from the other rooms and blocks on the map (`add`), or take them off it; with no
 * target, erase them (off whatever had them). The place's area or the block (every one erased from) becomes the DM's
 * (`manual`); a block left with no squares goes. What it was before, for Ctrl+Z.
 */
export async function paintOnMap(target: string | null, cells: readonly Cell[], add: boolean, places: readonly Location[], blocks: Blocks): Promise<PaintUndo> {
  const now_ = places.map(latest)
  const out = paintMap(now_, blocks.list, target, cells, add)
  const before: Location[] = []
  const work: Promise<unknown>[] = []
  for (const [id, next] of out.places) {
    const l = now_.find(p => p.id === id)!
    before.push(l)
    work.push(save({ ...l, area: { squares: encodeSquares(next), ...((id === target || target === null || l.area?.manual || !next.length) && { manual: true }) } }))
  }
  if (out.blocks) blocks.save(out.blocks)
  await Promise.all(work)
  return { places: before, blocks: out.blocks ? blocks.list : null }
}

/** Puts back the places and blocks as they were before a paint. */
export async function undoPaint(before: PaintUndo, blocks: Blocks) {
  const { locations } = useAdventureStore.getState()
  if (before.blocks) blocks.save(before.blocks)
  await Promise.all(before.places.map(b => {
    const now_ = locations.find(l => l.id === b.id)
    const { area: _, ...rest } = now_ ?? b
    return save(b.area ? { ...rest, area: b.area } : rest)
  }))
}

/**
 * Make a place of a block (the deliberate step when a hallway becomes interesting): an unkeyed place in `parentId`
 * with the block's squares as its area and its Hidden, its pin at its middle square; the block goes. The new place.
 */
export async function blockToPlace(block: MapBlock, parentId: string, mapImageId: string, grid: MapGrid, blocks: Blocks): Promise<Location> {
  const size = await imageSize(mapImageId)
  const at = size ? middlePoint(grid, blockCells(block), size.w, size.h) : null
  const t = now()
  const l: Location = { id: generateId(), name: 'New Location', description: '', tags: [], createdAt: t, updatedAt: t, parentId, ...(at && { mapPos: at }), ...placeFromBlock(block) }
  await window.api.entity.save('location', l as unknown as Record<string, unknown>)
  blocks.save(blocks.list.filter(b => b.id !== block.id))
  return l
}

/** A block as the rooms view's hint and its tooltip name it: it has no name or notes, being floor no place has. */
export const blockText = (n: number) => `Block · ${n} ${n === 1 ? 'square' : 'squares'}`

/** The map drawn in image pixels: its natural size and the SVG transform onto the box (`imageMatrix`). */
export interface ImageFrame { w: number; h: number; matrix: string }

/**
 * The areas of a map's places and its blocks, under its connections and pins: each the union of its squares, faint,
 * revealed ones solid, hidden ones dashed and grey (as hidden pins are), the selected one in the accent; `preview` shows
 * a stroke being painted. Click selects its place or block, double click opens a place, right click opens its menu.
 * While the DM fixes squares (`colors`, @common/area-colors), each is filled in its colour instead, hidden ones dashed.
 */
export function AreaLayer({ places, blocks, grid, frame, selectedId, selectedBlock, panned, passive, preview, colors, onSelect, onOpen, onMenu, onSelectBlock, onBlockMenu, onBlockPress, linkTarget }: {
  places: readonly Location[]
  /** The map's blocks (floor no place has). */
  blocks: readonly MapBlock[]
  grid: MapGrid | undefined
  frame: ImageFrame
  selectedId: string | null
  selectedBlock: string | null
  panned: { current: boolean }
  /** Move pin, painting or adding a room part: the map takes the clicks. */
  passive: boolean
  /** Squares as they will be once a stroke being painted is done, by place id or `blockKey` (a new block's too). */
  preview?: ReadonlyMap<string, readonly Cell[]> | null
  /** Painting: each area's colour (an index of the palette, `--area-<n>`), by place id or `blockKey`. */
  colors?: ReadonlyMap<string, number> | null
  onSelect: (id: string) => void
  onOpen: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
  onSelectBlock: (id: string) => void
  onBlockMenu: (id: string, x: number, y: number) => void
  /** A press on a block (a right drag from it connects it: location-map.tsx). */
  onBlockPress?: (id: string, e: React.PointerEvent) => void
  /** The end a connecting drag is over (a place's id or a block's key): ringed. */
  linkTarget?: string | null
}) {
  type Shape = { key: string; place?: Location; block?: MapBlock; revealed: boolean; selected: boolean; d: string }
  const target = (s: Shape) => !!linkTarget && (s.place ? linkTarget === s.place.id : !!s.block && linkTarget.startsWith('block:') && linkTarget.endsWith(`:${s.block.id}`))
  const shapes = useMemo(() => {
    if (!grid) return []
    const out: Shape[] = []
    const add = (key: string, cells: readonly Cell[], s: Omit<Shape, 'key' | 'd'>) => { if (cells.length) out.push({ key, d: loopsPath(squaresOutline(grid, cells)), ...s }) }
    for (const p of places) add(p.id, preview?.get(p.id) ?? areaCells(p), { place: p, revealed: !!p.revealed, selected: selectedId === p.id })
    const seen = new Set<string>()
    for (const b of blocks) {
      const key = blockKey(b.id)
      seen.add(key)
      add(key, preview?.get(key) ?? blockCells(b), { block: b, revealed: !!b.revealed, selected: selectedBlock === b.id })
    }
    // A new block being painted.
    for (const [key, cells] of preview ?? []) if (key.startsWith('block:') && !seen.has(key)) add(key, cells, { revealed: false, selected: true })
    return out.sort((a, b) => Number(a.selected) - Number(b.selected))
  }, [places, blocks, grid, preview, selectedId, selectedBlock])
  if (!shapes.length) return null
  const handlers = (s: Shape) => s.place ? {
    'data-id': s.place.id,
    onClick: (e: React.MouseEvent) => { if (passive) return; e.stopPropagation(); if (panned.current) { panned.current = false; return } onSelect(s.place!.id) },
    onDoubleClick: (e: React.MouseEvent) => { if (passive) return; e.stopPropagation(); onOpen(s.place!.id) },
    onContextMenu: (e: React.MouseEvent) => { if (passive) return; e.preventDefault(); e.stopPropagation(); onMenu(s.place!.id, e.clientX, e.clientY) },
  } : s.block ? {
    'data-block': s.block.id,
    onClick: (e: React.MouseEvent) => { if (passive) return; e.stopPropagation(); if (panned.current) { panned.current = false; return } onSelectBlock(s.block!.id) },
    // A block has no page: a double click does nothing (not a new place there either).
    onDoubleClick: (e: React.MouseEvent) => { e.stopPropagation() },
    onContextMenu: (e: React.MouseEvent) => { if (passive) return; e.preventDefault(); e.stopPropagation(); onBlockMenu(s.block!.id, e.clientX, e.clientY) },
    onPointerDown: (e: React.PointerEvent) => { if (!passive) onBlockPress?.(s.block!.id, e) },
  } : {}
  return (
    <svg className="location-areas" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      <g transform={frame.matrix}>
        {shapes.map(s => (
          <path key={s.key} d={s.d} fillRule="evenodd" vectorEffect="non-scaling-stroke" {...handlers(s)}
            className={`map-area${s.place ? '' : ' map-block'}${s.revealed ? '' : ' hidden-area'}${s.selected ? ' selected' : ''}${target(s) ? ' link-target' : ''}${colors?.has(s.key) ? ` area-c${colors.get(s.key)}` : ''}`}
            data-color={colors?.get(s.key)}>
            <title>{`${s.place ? s.place.name || 'Unnamed location' : s.block ? `${blockText(blockCells(s.block).length)}${s.block.manual ? ', painted' : ''}` : 'Block'}${s.revealed ? '' : ' (hidden from players)'}`}</title>
          </path>
        ))}
      </g>
    </svg>
  )
}

/** The grid's lines, faint, over the map (while painting or adjusting it): each region's in its box, the main grid elsewhere. */
export function GridLines({ grid, frame, region }: { grid: MapGrid; frame: ImageFrame; /** The lattice being adjusted, drawn stronger. */ region?: number }) {
  const lines = (l: GridLattice, box: readonly number[]) => {
    let d = ''
    for (let x = l.x + Math.ceil((box[0] - l.x) / l.size) * l.size; x <= box[2]; x += l.size) d += `M${x.toFixed(2)} ${box[1]}V${box[3]}`
    for (let y = l.y + Math.ceil((box[1] - l.y) / l.size) * l.size; y <= box[3]; y += l.size) d += `M${box[0]} ${y.toFixed(2)}H${box[2]}`
    return d
  }
  const regions = grid.regions ?? []
  // The main grid everywhere but the regions' boxes.
  const clip = `M0 0H${frame.w}V${frame.h}H0Z` + regions.map(r => `M${r.box[0]} ${r.box[1]}V${r.box[3]}H${r.box[2]}V${r.box[1]}Z`).join('')
  return (
    <svg className="location-grid" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      <defs><clipPath id="location-grid-main"><path d={clip} clipRule="evenodd" /></clipPath></defs>
      <g transform={frame.matrix}>
        <path className={`location-grid-lines${region === 0 ? ' adjusting' : ''}`} d={lines(grid, [0, 0, frame.w, frame.h])} clipPath="url(#location-grid-main)" vectorEffect="non-scaling-stroke" />
        {regions.map((r, i) => (
          <g key={i}>
            <path className={`location-grid-lines${region === i + 1 ? ' adjusting' : ''}`} d={lines(r, r.box)} vectorEffect="non-scaling-stroke" />
            <rect className="location-grid-region" x={r.box[0]} y={r.box[1]} width={r.box[2] - r.box[0]} height={r.box[3] - r.box[1]} vectorEffect="non-scaling-stroke" />
          </g>
        ))}
      </g>
    </svg>
  )
}

/** A place's seeds (its pin's point and its room parts), faint, while painting. */
export function SeedMarks({ place, frame }: { place: Location | undefined; frame: ImageFrame }) {
  const seeds = place?.mapPos ? [place.mapPos, ...(place.mapSeeds ?? [])] : []
  if (!seeds.length) return null
  return (
    <svg className="location-seeds" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      <g transform={frame.matrix}>
        {seeds.map((s, i) => <circle key={i} className="location-seed" cx={s.x * frame.w} cy={s.y * frame.h} r={Math.max(frame.w, frame.h) / 300} vectorEffect="non-scaling-stroke" />)}
      </g>
    </svg>
  )
}

/**
 * The openings Find rooms recorded between the map's areas (`Location.mapOpenings`: doorways, doors; @common/map-exits),
 * in the rooms view only: a short bar in the accent along the middle of each open side, so the DM sees which doors it
 * found.
 */
export function OpeningMarks({ openings, grid, frame }: { openings: MapOpenings | undefined; grid: MapGrid; frame: ImageFrame }) {
  const d = useMemo(() => {
    if (!openings) return ''
    let out = ''
    const n = (v: number) => v.toFixed(1)
    for (const c of decodeSquares(openings.right)) {
      const b = cellBox(grid, c), m = (b.y1 - b.y0) / 4
      out += `M${n(b.x1)} ${n(b.y0 + m)}V${n(b.y1 - m)}`
    }
    for (const c of decodeSquares(openings.down)) {
      const b = cellBox(grid, c), m = (b.x1 - b.x0) / 4
      out += `M${n(b.x0 + m)} ${n(b.y1)}H${n(b.x1 - m)}`
    }
    return out
  }, [openings, grid])
  if (!d) return null
  return (
    <svg className="location-openings" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      <g transform={frame.matrix}>
        <path d={d} vectorEffect="non-scaling-stroke" style={{ fill: 'none', stroke: 'var(--pin-ink, #1d1a16)', strokeWidth: 7, strokeLinecap: 'round' }} />
        <path className="map-opening" d={d} vectorEffect="non-scaling-stroke" style={{ fill: 'none', stroke: 'var(--accent)', strokeWidth: 4, strokeLinecap: 'round' }} />
      </g>
    </svg>
  )
}

/** The squares a paint stroke would leave each place and block (for the preview), or null. */
export function paintPreview(places: readonly Location[], blocks: readonly MapBlock[], target: string | null, stroke: readonly Cell[], add: boolean): Map<string, Cell[]> | null {
  if ((!target && add) || !stroke.length) return null
  return paintSquares(mapAreas(places, blocks), target, stroke, add).changed
}

/**
 * Grid…: the map's grid nudged by hand when Find rooms found it off. Size and offsets step by a pixel (Shift: a tenth),
 * the lines shown over the map as they move; each change is saved at once. Measure (the ruler) sets it from a drag
 * across squares of the drawn grid. Done keeps it, Cancel (or Esc) puts it back.
 */
export function GridPanel({ grid, region, onRegion, onChange, onDone, onCancel, onDetect, measuring, onMeasure }: {
  grid: MapGrid
  region: number
  onRegion: (region: number) => void
  onChange: (grid: MapGrid) => void
  onDone: () => void
  onCancel: () => void
  onDetect: () => void
  /** Measure is on: a drag on the map across squares of the drawn grid sets it (`MeasureLayer`). */
  measuring: boolean
  onMeasure: () => void
}) {
  const l = latticeOf(grid, region)
  const [fine, setFine] = useState(false)
  const step = fine ? 0.1 : 1
  const nudge = (patch: Partial<GridLattice>) => onChange(nudgeGrid(grid, region, patch))
  const row = (label: string, value: number, field: keyof GridLattice, minus: string, plus: string, title: string) => (
    <div className="grid-panel-row" title={title}>
      <span>{label}</span>
      <button className="btn btn-sm grid-panel-step" aria-label={`${label} −`} onClick={e => nudge({ [field]: value - (e.shiftKey ? 0.1 : step) })}><Icon name={minus} /></button>
      <input className="grid-panel-value" type="number" step={step} value={Math.round(value * 100) / 100} aria-label={label}
        onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) nudge({ [field]: v }) }} />
      <button className="btn btn-sm grid-panel-step" aria-label={`${label} +`} onClick={e => nudge({ [field]: value + (e.shiftKey ? 0.1 : step) })}><Icon name={plus} /></button>
    </div>
  )
  return (
    <div className="grid-panel" role="dialog" aria-label="Grid" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
      <div className="grid-panel-head">
        <b>Grid</b>
        <button className={`btn btn-sm grid-panel-measure${measuring ? ' pressed' : ''}`} aria-pressed={measuring} aria-label="Measure" onClick={onMeasure}
          title="Measure: drag across squares of the drawn grid, corner to corner">
          <Icon name="ruler" /></button>
        <span style={{ flex: 1 }} />
        {!!grid.regions?.length && (
          <select className="grid-panel-region" value={region} onChange={e => onRegion(Number(e.target.value))} aria-label="Which grid" title="Parts of the map printed off the main grid have grids of their own">
            <option value={0}>Main</option>
            {grid.regions.map((_, i) => <option key={i} value={i + 1}>Part {i + 2}</option>)}
          </select>
        )}
      </div>
      {row('Size', l.size, 'size', 'minus', 'plus', 'A square\'s side, in the image\'s pixels')}
      {row('Left', l.x, 'x', 'arrow-left', 'arrow-right', 'Where its lines fall across')}
      {row('Top', l.y, 'y', 'arrow-up', 'arrow-down', 'Where its lines fall down')}
      <label className="grid-panel-fine" title="Steps of a tenth of a pixel (or Shift+click)"><input type="checkbox" checked={fine} onChange={e => setFine(e.target.checked)} /> Fine</label>
      <div className="grid-panel-actions">
        <button className="btn btn-sm" onClick={onDetect} title="Find the grid again from the map's lines">Detect</button>
        <span style={{ flex: 1 }} />
        <button className="btn btn-sm" onClick={onCancel}>Cancel</button>
        <button className="btn btn-sm btn-primary grid-panel-done" onClick={onDone}>Done</button>
      </div>
    </div>
  )
}


/** Grid… › Measure on the map: whether it is on, the box last measured (the image's pixels) and whether its count is asked. */
export interface MeasureState {
  on: boolean
  box: Measure | null
  /** The lines didn't tell the count: the DM types it, along the box's longer side. */
  ask: boolean
  onDrag: (a: { x: number; y: number }, b: { x: number; y: number }, reach: number) => void
  onCount: (n: number) => void
  onCancelAsk: () => void
}

/**
 * The box measured, over the map (its corners on the grid's lines): drawn in the image's pixels, its count under it
 * ("3 × 2"), or a number field asking the squares along its longer side when the lines didn't tell (Enter sets it,
 * Esc drops it).
 */
export function MeasureLayer({ measure, frame, corner }: { measure: MeasureState; frame: ImageFrame; /** The box's bottom left corner on the screen (the map's box). */ corner: { x: number; y: number } }) {
  const b = measure.box
  const [text, setText] = useState('')
  // Focused without scrolling the map's box (which hides its overflow, but a focus would scroll it).
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (measure.ask) input.current?.focus({ preventScroll: true }) }, [measure.ask, b])
  if (!b) return null
  const across = b.x1 - b.x0 >= b.y1 - b.y0
  return (
    <>
      <svg className="location-measure" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
        <g transform={frame.matrix}>
          <rect className="grid-measure-box" x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      {measure.ask ? (
        <label className="grid-measure-label" style={{ left: corner.x, top: corner.y }} title={`How many squares the box spans ${across ? 'across' : 'down'} (Enter sets the grid, Esc drops it)`}
          onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
          {across ? 'Squares across' : 'Squares down'}
          <input ref={input} className="grid-measure-count" type="number" min={1} step={1} aria-label={across ? 'Squares across' : 'Squares down'} value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); const n = Math.round(Number(text)); if (n >= 1) { measure.onCount(n); setText('') } }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setText(''); measure.onCancelAsk() }
            }} />
        </label>
      ) : b.across && b.down ? (
        <span className="grid-measure-label" style={{ left: corner.x, top: corner.y, pointerEvents: 'none' }}>{b.across} × {b.down}</span>
      ) : null}
    </>
  )
}

/** The printed keys' size of each map image read (its pixels; null: none found), once per image. */
const keySizes = new Map<string, Promise<number | null>>()

/**
 * The size of the keys printed on a map image round its pins (@common/pin-size `printedKeySize`, in the image's own
 * pixels), for markers on a map without a grid; read once per image (a map's keys don't move). Null until read, or
 * when none is found (the marker then takes a share of the image).
 */
export function usePrintedKeySize(imageId: string | undefined, points: readonly { x: number; y: number }[], enabled: boolean): number | null {
  const [size, setSize] = useState<{ id: string; size: number | null } | null>(null)
  const have = points.length > 0
  useEffect(() => {
    if (!enabled || !imageId || !have) return
    let cancelled = false
    let job = keySizes.get(imageId)
    if (!job) {
      job = mapPixels(imageId).then(({ img, k }) => { const s = printedKeySize(img, points); return s == null ? null : s / k }).catch(() => null)
      keySizes.set(imageId, job)
    }
    void job.then(s => { if (!cancelled) setSize({ id: imageId, size: s }) })
    return () => { cancelled = true }
  }, [imageId, enabled, have])
  return enabled && size?.id === imageId ? size!.size : null
}
