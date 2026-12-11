// Rooms on a battle map, found from the pins on it: no annotation by the DM, no machine learning. Pure (an RGBA buffer
// and its size in, sets of grid squares out, @common/map-grid), so it runs anywhere and is tested on drawn images.
//
// 1. The grid (`fitGrid`, unless the DM's is given): its square measured from the period of the map's thin lines,
//    dark or light (`estimateGrid`), checked against the lattice its straight lines make (`checkedPeriod`: a texture
//    finer than the grid, or tiles two squares wide, is no grid); where it is drawn (`griddedAt`: printed maps rule
//    their floors only, never the paper, rock or void around a building, its title or its compass); and each ruled
//    panel's lattice fitted to its lines (size and offset), panels on one lattice joined, the others kept as regions (a
//    house's floors printed off each other's grid). The work is then done at a scale where a square is ~32 pixels.
// 2. Floor is told from wall by colour, not brightness: each pin's floor colour is the commonest colour around it
//    (its label's white and black, a table it sits on, don't count; `floorColors`), and pins sharing a floor colour
//    form a group. For a group, a wall is any pixel far from its floor colour (`colorDistance`: hue counts in full,
//    lightness less, so grey grid lines, shading and highlights stay floor while thin walls drawn in another colour,
//    painted walls and dark ones don't), but for what stands free of the other walls (labels, furniture, pebbles), and
//    the ground: floor-coloured pixels off the grid, out to the map's edge. The label under a pin is floor; door bars
//    (`doorBars`) are walls.
// 3. A room's core: the floor farther than d from any wall, d about half a square, so a doorway a square wide closes;
//    the seed's component of that, if it is clean: it holds no other seed, doesn't reach the image's edge, covers no
//    more than `maxFraction` of the map and lies on or near the grid. As d grows (a wider opening between two pinned
//    rooms) a much smaller core is preferred (a room open to an unpinned hall). A place may have several seeds (its
//    key names several rooms): it gets every one's room.
// 4. Cores grow back over the floor by d (all at once, so a doorway is split between its rooms). A pin whose floor
//    found no room tries the other floors.
// 5. Unkeyed areas: the floor left over, on the grid, the commonest floor's first. The closed-up components holding
//    no seed (unkeyed rooms, wide halls), grown back; then what is left (corridors a square wide, which the closing
//    shut), each at least `minSquares` squares big; kept when they are passages (`keepPassages`), then the pieces
//    of one hallway joined where they meet across open floor (`joinPassages`). Small pockets opening onto one place
//    alone join it (`joinPockets`: cells off a corridor, closets), and so do a room's alcove or corridor open to it
//    alone up to a door, and a larger dead end open to it wider than a doorway. Slivers no one has that touch one
//    region alone are its (`fillCorners`: an acute corner's tip).
// 6. Each square of the grid goes to the place holding most of it, if a third of it or more is floor (a square cut by
//    a diagonal or curved wall has half its floor or less; a square mostly wall is nobody's), so the pixel regions
//    become sets of squares, one place at most to a square.
// 7. A square left out between squares of one area, open to them on two sides (opposite: a hallway's square between
//    two of its pieces; or at a corner: the tip of a diagonal wall's corner), a fifth floor or more, is that area's; one
//    between two passages joins them, and passages meeting along an open side are one (`joinSquares`).
// 8. The open sides between squares of two areas (`openings`): the floor crosses the side through a doorway or a door
//    bar over a quarter square or more; never through a wall. They say which areas open into which (@common/map-exits).

import { cellBox, cellKey, cellOfKey, cellOwnedByLattice, latticeOf, regionAt, type Cell, type GridLattice, type GridRegion, type MapGrid } from './map-grid'

export interface RgbaImage { data: Uint8ClampedArray | Uint8Array; width: number; height: number }
export interface Pt { x: number; y: number }
/** A point to fill from: its place's id and its point, 0-1 of the image (unrotated, as `mapPos`); a place may have several (its pin and its `mapSeeds`). */
export interface Seed { id: string; x: number; y: number }

export interface RoomOptions {
  seeds: readonly Seed[]
  /** Squares already decided (the other rooms and the DM's blocks, when Add a room part fills one room): taken as they are, never filled into. */
  fixed?: readonly Cell[]
  /** Find the unkeyed areas too (the floor no seed reached). */
  unkeyed?: boolean
  /** The map's grid, when known (the DM's); else it is fitted (`fitGrid`). */
  grid?: MapGrid
  /** The most of the map one area may cover (0-1). */
  maxFraction?: number
  /** The smallest unkeyed area, in grid squares. */
  minSquares?: number
}

export interface RoomResult {
  /** Each seed's squares, or null: none found, or rejected (a leak, too big). */
  rooms: Map<string, Cell[] | null>
  /** The unkeyed areas, each with a point (0-1 of the image) at a square near its middle (for its pin). */
  unkeyed: { cells: Cell[]; at: Pt }[]
  /** The grid fitted (or given); null when none was found (then nothing is). */
  grid: MapGrid | null
  /**
   * The open sides between squares of two areas found (a doorway, a door bar): `right`, squares whose right side is
   * open into another area's square; `down`, whose bottom side is (@common/map-exits).
   */
  openings: { right: Cell[]; down: Cell[] }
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
  const mapGrid = opts.grid ?? fitGrid(img, lum0)
  if (!mapGrid) return { rooms: new Map(opts.seeds.map(s => [s.id, null])), unkeyed: [], grid: null, openings: { right: [], down: [] } }
  const grid = mapGrid.size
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
  // The squares with no grid drawn on them: rock or ground between a building's walls (`unlinedSquares`).
  const unlined = grid ? unlinedSquares(workLines, W, H, mapGrid, W / W0, H / H0) : null
  // The ground's colours: the commonest well off the grid (paper, rock, void), each a tenth of it or more.
  const grounds: Color[] = []
  if (offGrid) {
    const idx: number[] = []
    const step = Math.max(1, Math.round(Math.sqrt(N / 40000)))
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (offGrid[y * W + x] > (1.5 * g) ** 2) idx.push(y * W + x)
    if (idx.length >= 4 * g * g / (step * step)) {
      const modes = commonColors(px, idx, idx.map(() => 1))
      for (const m of modes) if (m.weight >= 0.1 * idx.length) grounds.push(m.color)
    }
  }

