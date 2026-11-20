// A place's area on its parent's map (`Location.area`): the room it is on a battle map, a set of squares of that map's
// grid (@common/map-grid), found from its pin by @common/room-areas ("Find rooms") or painted by the DM. Revealed areas
// are what the Player window shows of a map that has any (the rest dark); a place without one keeps its pin alone.

import type { Location, PlayerMap } from './types'
import { areaCells, hasSquares, type MapGrid } from './map-grid'

/** An unkeyed area: a place Find rooms made for floor no pin reached (a passage), shown by its area alone. */
export const isUnkeyedArea = (l: Pick<Location, 'area' | 'key'>) => !l.key && hasSquares(l)

/**
 * What the Player window adds to a map's view for its areas: `masked` when any place on it has squares (then only the
 * revealed areas show the image, the rest dark), the grid, the revealed areas' squares (never a hidden one's), and the
 * pins left out: an unkeyed area's (a passage shows by its area) unless PCs are there. Without a grid, nothing.
 */
export function withPlayerAreas(map: PlayerMap, places: readonly Pick<Location, 'id' | 'area' | 'key' | 'revealed'>[], grid: MapGrid | undefined): PlayerMap {
  const withArea = places.filter(hasSquares)
  if (!withArea.length || !grid) return map
  const unkeyed = new Set(withArea.filter(isUnkeyedArea).map(p => p.id))
  return {
    ...map,
    masked: true,
    grid,
    areas: withArea.filter(p => p.revealed).map(p => ({ id: p.id, cells: areaCells(p) })),
    pins: map.pins.filter(pin => !unkeyed.has(pin.id) || pin.pcs.length > 0),
  }
}
