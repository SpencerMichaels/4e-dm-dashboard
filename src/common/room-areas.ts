// Rooms on a battle map, found from the pins on it: no annotation by the DM, no machine learning. Pure (an RGBA buffer
// and its size in, polygons in image fractions out), so it runs anywhere and is tested on drawn images.
//
// 1. The map is read as luminance (transparent pixels count as dark) and, when it has a grid, its square is measured
//    from the thin dark lines' period (`estimateGrid`). The work is then done at a scale where a square is ~24 pixels.
// 2. Walls: pixels darker than an Otsu threshold (clamped), opened (eroded, then dilated) by a few pixels so thin lines
//    (the grid, a door's outline, hatching) drop out; floor is everything else, grid lines included.
// 3. A room's core: the floor farther than d from any wall, d about half a square, so a doorway a square wide closes;
//    the seed's component of that, if it is clean: it holds no other seed, doesn't reach the image's edge (a leak) and
//    covers no more than `maxFraction` of the map. Failing that, d grows (a wider opening between two pinned rooms).
//    Seeds on a wall or a label are nudged to the nearest floor.
// 4. Cores grow back over the floor by d (all at once, so a doorway is split between its rooms), then into the walls
//    by a little, so a revealed room shows its walls.
// 5. Unkeyed areas: the floor left over. First the closed-up components holding no seed (unkeyed rooms, wide halls),
//    grown back; then what is left (corridors a square wide, which the closing shut), each component that is clean and
//    at least `minSquares` squares big.
// 6. Each region's outer boundary (holes, such as a room's label, are ignored) is traced along pixel edges and
//    simplified (Douglas-Peucker), then given in fractions of the image.

export interface RgbaImage { data: Uint8ClampedArray | Uint8Array; width: number; height: number }
export interface Pt { x: number; y: number }
/** A pin to fill from: its place's id and its point, 0-1 of the image (unrotated, as `mapPos`). */
export interface Seed { id: string; x: number; y: number }

export interface RoomOptions {
  seeds: readonly Seed[]
  /** Areas already decided (the DM's): taken as they are, never filled into. */
  fixed?: readonly Pt[][]
  /** Find the unkeyed areas too (the floor no seed reached). */
  unkeyed?: boolean
  /** The grid square in the image's pixels, when known; else it is measured (`estimateGrid`). */
  gridPx?: number
  /** The most of the map one area may cover (0-1). */
  maxFraction?: number
  /** The smallest unkeyed area, in grid squares. */
  minSquares?: number
}

export interface RoomResult {
  /** Each seed's area (its outline in image fractions), or null: none found, or rejected (a leak, too big). */
  rooms: Map<string, Pt[] | null>
  /** The unkeyed areas, each with a point well inside it (for its pin). */
  unkeyed: { points: Pt[]; at: Pt }[]
  /** The grid square measured (or given), in the image's pixels; null when none was found. */
  grid: number | null
}

/** Pixels per grid square at the scale the fill works at. */
const WORK_SQUARE = 24
/** The largest side worked at. */
const WORK_MAX = 1600