  const owner = new Int32Array(N).fill(-1)
  const FIXED = -2
  const sx = W / W0, sy = H / H0
  // The work pixels whose centres are in a square.
  const pixelsOf = (cell: Cell, each: (i: number) => void) => {
    const b = cellBox(mapGrid, cell)
    const x0 = Math.max(0, Math.ceil(b.x0 * sx - 0.5)), x1 = Math.min(W - 1, Math.ceil(b.x1 * sx - 0.5) - 1)
    const y0 = Math.max(0, Math.ceil(b.y0 * sy - 0.5)), y1 = Math.min(H - 1, Math.ceil(b.y1 * sy - 0.5) - 1)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) each(y * W + x)
  }
  for (const cell of opts.fixed ?? []) pixelsOf(cell, i => { owner[i] = FIXED })

  // The seeds in an order of their own (by place, then point), so what is found never depends on the order the places
  // came in (the DM's House of Night came out differently listed by key or by file: its floor's colour was the first
  // pin's, 2026-12-11).
  const seeds = [...opts.seeds].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0) || p.x - q.x || p.y - q.y).map((sd, k) => ({ ...sd, k, px: Math.min(W - 1, Math.max(0, Math.floor(sd.x * W))), py: Math.min(H - 1, Math.max(0, Math.floor(sd.y * H))) }))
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
  // The floor colour most pins share leads its group, the lightest of those: the floor in full light, its darker
  // shades the walls' side of it (never merely the first pin's: a pin on a darker floor made the House of Night's faint
  // wall lines floor, and its dining room took the hallway round it, 2026-12-11).
  const near = (c: Color, o: Color) => colorDistance(o, c) < FLOOR_TOLERANCE / 2 && colorDistance(c, o) < FLOOR_TOLERANCE / 2
  const shared = floorOf.map(c => floorOf.filter(o => near(c, o)).length)
  const leading = seeds.slice().sort((p, q) => shared[q.k] - shared[p.k] || floorOf[q.k].l - floorOf[p.k].l || p.k - q.k)
  for (const sd of leading) {
    const c = floorOf[sd.k]
    const into = groups.find(gr => colorDistance(gr.color, c) < FLOOR_TOLERANCE / 2)
    if (into) into.members.push(sd.k)
    else groups.push({ color: c, members: [sd.k], ruled: false })
  }
  for (const gr of groups) gr.members.sort((p, q) => p - q)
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
  // Door bars lie along the grid's lines, as walls do (a label's 1 seldom does).
  const onLine = (x: number, y: number, horizontal: boolean) => {
    const p = { x: x / sx, y: y / sy }
    const l = latticeOf(mapGrid, regionAt(mapGrid, p))
    const v = horizontal ? (p.y - l.y) / l.size : (p.x - l.x) / l.size
    return Math.abs(v - Math.round(v)) <= 0.25
  }
  const doors = doorBars(px, W, H, g, false, onLine)
  // A label as books print them: white letters, outlined in black. Its black is only what borders its white (a wall
  // as dark is never taken for it).
  const white = (i: number) => !doors[i] && Math.abs(px.a[i]) + Math.abs(px.b[i]) < 40 && px.l[i] > 200
  const nearWhite = (() => {
    const m = new Uint8Array(W * H)
    for (let i = 0; i < W * H; i++) if (white(i)) m[i] = 1
    const d = edt(m, W, H), r2 = Math.max(2, 0.12 * g) ** 2
    return (i: number) => d[i] <= r2
  })()
  const labelInk = (i: number) => white(i) || (!doors[i] && nearWhite(i) && Math.abs(px.a[i]) + Math.abs(px.b[i]) < 40 && px.l[i] < 60)
  const clearLabel = (wall: Uint8Array, cx: number, cy: number) => {
    const R = Math.ceil(0.8 * g)
    let start = -1
    for (let r = 0; r <= Math.ceil(0.2 * g) && start < 0; r++)
      for (let dy = -r; dy <= r && start < 0; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, y = cy + dy
        if (x >= 0 && y >= 0 && x < W && y < H && labelInk(y * W + x)) { start = y * W + x; break }
      }
    if (start < 0) return
    const stack = [start], seen = new Set([start])
    while (stack.length) {
      const j = stack.pop()!
      wall[j] = 0
      const x = j % W, y = (j - x) / W
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || (nx - cx) ** 2 + (ny - cy) ** 2 > R * R) continue
        const m = ny * W + nx
        if (!seen.has(m) && labelInk(m)) { seen.add(m); stack.push(m) }
      }
    }
  }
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
    // A room's label under a pin is floor, even where it touches a wall (a corridor's label filling it): its white and
    // black, joined to the pin's spot, within most of a square of it; never a door bar.
    for (const sd of seeds) clearLabel(wall, sd.px, sd.py)
    // A door divides the floor as a wall does (a pocket's opening may pass through one, `joinPockets`).
    for (let i = 0; i < N; i++) if (doors[i]) wall[i] = 1
    // The ground around the buildings: floor-coloured but off the grid, out to the map's edge (or a great part of it).
    // Floor off the grid but enclosed (a small room, a courtyard's cobbles, under a rug) is still floor.
    if (group.ruled) {
      const off = OFF_GRID * OFF_GRID * g * g
      const ground = components(N, W, H, i => !wall[i] && offGrid![i] > off)
      const isGround = new Uint8Array(N)
      for (let i = 0; i < N; i++) { const k = ground.label[i]; if (k >= 0 && (ground.border[k] || ground.size[k] > maxPixels / 4)) wall[i] = isGround[i] = 1 }
      // Off the grid, what is nearer a ground colour than the floor's and joins the ground is ground too, up to the
      // building: rock a little darker than the floor, past a thin wall the work scale blurs (House of Night's
      // basement, 2026-11-20).
      const unlike = grounds.filter(c => evenDistance(c, group.color) >= FLOOR_TOLERANCE / 2)
      if (unlike.length) {
        const like = (i: number) => { const c = colorAt(px, i), e = evenDistance(c, group.color); return unlike.some(o => evenDistance(c, o) < e) }
        const near = components(N, W, H, i => !wall[i] && !ruled![i] && like(i))
        const joins = new Uint8Array(near.count)
        for (let i = 0; i < N; i++) {
          const k = near.label[i]
          if (k < 0 || joins[k]) continue
          const x = i % W
          if (near.border[k] || (x > 0 && isGround[i - 1]) || (x < W - 1 && isGround[i + 1]) || (i >= W && isGround[i - W]) || (i + W < N && isGround[i + W])) joins[k] = 1
        }
        for (let i = 0; i < N; i++) if (near.label[i] >= 0 && joins[near.label[i]]) wall[i] = 1
        // On the grid too, a square with no grid drawn on it is no floor where its colour is nearer the ground's: the
        // rock between a cellar's corridors, the ground in a courtyard between a building's wings, both inside lines
        // the window of `griddedAt` takes for the grid (Plague House cellar, Harrowstone dungeon, 2026-11-20).
        // Square by square: most of it the ground's colour (a cave floor's speckles and shadows are not), unless it
        // joins a pin's square through squares mostly of that colour: a floor the ground's colour (a courtyard's
        // cobbles hiding its grid, the House of Night's G12; its paper-coloured G11). The rock beside a corridor is
        // not the corridor's colour. A few squares of it away from the ground with no walls drawn round them are a
        // shadow on a cave's floor (Uskroth's tomb); rock between a cellar's corridors has its walls.
        const { square, bare, cells, find, lined } = unlined!
        const likeIn = new Float64Array(bare.length), all = new Float64Array(bare.length)
        for (let i = 0; i < N; i++) { const k = square[i]; all[k]++; if (!wall[i] && like(i)) likeIn[k]++ }
        const groundLike = (k: number) => likeIn[k] > PIN_GROUND_SHARE * all[k]
        // The squares beside one, with the edge between them (left, right, top, bottom) on each side.
        const beside = (k: number) => {
          const r = cells[3 * k], c = cells[3 * k + 1], row = cells[3 * k + 2]
          return ([[-1, 0, 0, 1], [1, 0, 1, 0], [0, -1, 2, 3], [0, 1, 3, 2]] as const).flatMap(([dc, dr, e, f]) => {
            const m = find(r, c + dc, row + dr)
            return m === undefined ? [] : [{ m, drawn: !!(lined[4 * k + e] || lined[4 * m + f]) }]
          })
        }
        const neighbours = (k: number) => beside(k).map(b => b.m)
        const kept = new Uint8Array(bare.length)
        const stack: number[] = []
        for (const sd of seeds) { const k = square[sd.py * W + sd.px]; if (!kept[k] && groundLike(k)) { kept[k] = 1; stack.push(k) } }
        while (stack.length) for (const m of neighbours(stack.pop()!)) if (!kept[m] && groundLike(m)) { kept[m] = 1; stack.push(m) }
        const rock = new Uint8Array(bare.length), nearGround = new Uint8Array(bare.length)
        for (let k = 0; k < bare.length; k++) if (bare[k] && !kept[k] && likeIn[k] > GROUND_SHARE * all[k]) rock[k] = 1
        for (let i = 0; i < N; i++) if (isGround[i]) nearGround[square[i]] = 1
        const seen = new Uint8Array(bare.length)
        for (let k = 0; k < bare.length; k++) {
          if (!rock[k] || seen[k]) continue
          const piece = [k]
          seen[k] = 1
          for (let j = 0; j < piece.length; j++) for (const m of neighbours(piece[j])) if (rock[m] && !seen[m]) { seen[m] = 1; piece.push(m) }
          if (piece.length >= MIN_ROCK || piece.some(m => nearGround[m] || neighbours(m).some(q => nearGround[q]))) continue
          const rim = piece.flatMap(m => beside(m).filter(b => !rock[b.m]))
          if (rim.filter(b => b.drawn).length < 0.5 * rim.length) for (const m of piece) rock[m] = 0
        }
        for (let i = 0; i < N; i++) if (rock[square[i]] && !wall[i] && like(i)) wall[i] = 1
      }
    }
    // What an earlier group or the DM has is not this group's to fill.
    for (let i = 0; i < N; i++) if (owner[i] !== -1) wall[i] = 1
    const toWall = edt(wall, W, H)
    walls.push({ wall, toWall })
    const first = regions
    const newRegion = (b: number) => { const r = regions++; budget[r] = b; groupOf[r] = gi; return r }

    // Each seed on the floor: the nearest pixel within a square that is floor and not a sliver of it.
    const open = (g * 0.2) ** 2
    // From a pin on the floor (its label cleared), across the floor only: never into a closet past a wall beside it.
    const onFloor = seeds.map(sd => { const i = sd.py * W + sd.px; return bfs.nearest(i, wall[i] ? () => true : j => !wall[j], j => toWall[j] > open, Math.ceil(g)) })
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
    // The nearest closed-up floor within a square, across the floor from the pin's spot on it (a pin in a corridor a
    // square wide never jumps a wall or a door into a closet beside it), or across anything when it has none, or its
    // spot is a sliver of floor (a nook by a wall, the pin's room past it).
    const spots = components(N, W, H, i => toWall[i] > open)
    const nearFree = dSteps.map((d, di) => seeds.map(sd => {
      const from = onFloor[sd.k], R = Math.ceil(Math.max(d, g)), goal = (j: number) => comps[di].label[j] >= 0
      const viaFloor = from >= 0 ? bfs.nearest(from, j => !wall[j], goal, R) : -1
      if (viaFloor >= 0 || (from >= 0 && spots.size[spots.label[from]] >= 2 * g * g)) return viaFloor
      return bfs.nearest(sd.py * W + sd.px, () => true, goal, R)
    }))
    const order: { k: number; di: number }[] = []
    for (const k of filling) {
      const clean: number[] = []
      for (let di = 0; di < dSteps.length; di++) {
        const p = nearFree[di][k]
        if (p < 0) continue
        const c = comps[di], lab = c.label[p]
        // Another place's pin in it: one of this floor's, or one whose very point is on it (a place's own seeds, its
        // label printed in each of its rooms, may share one).
        const others = seeds.some(o => o.id !== seeds[k].id && (holders.includes(o.k)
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
    const coreRegion = new Map<string, number>()
    for (const { k, di } of order) {
      const c = comps[di], lab = c.label[nearFree[di][k]]
      // A place's two seeds in one core: one region.
      const same = coreRegion.get(`${seeds[k].id}:${di}:${lab}`)
      if (same !== undefined) { regionOf[k] = same; continue }
      const r = newRegion(Math.ceil(dSteps[di]) + 1)
      coreRegion.set(`${seeds[k].id}:${di}:${lab}`, r)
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
      // the floor on its two sides), grown back. These are pieces: those that are passages are joined where they meet
      // (`joinPassages`).
      const narrow = 0.3 * g
      const rest = components(N, W, H, i => utw[i] > narrow * narrow && owner[i] === -1)
      const regionOfRest = new Int32Array(rest.count).fill(-1)
      const firstRest = regions
      for (let lab = 0; lab < rest.count; lab++) {
        if (rest.border[lab] || rest.size[lab] > maxPixels || rest.size[lab] < minPixels * 0.15) continue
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
  if (unkeyedRegions.length > 1) joinPassages()
  if (opts.unkeyed) joinPockets()
  fillCorners()
  shareRooms()

  /**
   * A pin with no room of its own standing in another place's room (two pins in one open room: the closing found a core
   * for one, and it took the other's floor, Harrowstone's guard post and mess hall): that room split between them,
   * each pixel to the nearest pin through it.
   */
  function shareRooms() {
    for (const sd of seeds) {
      if (regionOf[sd.k] >= 0) continue
      const at = sd.py * W + sd.px, r = owner[at]
      if (r < 0 || unkeyedRegions.includes(r)) continue
      const holders = seeds.filter(o => regionOf[o.k] === r)
      if (!holders.length || holders.some(o => o.id === sd.id)) continue
      const starts = holders.map(o => bfs.nearest(o.py * W + o.px, () => true, j => owner[j] === r, Math.ceil(g)))
      if (starts.some(i => i < 0 || i === at)) continue
      const was = new Uint8Array(N)
      for (let i = 0; i < N; i++) if (owner[i] === r) { was[i] = 1; owner[i] = -1 }
      const a = regions++, b = regions++
      budget[a] = budget[r]; budget[b] = 0
      groupOf[a] = groupOf[b] = groupOf[r]
      for (const o of holders) regionOf[o.k] = a
      for (const i of starts) owner[i] = a
      regionOf[sd.k] = b
      owner[at] = b
      bfs.grow(owner, j => was[j] === 1, a, b + 1)
    }
  }

  /**
   * Slivers of floor no one has that touch one region alone are its: the tip of an acute corner (a diagonal wall
   * meeting a straight one) that growing back from a room's core never reaches, floor by a pillar.
   */
  function fillCorners() {
    // By floor: a sliver is floor by the walls of the region it would join.
    walls.forEach(({ wall }, gi) => {
      const c = components(N, W, H, i => owner[i] === -1 && !wall[i] && (!offGrid || offGrid[i] <= (0.5 * g) ** 2))
      const touches = new Int32Array(c.count).fill(-1)
      for (let i = 0; i < N; i++) {
        const k = c.label[i]
        if (k < 0 || touches[k] === -2) continue
        const x = i % W
        for (const m of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (m < 0 || m >= N) continue
          const o = owner[m]
          if (o === -1) continue
          if (o === FIXED || groupOf[o] !== gi || (touches[k] >= 0 && touches[k] !== o)) { touches[k] = -2; break }
          touches[k] = o
        }
      }
      for (let i = 0; i < N; i++) { const k = c.label[i]; if (k >= 0 && touches[k] >= 0 && !c.border[k] && c.size[k] <= CORNER * g * g) owner[i] = touches[k] }
    })
  }

  /**
   * Small pockets of floor (up to `POCKET` squares) that open onto one place alone, through a doorway or a door, are
   * that place's: the servants' rooms off a hall, cells off a corridor, closets, a strip behind furniture. A pocket is
   * a passage that small or floor no one has (too small, or without a grid line of its own, to be a passage). One
   * opening onto several places stays as it was.
   */
  function joinPockets() {
    const doorways = doorBars(px, W, H, g, true, onLine)
    const maxPocket = POCKET * g * g, minPocket = 0.12 * g * g
    // What a region is a part of: its place (a place's seeds' regions are one), or itself (a passage).
    const placeOf = new Map<number, string>()
    for (const sd of seeds) if (regionOf[sd.k] >= 0) placeOf.set(regionOf[sd.k], `place:${sd.id}`)
    const partOf = (r: number) => placeOf.get(r) ?? `region:${r}`
    type Pocket = { pixels: number[]; group: number; region: number; joined: boolean; big?: boolean }
    const pockets: Pocket[] = []
    const count = new Float64Array(regions)
    for (let i = 0; i < N; i++) if (owner[i] >= 0) count[owner[i]]++
    // A larger unkeyed area too, when it is a dead end open to one place, wider than a doorway, with nothing drawn
    // between: the rest of that room, cut off where it narrowed (the Chandlery's floor past its furnace, 2026-11-20).
    for (const r of unkeyedRegions) {
      const pixels: number[] = []
      for (let i = 0; i < N; i++) if (owner[i] === r) pixels.push(i)
      pockets.push({ pixels, group: groupOf[r], region: r, joined: false, big: count[r] > maxPocket })
    }
    // The floor no one has, by floor (each pixel the floor whose colour it is nearest): small pieces are pockets; any
    // other piece is more floor a pocket may open onto.
    const nearest = new Int8Array(N)
    for (let i = 0; i < N; i++) {
      if (owner[i] !== -1) continue
      const c = colorAt(px, i)
      let best = Infinity
      passColor.forEach((f, gi) => { const d = colorDistance(c, f); if (d < best) { best = d; nearest[i] = gi } })
    }
    const floorPiece = new Int32Array(N).fill(-1)
    let pieces = 0
    const pieceGroup: number[] = []
    walls.forEach(({ toWall }, gi) => {
      const c = components(N, W, H, i => owner[i] === -1 && nearest[i] === gi && floorPiece[i] < 0 && toWall[i] > (0.15 * g) ** 2 && (!offGrid || offGrid[i] <= (1.5 * g) ** 2))
      const lists: number[][] = Array.from({ length: c.count }, () => [])
      for (let i = 0; i < N; i++) if (c.label[i] >= 0) lists[c.label[i]].push(i)
      lists.forEach((pixels, lab) => {
        if (pixels.length < minPocket) return
        // More floor is on the grid (the paper or rock just outside a building's walls is not).
        const onGrid = !offGrid || pixels.filter(i => offGrid[i] <= (0.5 * g) ** 2).length * 2 >= pixels.length
        if (!onGrid && pixels.length > maxPocket) return
        const id = pieces++
        pieceGroup[id] = gi
        for (const i of pixels) floorPiece[i] = id
        if (!c.border[lab] && pixels.length <= maxPocket) pockets.push({ pixels, group: gi, region: -1, joined: false })
      })
    })
    const meanOf = (pixels: number[]): Color => {
      let l = 0, a = 0, b = 0
      for (const i of pixels) { l += px.l[i]; a += px.a[i]; b += px.b[i] }
      const n = pixels.length || 1
      return { l: l / n, a: a / n, b: b / n }
    }
    const regionPixels = (r: number) => { const out: number[] = []; for (let i = 0; i < N; i++) if (owner[i] === r) out.push(i); return out }
    const seen = new Int32Array(N).fill(-1)
    const reach = Math.ceil(0.6 * g)
    let stamp = 0
    for (let round = 0; round < 4; round++) {
      let changed = false
      for (const P of pockets) {
        if (P.joined) continue
        const { wall } = walls[P.group]
        const own = P.region < 0 ? floorPiece[P.pixels[0]] : -1
        // What it opens onto: places and passages, and other floor no one has (then it is no dead end); first without
        // passing a door (a pocket open to one place alone is that place's however many doors it has: a room's alcove, or
        // the corridor out of it up to a door, the manor's A16 and the House of Night's G3), then through doors.
        // How much of its edge touches another region (a big one's opening onto its place, in pixels).
        let touching = 0
        const explore = (throughDoors: boolean) => {
        stamp++
        let frontier = P.pixels.slice()
        for (const i of frontier) seen[i] = stamp
        const met = new Set<string>()
        touching = 0
        for (let step = 0; step < reach && frontier.length; step++) {
          const next: number[] = []
          for (const j of frontier) {
            const x = j % W
            for (const m of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) {
              if (m < 0 || m >= N || seen[m] === stamp) continue
              seen[m] = stamp
              const o = owner[m]
              if (o >= 0 && o !== P.region) { met.add(partOf(o)); if (step === 0) touching++; continue }
              // The DM's squares: a place too (which one is not known here, so never the one it joins).
              if (o === FIXED) { met.add('fixed'); continue }
              if (o !== -1 || (wall[m] && !doorways[m]) || (!throughDoors && doorways[m])) continue
              if (!wall[m] && floorPiece[m] >= 0 && floorPiece[m] !== own && pieceGroup[floorPiece[m]] === P.group) { met.add(`floor:${floorPiece[m]}`); continue }
              next.push(m)
            }
          }
          frontier = next
        }
        return met
        }
        const open = explore(false)
        const openOne = open.size === 1 && [...open][0].startsWith('place:')
        if (P.big && (!openOne || touching < 1.25 * g)) continue
        const met = openOne && !P.big ? open : explore(true)
        if (met.size !== 1) continue
        const [only] = met
        if (only.startsWith('floor:') || only === 'fixed') continue
        // Its region: the place's first (or the passage), and the floor by its walls it left out.
        const to = only.startsWith('region:') ? Number(only.slice(7)) : [...placeOf].find(([, p]) => p === only)![0]
        // Of its floor's very colour: the ground outside a building, past its door, is no room of it.
        if (colorDistance(meanOf(P.pixels), meanOf(regionPixels(to))) >= FLOOR_TOLERANCE / 2) continue
        let edge = P.pixels
        for (const i of edge) owner[i] = to
        for (let step = 0; step < Math.ceil(0.2 * g) && edge.length; step++) {
          const next: number[] = []
          for (const j of edge) {
            const x = j % W
            for (const m of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) {
              if (m < 0 || m >= N || owner[m] !== -1 || wall[m]) continue
              owner[m] = to
              next.push(m)
            }
          }
          edge = next
        }
        if (P.region >= 0) unkeyedRegions.splice(unkeyedRegions.indexOf(P.region), 1)
        P.joined = true
        changed = true
      }
      if (!changed) break
    }
  }


  /**
   * Passages that meet across open floor along half a square or more are one: the pieces of a hallway the closing cut
   * where it narrows or turns, or between stretches found as halls and as corridors (Boroi Manor's hallway around its
   * courtyard came out as five, 2026-11-20), found by different floors' passes (a hallway changing colour), or parted
   * by a sliver of floor no pass took (by a stair, a label), nothing drawn between them. Each first grows over the
   * floor no one has on the grid, up to a square, so the pieces of one hallway meet; a drawn wall or door, never
   * floor, keeps two apart.
   */
  function joinPassages() {
    const isUnkeyed = new Uint8Array(regions)
    for (const r of unkeyedRegions) isUnkeyed[r] = 1
    let frontier: number[] = []
    for (let i = 0; i < N; i++) if (owner[i] >= 0 && isUnkeyed[owner[i]]) frontier.push(i)
    for (let step = 0; step < Math.ceil(2 * g) && frontier.length; step++) {
      const next: number[] = []
      for (const j of frontier) {
        const r = owner[j], wall = walls[groupOf[r]].wall
        const x = j % W
        for (const m of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) {
          if (m < 0 || m >= N || owner[m] !== -1 || wall[m] || (offGrid && offGrid[m] > (0.5 * g) ** 2)) continue
          owner[m] = r
          next.push(m)
        }
      }
      frontier = next
    }
    const touch = new Map<number, number>()
    const meet = (r: number, q: number) => { if (r === q || !isUnkeyed[r] || !isUnkeyed[q]) return; const k = Math.min(r, q) * regions + Math.max(r, q); touch.set(k, (touch.get(k) ?? 0) + 1) }
    for (let i = 0; i < N; i++) {
      const r = owner[i]
      if (r < 0) continue
      const x = i % W
      if (x < W - 1 && owner[i + 1] >= 0) meet(r, owner[i + 1])
      if (i + W < N && owner[i + W] >= 0) meet(r, owner[i + W])
    }
    const parent = Array.from({ length: regions }, (_, i) => i)
    const find = (r: number): number => parent[r] === r ? r : (parent[r] = find(parent[r]))
    for (const [k, n] of touch) if (n >= 0.5 * g) { const a = find(Math.floor(k / regions)), b = find(k % regions); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b) }
    for (let i = 0; i < N; i++) if (owner[i] >= 0 && isUnkeyed[owner[i]]) owner[i] = find(owner[i])
    const roots = [...new Set(unkeyedRegions.map(find))]
    unkeyedRegions.length = 0
    unkeyedRegions.push(...roots)
  }

  /**
   * Unkeyed areas are kept when they are passages: on the grid, with a grid of their own, of their own floor's colour,
   * at least a little wide, and reached from a room of the same floor, or from a passage that is, across no more than
   * a wall (the paper around a building, a compass or a title drawn with straight lines are none).
   */
  function keepPassages() {
    const unkeyedSet = new Set(unkeyedRegions)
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
    // Most of it (a hallway joined across a change of floor is of two): of its pixels, at least half nearest its own.
    const nearestOwn = new Float64Array(regions)
    for (let i = 0; i < N; i++) {
      const r = owner[i]
      if (r < 0 || !unkeyedSet.has(r)) continue
      const c = colorAt(px, i), d = colorDistance(c, passColor[groupOf[r]])
      if (passColor.every(o => colorDistance(c, o) >= d)) nearestOwn[r]++
    }
    const ownFloor = (r: number) => nearestOwn[r] * 2 >= count[r]
    const candidate = new Set(unkeyedRegions.filter(r => count[r] && (!ruled || onGrid[r] * 4 >= count[r]) && gridded(r) && ownFloor(r) && widest[r] >= (0.25 * g) ** 2))
    const kept = new Uint8Array(regions)
    for (let r = 0; r < regions; r++) if (!unkeyedRegions.includes(r)) kept[r] = 1
    // By floor: a passage has the floor of the rooms it leads to (another floor's colour may match the ground).
    const reach = Math.ceil(0.6 * g)
    const leadsTo = (r: number) => {
      const own = passColor[groupOf[r]]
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

  // Squares: each to the place holding most of it, if a third of it or more is floor (a square cut by a diagonal or
  // curved wall has half its floor or less, and the floor of an open hall may be split between a room and a passage).
  const cellsOf: Cell[][] = Array.from({ length: regions }, () => [])
  // A place's regions (its seeds') count together: its first region stands for them.
  const placeRegion = Array.from({ length: regions }, (_, r) => r)
  {
    const first = new Map<string, number>()
    for (const sd of seeds) {
      const r = regionOf[sd.k]
      if (r < 0) continue
      const f = first.get(sd.id)
      if (f === undefined) first.set(sd.id, r)
      else placeRegion[r] = f
    }
  }
  const lattices: { k: number; l: GridLattice; box: [number, number, number, number] }[] = [
    { k: 0, l: mapGrid, box: [0, 0, W0, H0] },
    ...(mapGrid.regions ?? []).map((r, i) => ({ k: i + 1, l: r as GridLattice, box: r.box })),
  ]
  const counts = new Map<number, number>()
  for (const { k, l, box } of lattices) {
    const c0 = Math.floor((Math.max(0, box[0]) - l.x) / l.size), c1 = Math.ceil((Math.min(W0, box[2]) - l.x) / l.size)
    const r0 = Math.floor((Math.max(0, box[1]) - l.y) / l.size), r1 = Math.ceil((Math.min(H0, box[3]) - l.y) / l.size)
    const full = l.size * sx * l.size * sy
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      const cell: Cell = [c, r, k]
      if (!cellOwnedByLattice(mapGrid, cell)) continue
      counts.clear()
      let floor = 0
      pixelsOf(cell, i => { const o = owner[i]; if (o >= 0) { floor++; counts.set(placeRegion[o], (counts.get(placeRegion[o]) ?? 0) + 1) } })
      let best = -1, most = 0
      for (const [o, n] of counts) if (n > most) { most = n; best = o }
      if (best >= 0 && floor >= SQUARE_SHARE * full) cellsOf[best].push(cell)
    }
  }
  joinSquares()

  /**
   * Squares left out between squares of one area (`JOIN_SHARE` of floor or more, open to them: no wall or door between):
   * on two opposite sides (a hallway's square whose floor the pixel passes left out, between two of its pieces) or two
   * sides at a corner (the tip of a diagonal or curved wall's corner, a little under `SQUARE_SHARE` floor: the manor's
   * hallway beside its drawing room, its vault's bow). One between two passages joins them; one between a room and
   * anything else stays out. Then passages whose squares meet along an open side are one (a hallway in two blocks).
   */
  function joinSquares() {
    const mg = mapGrid!
    const areaOf = new Map<string, number>()
    cellsOf.forEach((cells, r) => { for (const c of cells) areaOf.set(cellKey(c), r) })
    const passage = new Uint8Array(regions)
    for (const r of unkeyedRegions) passage[r] = 1
    const groupsOf = new Map<number, Set<number>>()
    for (let r = 0; r < regions; r++) { const a = placeRegion[r]; if (!groupsOf.has(a)) groupsOf.set(a, new Set()); groupsOf.get(a)!.add(groupOf[r]) }
    const parent = Array.from({ length: regions }, (_, i) => i)
    const find = (r: number): number => parent[r] === r ? r : (parent[r] = find(parent[r]))
    // A pixel is floor for an area: its own, or no one's and not a wall by the floors of its regions.
    const floorFor = (area: number, i: number) => {
      const o = owner[i]
      if (o >= 0) return find(placeRegion[o]) === find(area)
      if (o !== -1) return false
      for (const gi of groupsOf.get(area) ?? []) if (!walls[gi].wall[i]) return true
      return false
    }
    const box = (cell: Cell) => {
      const b = cellBox(mg, cell)
      return { x0: Math.max(0, Math.ceil(b.x0 * sx - 0.5)), x1: Math.min(W - 1, Math.ceil(b.x1 * sx - 0.5) - 1), y0: Math.max(0, Math.ceil(b.y0 * sy - 0.5)), y1: Math.min(H - 1, Math.ceil(b.y1 * sy - 0.5) - 1) }
    }
    // How wide the floor crosses the side between two neighbouring squares (in pixels): rows (or columns) floor from a
    // little inside one to a little inside the other, for `a` on the first's side and `b` on the second's.
    const depth = Math.max(1, Math.round(0.15 * g))
    const crossing = (p: Cell, q: Cell, a: number, b: number) => {
      const A = box(p), B = box(q)
      let n = 0
      if (p[1] === q[1]) {
        const [L, R, la, lb] = p[0] < q[0] ? [A, B, a, b] : [B, A, b, a]
        for (let y = Math.max(L.y0, R.y0); y <= Math.min(L.y1, R.y1); y++) {
          let open = true
          for (let x = L.x1 - depth + 1; x <= L.x1 && open; x++) open = x >= 0 && floorFor(la, y * W + x)
          for (let x = R.x0; x < R.x0 + depth && open; x++) open = x < W && floorFor(lb, y * W + x)
          if (open) n++
        }
      } else {
        const [T, U, ta, ub] = p[1] < q[1] ? [A, B, a, b] : [B, A, b, a]
        for (let x = Math.max(T.x0, U.x0); x <= Math.min(T.x1, U.x1); x++) {
          let open = true
          for (let y = T.y1 - depth + 1; y <= T.y1 && open; y++) open = y >= 0 && floorFor(ta, y * W + x)
          for (let y = U.y0; y < U.y0 + depth && open; y++) open = y < H && floorFor(ub, y * W + x)
          if (open) n++
        }
      }
      return n
    }
    const sides = (cell: Cell): Cell[] => [[cell[0] - 1, cell[1], cell[2]], [cell[0] + 1, cell[1], cell[2]], [cell[0], cell[1] - 1, cell[2]], [cell[0], cell[1] + 1, cell[2]]]
    const joins: { cell: Cell; area: number }[] = []
    for (const { k, l, box: lb } of lattices) {
      const c0 = Math.floor((Math.max(0, lb[0]) - l.x) / l.size), c1 = Math.ceil((Math.min(W0, lb[2]) - l.x) / l.size)
      const r0 = Math.floor((Math.max(0, lb[1]) - l.y) / l.size), r1 = Math.ceil((Math.min(H0, lb[3]) - l.y) / l.size)
      const full = l.size * sx * l.size * sy
      for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
        const cell: Cell = [c, r, k]
        if (areaOf.has(cellKey(cell)) || !cellOwnedByLattice(mg, cell)) continue
        // The areas its sides open onto: [left, right, up, down].
        const open = sides(cell).map(q => {
          const a = areaOf.get(cellKey(q))
          return a !== undefined && crossing(cell, q, a, a) >= 0.25 * g ? a : -1
        })
        const pairs = [[0, 1], [2, 3], [0, 2], [0, 3], [1, 2], [1, 3]].filter(([i, j]) => open[i] >= 0 && open[j] >= 0)
        if (!pairs.length) continue
        const met = [...new Set(open.filter(a => a >= 0))]
        if (met.length > 1 && !met.every(a => passage[a])) continue
        if (met.length === 1 && !pairs.some(([i, j]) => open[i] === open[j])) continue
        let floor = 0
        pixelsOf(cell, i => { if (met.some(a => floorFor(a, i))) floor++ })
        if (floor < JOIN_SHARE * full) continue
        for (const a of met.slice(1)) { const x = find(a), y = find(met[0]); if (x !== y) parent[Math.max(x, y)] = Math.min(x, y) }
        joins.push({ cell, area: met[0] })
      }
    }
    for (const { cell, area } of joins) { cellsOf[area].push(cell); areaOf.set(cellKey(cell), area) }
    // Passages meeting along an open side, half a square or more of it.
    for (const [key, a] of areaOf) {
      if (!passage[a]) continue
      const cell = cellOfKey(key)
      const [, right, , down] = sides(cell)
      for (const q of [right, down]) {
        const b = areaOf.get(cellKey(q))
        if (b === undefined || !passage[b] || find(a) === find(b)) continue
        if (crossing(cell, q, a, b) >= 0.5 * g) { const x = find(a), y = find(b); parent[Math.max(x, y)] = Math.min(x, y) }
      }
    }
    const roots = new Set<number>()
    for (const r of unkeyedRegions) {
      const root = find(r)
      roots.add(root)
      if (root !== r) { cellsOf[root].push(...cellsOf[r]); cellsOf[r] = [] }
    }
    unkeyedRegions.length = 0
    unkeyedRegions.push(...roots)
  }
  const cellArea = (cells: Cell[]) => cells.reduce((sum, c) => { const l = latticeOf(mapGrid, c[2]); return sum + l.size * l.size }, 0)
  const rooms = new Map<string, Cell[] | null>()
  // A place's squares: those of every one of its seeds' regions.
  for (const id of new Set(seeds.map(sd => sd.id))) {
    const rs = new Set(seeds.filter(sd => sd.id === id && regionOf[sd.k] >= 0).map(sd => regionOf[sd.k]))
    const cells = [...rs].flatMap(r => cellsOf[r])
    rooms.set(id, cells.length && cellArea(cells) <= (opts.maxFraction ?? 0.5) * W0 * H0 ? cells : null)
  }
  // A passage's point: its square nearest the middle of its squares.
  const middle = (cells: Cell[]): Pt => {
    const centres = cells.map(c => { const b = cellBox(mapGrid, c); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } })
    const mx = centres.reduce((s, p) => s + p.x, 0) / centres.length, my = centres.reduce((s, p) => s + p.y, 0) / centres.length
    let at = centres[0], near = Infinity
    for (const p of centres) { const d = (p.x - mx) ** 2 + (p.y - my) ** 2; if (d < near) { near = d; at = p } }
    return { x: round4(at.x / W0), y: round4(at.y / H0) }
  }
  const unkeyed = unkeyedRegions.flatMap(r => cellsOf[r].length ? [{ cells: cellsOf[r], at: middle(cellsOf[r]) }] : [])
  return { rooms, unkeyed, grid: mapGrid, openings: openings() }

  /**
   * The open sides between squares of two areas (rooms and passages found here): the floor crosses the side, from a
   * square's own area's floor into the other's (within the two squares: a door may stand back from the side), over a
   * quarter of a square or more of its length, through a doorway or a door bar (a door opens), never a wall. The other
   * area's floor that never reaches the square's own is no opening (a hallway's floor round a room's rounded corner,
   * past the wall's curve inside the room's square: the House of Night's G9 and G11, 2026-12-11). Each side once: from
   * a square to the one right of it or below it.
   */
  function openings(): { right: Cell[]; down: Cell[] } {
    const mg = mapGrid!
    const areaOf = new Map<string, number>()
    let n = 0
    for (const cells of rooms.values()) { if (cells) { for (const c of cells) areaOf.set(cellKey(c), n); n++ } }
    for (const u of unkeyed) { for (const c of u.cells) areaOf.set(cellKey(c), n); n++ }
    // Every door bar, on a grid line or not (a door may stand back from the side: the House of Night's G15).
    const doorways = doorBars(px, W, H, g, true)
    // Each region's area: the one most of its pixels' squares are.
    const votes = new Map<number, Map<number, number>>()
    for (const [key, a] of areaOf) pixelsOf(cellOfKey(key), i => {
      const o = owner[i]
      if (o < 0) return
      const v = votes.get(o) ?? new Map<number, number>()
      v.set(a, (v.get(a) ?? 0) + 1)
      votes.set(o, v)
    })
    const areaOfRegion = new Int32Array(Math.max(1, regions)).fill(-1)
    for (const [o, v] of votes) { let most = 0; for (const [a, k] of v) if (k > most) { most = k; areaOfRegion[o] = a } }
    const box = (cell: Cell) => {
      const b = cellBox(mg, cell)
      return { x0: Math.max(0, Math.ceil(b.x0 * sx - 0.5)), x1: Math.min(W - 1, Math.ceil(b.x1 * sx - 0.5) - 1), y0: Math.max(0, Math.ceil(b.y0 * sy - 0.5)), y1: Math.min(H - 1, Math.ceil(b.y1 * sy - 0.5) - 1) }
    }
    const openSide = (p: Cell, q: Cell, a: number, b: number) => {
      const A = box(p), B = box(q)
      // The floors of the regions in the two squares: unowned floor counts by their walls.
      const groupsHere = new Set<number>()
      for (const bx of [A, B]) for (let y = bx.y0; y <= bx.y1; y++) for (let x = bx.x0; x <= bx.x1; x++) { const o = owner[y * W + x]; if (o >= 0) groupsHere.add(groupOf[o]) }
      // Open: a door, any area's floor, or floor no one has by the walls of a floor beside it.
      const open = (i: number) => doorways[i] === 1 || owner[i] >= 0 || (owner[i] === -1 && [...groupsHere].some(gi => !walls[gi].wall[i]))
      // A line across the side: from it into each square, open all the way until that square's own area's floor
      // (within the square; a door may stand back from the side, the other area's floor reaching it), never past a wall.
      const reaches = (i0: number, step: number, n: number, own: number) => {
        for (let t = 0, i = i0; t < n; t++, i += step) {
          if (i < 0 || i >= N || !open(i)) return false
          if (doorways[i] !== 1 && owner[i] >= 0 && areaOfRegion[owner[i]] === own) return true
        }
        return false
      }
      let count = 0
      if (p[1] === q[1]) {
        for (let y = Math.max(A.y0, B.y0); y <= Math.min(A.y1, B.y1); y++)
          if (reaches(y * W + A.x1, -1, A.x1 - A.x0 + 1, a) && reaches(y * W + B.x0, 1, B.x1 - B.x0 + 1, b)) count++
      } else {
        for (let x = Math.max(A.x0, B.x0); x <= Math.min(A.x1, B.x1); x++)
          if (reaches(A.y1 * W + x, -W, A.y1 - A.y0 + 1, a) && reaches(B.y0 * W + x, W, B.y1 - B.y0 + 1, b)) count++
      }
      return count >= 0.25 * g
    }
    const right: Cell[] = [], down: Cell[] = []
    for (const [key, a] of areaOf) {
      const c = cellOfKey(key)
      for (const [q, out] of [[[c[0] + 1, c[1], c[2]] as Cell, right], [[c[0], c[1] + 1, c[2]] as Cell, down]] as const) {
        const b = areaOf.get(cellKey(q))
        if (b === undefined || b === a) continue
        if (openSide(c, q, a, b)) out.push(c)
      }
    }
    return { right, down }
  }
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

/** Which of two colours a pixel is nearer, with lightness at half either way (`colorDistance` is the floor's view). */
function evenDistance(p: Color, q: Color): number {
  const dl = (p.l - q.l) * 0.5, da = p.a - q.a, db = p.b - q.b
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
  // Nearer pixels weigh more (the pin is in its room; a small room's walls, or the ground around it, fill the rest
  // of the window), pixels on the grid more again, and the room label's white and black weigh nothing.
  const sigma2 = 2 * (radius / 2) ** 2
  const weight = idx.map(i => {
    const l = px.l[i], chroma = Math.abs(px.a[i]) + Math.abs(px.b[i])
    if ((l > 230 || l < 35) && chroma < 24) return 0
    const x = i % W, y = (i - x) / W
    return Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / sigma2) * (ruled?.[i] ? 4 : 1)
  })
  return commonColors(px, idx, weight)
}

/** The commonest colours of the pixels `idx` (weighted; a weight of 0 leaves one out), most common first, up to three. */
function commonColors(px: Opponent, idx: number[], weight: number[]): { color: Color; weight: number }[] {
  const BIN = 12
  const key = (i: number) => (Math.round(px.l[i] / (2 * BIN)) * 1024 + Math.round(px.a[i] / BIN) + 512) * 1024 + Math.round(px.b[i] / BIN) + 512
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

/** The largest pocket of floor that joins the one place it opens onto, in squares. */
const POCKET = 4.5

/**
 * Door bars, as printed maps draw doors: short, light, unsaturated bars across a doorway (a square or less long, a
 * third of one thick at most, several times longer than thick, mostly solid). A pocket's opening may pass through one.
 */
function doorBars(px: Opponent, W: number, H: number, g: number, thick = false, onLine?: (x: number, y: number, horizontal: boolean) => boolean): Uint8Array {
  const N = W * H
  const light = (i: number) => px.l[i] > 200 && Math.abs(px.a[i]) + Math.abs(px.b[i]) < 40
  const c = components(N, W, H, light)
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
  const door = new Uint8Array(c.count)
  for (let k = 0; k < c.count; k++) {
    const bw = box[4 * k + 2] - box[4 * k] + 1, bh = box[4 * k + 3] - box[4 * k + 1] + 1
    const long = Math.max(bw, bh), short = Math.min(bw, bh)
    door[k] = long >= 0.3 * g && long <= 1.4 * g && short <= 0.35 * g && long >= 2.5 * short && c.size[k] >= 0.5 * bw * bh
      && (!onLine || onLine((box[4 * k] + box[4 * k + 2] + 1) / 2, (box[4 * k + 1] + box[4 * k + 3] + 1) / 2, bw > bh)) ? 1 : 0
  }
  const bar = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (c.label[i] >= 0 && door[c.label[i]]) bar[i] = 1
  if (!thick) return bar
  // With the line drawn round it (and its hinges), so a way through it meets the floor either side.
  const near = edt(bar, W, H), r2 = Math.max(1, 0.1 * g) ** 2
  const out = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (near[i] <= r2) out[i] = 1
  return out
}

/** The largest sliver of floor that goes to the one region it touches, in squares. */
const CORNER = 0.5

/** The least share of a square a region must hold to have it. */
const SQUARE_SHARE = 0.3

/** The least share of floor a square left out between squares of one area needs to join it (`joinSquares`). */
const JOIN_SHARE = 0.2

/** A room found with a wider closing is kept when it is under this share of the one the narrowest closing found. */
const SPLIT = 0.4

/** How far off the grid the ground around the buildings begins, in squares. */
const OFF_GRID = 0.75

/** How much of a window's grid must show (0-1) for it to count as ruled. */
const GRID_EVIDENCE = 0.3

/** The least share of a square's edge on a thin line for that edge to show the grid. */
const EDGE_LINED = 0.4

/** The least share of a square with no grid drawn that must be the ground's colour for it to be ground. */
const GROUND_SHARE = 0.75

/** The fewest squares of rock found by colour (`unlinedSquares`) that stand apart from the ground. */
const MIN_ROCK = 5

/** A pin's square, and the squares it joins, at least this much of the ground's colour are a floor of that colour. */
const PIN_GROUND_SHARE = 0.5

/**
 * Each work pixel's square (`cells`: region, col, row each; `find` the index of one), its edges drawn (`lined`: left, right, top, bottom), and which
 * squares have at most one edge drawn (a thin line along `EDGE_LINED` of it or more): a floor's
 * square shows the grid or a wall on its edges; rock or ground shows one edge at most (a wall beside it).
 */
function unlinedSquares(lines: { across: Uint8Array; down: Uint8Array }, W: number, H: number, grid: MapGrid, sx: number, sy: number): { square: Int32Array; bare: Uint8Array; cells: Int32Array; find: (region: number, col: number, row: number) => number | undefined; lined: Uint8Array } {
  const N = W * H
  const keyOf = new Int32Array(N)
  const keys = new Map<number, number>()
  const key = (r: number, c: number, row: number) => (r * 8192 + c + 4096) * 8192 + row + 4096
  const on: number[] = [], hit: number[] = [], at: number[] = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = { x: (x + 0.5) / sx, y: (y + 0.5) / sy }
      const r = regionAt(grid, p), l = latticeOf(grid, r)
      const u = (p.x - l.x) / l.size, v = (p.y - l.y) / l.size
      const c = Math.floor(u), row = Math.floor(v), fu = u - c, fv = v - row
      let k = keys.get(key(r, c, row))
      if (k === undefined) { k = keys.size; keys.set(key(r, c, row), k); at.push(r, c, row); for (let e = 0; e < 4; e++) { on.push(0); hit.push(0) } }
      const i = y * W + x
      keyOf[i] = k
      // Within a work pixel of an edge: left and right (lines running down, `across`), top and bottom (`down`).
      const near = [fu * l.size * sx <= 1, (1 - fu) * l.size * sx <= 1, fv * l.size * sy <= 1, (1 - fv) * l.size * sy <= 1]
      const lit = [lines.across[i], lines.across[i], lines.down[i], lines.down[i]]
      for (let e = 0; e < 4; e++) if (near[e]) { on[4 * k + e]++; if (lit[e]) hit[4 * k + e]++ }
    }
  }
  const bare = new Uint8Array(keys.size), lined = new Uint8Array(4 * keys.size)
  for (let k = 0; k < keys.size; k++) {
    let n = 0
    for (let e = 0; e < 4; e++) if (on[4 * k + e] && hit[4 * k + e] >= EDGE_LINED * on[4 * k + e]) { lined[4 * k + e] = 1; n++ }
    bare[k] = n <= 1 ? 1 : 0
  }
  return { square: keyOf, bare, cells: Int32Array.from(at), find: (r, c, row) => keys.get(key(r, c, row)), lined }
}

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
  const first = found[0]?.lag ?? null
  return checkedPeriod(first, lum, w, h)
}

/**
 * The period of the lines (`estimateGrid`'s, by autocorrelation) checked against the lattice the map's straight lines
 * make (`straightLines`): that period may be a texture's, finer than the grid (a cracked stone wall's, a dashed
 * border's: Harrowstone's False Crypt) or a multiple of the grid's (tiles two squares wide whose seams are drawn heavier
 * than the grid lines between them: Mantis's Prey's meeting chamber). Each candidate (that period, and the local peaks
 * of the straight lines' autocorrelation, across and down) is scored by how much of the lines' weight lies on its
 * lattice against an even spread (`combScore`), the lesser of across and down (a grid is ruled both ways), up to an
 * eighth of the map's shorter side (`MIN_SQUARES`). A texture's lattice scores little; a multiple of the grid's
 * about as well as the grid's or a little better, so the best is then divided into the most equal parts whose every
 * division has lines drawn on it, across and down (`dividedBy`). A period within 3% of the first is that one, as it
 * was measured (so a map whose grid was found before is found the same).
 */
function checkedPeriod(first: number | null, lum: Float32Array, w: number, h: number): number | null {
  const maxLag = Math.min(600, Math.floor(Math.min(w, h) / MIN_SQUARES))
  if (maxLag < MIN_LAG) return first
  const { cols, rows } = straightLines(lum, w, h)
  const cand: number[] = []
  const add = (p: number) => { if (p >= MIN_LAG && p <= maxLag && !cand.some(q => Math.abs(q - p) / q < 0.01)) cand.push(p) }
  if (first) add(first)
  for (const prof of [cols, rows]) for (const lag of acPeaks(prof, maxLag)) add(lag)
  const scoreOf = (p: number) => Math.min(combScore(cols, p), combScore(rows, p))
  // A candidate at its best size within 1% (an autocorrelation's lag is whole pixels).
  const refined = (p: number) => {
    let at = p, s = scoreOf(p)
    for (let q = p * 0.99; q <= p * 1.01; q += Math.max(0.05, p / 500)) { const v = scoreOf(q); if (v > s) { s = v; at = q } }
    return { p: at, s }
  }
  const scored = cand.map(refined)
  if (!scored.length) return first
  let base = scored.reduce((a, b) => (b.s > a.s ? b : a))
  if (base.s < MIN_COMB) return first
  // The finest lattice it divides into evenly, with lines drawn at every division, across and down.
  let parts = 1
  for (let k = 2; base.p / k >= MIN_LAG; k++) if (dividedBy(cols, base.p, k) && dividedBy(rows, base.p, k)) parts = k
  if (parts > 1) base = refined(base.p / parts)
  if (first && Math.abs(base.p - first) / first < 0.03) return first
  return base.p
}

/** A grid shows at least this many squares across the map (a lattice of fewer is a border's or a frame's). */
const MIN_SQUARES = 8
/** A lattice holds this many times the lines' weight an even spread would (`combScore`), or it is no grid. */
const MIN_COMB = 2

/**
 * The straight lines of a map, as profiles: per column, the pixels of thin lines (darker or lighter than both pixels
 * two or three away, so lines up to about four pixels wide count) running down in straight runs of `MIN_RUN` pixels or
 * more (a gap of a pixel bridged); per row, those running across. Texture, cracks, hatching and lettering seldom run
 * straight that far; grid lines run across every square.
 */
function straightLines(lum: Float32Array, w: number, h: number): { cols: Float64Array; rows: Float64Array } {
  const DELTA = 10
  const out = (v: number, a: number, b: number) => (v < a - DELTA && v < b - DELTA) || (v > a + DELTA && v > b + DELTA)
  const down = new Uint8Array(w * h), across = new Uint8Array(w * h)
  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const i = y * w + x, v = lum[i]
      if (out(v, lum[i - 2], lum[i + 2]) || out(v, lum[i - 3], lum[i + 3])) down[i] = 1
      if (out(v, lum[i - 2 * w], lum[i + 2 * w]) || out(v, lum[i - 3 * w], lum[i + 3 * w])) across[i] = 1
    }
  }
  const cols = new Float64Array(w), rows = new Float64Array(h)
  const runs = (n: number, at: (k: number) => number, add: (len: number) => void) => {
    let run = 0, gap = 0
    for (let k = 0; k <= n; k++) {
      if (k < n && at(k)) { run += 1 + gap; gap = 0 } else if (run && !gap && k < n) gap = 1
      else { if (run >= MIN_RUN) add(run); run = 0; gap = 0 }
    }
  }
  for (let x = 0; x < w; x++) runs(h, y => down[y * w + x], len => { cols[x] += len })
  for (let y = 0; y < h; y++) runs(w, x => across[y * w + x], len => { rows[y] += len })
  return { cols, rows }
}

