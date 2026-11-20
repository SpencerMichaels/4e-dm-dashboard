// Rooms on a battle map, found from the pins on it: no annotation by the DM, no machine learning. Pure (an RGBA buffer
// and its size in, polygons in image fractions out), so it runs anywhere and is tested on drawn images.
//
// 1. The grid square is measured from the period of the map's thin lines, dark or light (`estimateGrid`), and where
//    the grid is drawn is found (`griddedAt`): printed maps rule their floors only, never the paper, rock or void
//    around a building, its title or its compass. The work is then done at a scale where a square is ~32 pixels.
// 2. Floor is told from wall by colour, not brightness: each pin's floor colour is the commonest colour around it
//    (its label's white and black, a table it sits on, don't count; `floorColors`), and pins sharing a floor colour
//    form a group. For a group, a wall is any pixel far from its floor colour (`colorDistance`: hue counts in full,
//    lightness less, so grey grid lines, shading and highlights stay floor while thin walls drawn in another colour,
//    painted walls and dark ones don't), but for what stands free of the other walls (labels, furniture, pebbles), and
//    the ground: floor-coloured pixels off the grid, out to the map's edge.
// 3. A room's core: the floor farther than d from any wall, d about half a square, so a doorway a square wide closes;
//    the seed's component of that, if it is clean: it holds no other seed, doesn't reach the image's edge, covers no
//    more than `maxFraction` of the map and lies on or near the grid. As d grows (a wider opening between two pinned
//    rooms) a much smaller core is preferred (a room open to an unpinned hall).
// 4. Cores grow back over the floor by d (all at once, so a doorway is split between its rooms), then into the walls
//    by a little, so a revealed room shows its walls. A pin whose floor found no room tries the other floors.
// 5. Unkeyed areas: the floor left over, on the grid, the commonest floor's first. The closed-up components holding
//    no seed (unkeyed rooms, wide halls), grown back; then what is left (corridors a square wide, which the closing
//    shut), each at least `minSquares` squares big; kept when they are passages (`keepPassages`).
// 6. Each region's outer boundary (holes, such as a pillar, are ignored) is traced along pixel edges and simplified
//    (Douglas-Peucker), then given in fractions of the image.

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

/** Pixels per grid square at the scale the fill works at (thin walls, a few pixels wide on the map, must survive). */
const WORK_SQUARE = 32
/** The largest side worked at. */
const WORK_MAX = 1800
/** How far a pixel's colour may be from its room's floor colour (`colorDistance`) and still be floor. */
const FLOOR_TOLERANCE = 40

