import { describe, expect, it } from 'vitest'
import { CHIP_MIN_PX, MARKER_MIN_PX, chipBlock, markerImageSize, pinScreenSizes, printedKeySize } from './pin-size'
import type { RgbaImage } from './room-areas'

/** A light paper with a key "A8" drawn at each point: two dark glyphs 10 by 14 with 3 between them (23 by 14 in all). */
function keyedMap(w: number, h: number, points: { x: number; y: number }[], wall = false): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4).fill(235)
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  const fill = (x0: number, y0: number, fw: number, fh: number) => {
    for (let y = y0; y < y0 + fh; y++) for (let x = x0; x < x0 + fw; x++) if (x >= 0 && y >= 0 && x < w && y < h) { const i = 4 * (y * w + x); data[i] = data[i + 1] = data[i + 2] = 30 }
  }
  for (const p of points) {
    const cx = Math.round(p.x * w), cy = Math.round(p.y * h)
    // "A": an outline; "8": two stacked boxes; a faint grid line through neither.
    fill(cx - 12, cy - 7, 2, 14); fill(cx - 4, cy - 7, 2, 14); fill(cx - 12, cy - 7, 10, 2); fill(cx - 12, cy, 10, 2)
    fill(cx + 1, cy - 7, 10, 2); fill(cx + 1, cy - 1, 10, 2); fill(cx + 1, cy + 5, 10, 2); fill(cx + 1, cy - 7, 2, 14); fill(cx + 9, cy - 7, 2, 14)
  }
  if (wall) fill(0, Math.round(h / 2) - 4, w, 8)
  return { data, width: w, height: h }
}

describe('printedKeySize', () => {
  const points = [{ x: 0.2, y: 0.2 }, { x: 0.7, y: 0.3 }, { x: 0.4, y: 0.75 }]
  it('measures the printed key round each pin, its letters together: the median of their longer sides', () => {
    expect(printedKeySize(keyedMap(800, 600, points), points)).toBe(23)
  })
  it('finds nothing where there is no key, or where what is at the point runs to the edge (a wall)', () => {
    const blank = keyedMap(800, 600, [])
    expect(printedKeySize(blank, points)).toBeNull()
    expect(printedKeySize(keyedMap(800, 600, [], true), [{ x: 0.5, y: 0.5 }])).toBeNull()
  })
})

describe('markerImageSize and pinScreenSizes', () => {
  const img = { w: 1200, h: 900 }
  it('a grid square on a battle map (the region\'s lattice there), the printed key with a margin, else a share of the image', () => {
    const grid = { size: 50, x: 0, y: 0, regions: [{ size: 40, x: 600, y: 0, box: [600, 0, 1200, 900] as [number, number, number, number] }] }
    expect(markerImageSize({ grid }, img, { x: 0.1, y: 0.1 })).toBe(50)
    expect(markerImageSize({ grid }, img, { x: 0.9, y: 0.1 })).toBe(40)
    expect(markerImageSize({ keySize: 20 }, img, { x: 0.5, y: 0.5 })).toBe(30)
    expect(markerImageSize({}, img, { x: 0.5, y: 0.5 })).toBe(30)
    expect(markerImageSize({ sketch: true }, img, { x: 0.5, y: 0.5 })).toBe(37.5)
  })
  it('scales with the view; the marker never under its floor; chips too small collapse', () => {
    expect(pinScreenSizes(50, 1)).toEqual({ marker: 50, chip: 30 })
    expect(pinScreenSizes(50, 2)).toEqual({ marker: 100, chip: 60 })
    const far = pinScreenSizes(50, 0.1)
    expect(far.marker).toBe(MARKER_MIN_PX)
    expect(far.chip).toBeNull()
    expect(pinScreenSizes(50, (CHIP_MIN_PX + 0.1) / 30).chip).not.toBeNull()
  })
})

describe('chipBlock', () => {
  it('rows as wide as the label, never fewer than three a row, NPCs after a gap, rows centred', () => {
    const b = chipBlock(2, 5, 10, 50)
    // 11 a chip (10 and 1 between): 50 across holds four; the gap before the first NPC.
    const rows = [...new Set(b.at.map(p => p.y))]
    expect(rows.length).toBe(2)
    expect(b.w).toBeLessThanOrEqual(50)
    expect(b.at[2].x - b.at[1].x).toBeCloseTo(11 + 4)
    const narrow = chipBlock(0, 7, 10, 5)
    expect(narrow.at.filter(p => p.y === narrow.at[0].y)).toHaveLength(3)
    expect(chipBlock(0, 0, 10, 50)).toEqual({ at: [], w: 0, h: 0 })
  })
})
