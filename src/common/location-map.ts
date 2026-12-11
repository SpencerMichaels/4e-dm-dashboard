// Places on maps (location-tree.ts gives the tree): each location may hold a map (`Location.mapImageId`, or a blank
// sketch), and the places directly in it are pins on it at `mapPos` (0-1 of its width and height); the adventure's root
// (its top level, a place like any other) holds the widest map. Keys: the place holding the map has one letter (`keyPrefix`, "C"), each place on it a
// number (`key`, "3" or "3a"), shown together ("C3"); never nested (a keyed place with its own map gets its own letter).
// Where the PCs are (`PlayerCharacter.locationId`) and what the Player window may see of a map. Shared by main (the
// Player window's map) and the renderer (the location page).

import type { Location, Npc, PlayerCharacter, PlayerMap, PlayerPin } from './types'
import { blockCells, middleCell } from './map-blocks'
import { hasSquares } from './map-grid'
import { ancestorsOf, byName, childrenOf, parentOf } from './location-tree'
import { isActivePc } from './rules/party'

type Place = Pick<Location, 'id' | 'name' | 'parentId' | 'key' | 'mapPos'>

/** A key's number part, for sorting ("3a" is 3). */
const keyNumber = (key: string | undefined) => { const n = parseInt(key ?? '', 10); return isNaN(n) ? Infinity : n }

/** Keyed places first, by number then the rest of the key ("3" < "3a" < "10"), then the others by name. */
export function byKey(a: Place, b: Place): number {
  if (!!a.key !== !!b.key) return a.key ? -1 : 1
  return keyNumber(a.key) - keyNumber(b.key) || (a.key ?? '').localeCompare(b.key ?? '', 'en', { numeric: true }) || byName(a, b)
}

/** The places directly in `parentId`: the pins of its map and the rows of its table. */
export function placesIn<T extends Place>(locations: readonly T[], parentId: string): T[] {
  return childrenOf(locations, parentId).sort(byKey)
}

/**
 * The places before and after `id` by key on its map (the play dashboard's previous / next place, a best guess at where
 * a party goes next): its siblings with a key, in key order (`byKey`: 1, 2, 3, 3a, 3b, 4, 10, as the Location page's
 * table). Unkeyed places are skipped; `keyed` is false when it has none (no key, or no parent: the top level), and at
 * either end of its map's keys that side is undefined. Places inside a place are their own map's sequence.
 */
export function keyNeighbours<T extends Place>(locations: readonly T[], id: string): { keyed: boolean; prev?: T; next?: T } {
  const place = locations.find(l => l.id === id)
  const parent = place && parentOf(locations, place)
  if (!place?.key || !parent) return { keyed: false }
  const seq = childrenOf(locations, parent).filter(l => l.key).sort(byKey)
  const i = seq.findIndex(l => l.id === id)
  return { keyed: true, prev: seq[i - 1], next: seq[i + 1] }
}

/**
 * Where PCs moved to `placeId` arrive (the DM, 2026-12-11: "moving PCs to a map should move them to whichever room is
 * number 1", so no one stands on a battle map in none of its rooms): when the place holds a map with rooms (places
 * directly in it with squares, `area`), its first room by key (`byKey`: 1, 2, 3, 3a, ..., then unkeyed rooms by name),
 * and again while that room holds a map with rooms of its own; else the place itself (an overview map of pins alone,
 * a room, a place without a map). Stops at a loop in bad data.
 */
export function arrivalRoom<T extends Place & Pick<Location, 'area'>>(locations: readonly T[], placeId: string): string {
  const seen = new Set<string>()
  let at = placeId
  while (!seen.has(at)) {
    seen.add(at)
    const first = childrenOf(locations, at).filter(hasSquares).sort(byKey)[0]
    if (!first) break
    at = first.id
  }
  return at
}

/**
 * Where a PC now at `from` goes when moved to `placeId` (main's PC_MOVE): `arrivalRoom`, but a PC already on that map
 * (at the place holding it or anywhere inside it) stays where it is (the DM, 2026-12-11), so undefined. A place
 * without rooms is moved to as asked.
 */
export function pcArrival<T extends Place & Pick<Location, 'area'>>(locations: readonly T[], from: string | undefined, placeId: string): string | undefined {
  const room = arrivalRoom(locations, placeId)
  if (room === placeId) return placeId
  const onMap = !!from && (from === placeId || ancestorsOf(locations, from).some(l => l.id === placeId))
  return onMap ? undefined : room
}