/** The shortest straight run of a line counted (`straightLines`), in pixels. */
const MIN_RUN = 12

/** The local peaks of a profile's autocorrelation from `MIN_LAG` to `maxLag`, strongest first (at most 8). */
function acPeaks(p: Float64Array, maxLag: number): number[] {
  const n = p.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += p[i]
  mean /= n
  const q = new Float64Array(n)
  let var0 = 0
  for (let i = 0; i < n; i++) { q[i] = p[i] - mean; var0 += q[i] * q[i] }
  if (var0 <= 0) return []
  var0 /= n
  const top = Math.min(maxLag, n - 2)
  const ac = new Float64Array(top + 2)
  for (let lag = MIN_LAG - 1; lag <= top + 1; lag++) {
    let s = 0
    for (let i = 0; i + lag < n; i++) s += q[i] * q[i + lag]
    ac[lag] = s / (n - lag) / var0
  }
  const peaks: { lag: number; v: number }[] = []
  for (let lag = MIN_LAG; lag <= top; lag++) if (ac[lag] > 0.1 && ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1]) peaks.push({ lag, v: ac[lag] })
  return peaks.sort((a, b) => b.v - a.v).slice(0, 8).map(x => x.lag)
}

/** A profile folded onto one period p, in quarter pixels, and the offset (in pixels) and weight of its best line. */
function folded(hist: Float64Array, p: number): { at: number; weight: number; total: number } {
  const bins = Math.max(4, Math.round(p * 4))
  const fold = new Float64Array(bins)
  let total = 0
  for (let i = 0; i < hist.length; i++) if (hist[i]) { fold[Math.floor(((i % p) / p) * bins) % bins] += hist[i]; total += hist[i] }
  let best = -1, at = 0
  for (let t = 0; t < bins; t++) {
    // Within a pixel and a half of the line, nearer pixels counting more.
    let s = 0
    for (let d = -6; d <= 6; d++) s += fold[(t + d + bins) % bins] * (1.5 - Math.abs(d) / 4)
    if (s > best) { best = s; at = t }
  }
  return { at: (at / bins) * p, weight: best, total }
}

