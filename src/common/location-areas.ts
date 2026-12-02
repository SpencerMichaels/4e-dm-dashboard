// A place's area on its parent's map (`Location.area`): the room it is on a battle map, a set of squares of that map's
// grid (@common/map-grid), found from its pin by @common/room-areas ("Find rooms") or painted by the DM. The map's
// blocks (@common/map-blocks: floor no place has) are areas too, of no place. Revealed areas and blocks are what the
// Player window shows of a map that has any (the rest dark); a place without one shows only its marker where PCs are.

import type { Location, MapBlock, PlayerMap } from './types'
import { areaCells, cellBox, hasSquares, type MapGrid } from './map-grid'
import { blockCells, blockKey } from './map-blocks'
import { fitRect, fitView, playerPlaceKey, type ImageRect, type MapView } from './location-map'

/**
 * What the Player window adds to a map's view for its areas: `masked` when any place or block on it has squares (then
 * only the revealed areas show the image, the rest dark), the grid, and the revealed places' and blocks' squares (never
 * a hidden one's; keyed opaquely: a place's by `playerPlaceKey`, a block's by `blockKey`). Without a grid, nothing.
 */
export function withPlayerAreas(map: PlayerMap, places: readonly Pick<Location, 'id' | 'area' | 'revealed'>[], grid: MapGrid | undefined, blocks: readonly MapBlock[] = []): PlayerMap {
  const withArea = places.filter(hasSquares)
  const shownBlocks = blocks.filter(b => blockCells(b).length)
  if ((!withArea.length && !shownBlocks.length) || !grid) return map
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
export function playerFocus(map: Pick<PlayerMap, 'masked' | 'grid' | 'areas' | 'pins'>, img: { w: number; h: number }): ImageRect | null {
  if (!map.masked || !map.grid) return null
  const grid = map.grid
  const boxes = (map.areas ?? []).flatMap(a => a.cells.map(c => cellBox(grid, c)))
  const pad = (r: ImageRect, m: number): ImageRect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m })
  if (boxes.length) {
    const square = Math.max(...boxes.map(b => b.x1 - b.x0))
    return pad({ x0: Math.min(...boxes.map(b => b.x0)), y0: Math.min(...boxes.map(b => b.y0)), x1: Math.max(...boxes.map(b => b.x1)), y1: Math.max(...boxes.map(b => b.y1)) }, PLAYER_FIT_MARGIN * square)
  }
  if (map.pins.length) {
    const xs = map.pins.map(p => p.x * img.w), ys = map.pins.map(p => p.y * img.h)
    return pad({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, PLAYER_MARKER_MARGIN * grid.size)
  }
  return null
}

/**
 * The Player window's view of a map in a box: `playerFocus` fitted and centred, turned by the map's rotation, a square
 * never more than 1/PLAYER_MIN_SQUARES of the box's shorter side; else the whole image fitted.
 */
export function playerMapView(map: Pick<PlayerMap, 'masked' | 'grid' | 'areas' | 'pins' | 'rotation'>, img: { w: number; h: number }, box: { w: number; h: number }): MapView {
  const focus = playerFocus(map, img)
  if (!focus || !map.grid) return fitView(box, img, map.rotation)
  return fitRect(box, img, map.rotation, focus, Math.min(box.w, box.h) / (PLAYER_MIN_SQUARES * map.grid.size))
}