/** A key as shown: the map's letter and the place's number ("C3"); empty without a key. */
export const keyLabel = (key: string | undefined, prefix: string | undefined) => key ? `${prefix ?? ''}${key}` : ''

/** A place's key as shown ("C3": its parent's map letter and its key; none when that map has no letter, as the root's often hasn't); empty without a key. */
export function placeKey(place: Pick<Location, 'parentId' | 'key'>, locations: readonly Pick<Location, 'id' | 'keyPrefix'>[]): string {
  if (!place.key) return ''
  return keyLabel(place.key, place.parentId ? locations.find(l => l.id === place.parentId)?.keyPrefix : undefined)
}

/**
 * A reference to a place, as notes, links and fact lines show it: "Sitting Room (A8)", or the name alone without a key
 * (so it reads in a book's sentence, "ushers them inside to Sitting Room (A8)"). Its own header shows the key apart.
 */
export function placeLabel(place: Pick<Location, 'name' | 'parentId' | 'key'>, locations: readonly Pick<Location, 'id' | 'keyPrefix'>[], unnamed = 'Unnamed location'): string {
  const key = placeKey(place, locations)
  const name = place.name || unnamed
  return key ? `${name} (${key})` : name
}

/** A key typed as shown ("C4", or "4"): the map's letter is stripped; empty means none. */
export function parseKey(text: string, prefix: string | undefined): string | undefined {
  let t = text.trim()
  if (prefix && t.length > prefix.length && t.slice(0, prefix.length).toUpperCase() === prefix.toUpperCase()) t = t.slice(prefix.length).trim()
  return t || undefined
}

/** The number after the highest one used among `places` (1 for none). */
export function nextKey(places: readonly Pick<Place, 'key'>[]): string {
  return String(Math.max(0, ...places.map(p => parseInt(p.key ?? '', 10)).filter(n => !isNaN(n))) + 1)
}

/** The keys used more than once among `places` (one map's), compared as typed but for case. */
export function duplicateKeys(places: readonly Pick<Place, 'key'>[]): Set<string> {
  const seen = new Map<string, number>()
  for (const p of places) if (p.key) seen.set(p.key.toUpperCase(), (seen.get(p.key.toUpperCase()) ?? 0) + 1)
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k))
}

export const isDuplicateKey = (dups: Set<string>, key: string | undefined) => !!key && dups.has(key.toUpperCase())

/**
 * Places with a position in reading order: rows top to bottom, left to right within a row. A row gathers the places
 * within `rowHeight` (of the map's height) below its first, so pins at nearly the same height read as one row.
 */
export function readingOrder<T extends Pick<Place, 'mapPos'>>(places: readonly T[], rowHeight = 0.08): T[] {
  const rows: { y: number; items: T[] }[] = []
  for (const p of [...places].filter(p => p.mapPos).sort((a, b) => a.mapPos!.y - b.mapPos!.y)) {
    const row = rows.find(r => p.mapPos!.y - r.y < rowHeight)
    if (row) row.items.push(p); else rows.push({ y: p.mapPos!.y, items: [p] })
  }
  return rows.flatMap(r => r.items.sort((a, b) => a.mapPos!.x - b.mapPos!.x))
}

/**
 * Renumber: the places on a map numbered 1, 2, … in reading order, then those not on it after them in their key order
 * (so no number is used twice). The changes only.
 */
export function renumberChanges<T extends Place>(places: readonly T[]): { place: T; from: string | undefined; to: string }[] {
  const placed = readingOrder(places.filter(p => p.mapPos))
  const rest = places.filter(p => !p.mapPos && p.key).sort(byKey)
  return [...placed, ...rest].map((place, i) => ({ place, from: place.key, to: String(i + 1) })).filter(c => c.from !== c.to)
}

/** A letter for a new map's keys: its name's initial if no other place's map has it, else the first free one. */
export function nextKeyPrefix(locations: readonly Pick<Location, 'id' | 'keyPrefix'>[], id: string, name: string): string {
  const used = new Set(locations.filter(l => l.id !== id && l.keyPrefix).map(l => l.keyPrefix!.toUpperCase()))
  const initial = name.trim().match(/[a-z]/i)?.[0].toUpperCase()
  if (initial && !used.has(initial)) return initial
  return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !used.has(c)) ?? (initial ?? 'A')
}

/** Whether `id` is `ancestor` or inside it. */
export function isWithin(locations: readonly Place[], id: string, ancestor: string): boolean {
  return id === ancestor || ancestorsOf(locations, id).some(l => l.id === ancestor)
}

