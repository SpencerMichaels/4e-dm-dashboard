// Rooms on a battle map (the Location page's map), as squares of the map's grid (@common/map-grid). Find rooms gives
// each pinned place the squares of its room (from its pin and its `mapSeeds`, one more for each room its key names) and
// makes an unkeyed place ("Passage") for each stretch of floor no pin reached (@common/room-areas, run here on the map
// image's pixels); the first run also finds the map's grid, saved on the place holding the map. The DM fixes what it
// got wrong by painting squares onto the selected place (painted areas are `manual`: Find rooms again leaves them),
// adds a room part from a click, or clears a room. Grid… nudges the grid when it was found off. Areas are drawn
// faintly under the pins (hidden ones dashed, as hidden pins are) as the union of their squares; the grid itself shows
// only while painting or adjusting it.

import { useMemo, useState } from 'react'
import type { Location } from '@common/types'
import { isUnkeyedArea } from '@common/location-areas'
import { areaCells, cellAt, cellKey, defaultGrid, encodeSquares, hasSquares, latticeOf, loopsPath, nudgeGrid, paintSquares, scaleGrid, squaresOutline, type Cell, type GridLattice, type MapGrid } from '@common/map-grid'
import { findRooms, fitGrid, type RgbaImage, type Seed } from '@common/room-areas'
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

const now = () => new Date().toISOString()
const save = (l: Location) => window.api.entity.save('location', { ...l, updatedAt: now() } as unknown as Record<string, unknown>)
const latest = (l: Location) => useAdventureStore.getState().locations.find(x => x.id === l.id) ?? l
const sameSquares = (a: string[] | undefined, b: string[] | undefined) => JSON.stringify(a ?? []) === JSON.stringify(b ?? [])
/** A place's seeds: its pin and its extra points. */
const seedsOf = (p: Location): Seed[] => p.mapPos ? [p.mapPos, ...(p.mapSeeds ?? [])].map(s => ({ id: p.id, x: s.x, y: s.y })) : []

/**
 * Find rooms on a map: each pinned place not painted or cleared by the DM gets the squares of its room (or loses its
 * area when none is found), and each stretch of floor left becomes an unkeyed place, hidden from players: the passage
 * found there before when its point is on it (its name, notes and Hidden kept), else a new one. A passage found before
 * and not now keeps its squares. The map's grid is the one saved, else the one found (then saved by `saveGrid`).
 * The number of areas found; null when no grid shows (the DM sets one with Grid…).
 */
export async function findRoomsOnMap(parentId: string | undefined, mapImageId: string, places: readonly Location[], grid: MapGrid | undefined, saveGrid: (grid: MapGrid) => void): Promise<number | null> {
  const { img, k } = await mapPixels(mapImageId)
  const kept = places.filter(p => p.area?.manual)
  // Passages found before are matched to the floor found now, not filled from (their points may sit by a doorway).
  const passage = (p: Location) => isUnkeyedArea(p) && !p.area?.manual
  const res = findRooms(img, {
    // A cleared place's pin still holds its room against the others (its result is dropped).
    seeds: places.filter(p => !passage(p) && !(p.area?.manual && hasSquares(p))).flatMap(seedsOf),
    fixed: kept.flatMap(areaCells),
    unkeyed: true,
    ...(grid && { grid: scaleGrid(grid, k) }),
  })
  if (!res.grid) return null
  const mapGrid = grid ?? scaleGrid(res.grid, 1 / k)
  if (!grid) saveGrid(mapGrid)
  const saves: Promise<unknown>[] = []
  let found = res.unkeyed.length
  for (const p of places) {
    if (!p.mapPos || p.area?.manual || passage(p)) continue
    const cells = res.rooms.get(p.id) ?? null
    if (cells) found++
    const squares = cells ? encodeSquares(cells) : undefined
    if (sameSquares(p.area?.squares, squares)) continue
    const { area: _, ...rest } = latest(p)
    saves.push(save(squares ? { ...rest, area: { squares } } : rest))
  }
  const before = places.filter(passage)
  const matched = new Set<string>()
  const size = await imageSize(mapImageId)
  for (const u of res.unkeyed) {
    const at = new Set(u.cells.map(cellKey))
    const old = before.find(p => !matched.has(p.id) && !!p.mapPos && !!size && at.has(cellKey(cellAt(mapGrid, { x: p.mapPos.x * size.w, y: p.mapPos.y * size.h }))))
    const squares = encodeSquares(u.cells)
    if (old) {
      matched.add(old.id)
      if (!sameSquares(old.area?.squares, squares)) saves.push(save({ ...latest(old), area: { squares } }))
      continue
    }
    const t = now()
    saves.push(save({ id: generateId(), name: 'Passage', description: '', tags: [], createdAt: t, updatedAt: t, ...(parentId && { parentId }), mapPos: u.at, area: { squares } }))
  }
  await Promise.all(saves)
  return found
}

