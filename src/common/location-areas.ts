// A place's area on its parent's map (`Location.area`): the room it is on a battle map, found from its pin by
// @common/room-areas ("Find rooms"), in image fractions like `mapPos`. Revealed areas are what the Player window
// shows of a map that has any (the rest dark); a place without one keeps its pin alone.

import type { Location, LocationArea, PlayerMap } from './types'
import type { Pt } from './room-areas'

/** Its area's outline, when it has one (a cleared area keeps `manual` with no points). */
export const areaPoints = (l: Pick<Location, 'area'>): Pt[] | null => l.area && l.area.points.length >= 3 ? l.area.points : null

/** An unkeyed area: a place Find rooms made for floor no pin reached (a passage), shown by its area alone. */
export const isUnkeyedArea = (l: Pick<Location, 'area' | 'key'>) => !l.key && !!areaPoints(l)

/** Whether a point is inside a polygon (even-odd). */
export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside
  }
  return inside
}

/** A polygon's area (shoelace), in its units squared. */
export function polygonArea(poly: readonly Pt[]): number {
  let s = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y)
  return Math.abs(s) / 2
}

/**
 * What the Player window adds to a map's view for its areas: `masked` when any place on it has an area (then only the
 * revealed areas show the image, the rest dark), the revealed areas' outlines (never a hidden one's), and the pins
 * left out: an unkeyed area's (a passage shows by its area) unless PCs are there.
 */
export function withPlayerAreas(map: PlayerMap, places: readonly Pick<Location, 'id' | 'area' | 'key' | 'revealed'>[]): PlayerMap {
  const withArea = places.filter(p => areaPoints(p))
  if (!withArea.length) return map
  const unkeyed = new Set(withArea.filter(isUnkeyedArea).map(p => p.id))
  return {
    ...map,
    masked: true,
    areas: withArea.filter(p => p.revealed).map(p => ({ id: p.id, points: areaPoints(p)! })),
    pins: map.pins.filter(pin => !unkeyed.has(pin.id) || pin.pcs.length > 0),
  }
}

/** The area Find rooms saves (or null to remove one): none when nothing was found. */
export const foundArea = (points: Pt[] | null): LocationArea | undefined => points ? { points } : undefined