export function findRooms(img: RgbaImage, opts: RoomOptions): RoomResult {
  const { width: W0, height: H0 } = img
  const lum0 = luminance(img)
  const grid = opts.gridPx ?? estimateGrid(lum0, W0, H0)
  const maxDim = Math.max(W0, H0)
  let s = grid ? Math.min(1, WORK_SQUARE / grid) : Math.min(1, 1000 / maxDim)
  s = Math.min(s, WORK_MAX / maxDim)
  const W = Math.max(8, Math.round(W0 * s)), H = Math.max(8, Math.round(H0 * s))
  const px = opponent(img, W, H)
  const g = grid ? grid * (W / W0) : Math.max(W, H) / 25
  const N = W * H
  const maxPixels = (opts.maxFraction ?? 0.5) * N
  const minPixels = (opts.minSquares ?? 1.5) * g * g

  // Where the grid is drawn: a battle map's floor. The page around it (paper, rock, a title, a compass) has none.
  const ruled = grid ? griddedAt(lum0, W0, H0, grid, W, H) : null
  const offGrid = ruled ? edt(ruled, W, H) : null
  const workLines = thinLines(px.l, W, H)

  const owner = new Int32Array(N).fill(-1)
  const FIXED = -2
  for (const poly of opts.fixed ?? []) fillPolygon(poly, W, H, i => { owner[i] = FIXED })

  const seeds = opts.seeds.map((sd, k) => ({ ...sd, k, px: Math.min(W - 1, Math.max(0, Math.floor(sd.x * W))), py: Math.min(H - 1, Math.max(0, Math.floor(sd.y * H))) }))
  // Each seed's floor colour (the colour most of the floor around its pin has: not its label's, not a grid line's),
  // and the seeds grouped by it. A group's walls are whatever is not near its floor's colour.
  const candidates = seeds.map(sd => floorColors(px, W, H, sd.px, sd.py, Math.max(2, Math.round(g * 1.5)), ruled))
  // A pin on a table, a rug or a pool sees that most: of its colours common enough, the one most other pins have as
  // theirs is its floor.
  const firsts = candidates.map(c => c[0]?.color)
  const sharedBy = (c: Color, k: number) => firsts.filter((f, j) => j !== k && f && colorDistance(f, c) < FLOOR_TOLERANCE / 2).length
  const floorOf = candidates.map((c, k) => {
    if (!c.length) return colorAt(px, seeds[k].py * W + seeds[k].px)
    let best = c[0], most = sharedBy(c[0].color, k)
    for (const o of c.slice(1)) {
      if (o.weight < 0.25 * c[0].weight) continue
      const n = sharedBy(o.color, k)
      if (n > most) { best = o; most = n }
    }
    return best.color
  })
  type Group = { color: Color; members: number[]; ruled: boolean }
  const groups: Group[] = []
  for (const sd of seeds) {
    const c = floorOf[sd.k]
    const near = groups.find(gr => colorDistance(gr.color, c) < FLOOR_TOLERANCE / 2)
    if (near) near.members.push(sd.k)
    else groups.push({ color: c, members: [sd.k], ruled: false })
  }
  // A group keeps to the grid when its pins are on it (a map may draw a cave or a yard without one).
  const onGrid = (sd: { px: number; py: number }) => {
    if (!ruled) return false
    const r = Math.ceil(g)
    for (let y = Math.max(0, sd.py - r); y <= Math.min(H - 1, sd.py + r); y++)
      for (let x = Math.max(0, sd.px - r); x <= Math.min(W - 1, sd.px + r); x++) if (ruled[y * W + x]) return true
    return false
  }
  for (const gr of groups) gr.ruled = gr.members.filter(k => onGrid(seeds[k])).length * 2 >= gr.members.length

  const bfs = new Bfs(W, H)
  const regionOf = new Int32Array(seeds.length).fill(-1)
  const budget: number[] = []
  const groupOf: number[] = []
  const walls: { wall: Uint8Array; toWall: Float32Array }[] = []
  const unkeyedRegions: number[] = []
  const unkeyedPasses: { size: number; run: () => void }[] = []
  let regions = 0
  const dSteps = [0.55, 0.75, 1].map(k => k * g)

  const passColor: Color[] = []
  const fill = (group: Group, unkeyed: boolean, offGridShare = 0.25, only?: number) => {
    const filling = only === undefined ? group.members : [only]
    const holders = only === undefined ? group.members : [...group.members, only]
    const gi = walls.length
    const wall = floorWalls(px, W, H, group.color, g)
    // The ground around the buildings: floor-coloured but off the grid, out to the map's edge (or a great part of it).
    // Floor off the grid but enclosed (a small room, a courtyard's cobbles, under a rug) is still floor.
    if (group.ruled) {
      const off = OFF_GRID * OFF_GRID * g * g
      const ground = components(N, W, H, i => !wall[i] && offGrid![i] > off)
      for (let i = 0; i < N; i++) { const k = ground.label[i]; if (k >= 0 && (ground.border[k] || ground.size[k] > maxPixels / 4)) wall[i] = 1 }
    }
    // What an earlier group or the DM has is not this group's to fill.
    for (let i = 0; i < N; i++) if (owner[i] !== -1) wall[i] = 1
    const toWall = edt(wall, W, H)
    walls.push({ wall, toWall })
    const first = regions
    const newRegion = (b: number) => { const r = regions++; budget[r] = b; groupOf[r] = gi; return r }

    // Each seed on the floor: the nearest pixel within a square that is floor and not a sliver of it.
    const open = (g * 0.2) ** 2
    const onFloor = seeds.map(sd => bfs.nearest(sd.py * W + sd.px, () => true, j => toWall[j] > open, Math.ceil(g)))
    // Cores: the closed-up floor's component of each seed, the first clean one as d grows.
    const comps = dSteps.map(d => components(N, W, H, i => toWall[i] > d * d))
    // How much of each lies a square or more off the grid: none of a room (a courtyard's cobbles may hide its grid,
    // never far from where it shows), much of a leak into the ground around a building.
    const far = (i: number) => offGrid![i] > g * g
    const offIn = comps.map(c => {
      const n = new Float64Array(c.count)
      if (ruled) for (let i = 0; i < N; i++) if (c.label[i] >= 0 && far(i)) n[c.label[i]]++
      return n
    })
    // The nearest closed-up floor, within a square across anything (a pin may sit on a wall's edge).
    const nearFree = dSteps.map((d, di) => seeds.map(sd => bfs.nearest(sd.py * W + sd.px, () => true, j => comps[di].label[j] >= 0, Math.ceil(Math.max(d, g)))))
    const order: { k: number; di: number }[] = []
    for (const k of filling) {
      const clean: number[] = []
      for (let di = 0; di < dSteps.length; di++) {
        const p = nearFree[di][k]
        if (p < 0) continue
        const c = comps[di], lab = c.label[p]
        // Another pin in it: one of this floor's, or one whose very point is on it.
        const others = seeds.some(o => o.k !== k && (holders.includes(o.k)
          ? nearFree[di][o.k] >= 0 && c.label[nearFree[di][o.k]] === lab
          : c.label[o.py * W + o.px] === lab))
        if (others || c.border[lab] || c.size[lab] > maxPixels || (group.ruled && offIn[di][lab] > offGridShare * c.size[lab])) continue
        clean.push(di)
      }
      if (!clean.length) continue
      // The first clean core, unless closing a wider opening leaves the pin a much smaller room of its own (a room
      // open to a hall no pin is in, across an arch or a wide stair).
      const size = (di: number) => comps[di].size[comps[di].label[nearFree[di][k]]]
      let pick = clean[0]
      for (const di of clean) if (size(di) < SPLIT * size(clean[0]) && size(di) >= 3 * g * g && size(di) < size(pick)) pick = di
      order.push({ k, di: pick })
    }
    // Smaller cores (larger d) first, so one never takes another's.
    order.sort((a, b) => b.di - a.di)
    for (const { k, di } of order) {
      const c = comps[di], lab = c.label[nearFree[di][k]]
      const r = newRegion(Math.ceil(dSteps[di]) + 1)
      regionOf[k] = r
      for (let i = 0; i < N; i++) if (c.label[i] === lab && owner[i] === -1) owner[i] = r
    }
    // Grown back over the floor, all at once.
    growBack(owner, wall, W, H, budget, first)

    // Seeds still without a room (a closet the closing shut, a corridor's pin, two pins in one room): the leftover
    // floor's component holding them, split between them when there are several.
    const left = filling.filter(k => regionOf[k] < 0 && onFloor[k] >= 0 && owner[onFloor[k]] === -1)
    if (left.length) {
      const rest = components(N, W, H, i => !wall[i] && owner[i] === -1)
      const byComp = new Map<number, number[]>()
      for (const k of left) { const lab = rest.label[onFloor[k]]; byComp.set(lab, [...(byComp.get(lab) ?? []), k]) }
      for (const [lab, ks] of byComp) {
        if (rest.border[lab] || rest.size[lab] > maxPixels) continue
        if (group.ruled) { let off = 0; for (let i = 0; i < N; i++) if (rest.label[i] === lab && far(i)) off++; if (off > offGridShare * rest.size[lab]) continue }
        const start = regions
        for (const k of ks) { const r = newRegion(0); regionOf[k] = r; owner[onFloor[k]] = r }
        // A geodesic split: each pixel to the nearest seed through the floor.
        bfs.grow(owner, j => rest.label[j] === lab, start, regions)
      }
    }

    // Unkeyed areas: this floor where no seed reached, once every group's rooms are found.
    passColor[gi] = group.color
    if (unkeyed) unkeyedPasses.push({ size: group.members.length, run: () => {
      // A floor of fewer pins leaves what looks more like a commoner floor to that one (whose pass came first): a
      // courtyard's earth-coloured floor would take the closets and walls of a grey-floored wing.
      const uw = wall.slice()
      const commoner = groups.filter(o => o.members.length > group.members.length).map(o => o.color)
      if (commoner.length) for (let i = 0; i < N; i++) {
        if (uw[i]) continue
        const c = colorAt(px, i), d = colorDistance(c, group.color)
        if (commoner.some(o => colorDistance(c, o) < d)) uw[i] = 1
      }
      const utw = commoner.length ? edt(uw, W, H) : toWall
      // The closed-up floor no pin reached.
      const d0 = dSteps[0]
      const c0 = components(N, W, H, i => utw[i] > d0 * d0)
      const owned = new Uint8Array(c0.count), seeded = new Uint8Array(c0.count)
      for (let i = 0; i < N; i++) if (c0.label[i] >= 0 && owner[i] !== -1) owned[c0.label[i]] = 1
      for (const sd of seeds) { const p = nearFree[0][sd.k]; if (p >= 0 && c0.label[p] >= 0) seeded[c0.label[p]] = 1 }
      const coreOf = new Int32Array(c0.count).fill(-1)
      const firstHall = regions
      for (let lab = 0; lab < c0.count; lab++) {
        if (owned[lab] || seeded[lab] || c0.border[lab] || c0.size[lab] > maxPixels || c0.size[lab] < minPixels * 0.25) continue
        coreOf[lab] = newRegion(Math.ceil(dSteps[0]) + 1)
        unkeyedRegions.push(coreOf[lab])
      }
      for (let i = 0; i < N; i++) { const lab = c0.label[i]; if (lab >= 0 && coreOf[lab] >= 0 && owner[i] === -1) owner[i] = coreOf[lab] }
      if (regions > firstHall) growBack(owner, uw, W, H, budget, firstHall)
      // What is left, closed a little (a window or an arrow slit in a wall, narrower than a corridor, doesn't join
      // the floor on its two sides), grown back.
      const narrow = 0.3 * g
      const rest = components(N, W, H, i => utw[i] > narrow * narrow && owner[i] === -1)
      const regionOfRest = new Int32Array(rest.count).fill(-1)
      const firstRest = regions
      for (let lab = 0; lab < rest.count; lab++) {
        if (rest.border[lab] || rest.size[lab] > maxPixels || rest.size[lab] < minPixels * 0.25) continue
        regionOfRest[lab] = newRegion(Math.ceil(narrow) + 1)
        unkeyedRegions.push(regionOfRest[lab])
      }
      for (let i = 0; i < N; i++) { const lab = rest.label[i]; if (lab >= 0 && regionOfRest[lab] >= 0) owner[i] = regionOfRest[lab] }
      if (regions > firstRest) growBack(owner, uw, W, H, budget, firstRest)
    } })
  }
  for (const group of groups) fill(group, !!opts.unkeyed)
  // A pin whose floor colour found no room (it sits on a rug, a table, a pool) tries the other floors, the commonest
  // first, held to the grid more strictly (another floor's colour may be the ground's).
  const bySize = groups.slice().sort((a, b) => b.members.length - a.members.length)
  for (const sd of seeds) {
    if (regionOf[sd.k] >= 0) continue
    for (const group of bySize) {
      if (group.members.includes(sd.k)) continue
      fill(group, false, 0.1, sd.k)
      if (regionOf[sd.k] >= 0) break
    }
  }
  // The floors of most pins first: a passage is the commonest floor's before a floor of one pin whose colour is
  // close to much else (a courtyard's earth).
  for (const pass of unkeyedPasses.sort((a, b) => b.size - a.size)) pass.run()
  if (unkeyedRegions.length) keepPassages()

  /**
   * Unkeyed areas are kept when they are passages: on the grid, with a grid of their own, of their own floor's colour,
   * at least a little wide, and reached from a room of the same floor, or from a passage that is, across no more than
   * a wall (the paper around a building, a compass or a title drawn with straight lines are none).
   */
  function keepPassages() {
    const count = new Float64Array(regions), onGrid = new Float64Array(regions), widest = new Float64Array(regions)
    // The grid less its spill past the floor's edge (a fifth of a square).
    const intoGrid = ruled ? edt(invert(ruled), W, H) : null
    const spill = (0.2 * g) ** 2
    for (let i = 0; i < N; i++) {
      const r = owner[i]
      if (r < 0) continue
      count[r]++
      if (intoGrid && intoGrid[i] > spill) onGrid[r]++
      const tw = walls[groupOf[r]].toWall[i]
      if (tw > widest[r]) widest[r] = tw
    }
    // Its own grid: its thin lines, folded by the grid's period, pile up at one phase across or down.
    const nb = Math.max(1, Math.round(g))
    const fx = new Float64Array(regions * nb), fy = new Float64Array(regions * nb)
    if (ruled) {
      for (let i = 0; i < N; i++) {
        const r = owner[i]
        if (r < 0 || !(workLines.across[i] || workLines.down[i])) continue
        const x = i % W, y = (i - x) / W
        if (workLines.across[i]) fx[r * nb + Math.floor(x % g) % nb]++
        if (workLines.down[i]) fy[r * nb + Math.floor(y % g) % nb]++
      }
    }
    const drawn = (f: Float64Array, r: number) => {
      let best = 0
      for (let k = 0; k < nb; k++) best = Math.max(best, f[r * nb + (k + nb - 1) % nb] + f[r * nb + k] + f[r * nb + (k + 1) % nb])
      return best / (count[r] / g)
    }
    const gridded = (r: number) => !ruled || Math.max(drawn(fx, r), drawn(fy, r)) >= 0.4
    // Its floor is its own floor's colour, not another's (which that floor's pass would have found).
    const sum = new Float64Array(regions * 3)
    for (let i = 0; i < N; i++) { const r = owner[i]; if (r >= 0) { sum[3 * r] += px.l[i]; sum[3 * r + 1] += px.a[i]; sum[3 * r + 2] += px.b[i] } }
    const mean = (r: number): Color => ({ l: sum[3 * r] / count[r], a: sum[3 * r + 1] / count[r], b: sum[3 * r + 2] / count[r] })
    const ownFloor = (r: number) => { const m = mean(r), d = colorDistance(m, passColor[groupOf[r]]); return passColor.every(c => colorDistance(m, c) >= d) }
    const candidate = new Set(unkeyedRegions.filter(r => count[r] && (!ruled || onGrid[r] * 4 >= count[r]) && gridded(r) && ownFloor(r) && widest[r] >= (0.35 * g) ** 2))
    const kept = new Uint8Array(regions)
    for (let r = 0; r < regions; r++) if (!unkeyedRegions.includes(r)) kept[r] = 1
    // By floor: a passage has the floor of the rooms it leads to (another floor's colour may match the ground).
    const reach = Math.ceil(0.6 * g)
    const leadsTo = (r: number) => {
      const own = mean(r)
      const b = boxes0[r]
      if (!b) return false
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
        const i = y * W + x
        if (owner[i] !== r) continue
        // Its edge only.
        if (x > 0 && x < W - 1 && y > 0 && y < H - 1 && owner[i - 1] === r && owner[i + 1] === r && owner[i - W] === r && owner[i + W] === r) continue
        for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
          const nx = x + dx, ny = y + dy
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || dx * dx + dy * dy > reach * reach) continue
          const q = owner[ny * W + nx]
          if (q >= 0 && q !== r && kept[q] && colorDistance(own, mean(q)) < FLOOR_TOLERANCE) return true
        }
      }
      return false
    }
    const boxes0 = regionBoxes(owner, W, regions)
    for (let changed = true; changed;) {
      changed = false
      for (const r of candidate) if (leadsTo(r)) { kept[r] = 1; candidate.delete(r); changed = true }
    }
    for (let i = 0; i < N; i++) if (owner[i] >= 0 && unkeyedRegions.includes(owner[i]) && !kept[owner[i]]) owner[i] = -1
    const keptUnkeyed = unkeyedRegions.filter(r => kept[r])
    unkeyedRegions.length = 0
    unkeyedRegions.push(...keptUnkeyed)
  }

  // Outlines, each region taking a little of the walls around it.
  const boxes = regionBoxes(owner, W, regions)
  const halo = Math.max(1, Math.round(g * 0.3))
  const outline = (r: number): { points: Pt[]; at: Pt; pixels: number } | null => {
    const b = boxes[r]
    if (!b) return null
    const { wall, toWall } = walls[groupOf[r]]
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
          const i = (ny + y0) * W + nx + x0
          if (mask[m] || !wall[i] || owner[i] >= 0) continue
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

/** A colour as luminance and two opponent channels (red-green, yellow-blue), each 0-255-ish. */
export interface Color { l: number; a: number; b: number }
interface Opponent { l: Float32Array; a: Float32Array; b: Float32Array }

/**
 * How different a pixel's colour `p` looks from a floor's `q`: hue counts in full, lightness at half when darker and a
 * quarter when lighter (a floor darkens towards its walls and under painted shadows, has light streaks and highlights,
 * grid lines a little lighter or darker), so a thin wall drawn in another colour stands out where a grid line does not.
 */
export function colorDistance(p: Color, q: Color): number {
  const dl = (p.l - q.l) * (p.l > q.l ? 0.25 : 0.5), da = p.a - q.a, db = p.b - q.b
  return Math.sqrt(dl * dl + da * da + db * db)
}

/** The image area-averaged to w x h, as opponent colours (a transparent pixel as if on black). */
function opponent(img: RgbaImage, w: number, h: number): Opponent {
  const { data, width: w0, height: h0 } = img
  const r = new Float32Array(w * h), gr = new Float32Array(w * h), bl = new Float32Array(w * h), count = new Float32Array(w * h)
  const xs = new Int32Array(w0)
  for (let x = 0; x < w0; x++) xs[x] = Math.min(w - 1, Math.floor(x * w / w0))
  for (let y = 0; y < h0; y++) {
    const row = Math.min(h - 1, Math.floor(y * h / h0)) * w
    for (let x = 0; x < w0; x++) {
      const i = row + xs[x], j = 4 * (y * w0 + x), al = data[j + 3] / 255
      r[i] += data[j] * al; gr[i] += data[j + 1] * al; bl[i] += data[j + 2] * al; count[i]++
    }
  }
  const out: Opponent = { l: new Float32Array(w * h), a: new Float32Array(w * h), b: new Float32Array(w * h) }
  for (let i = 0; i < w * h; i++) {
    const n = count[i] || 1, R = r[i] / n, G = gr[i] / n, B = bl[i] / n
    out.l[i] = 0.299 * R + 0.587 * G + 0.114 * B
    out.a[i] = R - G
    out.b[i] = (R + G) / 2 - B
  }
  return out
}

const colorAt = (px: Opponent, i: number): Color => ({ l: px.l[i], a: px.a[i], b: px.b[i] })

/**
 * The floor's colour around a point: the commonest colour (a coarse histogram's fullest bin, weighted, refined by a
 * mean shift) of the pixels within `radius`, so the room's label, its grid lines and what stands on the floor don't
 * count.
 */
/**
 * The commonest colours around a point, most common first, each with its weight: a coarse histogram's fullest bin,
 * refined by a mean shift, then the next among the pixels not near it, up to three.
 */
function floorColors(px: Opponent, W: number, H: number, cx: number, cy: number, radius: number, ruled?: Uint8Array | null): { color: Color; weight: number }[] {
  const idx: number[] = []
  const step = Math.max(1, Math.floor(radius / 40))
  for (let y = Math.max(0, cy - radius); y <= Math.min(H - 1, cy + radius); y += step)
    for (let x = Math.max(0, cx - radius); x <= Math.min(W - 1, cx + radius); x += step) idx.push(y * W + x)
  const BIN = 12
  const key = (i: number) => (Math.round(px.l[i] / (2 * BIN)) * 1024 + Math.round(px.a[i] / BIN) + 512) * 1024 + Math.round(px.b[i] / BIN) + 512
  // Nearer pixels weigh more (the pin is in its room; a small room's walls, or the ground around it, fill the rest
  // of the window), pixels on the grid more again, and the room label's white and black weigh nothing.
  const sigma2 = 2 * (radius / 2) ** 2
  const weight = idx.map(i => {
    const l = px.l[i], chroma = Math.abs(px.a[i]) + Math.abs(px.b[i])
    if ((l > 230 || l < 35) && chroma < 24) return 0
    const x = i % W, y = (i - x) / W
    return Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / sigma2) * (ruled?.[i] ? 4 : 1)
  })
  const out: { color: Color; weight: number }[] = []
  for (let mode = 0; mode < 3; mode++) {
    const bins = new Map<number, number>()
    let bestKey = 0, bestN = 0
    idx.forEach((i, j) => { if (!weight[j]) return; const k = key(i), n = (bins.get(k) ?? 0) + weight[j]; bins.set(k, n); if (n > bestN) { bestN = n; bestKey = k } })
    if (!bestN) break
    let n0 = 0, l0 = 0, a0 = 0, b0 = 0
    idx.forEach((i, j) => { if (weight[j] && key(i) === bestKey) { n0++; l0 += px.l[i]; a0 += px.a[i]; b0 += px.b[i] } })
    let c: Color = { l: l0 / n0, a: a0 / n0, b: b0 / n0 }
    for (let it = 0; it < 8; it++) {
      let n = 0, l = 0, a = 0, b = 0
      idx.forEach((i, j) => {
        if (!weight[j]) return
        const q = colorAt(px, i)
        if (colorDistance(q, c) > FLOOR_TOLERANCE / 2) return
        n++; l += q.l; a += q.a; b += q.b
      })
      if (!n) break
      const next = { l: l / n, a: a / n, b: b / n }
      const done = colorDistance(next, c) < 0.5
      c = next
      if (done) break
    }
    let total = 0
    idx.forEach((i, j) => { if (weight[j] && colorDistance(colorAt(px, i), c) <= FLOOR_TOLERANCE / 2) { total += weight[j]; weight[j] = 0 } })
    out.push({ color: c, weight: total })
  }
  return out
}