export function findRooms(img: RgbaImage, opts: RoomOptions): RoomResult {
  const { width: W0, height: H0 } = img
  const lum0 = luminance(img)
  const grid = opts.gridPx ?? estimateGrid(lum0, W0, H0)
  const maxDim = Math.max(W0, H0)
  let s = grid ? Math.min(1, WORK_SQUARE / grid) : Math.min(1, 900 / maxDim)
  s = Math.min(s, WORK_MAX / maxDim)
  const W = Math.max(8, Math.round(W0 * s)), H = Math.max(8, Math.round(H0 * s))
  const lum = W === W0 && H === H0 ? lum0 : downscale(lum0, W0, H0, W, H)
  const g = grid ? grid * (W / W0) : Math.max(W, H) / 25
  const N = W * H
  const maxPixels = (opts.maxFraction ?? 0.5) * N
  const minPixels = (opts.minSquares ?? 1.5) * g * g

  // Walls: dark, opened so thin lines drop out.
  const thr = Math.max(40, Math.min(150, otsu(lum)))
  const dark = new Uint8Array(N)
  for (let i = 0; i < N; i++) dark[i] = lum[i] < thr ? 1 : 0
  const t = Math.max(1, Math.round(g * 0.04))
  const toLight = edt(invert(dark), W, H)
  const eroded = new Uint8Array(N)
  for (let i = 0; i < N; i++) eroded[i] = dark[i] && toLight[i] > t * t ? 1 : 0
  const toEroded = edt(eroded, W, H)
  const wall = new Uint8Array(N)
  for (let i = 0; i < N; i++) wall[i] = toEroded[i] <= t * t ? 1 : 0
  const toWall = edt(wall, W, H)

  const owner = new Int32Array(N).fill(-1)
  const FIXED = -2
  for (const poly of opts.fixed ?? []) fillPolygon(poly, W, H, i => { owner[i] = FIXED })

  const seeds = opts.seeds.map((sd, k) => ({ ...sd, k, px: Math.min(W - 1, Math.max(0, Math.floor(sd.x * W))), py: Math.min(H - 1, Math.max(0, Math.floor(sd.y * H))) }))
  const bfs = new Bfs(W, H)
  // Each seed on the floor: itself, or the nearest floor pixel within a square (off a wall or a label).
  const onFloor = seeds.map(sd => {
    const i = sd.py * W + sd.px
    if (!wall[i]) return i
    return bfs.nearest(i, () => true, j => !wall[j], Math.ceil(g))
  })

  // 3. Cores: the closed-up floor's component of each seed, the first clean one as d grows.
  const regionOf = new Int32Array(seeds.length).fill(-1)
  const budget: number[] = []
  const dSteps = [0.55, 0.75, 1].map(k => k * g)
  const comps = dSteps.map(d => components(N, W, H, i => toWall[i] > d * d && owner[i] !== FIXED))
  const nearFree = dSteps.map((d, di) => onFloor.map(p => p < 0 ? -1 : bfs.nearest(p, j => !wall[j], j => comps[di].label[j] >= 0, Math.ceil(d))))
  const order: { k: number; di: number }[] = []
  for (const sd of seeds) {
    for (let di = 0; di < dSteps.length; di++) {
      const p = nearFree[di][sd.k]
      if (p < 0) continue
      const c = comps[di], lab = c.label[p]
      const others = seeds.some(o => o.k !== sd.k && nearFree[di][o.k] >= 0 && c.label[nearFree[di][o.k]] === lab)
      if (others || c.border[lab] || c.size[lab] > maxPixels) continue
      order.push({ k: sd.k, di })
      break
    }
  }
  // Smaller cores (larger d) first, so one never takes another's.
  order.sort((a, b) => b.di - a.di)
  let regions = 0
  for (const { k, di } of order) {
    const c = comps[di], lab = c.label[nearFree[di][k]]
    const r = regions++
    regionOf[k] = r
    budget[r] = Math.ceil(dSteps[di]) + 1
    for (let i = 0; i < N; i++) if (c.label[i] === lab && owner[i] === -1) owner[i] = r
  }
  // 4. Grown back over the floor, all at once.
  growBack(owner, wall, W, H, budget)

  // Seeds still without a room (a closet the closing shut, a corridor's pin, two pins in one room): the leftover
  // floor's component holding them, split between them when there are several.
  const left = seeds.filter(sd => regionOf[sd.k] < 0 && onFloor[sd.k] >= 0 && owner[onFloor[sd.k]] === -1)
  if (left.length) {
    const rest = components(N, W, H, i => !wall[i] && owner[i] === -1)
    const byComp = new Map<number, typeof left>()
    for (const sd of left) { const lab = rest.label[onFloor[sd.k]]; byComp.set(lab, [...(byComp.get(lab) ?? []), sd]) }
    for (const [lab, group] of byComp) {
      if (rest.border[lab] || rest.size[lab] > maxPixels) continue
      const first = regions
      for (const sd of group) { const r = regions++; regionOf[sd.k] = r; budget[r] = 0; owner[onFloor[sd.k]] = r }
      // A geodesic split: each pixel to the nearest seed through the floor.
      bfs.grow(owner, j => rest.label[j] === lab, first, regions)
    }
  }

  // 5. Unkeyed areas.
  const unkeyedRegions: number[] = []
  if (opts.unkeyed) {
    const c0 = comps[0]
    const owned = new Uint8Array(c0.count), seeded = new Uint8Array(c0.count)
    for (let i = 0; i < N; i++) if (c0.label[i] >= 0 && owner[i] !== -1) owned[c0.label[i]] = 1
    for (const sd of seeds) { const p = nearFree[0][sd.k]; if (p >= 0) seeded[c0.label[p]] = 1 }
    const coreOf = new Int32Array(c0.count).fill(-1)
    const firstHall = regions
    for (let lab = 0; lab < c0.count; lab++) {
      if (owned[lab] || seeded[lab] || c0.border[lab] || c0.size[lab] > maxPixels || c0.size[lab] < minPixels * 0.25) continue
      coreOf[lab] = regions
      unkeyedRegions.push(regions)
      budget[regions++] = Math.ceil(dSteps[0]) + 1
    }
    for (let i = 0; i < N; i++) { const lab = c0.label[i]; if (lab >= 0 && coreOf[lab] >= 0 && owner[i] === -1) owner[i] = coreOf[lab] }
    if (regions > firstHall) growBack(owner, wall, W, H, budget, firstHall)
    const rest = components(N, W, H, i => !wall[i] && owner[i] === -1)
    const regionOfRest = new Int32Array(rest.count).fill(-1)
    for (let lab = 0; lab < rest.count; lab++) {
      if (rest.border[lab] || rest.size[lab] > maxPixels || rest.size[lab] < minPixels) continue
      regionOfRest[lab] = regions
      unkeyedRegions.push(regions++)
    }
    for (let i = 0; i < N; i++) { const lab = rest.label[i]; if (lab >= 0 && regionOfRest[lab] >= 0) owner[i] = regionOfRest[lab] }
  }

  // 6. Outlines, each region taking a little of the walls around it.
  const boxes = regionBoxes(owner, W, regions)
  const halo = Math.max(1, Math.round(g * 0.3))
  const outline = (r: number): { points: Pt[]; at: Pt; pixels: number } | null => {
    const b = boxes[r]
    if (!b) return null
    const x0 = Math.max(0, b.x0 - halo - 1), y0 = Math.max(0, b.y0 - halo - 1), x1 = Math.min(W - 1, b.x1 + halo + 1), y1 = Math.min(H - 1, b.y1 + halo + 1)
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    const mask = new Uint8Array(w * h)
    let queue: number[] = [], pixels = 0, best = -1, sx = 0, sy = 0
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x
      if (owner[i] !== r) continue
      mask[(y - y0) * w + (x - x0)] = 1
      queue.push((y - y0) * w + (x - x0))
      pixels++
      if (toWall[i] > best) best = toWall[i]
      sx += x; sy += y
    }
    for (let step = 0; step < halo && queue.length; step++) {
      const next: number[] = []
      for (const j of queue) {
        const x = j % w, y = (j - x) / w
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const m = ny * w + nx
          if (mask[m] || !wall[(ny + y0) * W + nx + x0]) continue
          mask[m] = 1
          next.push(m)
        }
      }
      queue = next
    }
    // Its point: of the pixels nearly as far from the walls as any, the one nearest its centroid (the middle of a
    // corridor, not an end of it).
    const cx = sx / pixels, cy = sy / pixels
    let at = 0, near = Infinity
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x
      if (owner[i] !== r || toWall[i] < best * 0.8) continue
      const dd = (x - cx) ** 2 + (y - cy) ** 2
      if (dd < near) { near = dd; at = i }
    }
    const ring = traceOuter(mask, w, h)
    if (ring.length < 3) return null
    const simple = simplifyClosed(ring, 1)
    if (simple.length < 3) return null
    return {
      points: simple.map(p => ({ x: round4((p.x + x0) / W), y: round4((p.y + y0) / H) })),
      at: { x: round4(((at % W) + 0.5) / W), y: round4((Math.floor(at / W) + 0.5) / H) },
      pixels,
    }
  }
  const rooms = new Map<string, Pt[] | null>()
  for (const sd of seeds) {
    const r = regionOf[sd.k]
    const o = r >= 0 ? outline(r) : null
    rooms.set(sd.id, o && o.pixels <= maxPixels ? o.points : null)
  }
  const unkeyed = unkeyedRegions.flatMap(r => { const o = outline(r); return o ? [{ points: o.points, at: o.at }] : [] })
  return { rooms, unkeyed, grid }
}

