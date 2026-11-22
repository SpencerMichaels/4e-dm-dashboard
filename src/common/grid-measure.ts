// Grid… › Measure (2026-11-21): the DM drags a box across squares of the grid printed on a map, from one of its corners
// to another, and the grid's size and offset follow. Pure, on a luminance image (@common/room-areas `luminance`): each
// corner of the drag is snapped to the drawn lines nearest it (`snapCorner`), the number of squares across and down is
// read from the lines inside the box (`measureGrid`), and the lattice follows (`measuredLattice`). When the lines don't
// tell the count, the DM types it. Lines are found in the mean luminance along them (a column's over the rows of the
// box, a row's over its columns): a grid line keeps to its column, so it stands out of the mean where the floor's
// texture, cracks and specks average away.

import { latticeOf, nudgeGrid, regionAt, type GridLattice, type MapGrid } from './map-grid'

interface Pt { x: number; y: number }

/**
 * How strongly a line is drawn at each position across a window: `vertical`, columns x0..x1 (lines running down, the
 * mean over rows y0..y1); else rows y0..y1 (lines running across, the mean over columns x0..x1). A line is darker, or
 * lighter, than the mean two or three pixels either side of it (lines up to four pixels wide; a mere edge between a
 * dark and a light part is not a line).
 */
function lineProfile(lum: Float32Array, w: number, h: number, x0: number, x1: number, y0: number, y1: number, vertical: boolean): { from: number; strength: Float64Array } {
  const [a0, a1, b0, b1, na, nb] = vertical ? [x0, x1, y0, y1, w, h] : [y0, y1, x0, x1, h, w]
  const lo = Math.max(0, Math.floor(b0)), hi = Math.min(nb - 1, Math.ceil(b1))
  // Means with three pixels' margin either side for the comparison.
  const from = Math.max(0, Math.floor(a0)), to = Math.min(na - 1, Math.ceil(a1))
  const m0 = Math.max(0, from - 3), m1 = Math.min(na - 1, to + 3)
  const mean = new Float64Array(m1 - m0 + 1)
  if (hi >= lo) {
    for (let a = m0; a <= m1; a++) {
      let s = 0
      for (let b = lo; b <= hi; b++) s += vertical ? lum[b * w + a] : lum[a * w + b]
      mean[a - m0] = s / (hi - lo + 1)
    }
  }
  const strength = new Float64Array(Math.max(0, to - from + 1))
  for (let a = from; a <= to; a++) {
    const v = mean[a - m0]
    let best = 0
    for (const d of [2, 3]) {
      if (a - d < m0 || a + d > m1) continue
      const l = mean[a - d - m0], r = mean[a + d - m0]
      // Below (or above) both sides: by the lesser of the two differences.
      const dark = Math.min(l - v, r - v), light = Math.min(v - l, v - r)
      best = Math.max(best, dark, light)
    }
    strength[a - from] = best
  }
  return { from, strength }
}

/** A line stands out of the mean by this much luminance (0-255) or more to count as drawn. */
const DRAWN = 3

/**
 * A corner of the drag snapped to the drawn grid nearest it: across, the column within `reach` pixels whose line stands
 * out most over the rows around it (three times `reach` up and down); down, the same for rows. A nearer line drawn
 * about as well wins. Each axis snaps only when a line is drawn there.
 */
export function snapCorner(lum: Float32Array, w: number, h: number, p: Pt, reach: number): { x: number; y: number; snapped: [boolean, boolean] } {
  const R = Math.max(2, reach), L = 3 * R
  const best = (vertical: boolean): number | null => {
    const c = vertical ? p.x : p.y
    const { from, strength } = vertical
      ? lineProfile(lum, w, h, p.x - R, p.x + R, p.y - L, p.y + L, true)
      : lineProfile(lum, w, h, p.x - L, p.x + L, p.y - R, p.y + R, false)
    let top = 0
    for (const s of strength) top = Math.max(top, s)
    if (top < DRAWN) return null
    let at = -1, score = -Infinity
    for (let i = 0; i < strength.length; i++) {
      if (strength[i] < DRAWN) continue
      const s = strength[i] / top - 0.25 * Math.abs(from + i - c) / R
      if (s > score) { score = s; at = i }
    }
    // The line's middle: a neighbour drawn as well weighs in (a line two pixels wide).
    let sum = 0, weight = 0
    for (let i = at - 1; i <= at + 1; i++) if (i >= 0 && i < strength.length && strength[i] >= 0.5 * strength[at]) { sum += (from + i) * strength[i]; weight += strength[i] }
    return sum / weight
  }
  const x = best(true), y = best(false)
  return { x: x ?? p.x, y: y ?? p.y, snapped: [x !== null, y !== null] }
}

/** The smallest square measured, in pixels. */
const MIN_SQUARE = 6
/** The most squares counted along one side of a drag. */
const MAX_COUNT = 60

/** For each count of squares along one side: how well a lattice of that many fits the lines, and its ends. */
interface SideFit { n: number; score: number; from: number; to: number; /** Each line's strength, in order. */ lines: number[] }