/** Where a PC is: its location, if that still exists. */
export function pcPlace(locations: readonly Place[], pc: Pick<PlayerCharacter, 'locationId'>): string | undefined {
  return pc.locationId && locations.some(l => l.id === pc.locationId) ? pc.locationId : undefined
}

/** The PCs in `id` or in a place inside it. */
export function pcsWithin<P extends Pick<PlayerCharacter, 'locationId'>>(locations: readonly Place[], pcs: readonly P[], id: string): P[] {
  return pcs.filter(pc => { const at = pcPlace(locations, pc); return !!at && isWithin(locations, at, id) })
}

/** The NPCs in `id` or in a place inside it (where they are now). */
export function npcsWithin<N extends Pick<Npc, 'locationId'>>(locations: readonly Place[], npcs: readonly N[], id: string): N[] {
  return npcs.filter(n => !!n.locationId && locations.some(l => l.id === n.locationId) && isWithin(locations, n.locationId, id))
}

/**
 * The NPCs a pin for `id` shows on the DM's map and in the places table: those at `id` and those directly inside it
 * (`inside`, drawn dashed), nothing deeper, so a place holding a deep tree (a manor holding a demiplane) stays readable.
 * PC chips keep showing every PC at any depth (`pcsWithin`): the party is a few chips, and where it is matters most.
 */
export function npcsOnPin<N extends Pick<Npc, 'locationId'>>(locations: readonly Place[], npcs: readonly N[], id: string): { npc: N; inside: boolean }[] {
  return npcs.flatMap((n): { npc: N; inside: boolean }[] => {
    const at = n.locationId ? locations.find(l => l.id === n.locationId) : undefined
    if (!at) return []
    if (at.id === id) return [{ npc: n, inside: false }]
    return at.parentId === id ? [{ npc: n, inside: true }] : []
  })
}

/** An opaque, stable key for a record on the Player window (FNV-1a of its id): no id, name or key in it (tools/ui-smoke/player-keys.cjs mirrors it). */
function opaqueKey(prefix: string, id: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return prefix + (h >>> 0).toString(36)
}

/** A place's key on the Player window (its marker, its revealed area): opaque (no id), stable. */
export const playerPlaceKey = (id: string): string => opaqueKey('p', id)

/** The distinct places the active PCs are in (none for PCs nowhere). */
export function partyPlaces(locations: readonly Place[], pcs: readonly PlayerCharacter[]): string[] {
  return [...new Set(pcs.filter(isActivePc).map(pc => pcPlace(locations, pc)).filter((id): id is string => !!id))]
}

/**
 * Where the party is, for the Locations page to open: the active PCs' place, or for a split party the closest place
 * holding all of theirs (the root, for places only it holds); undefined when none has a place.
 */
export function partyLocation(locations: readonly Place[], pcs: readonly PlayerCharacter[]): string | undefined {
  const places = partyPlaces(locations, pcs)
  if (!places.length) return undefined
  const chains = places.map(id => [...ancestorsOf(locations, id).map(l => l.id), id])
  let common: string | undefined
  for (let i = 0; chains.every(c => i < c.length && c[i] === chains[0][i]); i++) common = chains[0][i]
  return common
}

/**
 * What the Player window shows of `place`'s map: its image (or a blank sketch) and the active PCs, never a place's name,
 * key or other text (labels are the DM's alone, 2026-12-01) and never an NPC (2026-12-01, the DM: the map is an
 * overview of which room the PCs are in, not a VTT; NPCs are introduced on the stage). On an image, a point only where
 * active PCs are (in the place or a place inside it: a hidden place too), drawn as their chips; the image and its
 * revealed rooms say the rest. On a blank sketch, which has nothing else to read, each revealed place's point as well,
 * a plain dot. Each is keyed opaquely (`playerPlaceKey`) with its point and the PCs there; nothing else of the place.
 */
export function playerMap(locations: readonly Location[], pcs: readonly PlayerCharacter[], place: Location): PlayerMap {
  const active = pcs.filter(isActivePc)
  const sketch = !place.mapImageId && !!place.mapSketch
  const pins: PlayerPin[] = placesIn(locations, place.id).flatMap(l => {
    const here = pcsWithin(locations, active, l.id)
    if (!l.mapPos || (!here.length && !(sketch && l.revealed))) return []
    return [{
      id: playerPlaceKey(l.id), x: l.mapPos.x, y: l.mapPos.y,
      pcs: here.map(pc => ({ id: pc.id, name: pc.name, color: pc.color, imageId: pc.tokenImageId, inside: pcPlace(locations, pc) !== l.id })),
    }]
  })
  // PCs on a block of this map (a passage): at its middle square (`cell`: the Player window places it on the grid).
  if (place.mapGrid && place.mapImageId) for (const b of place.mapBlocks ?? []) {
    const here = active.filter(pc => pc.locationId === place.id && pc.blockId === b.id)
    const cell = here.length ? middleCell(place.mapGrid, blockCells(b)) : null
    if (cell) pins.push({ id: opaqueKey('b', `${place.id}:${b.id}`), x: 0, y: 0, cell, pcs: here.map(pc => ({ id: pc.id, name: pc.name, color: pc.color, imageId: pc.tokenImageId, inside: false })) })
  }
  return { imageId: place.mapImageId, sketch, ...(place.mapRotation && { rotation: place.mapRotation }), pins }
}