const round4 = (n: number) => Math.round(n * 10000) / 10000

/** Luminance 0-255 (Rec. 601), a transparent pixel as if on black. */
export function luminance(img: RgbaImage): Float32Array {
  const { data, width, height } = img
  const out = new Float32Array(width * height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]) * (data[j + 3] / 255)
  return out
}

/** An area-averaged smaller copy. */
function downscale(src: Float32Array, w0: number, h0: number, w: number, h: number): Float32Array {
  const sum = new Float32Array(w * h), count = new Float32Array(w * h)
  const xs = new Int32Array(w0)
  for (let x = 0; x < w0; x++) xs[x] = Math.min(w - 1, Math.floor(x * w / w0))
  for (let y = 0; y < h0; y++) {
    const row = Math.min(h - 1, Math.floor(y * h / h0)) * w
    for (let x = 0; x < w0; x++) { const i = row + xs[x]; sum[i] += src[y * w0 + x]; count[i]++ }
  }
  for (let i = 0; i < sum.length; i++) sum[i] = count[i] ? sum[i] / count[i] : 255
  return sum
}

/** Otsu's threshold over a luminance image. */
export function otsu(lum: Float32Array): number {
  const hist = new Float64Array(256)
  for (let i = 0; i < lum.length; i++) hist[Math.max(0, Math.min(255, Math.round(lum[i])))]++
  const total = lum.length
  let sumAll = 0
  for (let i = 0; i < 256; i++) sumAll += i * hist[i]
  let sumB = 0, wB = 0, best = 0, at = 128
  for (let i = 0; i < 256; i++) {
    wB += hist[i]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sumB += i * hist[i]
    const mB = sumB / wB, mF = (sumAll - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > best) { best = between; at = i + 0.5 }
  }
  return at
}