/** A map image's own size (its pixels), as the page shows it. */
async function imageSize(imageId: string): Promise<{ w: number; h: number } | null> {
  const url = await window.api.image.get(imageId)
  if (!url) return null
  const img = new Image()
  img.src = url
  await img.decode()
  return { w: img.naturalWidth, h: img.naturalHeight }
}

/**
 * Add a room part from a point (a place whose key names another room): the point is kept as one of its seeds, and the
 * room there filled into its squares, the others' squares kept as they are. False when no room was found there.
 */
export async function addRoomPart(mapImageId: string, place: Location, at: { x: number; y: number }, places: readonly Location[], grid: MapGrid | undefined, saveGrid: (grid: MapGrid) => void): Promise<boolean> {
  const { img, k } = await mapPixels(mapImageId)
  const others = places.filter(p => p.id !== place.id)
  const res = findRooms(img, {
    seeds: [{ id: place.id, ...at }, ...others.filter(p => !hasSquares(p)).flatMap(seedsOf)],
    fixed: places.flatMap(areaCells),
    ...(grid && { grid: scaleGrid(grid, k) }),
  })
  const cells = res.rooms.get(place.id)
  if (!res.grid || !cells?.length) return false
  if (!grid) saveGrid(scaleGrid(res.grid, 1 / k))
  const l = latest(place)
  const squares = encodeSquares([...areaCells(l), ...cells])
  await save({ ...l, mapSeeds: [...(l.mapSeeds ?? []), at], area: { ...l.area, squares } })
  return true
}

/** Clear a place's room: kept cleared (Find rooms again leaves it so). */
export const clearRoom = (place: Location) => save({ ...latest(place), area: { squares: [], manual: true } })

/** A passage Find rooms made and the DM never touched: painted away entirely, it goes. */
const untouchedPassage = (l: Location) => isUnkeyedArea(l) && l.name === 'Passage' && !l.description?.trim()

/**
 * Paint squares onto a place (`add`), taking them from the other places on the map, or take them from it. The place's
 * area becomes the DM's (`manual`). A passage Find rooms made left with no squares goes. What it was before, for
 * Ctrl+Z (`undoPaint`).
 */
export async function paintOnMap(place: Location, cells: readonly Cell[], add: boolean, places: readonly Location[]): Promise<Location[]> {
  const areas = new Map(places.map(p => [p.id, areaCells(latest(p))]))
  const { changed } = paintSquares(areas, place.id, cells, add)
  const before: Location[] = []
  const work: Promise<unknown>[] = []
  for (const [id, next] of changed) {
    const l = latest(places.find(p => p.id === id)!)
    before.push(l)
    if (!next.length && id !== place.id && untouchedPassage(l)) { work.push(window.api.entity.delete('location', id)); continue }
    work.push(save({ ...l, area: { squares: encodeSquares(next), ...((id === place.id || l.area?.manual || !next.length) && { manual: true }) } }))
  }
  await Promise.all(work)
  return before
}

