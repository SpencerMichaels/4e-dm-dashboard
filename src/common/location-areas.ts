// A place's area on its parent's map (`Location.area`): the room it is on a battle map, a set of squares of that map's
// grid (@common/map-grid), found from its pin by @common/room-areas ("Find rooms") or painted by the DM. The map's
// blocks (@common/map-blocks: floor no place has) are areas too, of no place. Revealed areas and blocks are what the
// Player window shows of a map that has any (the rest dark); a place without one shows only its marker where PCs are.

import type { Location, MapBlock, PlayerMap } from './types'
import { areaCells, hasSquares, type MapGrid } from './map-grid'
import { blockCells, blockKey } from './map-blocks'
import { playerPlaceKey } from './location-map'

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