/**
 * Where the grid is drawn, per pixel of a w x h copy. Around each point (every half square), the thin lines
 * (`thinLines`) of the window two squares across must form parallel lines a period apart, across or down (whatever
 * their phase: a map's parts may be printed off each other's grid; a corridor a square wide shows only the lines
 * across it), passing either side of the point (`ruledBy`). Paper, rock and other textures have thin lines too, but
 * not so.
 */
export function griddedAt(lum: Float32Array, w0: number, h0: number, p: number, w: number, h: number): Uint8Array {
  const { across, down } = thinLines(lum, w0, h0)
  const step = Math.max(2, Math.round(p / 2))
  const nx = Math.ceil(w0 / step), ny = Math.ceil(h0 / step)
  const score = new Uint8Array(nx * ny)
  const profile = new Float64Array(2 * Math.ceil(p) + 4)
  // The lines' profile across a window: how many of its pixels in each column (or row) are on a line.
  const profileOf = (m: Uint8Array, cx: number, cy: number, R: number, vertical: boolean) => {
    const x0 = Math.max(0, cx - R), x1 = Math.min(w0, cx + R), y0 = Math.max(0, cy - R), y1 = Math.min(h0, cy + R)
    const n = vertical ? x1 - x0 : y1 - y0, len = vertical ? y1 - y0 : x1 - x0
    profile.fill(0, 0, n)
    for (let y = y0; y < y1; y++) {
      const row = y * w0
      for (let x = x0; x < x1; x++) if (m[row + x]) profile[vertical ? x - x0 : y - y0]++
    }
    return { n, len }
  }
  const at = (n: number, t: number) => { const k = Math.round(t); let v = 0; for (let d = -1; d <= 1; d++) if (k + d >= 0 && k + d < n) v = Math.max(v, profile[k + d]); return v }
  // Lines running down (`vertical`, from `across`) or across: at the best phase, two or three parallel lines a period
  // apart, each well drawn through the window (one straight line, a compass's or a frame's, is no grid), and the two
  // either side of the point drawn right by it (so the grid ends at the floor's edge, not a square past it).
  const ruledBy = (m: Uint8Array, cx: number, cy: number, vertical: boolean) => {
    const R = Math.round(p)
    const { n, len } = profileOf(m, cx, cy, R, vertical)
    if (n < p + 2 || !len) return false
    let best = 0, phase = 0
    for (let t = 0; t < p; t++) {
      let least = Infinity
      for (let u = t; u < n; u += p) least = Math.min(least, at(n, u))
      if (least > best) { best = least; phase = t }
    }
    if (best / len < GRID_EVIDENCE) return false
    const start = vertical ? Math.max(0, cx - R) : Math.max(0, cy - R)
    const c = (vertical ? cx : cy) - start
    const before = phase + Math.floor((c - phase) / p) * p, after = before + p
    if (before < 0 || after >= n) return false
    const half = Math.max(1, Math.round(p / 4))
    const drawnBy = (u: number) => {
      const k = start + Math.round(u)
      let hit = 0, all = 0
      for (let s = -half; s <= half; s++) {
        const along = (vertical ? cy : cx) + s
        if (along < 0 || along >= (vertical ? h0 : w0)) continue
        all++
        for (let d = -1; d <= 1; d++) {
          const q = k + d
          if (q < 0 || q >= (vertical ? w0 : h0)) continue
          if (m[vertical ? along * w0 + q : q * w0 + along]) { hit++; break }
        }
      }
      return all > 0 && hit >= 0.4 * all
    }
    return drawnBy(before) && drawnBy(after)
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = Math.round((i + 0.5) * step), cy = Math.round((j + 0.5) * step)
    score[j * nx + i] = ruledBy(across, cx, cy, true) || ruledBy(down, cx, cy, false) ? 1 : 0
  }
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const j = Math.min(ny - 1, Math.floor((y + 0.5) * h0 / h / step))
    for (let x = 0; x < w; x++) out[y * w + x] = score[j * nx + Math.min(nx - 1, Math.floor((x + 0.5) * w0 / w / step))]
  }
  return out
}

