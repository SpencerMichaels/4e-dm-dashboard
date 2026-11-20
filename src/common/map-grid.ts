// A battle map's grid and the rooms on it as sets of its squares (2026-11-20, replacing outlines).
//
// The grid (`MapGrid`, on the place holding the map: `Location.mapGrid`, `Adventure.mapGrid`) is a square size and an
// offset in the image's pixels; a map printed as several panels off each other's grid (a house's floors side by side)
// has `regions`, each a box of the image with a lattice of its own. A square is `[col, row, region]`: region 0 is the
// main grid, k > 0 its `regions[k - 1]`. A place's area is a set of squares (`Location.area.squares`), stored a row to
// a string, "row: from..to, col" ("4: 3..9, 12"), "k/row: …" for a region's, so a file stays short and readable.

import type { Location } from './types'

/** A lattice of squares: their size, and where one of their corners is, in the image's pixels. */
export interface GridLattice { size: number; x: number; y: number }
/** A panel of the map printed off the main grid: its box in the image's pixels [x0, y0, x1, y1] and its own lattice. */
export interface GridRegion extends GridLattice { box: [number, number, number, number] }
export interface MapGrid extends GridLattice { regions?: GridRegion[] }

/** A square: its column and row in its lattice, and which lattice (0 the main grid, k the grid's `regions[k - 1]`). */
export type Cell = [col: number, row: number, region: number]
type Pt = { x: number; y: number }

export const cellKey = (c: Cell) => `${c[2]}:${c[0]},${c[1]}`
export function cellOfKey(key: string): Cell {
  const [k, rest] = key.split(':')
  const [c, r] = rest.split(',')
  return [Number(c), Number(r), Number(k)]
}

export const latticeOf = (grid: MapGrid, region: number): GridLattice => (region > 0 && grid.regions?.[region - 1]) || grid

const inBox = (p: Pt, b: readonly number[]) => p.x >= b[0] && p.x < b[2] && p.y >= b[1] && p.y < b[3]

/** The region a point of the image (pixels) is in: the first region whose box holds it, else 0 (the main grid). */
export function regionAt(grid: MapGrid, p: Pt): number {
  const i = grid.regions?.findIndex(r => inBox(p, r.box)) ?? -1
  return i + 1
}

/** The square under a point of the image (pixels). */
export function cellAt(grid: MapGrid, p: Pt): Cell {
  const k = regionAt(grid, p)
  const l = latticeOf(grid, k)
  return [Math.floor((p.x - l.x) / l.size), Math.floor((p.y - l.y) / l.size), k]
}

/** A square's box in the image's pixels. */
export function cellBox(grid: MapGrid, [c, r, k]: Cell): { x0: number; y0: number; x1: number; y1: number } {
  const l = latticeOf(grid, k)
  return { x0: l.x + c * l.size, y0: l.y + r * l.size, x1: l.x + (c + 1) * l.size, y1: l.y + (r + 1) * l.size }
}

/** A square's centre in the image's pixels. */
export const cellCentre = (grid: MapGrid, cell: Cell): Pt => { const b = cellBox(grid, cell); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } }

/** Whether a square is its lattice's at its place: a main square under a region's box is that region's (and a region's outside its box, nobody's). */
export function cellOwnedByLattice(grid: MapGrid, cell: Cell): boolean {
  return regionAt(grid, cellCentre(grid, cell)) === cell[2]
}

/** Squares as stored: a string per row, its runs ("4: 3..9, 12"; "2/4: …" for region 2), rows in order. */
export function encodeSquares(cells: readonly Cell[]): string[] {
  const rows = new Map<string, number[]>()
  for (const [c, r, k] of cells) {
    const key = `${k}/${r}`
    const list = rows.get(key)
    if (list) list.push(c); else rows.set(key, [c])
  }
  const out: { k: number; r: number; text: string }[] = []
  for (const [key, cols] of rows) {
    const [k, r] = key.split('/').map(Number)
    const sorted = [...new Set(cols)].sort((a, b) => a - b)
    const runs: string[] = []
    for (let i = 0; i < sorted.length;) {
      let j = i
      while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
      runs.push(j > i ? `${sorted[i]}..${sorted[j]}` : `${sorted[i]}`)
      i = j + 1
    }
    out.push({ k, r, text: `${k ? `${k}/` : ''}${r}: ${runs.join(', ')}` })
  }
  return out.sort((a, b) => a.k - b.k || a.r - b.r).map(o => o.text)
}

