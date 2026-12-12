// A place's area on its parent's map (`Location.area`): the room it is on a battle map, a set of squares of that map's
// grid (@common/map-grid), found from its pin by @common/room-areas ("Find rooms") or painted by the DM. The map's
// blocks (@common/map-blocks: floor no place has) are areas too, of no place. Revealed areas and blocks are what the
// Player window shows of a map that has any (the rest dark); a place without one shows only its marker where PCs are.

import type { Connection, Location, MapBlock, PlayerFit, PlayerMap, PlayerPin } from './types'
import { blockRegion, placeRegion, regionAdjacency, regionAreas, regionOf, type RegionKey, type Spot } from './map-exits'
import { areaCells, cellBox, cellCentre, hasSquares, latticeOf, regionAt, type MapGrid } from './map-grid'
import { blockCells, blockKey } from './map-blocks'
import { fitRect, fitView, playerPlaceKey, toScreen, type ImageRect, type MapView } from './location-map'

/**
 * What the Player window adds to a map's view for its areas: `masked` when any place or block on it has squares (then
 * only the revealed areas show the image, the rest dark), the grid, and the revealed places' and blocks' squares (never
 * a hidden one's; keyed opaquely: a place's by `playerPlaceKey`, a block's by `blockKey`). A grid with no areas is
 * sent alone, unmasked (the PCs' chips are a square of it across: `playerChips`). Without a grid, nothing.
 */
export function withPlayerAreas(map: PlayerMap, places: readonly Pick<Location, 'id' | 'area' | 'revealed'>[], grid: MapGrid | undefined, blocks: readonly MapBlock[] = []): PlayerMap {
  const withArea = places.filter(hasSquares)
  const shownBlocks = blocks.filter(b => blockCells(b).length)
  if (!grid) return map
  if (!withArea.length && !shownBlocks.length) return { ...map, grid }
  return {
    ...map,
    masked: true,
    grid,
    areas: [
      ...withArea.filter(p => p.revealed).map(p => ({ id: playerPlaceKey(p.id), cells: areaCells(p) })),
      ...shownBlocks.filter(b => b.revealed).map(b => ({ id: blockKey(b.id), cells: blockCells(b) })),
    ],
  }
}


/** Where a marker is on the players' map, 0-1 of the image: its point, or the centre of its square on a block (`cell`). */
export function pinPoint(map: Pick<PlayerMap, 'grid'>, img: { w: number; h: number }, pin: Pick<PlayerPin, 'x' | 'y' | 'cell'>): { x: number; y: number } {
  if (!pin.cell || !map.grid) return { x: pin.x, y: pin.y }
  const c = cellCentre(map.grid, pin.cell)
  return { x: c.x / img.w, y: c.y / img.h }
}
/** Round the group's markers (framed around the party, no areas): this many squares of margin. */
export const PARTY_MARKER_MARGIN = 6

/**
 * What a map framed around the party (`TabPlayer.fit`, 2026-12-02) fits: the group's area (its room or block on this
 * map) and every area it opens into (@common/map-exits `regionAdjacency`; on a masked map only the revealed ones, the
 * rest being dark), as their squares; with no area, only the group's PCs (their markers, `playerFocus`).
 */
export function partyFit(map: Location, places: readonly Location[], connections: readonly Pick<Connection, 'a' | 'b' | 'aBlock' | 'bBlock' | 'oneWay' | 'secret'>[], spot: Spot, pcs: readonly string[], masked: boolean): PlayerFit {
  const fit: PlayerFit = { pcs: [...pcs] }
  const region = spot.blockId ? (spot.placeId === map.id ? blockRegion(spot.blockId) : null) : places.some(p => p.id === spot.placeId) ? placeRegion(spot.placeId) : null
  const areas = regionAreas(map, places)
  if (!region || !areas.has(region)) return fit
  const shown = (key: RegionKey) => {
    if (!masked || key === region) return true
    const r = regionOf(key)
    return 'blockId' in r ? !!map.mapBlocks?.find(b => b.id === r.blockId)?.revealed : !!places.find(p => p.id === r.placeId)?.revealed
  }
  const keys = [region, ...(regionAdjacency(map, places, connections).get(region) ?? []).map(e => e.to).filter(shown)]
  return { ...fit, cells: keys.flatMap(k => areas.get(k) ?? []) }
}