/**
 * How much of a profile's weight lies on a lattice of period p at its best offset (within a pixel and a half of each
 * line), against an even spread: 1 for no lattice, more the more the lines keep to it.
 */
function combScore(hist: Float64Array, p: number): number {
  if (p < 2) return 0
  const { weight, total } = folded(hist, p)
  // An even spread puts total / p per pixel; the window weighs 1.5 - |d| over 3 pixels: 2.25 pixels' worth.
  return total > 0 ? weight / (total * 2.25 / p) : 0
}

/**
 * Whether a lattice of period p divides into k: on average over its lines (where the profile has any), the profile
 * peaks (within a pixel and a half) at each of the k - 1 divisions at least `BETWEEN_SHARE` as high as on the lattice's
 * lines, and `BETWEEN_CONTRAST` times as high as halfway between divisions (where a square's middle is).
 */
function dividedBy(hist: Float64Array, p: number, k: number): boolean {
  const n = hist.length, t = folded(hist, p).at
  const peak = (u: number) => {
    let v = 0
    for (let i = Math.ceil(u - 1.5); i <= Math.floor(u + 1.5); i++) if (i >= 0 && i < n) v = Math.max(v, hist[i])
    return v
  }
  const at = new Float64Array(k)
  let bg = 0, lines = 0
  for (let u = t; u + p <= n; u += p) {
    const here = peak(u)
    if (!here) continue
    lines++
    for (let i = 0; i < k; i++) { at[i] += peak(u + (i * p) / k); bg += peak(u + ((i + 0.5) * p) / k) / k }
  }
  if (lines < 2) return false
  let least = Infinity
  for (let i = 1; i < k; i++) least = Math.min(least, at[i])
  return least >= BETWEEN_SHARE * at[0] && least >= BETWEEN_CONTRAST * bg
}