/** A room found with a wider closing is kept when it is under this share of the one the narrowest closing found. */
const SPLIT = 0.4

/** How far off the grid the ground around the buildings begins, in squares. */
const OFF_GRID = 0.75

/** How much of a window's grid must show (0-1) for it to count as ruled. */
const GRID_EVIDENCE = 0.3

/**
 * The thin lines of a luminance image: pixels darker, or lighter, by more than a little than both pixels two away,
 * left and right (`across`: part of a line running down) or above and below (`down`: a line running across).
 */
function thinLines(lum: Float32Array, w: number, h: number) {
  const DELTA = 10
  const across = new Uint8Array(w * h), down = new Uint8Array(w * h)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, v = lum[i]
      const l = lum[i - 2], r = lum[i + 2], u = lum[i - 2 * w], d = lum[i + 2 * w]
      if ((v < l - DELTA && v < r - DELTA) || (v > l + DELTA && v > r + DELTA)) across[i] = 1
      if ((v < u - DELTA && v < d - DELTA) || (v > u + DELTA && v > d + DELTA)) down[i] = 1
    }
  }
  return { across, down }
}

/**
 * The walls for a floor colour: every pixel not near it, but for what stands free of the other walls (a room's label,
 * furniture, a rug, a stain, pebbles), up to `FREE_STANDING` squares across: a room's area takes those in.
 */