/** What a map framed around the party fits (`partyFit`): its squares' bounds with a square's margin, else the group's markers with six squares' (no grid: a quarter of the image's shorter side round them); null when it has neither. */
function partyFocus(map: Pick<PlayerMap, 'grid' | 'pins' | 'fit'>, img: { w: number; h: number }): ImageRect | null {
  const fit = map.fit!
  const pad = (r: ImageRect, m: number): ImageRect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m })
  if (fit.cells?.length && map.grid) {
    const grid = map.grid
    const boxes = fit.cells.map(c => cellBox(grid, c))
    const square = Math.max(...boxes.map(b => b.x1 - b.x0))
    return pad({ x0: Math.min(...boxes.map(b => b.x0)), y0: Math.min(...boxes.map(b => b.y0)), x1: Math.max(...boxes.map(b => b.x1)), y1: Math.max(...boxes.map(b => b.y1)) }, PLAYER_FIT_MARGIN * square)
  }
  const ours = map.pins.filter(p => p.pcs.some(pc => fit.pcs.includes(pc.id))).map(p => pinPoint(map, img, p))
  if (!ours.length) return null
  const xs = ours.map(p => p.x * img.w), ys = ours.map(p => p.y * img.h)
  const margin = map.grid ? PARTY_MARKER_MARGIN * map.grid.size : Math.min(img.w, img.h) / 8
  return pad({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, margin)
}

/** The fewest squares the Player window shows across its shorter side: a small room is never blown up past this. */
export const PLAYER_MIN_SQUARES = 8
/** The margin round the revealed squares the Player window fits, in squares. */
export const PLAYER_FIT_MARGIN = 1
/** The margin round the markers it fits while nothing is revealed on a masked map, in squares. */
export const PLAYER_MARKER_MARGIN = 3

/**
 * What of a map the Player window fits (in the image's pixels), or null for the whole image. A masked map (rooms on a
 * battle map) fits what players have discovered, so its size and edges give nothing away: the revealed squares'
 * bounds with a square's margin; with none revealed yet, the markers shown (where the PCs are) with three squares'
 * margin; with neither, the whole image (all dark). An unmasked map fits the whole image.
 */
export function playerFocus(map: Pick<PlayerMap, 'masked' | 'grid' | 'areas' | 'pins' | 'fit'>, img: { w: number; h: number }): ImageRect | null {
  // Framed around the party: its area and those it opens into, else its markers; with neither, as for all.
  const party = map.fit ? partyFocus(map, img) : null
  if (party) return party
  if (!map.masked || !map.grid) return null
  const grid = map.grid
  const boxes = (map.areas ?? []).flatMap(a => a.cells.map(c => cellBox(grid, c)))
  const pad = (r: ImageRect, m: number): ImageRect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m })
  if (boxes.length) {
    const square = Math.max(...boxes.map(b => b.x1 - b.x0))
    return pad({ x0: Math.min(...boxes.map(b => b.x0)), y0: Math.min(...boxes.map(b => b.y0)), x1: Math.max(...boxes.map(b => b.x1)), y1: Math.max(...boxes.map(b => b.y1)) }, PLAYER_FIT_MARGIN * square)
  }
  if (map.pins.length) {
    const at = map.pins.map(p => pinPoint(map, img, p))
    const xs = at.map(p => p.x * img.w), ys = at.map(p => p.y * img.h)
    return pad({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, PLAYER_MARKER_MARGIN * grid.size)
  }
  return null
}

/**
 * The Player window's view of a map in a box: `playerFocus` fitted and centred, turned by the map's rotation, a square
 * never more than 1/PLAYER_MIN_SQUARES of the box's shorter side; else the whole image fitted. With people on stage,
 * `clear` is the part of the box they leave clear (in its pixels, `stageClear`): the focus is fitted and centred there
 * instead, so the stage never covers it; a map fitted whole keeps its fit, shifted just enough to bring the PCs' markers
 * inside it.
 */