/**
 * The lattices that fit the lines along one side of a drag (`vertical`: across, its columns, over the rows y0..y1; else
 * down): for each count n of squares, the ends near the drag's (within `reach`, every half pixel) whose n + 1 lines
 * stand out most against the squares' middles (the mean strength on the lines less the mean between them). A lattice
 * of the right count scores highest: half as many squares leave lines in their middles, twice as many put half their
 * lines in squares' middles.
 */
export function sideFits(lum: Float32Array, w: number, h: number, a: number, b: number, s0: number, s1: number, vertical: boolean, reach: number): SideFit[] {
  const lo = Math.min(a, b), hi = Math.max(a, b)
  const { from, strength } = vertical ? lineProfile(lum, w, h, lo - reach - 2, hi + reach + 2, s0, s1, true) : lineProfile(lum, w, h, s0, s1, lo - reach - 2, hi + reach + 2, false)
  const peak = (u: number) => {
    let v = 0
    for (let i = Math.round(u) - 1; i <= Math.round(u) + 1; i++) { const k = i - from; if (k >= 0 && k < strength.length) v = Math.max(v, strength[k]) }
    return v
  }
  const out: SideFit[] = []
  for (let n = 1; n <= MAX_COUNT && (hi - lo + 2 * reach) / n >= MIN_SQUARE; n++) {
    let best: SideFit | null = null
    const on = new Float64Array(n + 1), half = Math.ceil((n + 1) / 2)
    for (let p = lo - reach; p <= lo + reach; p += 0.5) {
      for (let q = hi - reach; q <= hi + reach; q += 0.5) {
        const s = (q - p) / n
        if (s < MIN_SQUARE) continue
        for (let i = 0; i <= n; i++) on[i] = peak(p + i * s)
        let mid = 0
        for (let i = 0; i < n; i++) mid += peak(p + (i + 0.5) * s)
        // Its lines' weaker half: every line must be drawn (two strong ones, a wall's, are no lattice).
        const lines = on.subarray(0, n + 1).sort()
        let weak = 0
        for (let i = 0; i < half; i++) weak += lines[i]
        const score = weak / half - mid / n
        if (!best || score > best.score) best = { n, score, from: p, to: q, lines: [] }
      }
    }
    if (best) {
      // Each line at its middle (the centroid of its strength within a pixel and a half), and the ends from the
      // straight line through them all (least squares): finer than the half pixel searched.
      const s = (best.to - best.from) / n
      let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0
      for (let i = 0; i <= n; i++) {
        const u = best.from + i * s
        best.lines.push(peak(u))
        let sum = 0, wsum = 0
        for (let j = Math.ceil(u - 1.5); j <= Math.floor(u + 1.5); j++) { const k = j - from; if (k >= 0 && k < strength.length) { sum += j * strength[k]; wsum += strength[k] } }
        if (wsum <= 0) continue
        const at = sum / wsum
        sx += i; sy += at; sxx += i * i; sxy += i * at; m++
      }
      const den = m * sxx - sx * sx
      if (m >= 2 && den > 0) {
        const slope = (m * sxy - sx * sy) / den, icpt = (sy - slope * sx) / m
        best.from = icpt
        best.to = icpt + n * slope
      }
      out.push(best)
    }
  }
  return out
}

/** A finer lattice's extra lines this strong, against its others, make it the grid (`measureGrid`). */
const FINER = 0.6
/** Two lattices of different squares scoring within this share of each other: the count is the DM's. */
const AMBIGUOUS = 0.85
/** Whether one square's side is a whole multiple of the other's (within 4%). */
const isMultiple = (a: number, b: number) => { const [lo, hi] = a < b ? [a, b] : [b, a]; const k = Math.round(hi / lo); return k >= 2 && Math.abs(hi - k * lo) <= 0.04 * hi }

/** What a measure found: the box between its corners on the grid (pixels), and the squares across and down (null: unknown). */
export interface Measure { x0: number; y0: number; x1: number; y1: number; across: number | null; down: number | null }

/**
 * A drag from `a` to `b` measured: the counts across and down (`sideFits`) whose squares are square (within 8%) and fit
 * the lines best together, the box's corners where their lattices put them (within `reach` of the drag's). A side whose
 * lines don't stand out (by `DRAWN`) takes its count from the other's square. Neither, or one square each way: no count, the box's corners
 * snapped to the nearest lines (`snapCorner`) for the DM to type the count.
 */