function floorWalls(px: Opponent, W: number, H: number, floor: Color, g: number): Uint8Array {
  const N = W * H
  const wall = new Uint8Array(N)
  for (let i = 0; i < N; i++) wall[i] = colorDistance(colorAt(px, i), floor) > FLOOR_TOLERANCE ? 1 : 0
  const c = components(N, W, H, i => wall[i] === 1)
  const box = new Int32Array(c.count * 4)
  for (let k = 0; k < c.count; k++) { box[4 * k] = W; box[4 * k + 1] = H; box[4 * k + 2] = -1; box[4 * k + 3] = -1 }
  for (let i = 0; i < N; i++) {
    const k = c.label[i]
    if (k < 0) continue
    const x = i % W, y = (i - x) / W
    if (x < box[4 * k]) box[4 * k] = x
    if (y < box[4 * k + 1]) box[4 * k + 1] = y
    if (x > box[4 * k + 2]) box[4 * k + 2] = x
    if (y > box[4 * k + 3]) box[4 * k + 3] = y
  }
  // Small things, and bigger solid ones (a long table, a bed, a wagon), never a frame of walls.
  const free = new Uint8Array(c.count)
  for (let k = 0; k < c.count; k++) {
    const bw = box[4 * k + 2] - box[4 * k] + 1, bh = box[4 * k + 3] - box[4 * k + 1] + 1
    const across = Math.max(bw, bh) / g
    free[k] = !c.border[k] && (across < FREE_STANDING || (across < FREE_STANDING_SOLID && c.size[k] >= 0.5 * bw * bh)) ? 1 : 0
  }
  for (let i = 0; i < N; i++) if (wall[i] && free[c.label[i]]) wall[i] = 0
  return wall
}

