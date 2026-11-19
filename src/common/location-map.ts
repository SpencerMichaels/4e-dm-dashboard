// Places on maps (location-tree.ts gives the tree): each location may hold a map (`Location.mapImageId`, or a blank
// sketch), and the places directly in it are pins on it at `mapPos` (0-1 of its width and height); the top-level places
// are pins on the campaign's map. Keys: the place holding the map has one letter (`keyPrefix`, "C"), each place on it a
// number (`key`, "3" or "3a"), shown together ("C3"); never nested (a keyed place with its own map gets its own letter).
// Where the PCs are (`PlayerCharacter.locationId`) and what the Player window may see of a map. Shared by main (the
// Player window's map) and the renderer (the location page).

import type { Location, PlayerCharacter, PlayerMap } from './types'
import { ancestorsOf, byName, childrenOf } from './location-tree'
import { isActivePc } from './rules/party'

type Place = Pick<Location, 'id' | 'name' | 'parentId' | 'event' | 'key' | 'mapPos'>

/** A key's number part, for sorting ("3a" is 3). */
const keyNumber = (key: string | undefined) => { const n = parseInt(key ?? '', 10); return isNaN(n) ? Infinity : n }

/** Keyed places first, by number then the rest of the key ("3" < "3a" < "10"), then the others by name. */
export function byKey(a: Place, b: Place): number {
  if (!!a.key !== !!b.key) return a.key ? -1 : 1
  return keyNumber(a.key) - keyNumber(b.key) || (a.key ?? '').localeCompare(b.key ?? '', 'en', { numeric: true }) || byName(a, b)
}

/** The places directly in `parentId` (the top level for undefined), never its events: the pins of its map and the rows of its table. */
export function placesIn<T extends Place>(locations: readonly T[], parentId: string | undefined): T[] {
  return childrenOf(locations, parentId).filter(l => !l.event).sort(byKey)
}

/** The events directly in `parentId`. */
export function eventsIn<T extends Place>(locations: readonly T[], parentId: string | undefined): T[] {
  return childrenOf(locations, parentId).filter(l => l.event)
}

/** A key as shown: the map's letter and the place's number ("C3"); empty without a key. */
export const keyLabel = (key: string | undefined, prefix: string | undefined) => key ? `${prefix ?? ''}${key}` : ''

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

/** The distinct places the active PCs are in (none for PCs nowhere). */
export function partyPlaces(locations: readonly Place[], pcs: readonly PlayerCharacter[]): string[] {
  return [...new Set(pcs.filter(isActivePc).map(pc => pcPlace(locations, pc)).filter((id): id is string => !!id))]
}

/**
 * Where the party is, for the Locations page to open: the active PCs' place, or for a split party the closest place
 * holding all of theirs; undefined (the top level) when none has a place or their places share none.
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
 * What the Player window shows of `parentId`'s map (the top level for undefined): its image (or a blank sketch) and
 * only the pins revealed or with PCs in them (a hidden place shows while PCs are there), each with its name and the
 * PCs in it; no keys, encounters or treasure.
 */
export function playerMap(locations: readonly Location[], pcs: readonly PlayerCharacter[], parentId: string | undefined,
  map: { name: string; imageId?: string; sketch?: boolean }): PlayerMap {
  const active = pcs.filter(isActivePc)
  const pins = placesIn(locations, parentId).flatMap(l => {
    const here = pcsWithin(locations, active, l.id)
    if (!l.mapPos || (!l.revealed && !here.length)) return []
    return [{
      id: l.id, name: l.name, x: l.mapPos.x, y: l.mapPos.y, faceImageId: l.sceneImageId ?? l.mapImageId,
      pcs: here.map(pc => ({ id: pc.id, name: pc.name, color: pc.color, imageId: pc.tokenImageId, inside: pcPlace(locations, pc) !== l.id })),
    }]
  })
  return { title: map.name, imageId: map.imageId, sketch: !map.imageId && !!map.sketch, pins }
}