const invert = (m: Uint8Array) => { const o = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) o[i] = m[i] ? 0 : 1; return o }

/** Squared Euclidean distance from each pixel to the nearest set pixel of `feature` (Felzenszwalb and Huttenlocher). */
export function edt(feature: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e20
  const out = new Float32Array(w * h)
  const n = Math.max(w, h)
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1)
  const pass = (len: number) => {
    let k = 0
    v[0] = 0; z[0] = -INF; z[1] = INF
    for (let q = 1; q < len; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]) }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]] }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = feature[y * w + x] ? 0 : INF
    pass(h)
    for (let y = 0; y < h; y++) out[y * w + x] = d[y]
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = out[y * w + x]
    pass(w)
    for (let x = 0; x < w; x++) out[y * w + x] = Math.min(d[x], INF)
  }
  return out
}

interface Components { label: Int32Array; size: number[]; border: boolean[]; count: number }

/** The 4-connected components of the pixels `inside` accepts: a label per pixel (-1 outside), each one's size and whether it reaches the image's edge. */
function components(N: number, W: number, H: number, inside: (i: number) => boolean): Components {
  const label = new Int32Array(N).fill(-1)
  const size: number[] = [], border: boolean[] = []
  const stack = new Int32Array(N)
  let count = 0
  for (let i = 0; i < N; i++) {
    if (label[i] !== -1 || !inside(i)) continue
    const lab = count++
    let top = 0, n = 0, edge = false
    stack[top++] = i
    label[i] = lab
    while (top) {
      const j = stack[--top]
      n++
      const x = j % W, y = (j - x) / W
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true
      if (x > 0 && label[j - 1] === -1 && inside(j - 1)) { label[j - 1] = lab; stack[top++] = j - 1 }
      if (x < W - 1 && label[j + 1] === -1 && inside(j + 1)) { label[j + 1] = lab; stack[top++] = j + 1 }
      if (y > 0 && label[j - W] === -1 && inside(j - W)) { label[j - W] = lab; stack[top++] = j - W }
      if (y < H - 1 && label[j + W] === -1 && inside(j + W)) { label[j + W] = lab; stack[top++] = j + W }
    }
    size.push(n)
    border.push(edge)
  }
  return { label, size, border, count }
}