/** Lines at a lattice's divisions this high, against its own lines (`dividedBy`), divide it. */
const BETWEEN_SHARE = 0.25
/** And this many times as high as the squares' middles. */
const BETWEEN_CONTRAST = 1.5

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

/**
 * A map's grid (@common/map-grid): its square measured (`estimateGrid`), where it is drawn found (`griddedAt`), the
 * ruled panels (what is ruled, a square apart at most, is one panel) each fitted a lattice of their own (the size and
 * offsets that put the most thin lines on the lattice's lines, within 3% of the measured square), panels whose lines
 * fit one lattice joined. The panels of most lines are the main grid; each other lattice is a region, its panels' box.
 * Null when no grid shows.
 */
export function fitGrid(img: RgbaImage, lum0: Float32Array = luminance(img)): MapGrid | null {
  const { width: W, height: H } = img
  const g0 = estimateGrid(lum0, W, H)
  if (!g0) return null
  // Where it is ruled, at ~8 pixels a square.
  const k = Math.min(1, 8 / g0)
  const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k))
  const ruled = griddedAt(lum0, W, H, g0, w, h)
  const near = edt(ruled, w, h)
  const reach = (g0 * k) ** 2
  const comps = components(w * h, w, h, i => near[i] <= reach)
  const minRuled = 4 * (g0 * k) ** 2
  const ruledIn = new Float64Array(comps.count)
  for (let i = 0; i < w * h; i++) if (ruled[i] && comps.label[i] >= 0) ruledIn[comps.label[i]]++
  type Panel = { hx: Float64Array; hy: Float64Array; box: [number, number, number, number]; weight: number }
  const panelOf = new Int32Array(comps.count).fill(-1)
  const panels: Panel[] = []
  for (let c = 0; c < comps.count; c++) if (ruledIn[c] >= minRuled) {
    panelOf[c] = panels.length
    panels.push({ hx: new Float64Array(W), hy: new Float64Array(H), box: [W, H, 0, 0], weight: ruledIn[c] })
  }
  if (!panels.length) return { size: round2(g0), x: 0, y: 0 }
  const { across, down } = thinLines(lum0, W, H)
  for (let y = 0; y < H; y++) {
    const ly = Math.min(h - 1, Math.floor(y * k))
    for (let x = 0; x < W; x++) {
      const li = ly * w + Math.min(w - 1, Math.floor(x * k))
      if (!ruled[li]) continue
      const c = comps.label[li], p = c >= 0 ? panelOf[c] : -1
      if (p < 0) continue
      const P = panels[p], i = y * W + x
      if (across[i]) P.hx[x]++
      if (down[i]) P.hy[y]++
    }
  }
  // Each panel's box: what is ruled and a square around it (its floor's edge squares, a room whose grid is faint).
  for (let i = 0; i < w * h; i++) {
    const c = comps.label[i], pi = c >= 0 ? panelOf[c] : -1
    if (pi < 0) continue
    const P = panels[pi], x = (i % w) / k, y = Math.floor(i / w) / k
    if (x < P.box[0]) P.box[0] = x
    if (y < P.box[1]) P.box[1] = y
    if (x + 1 / k > P.box[2]) P.box[2] = x + 1 / k
    if (y + 1 / k > P.box[3]) P.box[3] = y + 1 / k
  }
  // The lines on a lattice of period p and offset t: the profile summed over each line, within a pixel and a half of
  // it, nearer pixels counting more (so the fit lands on the lines, not anywhere a pixel off them).
  const onLines = (hist: Float64Array, p: number, t: number) => {
    let s = 0
    for (let u = t; u < hist.length + 1; u += p) {
      for (let i = Math.ceil(u - 1.5); i <= Math.floor(u + 1.5); i++) if (i >= 0 && i < hist.length) s += hist[i] * (1.5 - Math.abs(i - u))
    }
    return s
  }
  const bestOffset = (hist: Float64Array, p: number) => {
    let best = 0, at = 0
    for (let t = 0; t < p; t += 0.25) { const s = onLines(hist, p, t); if (s > best) { best = s; at = t } }
    return { at, score: best }
  }
  const fit = (hx: Float64Array, hy: Float64Array): GridLattice & { score: number } => {
    let best = { size: g0, x: 0, y: 0, score: -1 }
    const step = Math.max(0.02, g0 / 2000)
    for (let p = g0 * 0.97; p <= g0 * 1.03; p += step) {
      const bx = bestOffset(hx, p), by = bestOffset(hy, p)
      if (bx.score + by.score > best.score) best = { size: p, x: bx.at, y: by.at, score: bx.score + by.score }
    }
    return best
  }
  const score = (P: { hx: Float64Array; hy: Float64Array }, l: GridLattice) => onLines(P.hx, l.size, ((l.x % l.size) + l.size) % l.size) + onLines(P.hy, l.size, ((l.y % l.size) + l.size) % l.size)
  // Panels of most lines first; each joins the first lattice its lines fit nearly as well as its own.
  panels.sort((a, b) => b.weight - a.weight)
  type Group = { hx: Float64Array; hy: Float64Array; box: [number, number, number, number]; weight: number; lattice: GridLattice }
  const groups: Group[] = []
  for (const P of panels) {
    const own = fit(P.hx, P.hy)
    const g = groups.find(gr => score(P, gr.lattice) >= JOIN * own.score)
    if (!g) { groups.push({ hx: P.hx.slice(), hy: P.hy.slice(), box: [...P.box], weight: P.weight, lattice: own }); continue }
    for (let i = 0; i < W; i++) g.hx[i] += P.hx[i]
    for (let i = 0; i < H; i++) g.hy[i] += P.hy[i]
    g.box = [Math.min(g.box[0], P.box[0]), Math.min(g.box[1], P.box[1]), Math.max(g.box[2], P.box[2]), Math.max(g.box[3], P.box[3])]
    g.weight += P.weight
    g.lattice = fit(g.hx, g.hy)
  }
  groups.sort((a, b) => b.weight - a.weight)
  const lat = (l: GridLattice): GridLattice => ({ size: round2(l.size), x: round2(l.x), y: round2(l.y) })
  const main = lat(groups[0].lattice)
  const regions: GridRegion[] = groups.slice(1).map(gr => {
    const box: [number, number, number, number] = [Math.max(0, Math.round(gr.box[0])), Math.max(0, Math.round(gr.box[1])), Math.min(W, Math.round(gr.box[2])), Math.min(H, Math.round(gr.box[3]))]
    return { box, ...lat(gr.lattice) }
  })
  return regions.length ? { ...main, regions } : main
}

/** A panel joins a lattice whose lines its lines fit this well, against the lattice fitted to it alone. */
const JOIN = 0.85
const round2 = (n: number) => Math.round(n * 100) / 100