/** Squares from their stored rows (anything unreadable is skipped). */
export function decodeSquares(rows: readonly string[] | undefined): Cell[] {
  const out: Cell[] = []
  for (const row of rows ?? []) {
    const m = /^\s*(?:(\d+)\/)?(-?\d+)\s*:(.*)$/.exec(row)
    if (!m) continue
    const k = m[1] ? Number(m[1]) : 0, r = Number(m[2])
    for (const part of m[3].split(',')) {
      const run = /^\s*(-?\d+)\s*(?:\.\.\s*(-?\d+))?\s*$/.exec(part)
      if (!run) continue
      const a = Number(run[1]), b = run[2] != null ? Number(run[2]) : a
      for (let c = Math.min(a, b); c <= Math.max(a, b); c++) out.push([c, r, k])
    }
  }
  return out
}

/** A place's squares (none without an area, or with a cleared one). */
export const areaCells = (l: Pick<Location, 'area'>): Cell[] => decodeSquares(l.area?.squares)

/** Whether a place has any squares. */
export const hasSquares = (l: Pick<Location, 'area'>) => !!l.area?.squares?.some(s => /:\s*-?\d/.test(s))

/**
 * The outline of a set of squares: closed loops of corners in the image's pixels (outer edges clockwise on the screen,
 * holes the other way), straight runs merged, so a path of them with the even-odd rule fills the squares' union.
 */
export function squaresOutline(grid: MapGrid, cells: readonly Cell[]): Pt[][] {
  const loops: Pt[][] = []
  const byRegion = new Map<number, Cell[]>()
  for (const c of cells) { const l = byRegion.get(c[2]); if (l) l.push(c); else byRegion.set(c[2], [c]) }
  for (const [k, list] of byRegion) {
    const l = latticeOf(grid, k)
    for (const loop of latticeLoops(list.map(([c, r]) => [c, r] as [number, number]))) {
      loops.push(loop.map(([x, y]) => ({ x: l.x + x * l.size, y: l.y + y * l.size })))
    }
  }
  return loops
}

/** The boundary loops of a set of unit squares, as lattice corners, with the squares on each edge's right. */
export function latticeLoops(cells: readonly [number, number][]): [number, number][][] {
  const set = new Set(cells.map(([c, r]) => `${c},${r}`))
  const has = (c: number, r: number) => set.has(`${c},${r}`)
  // Directed edges, the square on the right (y down): top edge west to east, right edge north to south, and so on.
  const out = new Map<string, [number, number][]>()
  const add = (a: [number, number], b: [number, number]) => { const k = `${a[0]},${a[1]}`; const l = out.get(k); if (l) l.push(b); else out.set(k, [b]) }
  for (const key of set) {
    const [c, r] = key.split(',').map(Number)
    if (!has(c, r - 1)) add([c, r], [c + 1, r])
    if (!has(c + 1, r)) add([c + 1, r], [c + 1, r + 1])
    if (!has(c, r + 1)) add([c + 1, r + 1], [c, r + 1])
    if (!has(c - 1, r)) add([c, r + 1], [c, r])
  }
  const loops: [number, number][][] = []
  const take = (from: [number, number], dir: [number, number] | null): [number, number] | undefined => {
    const k = `${from[0]},${from[1]}`
    const list = out.get(k)
    if (!list?.length) return undefined
    // Where two loops touch at a corner, keep to the right-hand turn so loops never cross.
    let i = 0
    if (list.length > 1 && dir) {
      const turn = (b: [number, number]) => { const dx = b[0] - from[0], dy = b[1] - from[1]; return dir[0] * dy - dir[1] * dx }
      i = list.findIndex(b => turn(b) > 0)
      if (i < 0) i = 0
    }
    const [b] = list.splice(i, 1)
    if (!list.length) out.delete(k)
    return b
  }
  while (out.size) {
    const startKey = out.keys().next().value as string
    const start = startKey.split(',').map(Number) as [number, number]
    const loop: [number, number][] = [start]
    let at = start, dir: [number, number] | null = null
    for (let n = 0; n < 1e6; n++) {
      const next = take(at, dir)
      if (!next) break
      dir = [next[0] - at[0], next[1] - at[1]]
      if (next[0] === start[0] && next[1] === start[1]) break
      loop.push(next)
      at = next
    }
    // Corners only: drop points on a straight run.
    const corners = loop.filter((p, i) => {
      const a = loop[(i + loop.length - 1) % loop.length], b = loop[(i + 1) % loop.length]
      return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]))
    })
    if (corners.length >= 4) loops.push(corners)
  }
  return loops
}