/** Breadth-first searches over the pixel grid, 4-connected, reusing their buffers. */
class Bfs {
  private seen: Int32Array
  private stamp = 0
  private queue: Int32Array
  constructor(private W: number, private H: number) { this.seen = new Int32Array(W * H); this.queue = new Int32Array(W * H) }
  /** The nearest pixel `goal` accepts, through pixels `pass` accepts, within `radius` (Chebyshev) of `from`; -1 for none. */
  nearest(from: number, pass: (i: number) => boolean, goal: (i: number) => boolean, radius: number): number {
    if (goal(from)) return from
    const { W, H } = this
    const stamp = ++this.stamp
    const fx = from % W, fy = (from - fx) / W
    let head = 0, tail = 0
    this.queue[tail++] = from
    this.seen[from] = stamp
    while (head < tail) {
      const j = this.queue[head++]
      const x = j % W, y = (j - x) / W
      for (let n = 0; n < 4; n++) {
        const nx = x + (n === 0 ? 1 : n === 1 ? -1 : 0), ny = y + (n === 2 ? 1 : n === 3 ? -1 : 0)
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || Math.abs(nx - fx) > radius || Math.abs(ny - fy) > radius) continue
        const m = ny * W + nx
        if (this.seen[m] === stamp) continue
        this.seen[m] = stamp
        if (goal(m)) return m
        if (pass(m)) this.queue[tail++] = m
      }
    }
    return -1
  }
  /** Regions `first`..`end`-1 (each a pixel so far) grow together over the pixels `pass` accepts, each pixel to the nearest. */
  grow(owner: Int32Array, pass: (i: number) => boolean, first: number, end: number) {
    const { W, H } = this
    let head = 0, tail = 0
    for (let i = 0; i < owner.length; i++) if (owner[i] >= first && owner[i] < end) this.queue[tail++] = i
    while (head < tail) {
      const j = this.queue[head++]
      const x = j % W, y = (j - x) / W
      const r = owner[j]
      if (x > 0 && owner[j - 1] === -1 && pass(j - 1)) { owner[j - 1] = r; this.queue[tail++] = j - 1 }
      if (x < W - 1 && owner[j + 1] === -1 && pass(j + 1)) { owner[j + 1] = r; this.queue[tail++] = j + 1 }
      if (y > 0 && owner[j - W] === -1 && pass(j - W)) { owner[j - W] = r; this.queue[tail++] = j - W }
      if (y < H - 1 && owner[j + W] === -1 && pass(j + W)) { owner[j + W] = r; this.queue[tail++] = j + W }
    }
  }
}