/** Puts back the places as they were before a paint (a deleted passage is made again). */
export async function undoPaint(before: readonly Location[]) {
  const { locations } = useAdventureStore.getState()
  await Promise.all(before.map(b => {
    const now_ = locations.find(l => l.id === b.id)
    const { area: _, ...rest } = now_ ?? b
    return save(b.area ? { ...rest, area: b.area } : rest)
  }))
}

/** The map drawn in image pixels: its natural size and the SVG transform onto the box (`imageMatrix`). */
export interface ImageFrame { w: number; h: number; matrix: string }

/**
 * The areas of a map's places, under its connections and pins: each the union of its squares, faint, revealed ones
 * solid, hidden ones dashed and grey (as hidden pins are), the selected one in the accent; `preview` shows a stroke
 * being painted. Click selects its place, double click opens it, right click opens its menu.
 */
export function AreaLayer({ places, grid, frame, selectedId, panned, passive, preview, onSelect, onOpen, onMenu }: {
  places: readonly Location[]
  grid: MapGrid | undefined
  frame: ImageFrame
  selectedId: string | null
  panned: { current: boolean }
  /** Move pin, painting or adding a room part: the map takes the clicks. */
  passive: boolean
  /** Squares as they will be once a stroke being painted is done, by place. */
  preview?: ReadonlyMap<string, readonly Cell[]> | null
  onSelect: (id: string) => void
  onOpen: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
}) {
  const shapes = useMemo(() => {
    if (!grid) return []
    return places.flatMap(p => {
      const cells = preview?.get(p.id) ?? areaCells(p)
      if (!cells.length) return []
      return [{ place: p, d: loopsPath(squaresOutline(grid, cells)) }]
    }).sort((a, b) => Number(a.place.id === selectedId) - Number(b.place.id === selectedId))
  }, [places, grid, preview, selectedId])
  if (!shapes.length) return null
  return (
    <svg className="location-areas" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      <g transform={frame.matrix}>
        {shapes.map(({ place: p, d }) => (
          <path key={p.id} data-id={p.id} d={d} fillRule="evenodd" vectorEffect="non-scaling-stroke"
            className={`map-area${p.revealed ? '' : ' hidden-area'}${selectedId === p.id ? ' selected' : ''}`}
            onClick={e => { if (passive) return; e.stopPropagation(); if (panned.current) { panned.current = false; return } onSelect(p.id) }}
            onDoubleClick={e => { if (passive) return; e.stopPropagation(); onOpen(p.id) }}
            onContextMenu={e => { if (passive) return; e.preventDefault(); e.stopPropagation(); onMenu(p.id, e.clientX, e.clientY) }}>
            <title>{`${p.name || 'Unnamed location'}${p.revealed ? '' : ' (hidden from players)'}`}</title>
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

/** The squares a paint stroke would leave each place (for the preview), or null. */
export function paintPreview(places: readonly Location[], target: string | null, stroke: readonly Cell[], add: boolean): Map<string, Cell[]> | null {
  if (!target || !stroke.length) return null
  const areas = new Map(places.map(p => [p.id, areaCells(p)]))
  const { changed } = paintSquares(areas, target, stroke, add)
  return changed
}

/**
 * Grid…: the map's grid nudged by hand when Find rooms found it off. Size and offsets step by a pixel (Shift: a tenth),
 * the lines shown over the map as they move; each change is saved at once. Done keeps it, Cancel (or Esc) puts it back.
 */
export function GridPanel({ grid, region, onRegion, onChange, onDone, onCancel, onDetect }: {
  grid: MapGrid
  region: number
  onRegion: (region: number) => void
  onChange: (grid: MapGrid) => void
  onDone: () => void
  onCancel: () => void
  onDetect: () => void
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

