// Locations form a tree by `Location.parentId` (a room in a crypt in a town): each has at most one parent, and a
// location without one (or whose parent is gone) is at the top level. Events (`Location.event`) sit in the tree like
// places, after the places beside them, and never hold anything. These helpers are shared by main (deleting a
// location) and the renderer (the Locations page, the location page's path and its places).

import type { Location } from './types'

type Node = Pick<Location, 'id' | 'name' | 'parentId' | 'event'>

/** Places before events, each by name in reading order, numbers by value ("Room 2" before "Room 10"). */
export const byName = (a: Node, b: Node) => Number(!!a.event) - Number(!!b.event) || a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })

/** The parent's id, or undefined at the top level (no parent, or one that no longer exists). */
export function parentOf<T extends Node>(locations: readonly T[], location: T): string | undefined {
  const p = location.parentId
  return p && p !== location.id && locations.some(l => l.id === p) ? p : undefined
}

/** The places directly in `parentId` (the top level for undefined), by name. */
export function childrenOf<T extends Node>(locations: readonly T[], parentId: string | undefined): T[] {
  return locations.filter(l => parentOf(locations, l) === parentId).sort(byName)
}

/** The places that hold `id`, outermost first (Saltmarsh, Crypt for the Ossuary). Stops at a loop in bad data. */
export function ancestorsOf<T extends Node>(locations: readonly T[], id: string): T[] {
  const byId = new Map(locations.map(l => [l.id, l]))
  const path: T[] = []
  const seen = new Set([id])
  let p = byId.get(id) && parentOf(locations, byId.get(id)!)
  while (p && !seen.has(p)) {
    seen.add(p)
    const l = byId.get(p)!
    path.unshift(l)
    p = parentOf(locations, l)
  }
  return path
}

/** Whether `id` may move into `parentId` (undefined: the top level): never into itself, a place inside it, or an event. */
export function canMoveInto(locations: readonly Node[], id: string, parentId: string | undefined): boolean {
  if (parentId === undefined) return true
  if (parentId === id || locations.find(l => l.id === parentId)?.event) return false
  return !ancestorsOf(locations, parentId).some(l => l.id === id)
}

export interface TreeRow<T> {
  location: T
  depth: number
  hasChildren: boolean
}

/**
 * The tree as rows in reading order, each under its parent. `collapsed` hides a place's contents. `match` (a search)
 * keeps the places it matches and the places that hold them, shown expanded. A loop in bad data is shown at the top.
 */
export function treeRows<T extends Node>(locations: readonly T[], collapsed: ReadonlySet<string> = new Set(), match?: (l: T) => boolean): TreeRow<T>[] {
  const kids = new Map<string | undefined, T[]>()
  for (const l of locations) {
    const p = parentOf(locations, l)
    kids.set(p, [...(kids.get(p) ?? []), l])
  }
  for (const list of kids.values()) list.sort(byName)
  let keep: Set<string> | null = null
  if (match) {
    keep = new Set()
    for (const l of locations) if (match(l)) {
      keep.add(l.id)
      for (const a of ancestorsOf(locations, l.id)) keep.add(a.id)
    }
  }
  const rows: TreeRow<T>[] = []
  const placed = new Set<string>()
  // Walks the whole tree (so `placed` knows every place reached), adding the rows shown.
  const visit = (l: T, depth: number, shown: boolean) => {
    placed.add(l.id)
    if (keep && !keep.has(l.id)) return
    if (shown) rows.push({ location: l, depth, hasChildren: (kids.get(l.id) ?? []).length > 0 })
    walk(l.id, depth + 1, shown && (!!keep || !collapsed.has(l.id)))
  }
  const walk = (parentId: string | undefined, depth: number, shown: boolean) => {
    for (const l of kids.get(parentId) ?? []) if (!placed.has(l.id)) visit(l, depth, shown)
  }
  walk(undefined, 0, true)
  // Places caught in a parent loop (only bad data makes one) are never reached from the top: list them there.
  for (const l of [...locations].sort(byName)) if (!placed.has(l.id)) visit(l, 0, true)
  return rows
}

/** What deleting `id` leaves: the places directly in it move up into its parent (or the top level). */
export function reparentOnDelete<T extends Node>(locations: readonly T[], id: string): T[] {
  const gone = locations.find(l => l.id === id)
  if (!gone) return []
  const up = parentOf(locations, gone)
  return locations.filter(l => l.id !== id && l.parentId === id).map(l => ({ ...l, parentId: up }))
}
