import { describe, expect, it } from 'vitest'
import { applyMeasure, measureGrid, measuredLattice, otherCount, snapCorner } from './grid-measure'

// An invented map's luminance: a floor of 200 ruled every `size` pixels from `off` (lines 2px wide, 150), a light
// texture of small specks between them, rock (40) round the floor.
function ruled(w: number, h: number, size: number, off: number, floor: [number, number, number, number] = [0, 0, w, h]) {
  const lum = new Float32Array(w * h).fill(40)
  const [fx0, fy0, fx1, fy1] = floor
  for (let y = fy0; y < fy1; y++) for (let x = fx0; x < fx1; x++) lum[y * w + x] = 200 + ((x * 7 + y * 13) % 5)
  for (let k = 0; off + k * size < w; k++) {
    const x = Math.round(off + k * size)
    for (let y = fy0; y < fy1; y++) for (const d of [0, 1]) if (x + d >= fx0 && x + d < fx1) lum[y * w + x + d] = 150
  }
  for (let k = 0; off + k * size < h; k++) {
    const y = Math.round(off + k * size)
    for (let x = fx0; x < fx1; x++) for (const d of [0, 1]) if (y + d >= fy0 && y + d < fy1) lum[(y + d) * w + x] = 150
  }
  return lum
}

describe('Grid… › Measure', () => {
  const W = 480, H = 360, S = 37.5, O = 12.3
  const lum = ruled(W, H, S, O)
  const line = (k: number) => Math.round(O + k * S) + 0.5 // a 2px line's middle

  it('snaps a corner to the lines nearest it', () => {
    const c = snapCorner(lum, W, H, { x: line(3) + 5, y: line(2) - 4 }, 8)
    expect(c.snapped).toEqual([true, true])
    expect(Math.abs(c.x - line(3))).toBeLessThan(1)
    expect(Math.abs(c.y - line(2))).toBeLessThan(1)
    // Nothing drawn near: it stays where it was.
    const none = snapCorner(new Float32Array(W * H).fill(200), W, H, { x: 100, y: 100 }, 8)
    expect(none).toEqual({ x: 100, y: 100, snapped: [false, false] })
  })

  it('counts the squares a drag spans from the lines inside it, 3 across and 2 down', () => {
    // From near one corner to near another, a few pixels off each.
    const m = measureGrid(lum, W, H, { x: line(2) - 3, y: line(1) + 4 }, { x: line(5) + 4, y: line(3) - 2 }, 8)
    expect(m.across).toBe(3)
    expect(m.down).toBe(2)
    const l = measuredLattice(m, m.across!, m.down!, { size: 40, x: 0, y: 0 })
    expect(Math.abs(l.size - S)).toBeLessThan(0.4)
    // Its lines on the drawn ones (a 2px line's middle), the offset the one nearest the old offset.
    expect(Math.abs(l.x - line(0))).toBeLessThan(1)
    expect(Math.abs(l.y - line(0))).toBeLessThan(1)
    // A drag the other way round measures the same.
    const back = measureGrid(lum, W, H, { x: line(5) + 4, y: line(3) - 2 }, { x: line(2) - 3, y: line(1) + 4 }, 8)
    expect([back.across, back.down]).toEqual([3, 2])
  })

  it('keeps the squares\' numbers: the offset nearest the old one, a whole number of squares from the corner', () => {
    const l = measuredLattice({ x0: 100, y0: 80, x1: 220, y1: 160 }, 3, 2, { size: 41, x: 22, y: 1 })
    expect(l.size).toBe(40)
    expect(l.x).toBe(20)
    expect(l.y).toBe(0)
  })

  it('one square each way, or no lines at all, tell nothing: the DM types the count', () => {
    // Any two strong lines (a wall's) fit one square: the box is snapped to the lines, the count asked.
    const one = measureGrid(lum, W, H, { x: line(2) + 3, y: line(1) - 2 }, { x: line(3) - 2, y: line(2) + 4 }, 8)
    expect([one.across, one.down]).toEqual([null, null])
    expect(Math.abs(one.x0 - line(2))).toBeLessThan(1)
    expect(Math.abs(one.y1 - line(2))).toBeLessThan(1)
    const plain = new Float32Array(W * H).fill(200)
    const m = measureGrid(plain, W, H, { x: 50, y: 50 }, { x: 170, y: 130 }, 8)
    expect(m.across).toBeNull()
    expect(m.down).toBeNull()
    // The DM types 3 across: 2 down follow.
    expect(otherCount(m, 3, true)).toBe(2)
  })

  it('a count one way gives the other when the lines inside are faint that way', () => {
    // Rows' lines missing (a map ruled only down, or faintly across): 4 across from the columns, the rows from the box.
    const w = 400, h = 300, cols = new Float32Array(w * h).fill(200)
    for (let k = 0; k * 40 + 20 < w; k++) for (let y = 0; y < h; y++) cols[y * w + k * 40 + 20] = 150
    const m = measureGrid(cols, w, h, { x: 60, y: 40 }, { x: 220, y: 200 }, 6)
    expect(m.across).toBe(4)
    expect(m.down).toBe(4)
  })
})

describe('Grid… › Measure on a map with regions', () => {
  it('sets the lattice of the region under the box, the main grid elsewhere', () => {
    const grid = { size: 30, x: 0, y: 0, regions: [{ box: [200, 0, 400, 200] as [number, number, number, number], size: 30, x: 5, y: 5 }] }
    const inRegion = applyMeasure(grid, { x0: 212, y0: 12, x1: 332, y1: 92 }, 3, 2)
    expect(inRegion.region).toBe(1)
    expect(inRegion.grid.regions![0]).toMatchObject({ size: 40, x: 12, y: 12 })
    expect(inRegion.grid).toMatchObject({ size: 30, x: 0, y: 0 })
    const main = applyMeasure(grid, { x0: 10, y0: 250, x1: 130, y1: 330 }, 3, 2)
    expect(main.region).toBe(0)
    expect(main.grid).toMatchObject({ size: 40, x: 10, y: 10 })
    expect(main.grid.regions![0]).toEqual(grid.regions[0])
  })
})
