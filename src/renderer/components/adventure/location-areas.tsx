// Rooms on a battle map (the Location page's map): Find rooms outlines each pinned place's room from its pin and makes
// an unkeyed place ("Passage") for each stretch of floor no pin reached (@common/room-areas, run here on the map
// image's pixels); Redo room from here fills from a point the DM clicks; Clear room removes one. The DM's redone and
// cleared areas are `manual`: Find rooms again leaves them as they are. Areas are drawn faintly under the pins (hidden
// ones dashed, as hidden pins are), click selects their place, double click opens it, right click opens its menu.

import type { Location } from '@common/types'
import { areaPoints, isUnkeyedArea, pointInPolygon } from '@common/location-areas'
import { findRooms, type Pt, type RgbaImage } from '@common/room-areas'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'

/** The largest side a map is read at (the fill works smaller still). */
const READ_MAX = 2400

/** A map image's pixels, scaled down to READ_MAX at most. */
export async function mapPixels(imageId: string): Promise<RgbaImage> {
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
  return { data: data.data, width: w, height: h }
}

const now = () => new Date().toISOString()
const save = (l: Location) => window.api.entity.save('location', { ...l, updatedAt: now() } as unknown as Record<string, unknown>)
const latest = (l: Location, locations: readonly Location[]) => locations.find(x => x.id === l.id) ?? l
const sameArea = (a: Pt[] | null, b: Pt[] | null) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Find rooms on `parentId`'s map: each pinned place not redone or cleared by the DM gets the room its pin is in (or
 * loses its area when none is found), and each stretch of floor left becomes an unkeyed place, hidden from players:
 * the passage found there before when its point is inside it (its name, notes and Hidden kept), else a new one. A
 * passage found before and not now keeps its area. The number of areas found.
 */
export async function findRoomsOnMap(parentId: string | undefined, mapImageId: string, places: readonly Location[]): Promise<number> {
  const img = await mapPixels(mapImageId)
  const kept = places.filter(p => p.area?.manual)
  // Passages found before are matched to the floor found now, not filled from (their points may sit by a doorway).
  const passage = (p: Location) => isUnkeyedArea(p) && !p.area?.manual
  const res = findRooms(img, {
    // A cleared place's pin still holds its room against the others (its result is dropped).
    seeds: places.filter(p => p.mapPos && !passage(p) && !(p.area?.manual && areaPoints(p))).map(p => ({ id: p.id, ...p.mapPos! })),
    fixed: kept.map(areaPoints).filter((a): a is Pt[] => !!a),
    unkeyed: true,
  })
  const { locations } = useAdventureStore.getState()
  const saves: Promise<unknown>[] = []
  let found = res.unkeyed.length
  for (const p of places) {
    if (!p.mapPos || p.area?.manual || passage(p)) continue
    const points = res.rooms.get(p.id) ?? null
    if (points) found++
    if (sameArea(areaPoints(p), points)) continue
    const { area: _, ...rest } = latest(p, locations)
    saves.push(save(points ? { ...rest, area: { points } } : rest))
  }
  const before = places.filter(passage)
  const matched = new Set<string>()
  for (const u of res.unkeyed) {
    const old = before.find(p => !matched.has(p.id) && !!p.mapPos && pointInPolygon(p.mapPos, u.points))
    if (old) {
      matched.add(old.id)
      if (!sameArea(areaPoints(old), u.points)) saves.push(save({ ...latest(old, locations), area: { points: u.points } }))
      continue
    }
    const at = now()
    saves.push(save({ id: generateId(), name: 'Passage', description: '', tags: [], createdAt: at, updatedAt: at, ...(parentId && { parentId }), mapPos: u.at, area: { points: u.points } }))
  }
  await Promise.all(saves)
  return found
}

/**
 * Redo one place's room from a point: the other places' areas stay as they are and the pins without one hold their
 * rooms. Saved as the DM's (`manual`); false when no room was found there.
 */
export async function redoRoom(mapImageId: string, place: Location, at: Pt, places: readonly Location[]): Promise<boolean> {
  const img = await mapPixels(mapImageId)
  const others = places.filter(p => p.id !== place.id)
  const res = findRooms(img, {
    seeds: [{ id: place.id, ...at }, ...others.filter(p => p.mapPos && !areaPoints(p)).map(p => ({ id: p.id, ...p.mapPos! }))],
    fixed: others.map(areaPoints).filter((a): a is Pt[] => !!a),
  })
  const points = res.rooms.get(place.id)
  if (!points) return false
  await save({ ...place, area: { points, manual: true } })
  return true
}

/** Clear a place's room: kept cleared (Find rooms again leaves it so). */
export const clearRoom = (place: Location) => save({ ...place, area: { points: [], manual: true } })

/**
 * The areas of a map's places, under its connections and pins: faint, revealed ones solid, hidden ones dashed and
 * grey (as hidden pins are), the selected one in the accent. `project` maps an image point (0-1) into the map's box.
 */
export function AreaLayer({ places, selectedId, project, panned, passive, onSelect, onOpen, onMenu }: {
  places: readonly Location[]
  selectedId: string | null
  project: (p: Pt) => Pt
  panned: { current: boolean }
  /** Move pin or Redo room is waiting for a click on the map: areas let it through. */
  passive: boolean
  onSelect: (id: string) => void
  onOpen: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
}) {
  const shown = places.filter(p => areaPoints(p)).sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId))
  if (!shown.length) return null
  return (
    <svg className="location-areas" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      {shown.map(p => (
        <polygon key={p.id} data-id={p.id} className={`map-area${p.revealed ? '' : ' hidden-area'}${selectedId === p.id ? ' selected' : ''}`}
          points={areaPoints(p)!.map(pt => { const s = project(pt); return `${s.x.toFixed(1)},${s.y.toFixed(1)}` }).join(' ')}
          onClick={e => { if (passive) return; e.stopPropagation(); if (panned.current) { panned.current = false; return } onSelect(p.id) }}
          onDoubleClick={e => { if (passive) return; e.stopPropagation(); onOpen(p.id) }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); onMenu(p.id, e.clientX, e.clientY) }}>
          <title>{`${p.name || 'Unnamed location'}${p.revealed ? '' : ' (hidden from players)'}`}</title>
        </polygon>
      ))}
    </svg>
  )
}