/** The largest thing standing free of the walls that a room takes in, in squares across; solid, the largest of all. */
const FREE_STANDING = 2.5
const FREE_STANDING_SOLID = 6

const round4 = (n: number) => Math.round(n * 10000) / 10000

/** Luminance 0-255 (Rec. 601), a transparent pixel as if on black. */
export function luminance(img: RgbaImage): Float32Array {
  const { data, width, height } = img
  const out = new Float32Array(width * height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]) * (data[j + 3] / 255)
  return out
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
 * A map's grid square in pixels, from the period of its thin lines (a pixel darker, or lighter, than both pixels two
 * away across the line: grids are drawn dark on light floors and light on dark ones), counted per column and per row;
 * null when none shows a clear period.
 */
export function estimateGrid(lum: Float32Array, w: number, h: number): number | null {
  const DELTA = 10
  const darkCols = new Float64Array(w), darkRows = new Float64Array(h), lightCols = new Float64Array(w), lightRows = new Float64Array(h)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, v = lum[i]
      const l = lum[i - 2], r = lum[i + 2], u = lum[i - 2 * w], d = lum[i + 2 * w]
      if (v < l - DELTA && v < r - DELTA) darkCols[x]++
      else if (v > l + DELTA && v > r + DELTA) lightCols[x]++
      if (v < u - DELTA && v < d - DELTA) darkRows[y]++
      else if (v > u + DELTA && v > d + DELTA) lightRows[y]++
    }
  }
  // A grid's columns and rows share their period; a texture's seldom do.
  const both = (cols: Float64Array, rows: Float64Array) => {
    const a = period(cols), b = period(rows)
    if (a && b) {
      if (Math.abs(a.lag - b.lag) / Math.max(a.lag, b.lag) < 0.1) return { lag: (a.lag + b.lag) / 2, strength: (a.strength + b.strength) / 2, agree: true }
      return { ...(a.strength >= b.strength ? a : b), agree: false }
    }
    const one = a ?? b
    return one && { ...one, agree: false }
  }
  const found = [both(darkCols, darkRows), both(lightCols, lightRows)].filter(f => !!f)
  found.sort((p, q) => Number(q.agree) - Number(p.agree) || q.strength - p.strength)
  return found[0]?.lag ?? null
}

/** The shortest grid square looked for, in pixels (finer periods are a texture's: planks, hatching, paper). */
const MIN_LAG = 10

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
  for (let lag = MIN_LAG; lag <= maxLag; lag++) if (ac[lag] > ac[best] || !best) best = lag
  if (!best || ac[best] < 0.2) return null
  // The shortest local peak nearly as strong (the strongest may be a multiple of the period).
  let lag = best
  for (let l = MIN_LAG; l < best; l++) if (ac[l] >= 0.8 * ac[best] && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) { lag = l; break }
  // Refined: the peak near its largest multiple in range, divided back.
  const m = Math.floor(maxLag / lag)
  if (m >= 2) {
    let at = m * lag
    for (let l = Math.max(MIN_LAG, m * lag - m); l <= Math.min(maxLag, m * lag + m); l++) if (ac[l] > ac[at]) at = l
    if (ac[at] >= 0.5 * ac[lag]) return { lag: at / m, strength: ac[lag] }
  }
  return { lag, strength: ac[lag] }
}