/** An SVG path (image pixels) of loops. */
export const loopsPath = (loops: readonly Pt[][]) => loops.map(l => `M${l.map(p => `${round2(p.x)} ${round2(p.y)}`).join('L')}Z`).join('')
const round2 = (n: number) => Math.round(n * 100) / 100

export interface PaintResult {
  /** The squares each place has after painting, for the places that changed (an empty list: it has none left). */
  changed: Map<string, Cell[]>
}

/**
 * Painting squares onto a place: `add` gives it the squares (taken from whatever place on the map had them: a square
 * belongs to one place at most), else they are taken from it alone; with no `target` (erasing) they are taken from
 * whatever had them. `areas` are the map's places' squares.
 */
export function paintSquares(areas: ReadonlyMap<string, readonly Cell[]>, target: string | null, cells: readonly Cell[], add: boolean): PaintResult {
  const painted = new Set(cells.map(cellKey))
  const changed = new Map<string, Cell[]>()
  for (const [id, own] of areas) {
    if (id === target) continue
    if (!add && target !== null) continue
    const kept = own.filter(c => !painted.has(cellKey(c)))
    if (kept.length !== own.length) changed.set(id, kept)
  }
  if (target === null) return { changed }
  const mine = areas.get(target) ?? []
  const next = add
    ? [...mine, ...cells.filter((c, i) => cells.findIndex(d => cellKey(d) === cellKey(c)) === i && !mine.some(m => cellKey(m) === cellKey(c)))]
    : mine.filter(c => !painted.has(cellKey(c)))
  if (next.length !== mine.length || next.some((c, i) => cellKey(c) !== cellKey(mine[i]))) changed.set(target, next)
  return { changed }
}

/** Whose a square is among a map's areas (a place's id or a block's key), or null: an empty square. */
export function ownerOf(areas: ReadonlyMap<string, readonly Cell[]>, cell: Cell): string | null {
  const k = cellKey(cell)
  for (const [id, own] of areas) if (own.some(c => cellKey(c) === k)) return id
  return null
}

/** The squares a straight stroke from one image point to another passes over (so a fast drag leaves no gaps). */
export function cellsAlong(grid: MapGrid, a: Pt, b: Pt): Cell[] {
  const step = Math.max(1, latticeOf(grid, regionAt(grid, a)).size / 4)
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step))
  const seen = new Set<string>()
  const out: Cell[] = []
  for (let i = 0; i <= n; i++) {
    const c = cellAt(grid, { x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n })
    const k = cellKey(c)
    if (!seen.has(k)) { seen.add(k); out.push(c) }
  }
  return out
}

/** A grid for an image the DM sets by hand when none was found: about 25 squares across, at the origin. */
export const defaultGrid = (w: number, h: number): MapGrid => ({ size: Math.max(8, Math.round(Math.max(w, h) / 25)), x: 0, y: 0 })

/** A grid nudged by the DM (Grid…): a lattice's size or offset changed (squares keep their numbers, so they move with it). */
export function nudgeGrid(grid: MapGrid, region: number, patch: Partial<GridLattice>): MapGrid {
  const l = { ...latticeOf(grid, region), ...patch }
  l.size = Math.max(4, Math.round(l.size * 100) / 100)
  l.x = Math.round(l.x * 100) / 100
  l.y = Math.round(l.y * 100) / 100
  if (region === 0) return { ...grid, size: l.size, x: l.x, y: l.y }
  const regions = (grid.regions ?? []).map((r, i) => i === region - 1 ? { ...r, size: l.size, x: l.x, y: l.y } : r)
  return { ...grid, regions }
}

/** A grid in other pixels: every length times `k` (a map read at another size). Squares keep their numbers. */
export function scaleGrid(grid: MapGrid, k: number): MapGrid {
  const s = <T extends GridLattice>(l: T): T => ({ ...l, size: l.size * k, x: l.x * k, y: l.y * k })
  const out: MapGrid = s({ size: grid.size, x: grid.x, y: grid.y })
  if (grid.regions?.length) out.regions = grid.regions.map(r => ({ ...s(r), box: r.box.map(n => n * k) as GridRegion['box'] }))
  return out
}