export function measureGrid(lum: Float32Array, w: number, h: number, a: Pt, b: Pt, reach: number): Measure {
  const r = Math.max(1, Math.min(reach, Math.abs(b.x - a.x) / 3 || reach, Math.abs(b.y - a.y) / 3 || reach))
  const [ya, yb] = [Math.min(a.y, b.y), Math.max(a.y, b.y)], [xa, xb] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
  const across = sideFits(lum, w, h, a.x, b.x, ya, yb, true, r).filter(f => f.score >= DRAWN)
  const down = sideFits(lum, w, h, a.y, b.y, xa, xb, false, r).filter(f => f.score >= DRAWN)
  const size = (f: SideFit) => (f.to - f.from) / f.n
  const pairs: [SideFit, SideFit][] = []
  for (const fx of across) for (const fy of down) if (Math.abs(size(fx) - size(fy)) <= 0.08 * Math.max(size(fx), size(fy))) pairs.push([fx, fy])
  pairs.sort((p, q) => q[0].score + q[1].score - p[0].score - p[1].score)
  let pair: [SideFit, SideFit] | null = pairs[0] ?? null
  // A finer lattice whose extra lines are much weaker than the others (planks, flagstones' joints between grid lines)
  // is the coarser one: every k-th line its grid's.
  for (let again = !!pair; again && pair;) {
    again = false
    for (const k of [2, 3]) {
      const [fx, fy]: [SideFit, SideFit] = pair
      if (fx.n % k || fy.n % k) continue
      const coarse: (SideFit | undefined)[] = [across.find(f => f.n === fx.n / k), down.find(f => f.n === fy.n / k)]
      if (!coarse[0] || !coarse[1]) continue
      const ratio = (f: SideFit) => { let on = 0, off = 0; f.lines.forEach((v, i) => { if (i % k) off += v / (f.n - f.n / k); else on += v / (f.n / k + 1) }); return off / on }
      if (Math.max(ratio(fx), ratio(fy)) < FINER) { pair = [coarse[0], coarse[1]]; again = true; break }
    }
  }
  // Another lattice of another square fitting about as well: the lines don't tell (a plank floor's seams).
  if (pair) {
    const total = pair[0].score + pair[1].score, sq = size(pair[0])
    if (pairs.some(p => p !== pair && Math.abs(size(p[0]) - sq) > 0.08 * sq && !isMultiple(size(p[0]), sq) && p[0].score + p[1].score >= AMBIGUOUS * total)) pair = null
  }
  // One square each way is no count: any two strong lines (a wall's) fit it.
  if (pair && pair[0].n + pair[1].n > 2) return { x0: pair[0].from, x1: pair[0].to, y0: pair[1].from, y1: pair[1].to, across: pair[0].n, down: pair[1].n }
  // One side tells: the other side's count from its square.
  const one = (fits: SideFit[]) => fits.reduce<SideFit | null>((m, f) => (!m || f.score > m.score ? f : m), null)
  const fx = one(across), fy = one(down)
  const p = snapCorner(lum, w, h, a, r), q = snapCorner(lum, w, h, b, r)
  const box = { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) }
  if (fx && fx.n > 1 && (!fy || fx.score >= fy.score)) return { ...box, x0: fx.from, x1: fx.to, across: fx.n, down: box.y1 - box.y0 >= MIN_SQUARE ? Math.max(1, Math.round((box.y1 - box.y0) / size(fx))) : null }
  if (fy && fy.n > 1) return { ...box, y0: fy.from, y1: fy.to, down: fy.n, across: box.x1 - box.x0 >= MIN_SQUARE ? Math.max(1, Math.round((box.x1 - box.x0) / size(fy))) : null }
  return { ...box, across: null, down: null }
}

/** The squares the other way, from a count one way (the DM's, typed): squares are square. */
export function otherCount(m: Pick<Measure, 'x0' | 'y0' | 'x1' | 'y1'>, n: number, across: boolean): number {
  const [d, e] = across ? [m.x1 - m.x0, m.y1 - m.y0] : [m.y1 - m.y0, m.x1 - m.x0]
  return Math.max(1, Math.round(e / (d / n)))
}

/**
 * The lattice a measure gives: the square's side from the box and its counts (both ways weighed by their length), a
 * corner of the box on its lines, the offset the one nearest the lattice it replaces (so the squares keep their numbers
 * as far as they can, as a nudge keeps them).
 */
export function measuredLattice(m: Pick<Measure, 'x0' | 'y0' | 'x1' | 'y1'>, across: number, down: number, old: GridLattice): GridLattice {
  const dx = m.x1 - m.x0, dy = m.y1 - m.y0
  const size = dx >= MIN_SQUARE && dy >= MIN_SQUARE ? (dx + dy) / (across + down) : dx >= dy ? dx / across : dy / down
  const near = (corner: number, was: number) => corner - Math.round((corner - was) / size) * size
  const r = (n: number) => Math.round(n * 100) / 100
  return { size: r(size), x: r(near(m.x0, old.x)), y: r(near(m.y0, old.y)) }
}

/**
 * A map's grid after a measure: the lattice of the region under the box's middle (else the main grid) set from it
 * (`measuredLattice`), the others as they were. The grid, and which lattice it set.
 */
export function applyMeasure(grid: MapGrid, m: Pick<Measure, 'x0' | 'y0' | 'x1' | 'y1'>, across: number, down: number): { grid: MapGrid; region: number } {
  const region = regionAt(grid, { x: (m.x0 + m.x1) / 2, y: (m.y0 + m.y1) / 2 })
  return { grid: nudgeGrid(grid, region, measuredLattice(m, across, down, latticeOf(grid, region))), region }
}
