// Blocks on a battle map: floor no place has (a corridor, a hall no key names), kept on the place holding the map
// (`Location.mapBlocks`, `Adventure.mapBlocks` at the top level) as squares of its grid. A block is not a place: no
// name, no notes, no pin; it shows on its map alone (never in lists, pickers, links or the Home board). Find rooms
// makes one for each stretch of floor no pin reached; Find rooms again keeps a block's Hidden when it finds the same
// floor (by overlap) and leaves the DM's painted blocks as they are. The DM paints, reveals, deletes, or makes one a
// place (the deliberate step when a hallway becomes interesting). A square is one room's or one block's at most.

import type { Location, MapBlock } from './types'
import { areaCells, cellCentre, cellKey, decodeSquares, encodeSquares, paintSquares, type Cell, type MapGrid } from './map-grid'

/** A block's key among a map's areas (places by their ids, blocks by these), as painting sees them. */
export const blockKey = (id: string) => `block:${id}`
export const isBlockKey = (key: string) => key.startsWith('block:')
export const blockIdOf = (key: string) => key.slice('block:'.length)

export const blockCells = (b: Pick<MapBlock, 'squares'>): Cell[] => decodeSquares(b.squares)

/** A short id no block on the map has. */
export function newBlockId(taken: Iterable<string>): string {
  const used = new Set(taken)
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8)
    if (id.length === 6 && !used.has(id)) return id
  }
}

/** Every area on a map: its places' squares by place id, its blocks' by `blockKey`. */
export function mapAreas(places: readonly Pick<Location, 'id' | 'area'>[], blocks: readonly MapBlock[] | undefined): Map<string, Cell[]> {
  const areas = new Map<string, Cell[]>(places.map(p => [p.id, areaCells(p)]))
  for (const b of blocks ?? []) areas.set(blockKey(b.id), blockCells(b))
  return areas
}

/**
 * Find rooms' floor left over (`found`, each a stretch no pin reached) as the map's blocks: the DM's blocks (`manual`)
 * stay as they are, and their squares are no other block's; each stretch found takes the id and Hidden of the block
 * found before that overlaps it most (each old block once, the largest overlaps first), else it is a new block, hidden.
 * Blocks found before and not now go. `taken` are squares rooms have (never a block's too).
 */
export function matchBlocks(before: readonly MapBlock[] | undefined, found: readonly (readonly Cell[])[], taken: Iterable<string> = []): MapBlock[] {
  const kept = (before ?? []).filter(b => b.manual)
  const owned = new Set(taken)
  for (const b of kept) for (const c of blockCells(b)) owned.add(cellKey(c))
  const pieces = found.map(cells => {
    const seen = new Set<string>()
    return cells.filter(c => { const k = cellKey(c); if (owned.has(k) || seen.has(k)) return false; seen.add(k); return true })
  }).filter(cells => cells.length)
  const old = (before ?? []).filter(b => !b.manual).map(b => ({ block: b, keys: new Set(blockCells(b).map(cellKey)) }))
  const pairs: { piece: number; old: number; overlap: number }[] = []
  pieces.forEach((cells, i) => old.forEach((o, j) => {
    const overlap = cells.reduce((n, c) => n + (o.keys.has(cellKey(c)) ? 1 : 0), 0)
    if (overlap) pairs.push({ piece: i, old: j, overlap })
  }))
  pairs.sort((a, b) => b.overlap - a.overlap)
  const matchOf = new Map<number, MapBlock>()
  const used = new Set<number>()
  for (const p of pairs) {
    if (matchOf.has(p.piece) || used.has(p.old)) continue
    matchOf.set(p.piece, old[p.old].block)
    used.add(p.old)
  }
  const ids = new Set([...kept, ...matchOf.values()].map(b => b.id))
  const out: MapBlock[] = [...kept]
  pieces.forEach((cells, i) => {
    const was = matchOf.get(i)
    const id = was?.id ?? newBlockId(ids)
    ids.add(id)
    out.push({ id, squares: encodeSquares(cells), ...(was?.revealed && { revealed: true }) })
  })
  return out
}

export interface PaintOutcome {
  /** The places whose squares changed, with the squares they have now (none: an empty list). */
  places: Map<string, Cell[]>
  /** The map's blocks after it, when any changed (a block left with no squares goes); else null. */
  blocks: MapBlock[] | null
}

/**
 * Painting squares onto a place or a block (`target`: a place's id, or `blockKey` of a block, a new one when no block
 * has that id), as `paintSquares` does: `add` gives it the squares, taking them from whatever room or block had them,
 * else they are taken off it alone; with no `target` (erasing) they are taken off whatever had them. The painted block
 * (and every block erased from) becomes the DM's (`manual`); a block left with none goes.
 */
export function paintMap(places: readonly Pick<Location, 'id' | 'area'>[], blocks: readonly MapBlock[] | undefined, target: string | null, cells: readonly Cell[], add: boolean): PaintOutcome {
  const { changed } = paintSquares(mapAreas(places, blocks), target, cells, add)
  const out: PaintOutcome = { places: new Map(), blocks: null }
  let blocksChanged = false
  const next: MapBlock[] = []
  for (const b of blocks ?? []) {
    const key = blockKey(b.id)
    const now = changed.get(key)
    if (!now) { next.push(b); continue }
    blocksChanged = true
    if (now.length) next.push({ ...b, squares: encodeSquares(now), ...((key === target || target === null) && { manual: true }) })
  }
  for (const [key, now] of changed) {
    if (!isBlockKey(key)) out.places.set(key, now)
    else if (key === target && !(blocks ?? []).some(b => blockKey(b.id) === key) && now.length) {
      blocksChanged = true
      next.push({ id: blockIdOf(key), squares: encodeSquares(now), manual: true })
    }
  }
  if (blocksChanged) out.blocks = next
  return out
}

/** The point of a set of squares (0-1 of an image `w` by `h`) at the square nearest their middle: a pin for a block made a place. */
export function middlePoint(grid: MapGrid, cells: readonly Cell[], w: number, h: number): { x: number; y: number } | null {
  if (!cells.length) return null
  const centres = cells.map(c => cellCentre(grid, c))
  const mx = centres.reduce((s, p) => s + p.x, 0) / centres.length, my = centres.reduce((s, p) => s + p.y, 0) / centres.length
  let at = centres[0], near = Infinity
  for (const p of centres) { const d = (p.x - mx) ** 2 + (p.y - my) ** 2; if (d < near) { near = d; at = p } }
  const r4 = (n: number) => Math.round(n * 10000) / 10000
  return { x: r4(at.x / w), y: r4(at.y / h) }
}

/** What a block gives the place made from it (Make a place): its squares as its area (the DM's when the block was), Hidden as it was. */
export function placeFromBlock(block: MapBlock): Pick<Location, 'area' | 'revealed'> {
  return { area: { squares: block.squares, ...(block.manual && { manual: true }) }, ...(block.revealed && { revealed: true }) }
}
