import { describe, expect, it } from 'vitest'
import { cellAt, cellBox, cellKey, cellsAlong, decodeSquares, encodeSquares, latticeLoops, nudgeGrid, paintSquares, scaleGrid, squaresOutline, type Cell, type MapGrid } from './map-grid'
import { withPlayerAreas } from './location-areas'
import { playerPlaceKey } from './location-map'

const grid: MapGrid = { size: 10, x: 2, y: 3, regions: [{ box: [100, 0, 200, 100], size: 12, x: 105, y: 1 }] }
const sq = (c: number, r: number, k = 0): Cell => [c, r, k]
const keys = (cells: readonly Cell[]) => cells.map(cellKey).sort()

describe('squares on a grid', () => {
  it('finds the square under a point, in the main grid or a region', () => {
    expect(cellAt(grid, { x: 2, y: 3 })).toEqual([0, 0, 0])
    expect(cellAt(grid, { x: 1.9, y: 3 })).toEqual([-1, 0, 0])
    expect(cellAt(grid, { x: 55, y: 99 })).toEqual([5, 9, 0])
    // Inside the region's box: its own lattice.
    expect(cellAt(grid, { x: 118, y: 14 })).toEqual([1, 1, 1])
    expect(cellBox(grid, [1, 1, 1])).toEqual({ x0: 117, y0: 13, x1: 129, y1: 25 })
  })

  it('stores squares a row to a string, runs joined, and reads them back', () => {
    const cells = [sq(3, 4), sq(4, 4), sq(5, 4), sq(9, 4), sq(-1, 5), sq(0, 5), sq(2, 1, 1)]
    const rows = encodeSquares(cells)
    expect(rows).toEqual(['4: 3..5, 9', '5: -1..0', '1/1: 2'])
    expect(keys(decodeSquares(rows))).toEqual(keys(cells))
    // Unreadable rows are skipped; duplicates fold.
    expect(encodeSquares([...decodeSquares(['nonsense', '2: 1..2']), sq(1, 2)])).toEqual(['2: 1..2'])
  })

  it('outlines squares as one shape: corners only, a hole as a loop of its own, pieces apart', () => {
    // A 3x3 ring (a pillar in the middle) and a square apart.
    const ring: [number, number][] = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]
    const loops = latticeLoops([...ring, [5, 5]])
    expect(loops).toHaveLength(3)
    const sizes = loops.map(l => l.length).sort()
    expect(sizes).toEqual([4, 4, 4])
    // An L: six corners.
    expect(latticeLoops([[0, 0], [0, 1], [1, 1]])[0]).toHaveLength(6)
    // Two squares touching at a corner: two loops (or one that crosses itself), never lost.
    const diag = latticeLoops([[0, 0], [1, 1]])
    expect(diag.reduce((n, l) => n + l.length, 0)).toBe(8)
    // In image pixels, on the region's lattice.
    expect(squaresOutline(grid, [sq(0, 0, 1)])[0]).toEqual([{ x: 105, y: 1 }, { x: 117, y: 1 }, { x: 117, y: 13 }, { x: 105, y: 13 }])
  })

  it('paints squares onto a place, taking them from whoever had them, and takes them away', () => {
    const areas = new Map<string, Cell[]>([['a', [sq(0, 0), sq(1, 0)]], ['b', [sq(2, 0), sq(3, 0)]], ['c', [sq(9, 9)]]])
    const added = paintSquares(areas, 'a', [sq(1, 0), sq(2, 0), sq(2, 0), sq(4, 0)], true).changed
    expect(keys(added.get('a')!)).toEqual(keys([sq(0, 0), sq(1, 0), sq(2, 0), sq(4, 0)]))
    expect(keys(added.get('b')!)).toEqual(keys([sq(3, 0)]))
    expect(added.has('c')).toBe(false)
    const removed = paintSquares(areas, 'b', [sq(3, 0), sq(0, 0)], false).changed
    expect(keys(removed.get('b')!)).toEqual(keys([sq(2, 0)]))
    // Removing takes only from the painted place.
    expect(removed.has('a')).toBe(false)
    // Nothing changed: nothing reported.
    expect(paintSquares(areas, 'c', [sq(9, 9)], true).changed.size).toBe(0)
  })

  it('a stroke covers every square it passes over', () => {
    const along = cellsAlong({ size: 10, x: 0, y: 0 }, { x: 5, y: 5 }, { x: 45, y: 5 })
    expect(keys(along)).toEqual(keys([sq(0, 0), sq(1, 0), sq(2, 0), sq(3, 0), sq(4, 0)]))
  })

  it('scales and nudges a grid; squares keep their numbers', () => {
    expect(scaleGrid(grid, 2)).toEqual({ size: 20, x: 4, y: 6, regions: [{ box: [200, 0, 400, 200], size: 24, x: 210, y: 2 }] })
    expect(nudgeGrid(grid, 0, { x: 3.5 })).toMatchObject({ size: 10, x: 3.5, y: 3 })
    expect(nudgeGrid(grid, 1, { size: 12.5 }).regions![0]).toMatchObject({ size: 12.5, x: 105, box: [100, 0, 200, 100] })
  })
})

describe('withPlayerAreas', () => {
  const map = { title: 'Crypt', imageId: 'crypt.png', pins: [
    { id: 'pa', x: 0.05, y: 0.05, pcs: [] },
    { id: 'pp', x: 0.35, y: 0.05, pcs: [] },
  ] }
  const g: MapGrid = { size: 10, x: 0, y: 0 }
  it('sends the grid and only the revealed areas\' and blocks\' squares, and masks the map', () => {
    const out = withPlayerAreas(map, [
      { id: 'a', revealed: true, area: { squares: ['0: 0..1'] } },
      { id: 'b', area: { squares: ['0: 3'] } },
      { id: 'p', revealed: true, area: { squares: ['0: 5'] } },
    ], g, [{ id: 'x1', squares: ['1: 0..1'], revealed: true }, { id: 'x2', squares: ['2: 0'] }])
    expect(out.masked).toBe(true)
    expect(out.grid).toEqual(g)
    expect(out.areas).toEqual([{ id: playerPlaceKey('a'), cells: [[0, 0, 0], [1, 0, 0]] }, { id: playerPlaceKey('p'), cells: [[5, 0, 0]] }, { id: 'block:x1', cells: [[0, 1, 0], [1, 1, 0]] }])
    // The markers stay as they were (a block has none).
    expect(out.pins.map(p => p.id)).toEqual(['pa', 'pp'])
  })
  it('masks a map whose only areas are blocks', () => {
    const out = withPlayerAreas(map, [{ id: 'a', revealed: true }], g, [{ id: 'x2', squares: ['2: 0'] }])
    expect(out.masked).toBe(true)
    expect(out.areas).toEqual([])
  })
  it('leaves a map without areas, or without a grid, as it was', () => {
    expect(withPlayerAreas(map, [{ id: 'a', revealed: true }, { id: 'c', area: { squares: [], manual: true } }], g)).toBe(map)
    expect(withPlayerAreas(map, [{ id: 'a', revealed: true, area: { squares: ['0: 0'] } }], undefined)).toBe(map)
  })
})
