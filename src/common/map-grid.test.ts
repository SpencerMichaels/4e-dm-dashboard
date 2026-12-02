import { describe, expect, it } from 'vitest'
import { cellAt, cellBox, cellKey, cellsAlong, decodeSquares, encodeSquares, latticeLoops, nudgeGrid, paintSquares, scaleGrid, squaresOutline, type Cell, type MapGrid } from './map-grid'
import { PLAYER_CHIP_MIN_PX, PLAYER_MIN_SQUARES, chipCluster, playerChipSquare, playerChips, playerFocus, playerMapView, withPlayerAreas } from './location-areas'
import { fitView, playerPlaceKey, toScreen, type ImageRect } from './location-map'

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
  it('sends a map without areas its grid alone, unmasked; without a grid, leaves it as it was', () => {
    expect(withPlayerAreas(map, [{ id: 'a', revealed: true }, { id: 'c', area: { squares: [], manual: true } }], g)).toEqual({ ...map, grid: g })
    expect(withPlayerAreas(map, [{ id: 'a', revealed: true, area: { squares: ['0: 0'] } }], undefined)).toBe(map)
  })
})

describe('the Player window\'s PC chips', () => {
  const img = { w: 400, h: 200 }
  const grid: MapGrid = { size: 20, x: 0, y: 0, regions: [{ box: [300, 0, 400, 100], size: 12, x: 300, y: 0 }] }
  const pcs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'pc' + i, name: 'P' + i, inside: false }))

  it('is a square of the grid where the place is: the region\'s own lattice inside a region', () => {
    expect(playerChipSquare({ grid }, img, { x: 0.25, y: 0.5 })).toBe(20)
    expect(playerChipSquare({ grid }, img, { x: 0.9, y: 0.2 })).toBe(12)
  })

  it('without a grid, a 24th of the image\'s shorter side', () => {
    expect(playerChipSquare({}, img, { x: 0.5, y: 0.5 })).toBeCloseTo(200 / 24)
    expect(playerChipSquare({}, { w: 1200, h: 900 }, { x: 0.5, y: 0.5 })).toBeCloseTo(37.5)
  })

  it('scales with the view, never under the minimum on screen', () => {
    const pin = { x: 0.25, y: 0.5, pcs: pcs(1) }
    expect(playerChips({ grid }, img, 2, pin).size).toBe(40)
    expect(playerChips({ grid }, img, 0.5, pin).size).toBe(PLAYER_CHIP_MIN_PX)
    expect(playerChips({ grid }, img, 1, pin).at).toEqual([{ x: 0, y: 0 }])
  })

  it('clusters several in adjacent squares centred on the point', () => {
    expect(chipCluster(1)).toEqual([{ x: 0, y: 0 }])
    expect(chipCluster(2)).toEqual([{ x: -0.5, y: 0 }, { x: 0.5, y: 0 }])
    expect(chipCluster(3)).toEqual([{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0, y: 0.5 }])
    expect(chipCluster(4)).toEqual([{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }])
    const five = chipCluster(5)
    expect(five.map(p => p.y)).toEqual([-0.5, -0.5, -0.5, 0.5, 0.5])
    expect(five.map(p => p.x)).toEqual([-1, 0, 1, -0.5, 0.5])
    // In screen pixels: a square apart.
    expect(playerChips({ grid }, img, 2, { x: 0.25, y: 0.5, pcs: pcs(2) }).at).toEqual([{ x: -20, y: 0 }, { x: 20, y: 0 }])
  })
})