/**
 * Regions from `from` on grow over the unowned floor together, each by at most its budget in steps, 8-connected (a
 * step's Chebyshev distance is no more than its Euclidean one, so a budget of d reaches all the floor the closing
 * took from a room, and only a little way down a corridor beyond its doorway). The walls are thick, so a diagonal
 * step never slips through one.
 */
function growBack(owner: Int32Array, wall: Uint8Array, W: number, H: number, budget: number[], from = 0) {
  let frontier: number[] = []
  for (let i = 0; i < owner.length; i++) if (owner[i] >= from) frontier.push(i)
  for (let step = 0; frontier.length; step++) {
    const next: number[] = []
    for (const j of frontier) {
      const r = owner[j]
      if (step >= budget[r]) continue
      const x = j % W, y = (j - x) / W
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue
        const m = ny * W + nx
        if (owner[m] !== -1 || wall[m]) continue
        owner[m] = r
        next.push(m)
      }
    }
    frontier = next
  }
}

function regionBoxes(owner: Int32Array, W: number, count: number) {
  const boxes: ({ x0: number; y0: number; x1: number; y1: number } | undefined)[] = new Array(count)
  for (let i = 0; i < owner.length; i++) {
    const r = owner[i]
    if (r < 0) continue
    const x = i % W, y = (i - x) / W
    const b = boxes[r]
    if (!b) boxes[r] = { x0: x, y0: y, x1: x, y1: y }
    else { if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y }
  }
  return boxes
}

/** Calls `set` for each pixel whose centre is inside the polygon (in image fractions; even-odd). */
export function fillPolygon(poly: readonly Pt[], W: number, H: number, set: (i: number) => void) {
  if (poly.length < 3) return
  const pts = poly.map(p => ({ x: p.x * W, y: p.y * H }))
  for (let y = 0; y < H; y++) {
    const cy = y + 0.5
    const xs: number[] = []
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j]
      if ((a.y > cy) !== (b.y > cy)) xs.push(a.x + (cy - a.y) * (b.x - a.x) / (b.y - a.y))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k] - 0.5)), x1 = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5))
      for (let x = x0; x <= x1; x++) set(y * W + x)
    }
  }
}

/**
 * The outer boundary of the set pixels (the first one in reading order, and those 8-connected to it), along pixel
 * edges, as the corners where it turns, clockwise on the screen. Holes are never followed.
 */
export function traceOuter(mask: Uint8Array, w: number, h: number): Pt[] {
  let start = -1
  for (let i = 0; i < mask.length; i++) if (mask[i]) { start = i; break }
  if (start < 0) return []
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]
  const sx = start % w, sy = (start - sx) / w
  let cx = sx, cy = sy, d = 0
  const out: Pt[] = []
  const limit = 4 * (w + 1) * (h + 1)
  for (let n = 0; n < limit; n++) {
    // The two pixels ahead of the corner, left and right of the way it is going (the region on the right).
    let lx: number, ly: number, rx: number, ry: number
    switch (d) {
      case 0: lx = cx; ly = cy - 1; rx = cx; ry = cy; break
      case 1: lx = cx; ly = cy; rx = cx - 1; ry = cy; break
      case 2: lx = cx - 1; ly = cy; rx = cx - 1; ry = cy - 1; break
      default: lx = cx - 1; ly = cy - 1; rx = cx; ry = cy - 1
    }
    const nd = at(lx, ly) ? (d + 3) % 4 : at(rx, ry) ? d : (d + 1) % 4
    if (nd !== d || n === 0) out.push({ x: cx, y: cy })
    d = nd
    cx += DX[d]; cy += DY[d]
    if (cx === sx && cy === sy) break
  }
  // The start counts as a corner only where the way turns.
  if (out.length > 2) {
    const a = out[out.length - 1], b = out[0], c = out[1]
    if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) out.shift()
  }
  return out
}