export function playerMapView(map: Pick<PlayerMap, 'masked' | 'grid' | 'areas' | 'pins' | 'rotation' | 'fit'>, img: { w: number; h: number }, box: { w: number; h: number }, clear?: ImageRect | null): MapView {
  const focus = playerFocus(map, img)
  if (!focus) {
    const whole = fitView(box, img, map.rotation)
    return clear && map.pins.length ? markersInside(map, img, whole, clear) : whole
  }
  // A square (without a grid: a chip's size) never more than 1/PLAYER_MIN_SQUARES of the box's shorter side.
  const maxScale = Math.min(box.w, box.h) / (PLAYER_MIN_SQUARES * (map.grid?.size ?? Math.min(img.w, img.h) * PLAYER_CHIP_SHARE))
  if (!clear) return fitRect(box, img, map.rotation, focus, maxScale)
  const v = fitRect({ w: Math.max(1, clear.x1 - clear.x0), h: Math.max(1, clear.y1 - clear.y0) }, img, map.rotation, focus, maxScale)
  return { scale: v.scale, x: v.x + clear.x0, y: v.y + clear.y0 }
}

/**
 * The whole image's view shifted (no zoom) only as far as brings the PCs' markers, with a chip's margin, inside `clear`
 * (in the box's pixels); centred there when they don't fit. A map fitted whole keeps its size while people are on stage.
 */
function markersInside(map: Pick<PlayerMap, 'grid' | 'pins' | 'rotation'>, img: { w: number; h: number }, view: MapView, clear: ImageRect): MapView {
  const at = map.pins.map(p => ({ p: toScreen(pinPoint(map, img, p), img, map.rotation, view), m: playerChips(map, img, view.scale, p).size * 1.5 }))
  const lo = (k: 'x' | 'y') => Math.min(...at.map(a => a.p[k] - a.m)), hi = (k: 'x' | 'y') => Math.max(...at.map(a => a.p[k] + a.m))
  const shift = (a: number, b: number, c0: number, c1: number) => b - a > c1 - c0 ? (c0 + c1) / 2 - (a + b) / 2 : a < c0 ? c0 - a : b > c1 ? c1 - b : 0
  return { scale: view.scale, x: view.x + shift(lo('x'), hi('x'), clear.x0, clear.x1), y: view.y + shift(lo('y'), hi('y'), clear.y0, clear.y1) }
}

/** A PC chip's size on a map without a grid (an unmasked image, a sketch): this share of the image's shorter side. */
export const PLAYER_CHIP_SHARE = 1 / 24
/** The least a PC chip shows across on screen, in pixels, however far the map is zoomed out. */
export const PLAYER_CHIP_MIN_PX = 16

/**
 * How big a PC chip is on the players' map, in the image's pixels (`at` 0-1 of the image): a square of the grid there
 * (the lattice of the region holding the point, `regionAt`), else PLAYER_CHIP_SHARE of the image's shorter side.
 */
export function playerChipSquare(map: Pick<PlayerMap, 'grid'>, img: { w: number; h: number }, at: { x: number; y: number }): number {
  if (map.grid) return latticeOf(map.grid, regionAt(map.grid, { x: at.x * img.w, y: at.y * img.h })).size
  return Math.min(img.w, img.h) * PLAYER_CHIP_SHARE
}

/**
 * Where each of `n` chips sits, in squares from the cluster's centre (screen axes, so upright on a turned map): two
 * side by side, a 2x2 for three or four, then rows of ceil(sqrt(n)); a short last row centred under the others.
 */
export function chipCluster(n: number): { x: number; y: number }[] {
  const cols = n <= 2 ? n : n <= 4 ? 2 : Math.ceil(Math.sqrt(n))
  const rows = Math.ceil(n / cols)
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols
    return { x: (i % cols) - (inRow - 1) / 2, y: row - (rows - 1) / 2 }
  })
}

/**
 * A place's PC chips on the players' map at `scale` (screen pixels per image pixel): each chip's width on screen (a
 * square at that scale, scaling with the map, never under PLAYER_CHIP_MIN_PX) and each chip's centre from the place's
 * point, in screen pixels.
 */
export function playerChips(map: Pick<PlayerMap, 'grid'>, img: { w: number; h: number }, scale: number, pin: Pick<PlayerPin, 'x' | 'y' | 'cell' | 'pcs'>): { size: number; at: { x: number; y: number }[] } {
  const size = Math.max(PLAYER_CHIP_MIN_PX, playerChipSquare(map, img, pinPoint(map, img, pin)) * scale)
  return { size, at: chipCluster(pin.pcs.length).map(o => ({ x: o.x * size, y: o.y * size })) }
}