// ── Showing a map: rotation in quarter turns, zoom and pan ──
// Pin positions are stored in the unrotated image's coordinates (0-1 of its width and height); the map is shown turned
// by `rotation` (clockwise) and scaled by `view.scale` (screen pixels per image pixel), its rotated box's top left at
// `view.x`, `view.y` in the map's box. Pins are drawn at screen points, so they keep their size and stay upright.

export type Rotation = 0 | 90 | 180 | 270
export interface MapView { scale: number; x: number; y: number }
export interface Size { w: number; h: number }
type Point = { x: number; y: number }

export const nextRotation = (r: number | undefined): Rotation => (((r ?? 0) + 90) % 360) as Rotation

/** The image's size turned by `rotation`. */
export const rotatedSize = (img: Size, rotation: number | undefined): Size => (rotation ?? 0) % 180 ? { w: img.h, h: img.w } : img

/** A point of the unrotated image (0-1) as a point of the rotated one (0-1). */
export function rotatePoint(p: Point, rotation: number | undefined): Point {
  switch (rotation ?? 0) {
    case 90: return { x: 1 - p.y, y: p.x }
    case 180: return { x: 1 - p.x, y: 1 - p.y }
    case 270: return { x: p.y, y: 1 - p.x }
    default: return { x: p.x, y: p.y }
  }
}

/** The inverse of rotatePoint: a point of the rotated image back in the unrotated one. */
export function unrotatePoint(p: Point, rotation: number | undefined): Point {
  switch (rotation ?? 0) {
    case 90: return { x: p.y, y: 1 - p.x }
    case 180: return { x: 1 - p.x, y: 1 - p.y }
    case 270: return { x: 1 - p.y, y: p.x }
    default: return { x: p.x, y: p.y }
  }
}

/** Where an image point (0-1, unrotated) shows in the map's box, in pixels. */
export function toScreen(pos: Point, img: Size, rotation: number | undefined, view: MapView): Point {
  const r = rotatePoint(pos, rotation)
  const s = rotatedSize(img, rotation)
  return { x: view.x + r.x * s.w * view.scale, y: view.y + r.y * s.h * view.scale }
}

/** The image point (0-1, unrotated; outside 0-1 off the image) under a point of the map's box. */
export function toImage(screen: Point, img: Size, rotation: number | undefined, view: MapView): Point {
  const s = rotatedSize(img, rotation)
  return unrotatePoint({ x: (screen.x - view.x) / (s.w * view.scale), y: (screen.y - view.y) / (s.h * view.scale) }, rotation)
}

/**
 * The affine map from the image's pixels (unrotated) to the box, as an SVG matrix (a b c d e f): drawings in image
 * pixels (a room's squares, the grid) follow zoom, pan and rotation inside `<g transform="matrix(…)">`.
 */
export function imageMatrix(img: Size, rotation: number | undefined, view: MapView): string {
  const o = toScreen({ x: 0, y: 0 }, img, rotation, view)
  const ex = toScreen({ x: 1, y: 0 }, img, rotation, view), ey = toScreen({ x: 0, y: 1 }, img, rotation, view)
  const f = (n: number) => Number(n.toFixed(6))
  return `matrix(${f((ex.x - o.x) / img.w)} ${f((ex.y - o.y) / img.w)} ${f((ey.x - o.x) / img.h)} ${f((ey.y - o.y) / img.h)} ${f(o.x)} ${f(o.y)})`
}

/** The whole map in the box, centred. */
export function fitView(box: Size, img: Size, rotation: number | undefined): MapView {
  const s = rotatedSize(img, rotation)
  const scale = Math.min(box.w / s.w, box.h / s.h)
  return { scale, x: (box.w - s.w * scale) / 2, y: (box.h - s.h * scale) / 2 }
}

/** A box of the image, in its pixels (unrotated). */
export interface ImageRect { x0: number; y0: number; x1: number; y1: number }

