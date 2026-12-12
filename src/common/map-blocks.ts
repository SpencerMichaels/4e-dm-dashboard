// Blocks on a battle map: floor no place has (a corridor, a hall no key names), kept on the place holding the map
// (`Location.mapBlocks`) as squares of its grid. A block is not a place: no
// name, no notes, no pin; it shows on its map alone (never in lists, pickers, links or Play). Find rooms
// makes one for each stretch of floor no pin reached, from scratch every time: it replaces every area and block on the
// map, painted ones too, a block found again (by overlap) keeping its Hidden. The DM paints, reveals, deletes, or
// makes one a place (the deliberate step when a hallway becomes interesting). A square is one room's or one block's
// at most.

import type { Location, MapBlock } from './types'
import { childrenOf } from './location-tree'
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
 * Find rooms' floor left over (`found`, each a stretch no pin reached) as the map's blocks, from scratch: every block
 * before (painted ones too) is replaced; each stretch found takes the id and Hidden of the block before that overlaps it
 * most (each old block once, the largest overlaps first), else it is a new block, hidden. Blocks not found again go.
 * `taken` are squares rooms have (never a block's too).
 */
export function matchBlocks(before: readonly MapBlock[] | undefined, found: readonly (readonly Cell[])[], taken: Iterable<string> = []): MapBlock[] {
  const owned = new Set(taken)
  const pieces = found.map(cells => cells.filter(c => { const k = cellKey(c); if (owned.has(k)) return false; owned.add(k); return true }))
    .filter(cells => cells.length)
  const old = (before ?? []).map(b => ({ block: b, keys: new Set(blockCells(b).map(cellKey)) }))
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
  const ids = new Set([...matchOf.values()].map(b => b.id))
  return pieces.map((cells, i) => {
    const was = matchOf.get(i)
    const id = was?.id ?? newBlockId(ids)
    ids.add(id)
    return { id, squares: encodeSquares(cells), ...(was?.revealed && { revealed: true }) }
  })
}

/** A place's seeds for Find rooms: its pin and its extra points (`mapSeeds`); none without a pin. */
export const seedsOf = (p: Pick<Location, 'id' | 'mapPos' | 'mapSeeds'>): { id: string; x: number; y: number }[] =>
  p.mapPos ? [p.mapPos, ...(p.mapSeeds ?? [])].map(s => ({ id: p.id, x: s.x, y: s.y })) : []

/** What the DM painted by hand on a map since the last Find rooms (which replaces it): rooms and blocks. */
export function paintedOnMap(places: readonly Pick<Location, 'area'>[], blocks: readonly MapBlock[] | undefined): { rooms: number; blocks: number } {
  return { rooms: places.filter(p => p.area?.manual).length, blocks: (blocks ?? []).filter(b => b.manual).length }
}

/** What Find rooms makes of a map (`mapFromRooms`). */
export interface FoundMap {
  /** Each place whose area changes, with its squares now (none: no area). */
  areas: Map<string, string[] | undefined>
  /** The map's blocks now. */
  blocks: MapBlock[]
  /** The rooms and blocks found. */
  found: number
}

/**
 * Find rooms on a map, from scratch, given what @common/room-areas `findRooms` found from every place's seeds
 * (`seedsOf`) with nothing fixed: each place gets the squares of its room, else no area (no pin, or none found), its
 * painted or erased squares included; the floor left becomes the map's blocks (`matchBlocks`: every block before
 * replaced, one found again keeping its Hidden). Places keep their Hidden.
 */
export function mapFromRooms(places: readonly Pick<Location, 'id' | 'area'>[], rooms: ReadonlyMap<string, readonly Cell[] | null>, unkeyed: readonly (readonly Cell[])[], before: readonly MapBlock[] | undefined): FoundMap {
  const areas = new Map<string, string[] | undefined>()
  const taken: string[] = []
  let found = 0
  for (const p of places) {
    const cells = rooms.get(p.id)
    if (cells?.length) { found++; taken.push(...cells.map(cellKey)) }
    const squares = cells?.length ? encodeSquares(cells) : undefined
    if (!p.area && !squares) continue
    if (squares && !p.area?.manual && JSON.stringify(p.area?.squares) === JSON.stringify(squares)) continue
    areas.set(p.id, squares)
  }
  const blocks = matchBlocks(before, unkeyed, taken)
  return { areas, blocks, found: found + blocks.length }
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

/** The square of a set nearest their middle (the mean of their centres): where a block's PCs stand, its pin when made a place. */
export function middleCell(grid: MapGrid, cells: readonly Cell[]): Cell | null {
  if (!cells.length) return null
  const centres = cells.map(c => cellCentre(grid, c))
  const mx = centres.reduce((s, p) => s + p.x, 0) / centres.length, my = centres.reduce((s, p) => s + p.y, 0) / centres.length
  let at = 0, near = Infinity
  centres.forEach((p, i) => { const d = (p.x - mx) ** 2 + (p.y - my) ** 2; if (d < near) { near = d; at = i } })
  return cells[at]
}

/** The point of a set of squares (0-1 of an image `w` by `h`) at the square nearest their middle (`middleCell`): a pin for a block made a place. */
export function middlePoint(grid: MapGrid, cells: readonly Cell[], w: number, h: number): { x: number; y: number } | null {
  const cell = middleCell(grid, cells)
  if (!cell) return null
  const at = cellCentre(grid, cell)
  const r4 = (n: number) => Math.round(n * 10000) / 10000
  return { x: r4(at.x / w), y: r4(at.y / h) }
}

/** What a block gives the place made from it (Make a place): its squares as its area (the DM's when the block was), Hidden as it was. */
export function placeFromBlock(block: MapBlock): Pick<Location, 'area' | 'revealed'> {
  return { area: { squares: block.squares, ...(block.manual && { manual: true }) }, ...(block.revealed && { revealed: true }) }
}

/** What Hide all / Show all on a map changes: its places and blocks whose `revealed` differs, each as it was. */
export interface RevealAll {
  /** The places directly on the map (the holder's children) to change, with their `revealed` before. */
  places: { id: string; revealed: boolean | undefined }[]
  /** The map's blocks to change, with their `revealed` before. */
  blocks: { id: string; revealed: boolean | undefined }[]
}

/**
 * Hide all (`reveal` false) or Show all (true) on the map of `holderId`: every place directly on it (its children,
 * rooms and pins; never the holder, never places on other maps, so sub-maps keep theirs) and every block of it whose
 * shown state differs. Places where active PCs are now are included: the next move there reveals them again.
 */
export function revealAllOnMap(locations: readonly Pick<Location, 'id' | 'name' | 'parentId' | 'revealed'>[], holderId: string, blocks: readonly MapBlock[] | undefined, reveal: boolean): RevealAll {
  return {
    places: childrenOf(locations, holderId).filter(l => !!l.revealed !== reveal).map(l => ({ id: l.id, revealed: l.revealed })),
    blocks: (blocks ?? []).filter(b => !!b.revealed !== reveal).map(b => ({ id: b.id, revealed: b.revealed })),
  }
}

/** The blocks with `revealed` set as `states` say (undefined: hidden, stored as no field); others as they are. */
export function withBlocksRevealed(blocks: readonly MapBlock[], states: ReadonlyMap<string, boolean | undefined>): MapBlock[] {
  return blocks.map(b => {
    if (!states.has(b.id)) return b
    const { revealed: _, ...rest } = b
    return states.get(b.id) ? { ...rest, revealed: true } : rest
  })
}