/** A closed polygon simplified (Douglas-Peucker, `eps` in its units), split at its first point and the point farthest from it. */
export function simplifyClosed(points: readonly Pt[], eps: number): Pt[] {
  if (points.length < 4) return [...points]
  let far = 0, best = -1
  for (let i = 1; i < points.length; i++) { const d = (points[i].x - points[0].x) ** 2 + (points[i].y - points[0].y) ** 2; if (d > best) { best = d; far = i } }
  const a = douglasPeucker([...points.slice(0, far + 1)], eps)
  const b = douglasPeucker([...points.slice(far), points[0]], eps)
  return [...a.slice(0, -1), ...b.slice(0, -1)]
}

function douglasPeucker(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts
  const a = pts[0], b = pts[pts.length - 1]
  let idx = 0, best = 0
  for (let i = 1; i < pts.length - 1; i++) { const d = segmentDistance(pts[i], a, b); if (d > best) { best = d; idx = i } }
  if (best <= eps) return [a, b]
  const left = douglasPeucker(pts.slice(0, idx + 1), eps)
  return [...left.slice(0, -1), ...douglasPeucker(pts.slice(idx), eps)]
}

function segmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/**
 * A map's grid square in pixels, from the period of its thin dark lines (a pixel darker than both pixels two away
 * across the line), counted per column and per row; null when neither shows a clear period.
 */
export function estimateGrid(lum: Float32Array, w: number, h: number): number | null {
  const DELTA = 10
  const cols = new Float64Array(w), rows = new Float64Array(h)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, v = lum[i]
      if (v < lum[i - 2] - DELTA && v < lum[i + 2] - DELTA) cols[x]++
      if (v < lum[i - 2 * w] - DELTA && v < lum[i + 2 * w] - DELTA) rows[y]++
    }
  }
  const a = period(cols), b = period(rows)
  if (a && b) return Math.abs(a.lag - b.lag) / Math.max(a.lag, b.lag) < 0.1 ? (a.lag + b.lag) / 2 : (a.strength >= b.strength ? a.lag : b.lag)
  return a?.lag ?? b?.lag ?? null
}

/** The period of a profile by autocorrelation: the shortest lag nearly as strong as the strongest; refined over its multiples. */
function period(p: Float64Array): { lag: number; strength: number } | null {
  const n = p.length
  if (n < 24) return null
  let mean = 0
  for (let i = 0; i < n; i++) mean += p[i]
  mean /= n
  const q = new Float64Array(n)
  let var0 = 0
  for (let i = 0; i < n; i++) { q[i] = p[i] - mean; var0 += q[i] * q[i] }
  if (var0 <= 0) return null
  var0 /= n
  const maxLag = Math.min(Math.floor(n / 3), 600)
  const ac = new Float64Array(maxLag + 1)
  for (let lag = 4; lag <= maxLag; lag++) {
    let s = 0
    for (let i = 0; i + lag < n; i++) s += q[i] * q[i + lag]
    ac[lag] = s / (n - lag) / var0
  }
  let best = 0
  for (let lag = 6; lag <= maxLag; lag++) if (ac[lag] > ac[best] || !best) best = lag
  if (!best || ac[best] < 0.2) return null
  // The shortest local peak nearly as strong (the strongest may be a multiple of the period).
  let lag = best
  for (let l = 6; l < best; l++) if (ac[l] >= 0.8 * ac[best] && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) { lag = l; break }
  // Refined: the peak near its largest multiple in range, divided back.
  const m = Math.floor(maxLag / lag)
  if (m >= 2) {
    let at = m * lag
    for (let l = Math.max(6, m * lag - m); l <= Math.min(maxLag, m * lag + m); l++) if (ac[l] > ac[at]) at = l
    if (ac[at] >= 0.5 * ac[lag]) return { lag: at / m, strength: ac[lag] }
  }
  return { lag, strength: ac[lag] }
}