/**
 * `rect` of the image (in its pixels, unrotated) fitted to the box and centred, the map turned by `rotation`; the
 * scale at most `maxScale` (a small rect isn't blown up). The rest of the image may fall outside the box.
 */
export function fitRect(box: Size, img: Size, rotation: number | undefined, rect: ImageRect, maxScale = Infinity): MapView {
  const s = rotatedSize(img, rotation)
  // The rect's corners in the turned image's pixels: its bounds there.
  const corners = [[rect.x0, rect.y0], [rect.x1, rect.y0], [rect.x0, rect.y1], [rect.x1, rect.y1]]
    .map(([x, y]) => rotatePoint({ x: x / img.w, y: y / img.h }, rotation)).map(p => ({ x: p.x * s.w, y: p.y * s.h }))
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y)
  const r = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
  const w = Math.max(r.x1 - r.x0, 1e-6), h = Math.max(r.y1 - r.y0, 1e-6)
  const scale = Math.min(box.w / w, box.h / h, maxScale)
  return { scale, x: box.w / 2 - ((r.x0 + r.x1) / 2) * scale, y: box.h / 2 - ((r.y0 + r.y1) / 2) * scale }
}

/** Zoomed by `factor` around a point of the box, which stays over the same image point; the scale kept within `min`-`max`. */
export function zoomAt(view: MapView, factor: number, at: Point, min: number, max: number): MapView {
  const scale = Math.max(min, Math.min(max, view.scale * factor))
  const k = scale / view.scale
  return { scale, x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k }
}

/**
 * The Player window's background during a fight: the encounter's own, else its event's banner (a story event's
 * encounter), else its place's banner (a place's encounter, or an event's whose Where names one place alone), else the
 * banner of where the party is now (the active PCs' place, or the closest place holding all of theirs:
 * `partyLocation`), else none. Links in notes never decide where a fight is (the inference from them was removed
 * 2026-11-19); an event at several places leaves it to where the party is.
 */
export function fightBackground(
  encounter: { backgroundImageId?: string; locationId?: string; eventId?: string } | null | undefined,
  events: readonly { id: string; bannerImageId?: string; where?: string[] }[],
  locations: readonly (Place & Pick<Location, 'sceneImageId'>)[],
  pcs: readonly PlayerCharacter[],
  /** Where it is fought: a dashboard tab's place (@common/play), whose banner comes before the rest. */
  at?: string,
): string | undefined {
  if (encounter?.backgroundImageId) return encounter.backgroundImageId
  const atImage = at ? locations.find(l => l.id === at)?.sceneImageId : undefined
  if (atImage) return atImage
  const event = encounter?.eventId ? events.find(e => e.id === encounter.eventId) : undefined
  if (event?.bannerImageId) return event.bannerImageId
  const where = event?.where?.length === 1 ? event.where[0] : undefined
  const placeId = encounter?.locationId ?? where
  const place = placeId ? locations.find(l => l.id === placeId) : undefined
  if (place?.sceneImageId) return place.sceneImageId
  const party = partyLocation(locations, pcs)
  return party ? locations.find(l => l.id === party)?.sceneImageId : undefined
}

/**
 * Keys after a row of a map's table is dragged from `from` to `to` (indices into `rows`, the places in their key order;
 * the dragged row ends up at index `to`). It takes N + 1, N being the number of the nearest row above it with one ("3a"
 * counts as 3; none: 0, so the top is 1). The rows after it whose keys are plain numbers then move up by one while
 * each would collide with the one before, stopping at the first gap (the number it left, or any free one), so only rows
 * between its old and new places change. Other keys ("3a") are never renumbered: their rows only move. The changes only.
 */
export function keysAfterDrop<T extends Pick<Place, 'id' | 'key'>>(rows: readonly T[], from: number, to: number): { place: T; from: string | undefined; to: string }[] {
  if (from < 0 || from >= rows.length || to < 0 || to >= rows.length) return []
  const order = [...rows]
  const [dragged] = order.splice(from, 1)
  order.splice(to, 0, dragged)
  const above = order.slice(0, to).reverse().map(r => parseInt(r.key ?? '', 10)).find(n => !isNaN(n)) ?? 0
  let at = above + 1
  const changes = [{ place: dragged, from: dragged.key, to: String(at) }]
  for (const row of order.slice(to + 1)) {
    if (!/^\d+$/.test(row.key ?? '')) continue
    if (parseInt(row.key!, 10) !== at) break
    at += 1
    changes.push({ place: row, from: row.key, to: String(at) })
  }
  return changes.filter(c => c.from !== c.to)
}