describe('the Player window\'s fit', () => {
  const g: MapGrid = { size: 10, x: 0, y: 0 }
  const img = { w: 200, h: 100 }
  const masked = (cells: Cell[][], pins: { x: number; y: number }[] = []) =>
    ({ masked: true, grid: g, areas: cells.map((c, i) => ({ id: String(i), cells: c })), pins: pins.map((p, i) => ({ id: 'p' + i, ...p, pcs: [] })) })
  const centreOf = (r: ImageRect) => ({ x: (r.x0 + r.x1) / 2 / img.w, y: (r.y0 + r.y1) / 2 / img.h })

  it('fits the whole image when the map is not masked, or nothing is revealed or shown', () => {
    expect(playerFocus({ pins: [] }, img)).toBeNull()
    expect(playerFocus(masked([]), img)).toBeNull()
    expect(playerMapView({ pins: [] }, img, { w: 400, h: 400 })).toEqual(fitView({ w: 400, h: 400 }, img, undefined))
  })

  it('fits the revealed squares\' bounds with a square\'s margin, re-fitting as more are revealed', () => {
    expect(playerFocus(masked([[[0, 0, 0], [1, 0, 0]]]), img)).toEqual({ x0: -10, y0: -10, x1: 30, y1: 20 })
    expect(playerFocus(masked([[[0, 0, 0], [1, 0, 0]], [[5, 3, 0]]]), img)).toEqual({ x0: -10, y0: -10, x1: 70, y1: 50 })
    // Markers count only while nothing is revealed.
    expect(playerFocus(masked([[[5, 3, 0]]], [{ x: 0.9, y: 0.9 }]), img)).toEqual({ x0: 40, y0: 20, x1: 70, y1: 50 })
  })

  it('with nothing revealed, fits the markers shown with three squares\' margin', () => {
    expect(playerFocus(masked([], [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 }]), img)).toEqual({ x0: 70, y0: 10, x1: 150, y1: 80 })
  })

  it('centres the focus, turned with the map, and caps the zoom at a square an eighth of the shorter side', () => {
    const map = masked([[[2, 2, 0], [3, 2, 0]], [[8, 6, 0]]])
    const room = masked([[[8, 6, 0]]])
    const box = { w: 300, h: 200 }
    for (const rotation of [0, 90, 180, 270]) {
      for (const m of [map, room]) {
        const view = playerMapView({ ...m, rotation }, img, box)
        const at = toScreen(centreOf(playerFocus(m, img)!), img, rotation, view)
        expect(at.x).toBeCloseTo(box.w / 2)
        expect(at.y).toBeCloseTo(box.h / 2)
      }
      // The focus is 90 by 70 pixels (70 by 90 turned a quarter): the turned bounds fit, under the cap (2.5) or at it.
      expect(playerMapView({ ...map, rotation }, img, box).scale).toBeCloseTo(rotation % 180 ? 200 / 90 : 2.5)
      // One room (30 by 30 pixels) would fit at 200 / 30: capped at a square an eighth of the box's height.
      expect(playerMapView({ ...room, rotation }, img, box).scale).toBeCloseTo(box.h / (PLAYER_MIN_SQUARES * g.size))
    }
  })

  it('with people on stage, fits the focus inside the part of the box they leave clear', () => {
    const box = { w: 1600, h: 900 }
    const inside = (r: { x: number; y: number }, c: ImageRect) => {
      expect(r.x).toBeGreaterThanOrEqual(c.x0 - 1e-6); expect(r.x).toBeLessThanOrEqual(c.x1 + 1e-6)
      expect(r.y).toBeGreaterThanOrEqual(c.y0 - 1e-6); expect(r.y).toBeLessThanOrEqual(c.y1 + 1e-6)
    }
    // The middle 40% above a strip; and the right 70% (one person at the left).
    const clears: ImageRect[] = [{ x0: 480, x1: 1120, y0: 0, y1: 820 }, { x0: 480, x1: 1600, y0: 0, y1: 820 }]
    const big = masked([[[0, 0, 0], [19, 9, 0]]]), room = masked([[[15, 2, 0], [16, 2, 0]]]), pcs = masked([], [{ x: 0.9, y: 0.2 }])
    for (const rotation of [0, 90]) {
      for (const clear of clears) {
        for (const m of [big, room, pcs]) {
          const view = playerMapView({ ...m, rotation }, img, box, clear)
          const f = playerFocus(m, img)!
          for (const [x, y] of [[f.x0, f.y0], [f.x1, f.y1], [f.x0, f.y1], [f.x1, f.y0]]) inside(toScreen({ x: x / img.w, y: y / img.h }, img, rotation, view), clear)
          // Centred there.
          const c = toScreen(centreOf(f), img, rotation, view)
          expect(c.x).toBeCloseTo((clear.x0 + clear.x1) / 2)
          expect(c.y).toBeCloseTo((clear.y0 + clear.y1) / 2)
        }
      }
    }
    // An unmasked map keeps its whole fit, shifted only as far as brings the PCs' markers into the clear part.
    const plain = { grid: g, pins: [{ id: 'p', x: 0.95, y: 0.5, pcs: [{ id: 'a', name: 'A', color: '#f00', inside: false }] }] }
    const whole = fitView(box, img, undefined)
    const shifted = playerMapView(plain, img, box, clears[0])
    expect(shifted.scale).toBeCloseTo(whole.scale)
    inside(toScreen(plain.pins[0], img, undefined, shifted), clears[0])
    expect(playerMapView({ ...plain, pins: [{ ...plain.pins[0], x: 0.5 }] }, img, box, clears[0])).toEqual(whole)
  })
})
