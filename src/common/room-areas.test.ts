import { describe, expect, it } from 'vitest'
import { estimateGrid, findRooms, luminance, simplifyClosed, traceOuter, type Pt, type RgbaImage } from './room-areas'
import { pointInPolygon, polygonArea, withPlayerAreas } from './location-areas'

// Invented battle maps drawn in code: dark rock, light floor with a thin grid, rooms whose walls are the rock left
// between floor rectangles, doorways a square wide, room labels drawn as small dark outlines.

type Rect = [x: number, y: number, w: number, h: number]

function canvas(w: number, h: number, color = 40) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) { data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = color; data[4 * i + 3] = 255 }
  const img: RgbaImage = { data, width: w, height: h }
  const set = (x: number, y: number, v: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = 4 * (y * w + x); data[i] = data[i + 1] = data[i + 2] = v }
  const get = (x: number, y: number) => data[4 * (y * w + x)]
  const fill = ([x, y, rw, rh]: Rect, v: number) => { for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) set(i, j, v) }
  /** Thin grid lines on the floor only (pixels lighter than the walls). */
  const grid = (step: number, v = 160) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x % step === 0 || y % step === 0) && get(x, y) > 150) set(x, y, v)
  }
  /** A room number: a small dark outline, 2px strokes. */
  const label = (cx: number, cy: number) => { fill([cx - 4, cy - 6, 8, 2], 20); fill([cx - 4, cy + 4, 8, 2], 20); fill([cx - 4, cy - 6, 2, 12], 20); fill([cx + 2, cy - 6, 2, 12], 20) }
  return { img, fill, grid, label }
}

const FLOOR = 228
const frac = (x: number, y: number, w: number, h: number): Pt => ({ x: x / w, y: y / h })

/**
 * Three rooms and two corridors on a 20px grid: A (keyed) and B (keyed) side by side, joined by a corridor a square wide
 * through doorways; C (unkeyed) below B, joined to it by a long corridor a square wide. Walls are 6px of rock.
 */
function dungeon(scale = 1) {
  const W = 640 * scale, H = 520 * scale, S = (r: Rect): Rect => r.map(n => n * scale) as Rect
  const c = canvas(W, H)
  const rooms = { A: S([40, 40, 200, 160]), B: S([360, 40, 200, 160]), C: S([360, 340, 200, 140]) }
  for (const r of Object.values(rooms)) c.fill(r, FLOOR)
  c.fill(S([246, 110, 108, 20]), FLOOR) // corridor A-B (between the walls)
  c.fill(S([240, 110, 6, 20]), FLOOR); c.fill(S([354, 110, 6, 20]), FLOOR) // its doorways through the walls
  c.fill(S([450, 206, 20, 128]), FLOOR) // corridor B-C
  c.fill(S([450, 200, 20, 6]), FLOOR); c.fill(S([450, 334, 20, 6]), FLOOR)
  c.grid(20 * scale)
  c.label(140 * scale, 120 * scale)
  return { ...c, W, H, rooms }
}

const inside = (poly: Pt[] | null | undefined, p: Pt) => !!poly && pointInPolygon(p, poly)

describe('findRooms', () => {
  it('measures the grid from its thin lines', () => {
    const { img } = dungeon()
    const g = estimateGrid(luminance(img), img.width, img.height)
    expect(g).not.toBeNull()
    expect(Math.abs(g! - 20)).toBeLessThan(1)
  })

  it('fills each pinned room up to its walls, across the grid lines, closing the doorways', () => {
    const { img, W, H } = dungeon()
    // A's pin is on its label (nudged to the floor); B's off centre.
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(140, 120, W, H) }, { id: 'B', ...frac(420, 80, W, H) }] })
    const A = res.rooms.get('A'), B = res.rooms.get('B')
    expect(A).toBeTruthy(); expect(B).toBeTruthy()
    // The whole room, corners included, and nothing of the corridor beyond its doorway or of the other room.
    for (const p of [[45, 45], [235, 45], [45, 195], [235, 195], [140, 60]]) expect(inside(A, frac(p[0], p[1], W, H))).toBe(true)
    for (const p of [[300, 120], [460, 120], [460, 400]]) expect(inside(A, frac(p[0], p[1], W, H))).toBe(false)
    for (const p of [[365, 45], [555, 195], [460, 120]]) expect(inside(B, frac(p[0], p[1], W, H))).toBe(true)
    for (const p of [[140, 120], [300, 120], [460, 260], [460, 400]]) expect(inside(B, frac(p[0], p[1], W, H))).toBe(false)
    // About the room's size: its floor and a little of its walls.
    const areaA = polygonArea(A!) * W * H
    expect(areaA).toBeGreaterThan(200 * 160)
    expect(areaA).toBeLessThan(214 * 174)
    // A rectangle needs few corners.
    expect(A!.length).toBeLessThan(24)
  })

  it('makes unkeyed areas of the floor no pin reached: a room and the corridors', () => {
    const { img, W, H } = dungeon()
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(140, 120, W, H) }, { id: 'B', ...frac(460, 120, W, H) }], unkeyed: true })
    const holding = (x: number, y: number) => res.unkeyed.filter(u => inside(u.points, frac(x, y, W, H)))
    expect(holding(460, 410)).toHaveLength(1) // room C
    expect(holding(300, 120)).toHaveLength(1) // corridor A-B
    expect(holding(460, 270)).toHaveLength(1) // corridor B-C
    expect(holding(140, 120)).toHaveLength(0)
    expect(holding(460, 120)).toHaveLength(0)
    expect(res.unkeyed).toHaveLength(3)
    // Each one's point is inside it.
    for (const u of res.unkeyed) expect(inside(u.points, u.at)).toBe(true)
  })

  it('works the same on a big map (downscaled for the fill)', () => {
    const { img, W, H } = dungeon(3)
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(420, 360, W, H) }, { id: 'B', ...frac(1380, 360, W, H) }], unkeyed: true })
    expect(Math.abs(res.grid! - 60)).toBeLessThan(2)
    expect(inside(res.rooms.get('A'), frac(130, 130, W, H))).toBe(true)
    expect(inside(res.rooms.get('A'), frac(900, 360, W, H))).toBe(false)
    expect(inside(res.rooms.get('B'), frac(1650, 580, W, H))).toBe(true)
    expect(res.unkeyed).toHaveLength(3)
  })

  it('rejects a fill that leaks to the edge of the map', () => {
    const W = 400, H = 300
    const c = canvas(W, H)
    c.fill([40, 40, 160, 160], FLOOR)
    // An opening three squares wide out to floor that runs off the map.
    c.fill([200, 80, 200, 60], FLOOR)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'X', ...frac(100, 100, W, H) }], unkeyed: true })
    expect(res.rooms.get('X')).toBeNull()
    expect(res.unkeyed).toHaveLength(0)
  })

  it('rejects a fill covering too much of the map', () => {
    const W = 400, H = 300
    const c = canvas(W, H)
    c.fill([10, 10, 380, 280], FLOOR)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'X', ...frac(200, 150, W, H) }] })
    expect(res.rooms.get('X')).toBeNull()
  })

  it('a wider doorway between two pinned rooms closes as needed', () => {
    const W = 520, H = 240
    const c = canvas(W, H)
    c.fill([20, 20, 220, 200], FLOOR); c.fill([280, 20, 220, 200], FLOOR)
    c.fill([240, 80, 40, 36], FLOOR) // double doors, nearly two squares
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'L', x: 0.2, y: 0.5 }, { id: 'R', x: 0.8, y: 0.5 }] })
    expect(inside(res.rooms.get('L'), { x: 0.1, y: 0.2 })).toBe(true)
    expect(inside(res.rooms.get('L'), { x: 0.9, y: 0.2 })).toBe(false)
    expect(inside(res.rooms.get('R'), { x: 0.9, y: 0.8 })).toBe(true)
  })

  it('splits a room holding two pins between them', () => {
    const W = 600, H = 300
    const c = canvas(W, H)
    c.fill([20, 20, 360, 160], FLOOR)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'L', ...frac(90, 100, W, H) }, { id: 'R', ...frac(310, 100, W, H) }] })
    expect(inside(res.rooms.get('L'), frac(30, 30, W, H))).toBe(true)
    expect(inside(res.rooms.get('L'), frac(370, 170, W, H))).toBe(false)
    expect(inside(res.rooms.get('R'), frac(370, 170, W, H))).toBe(true)
  })

  it('leaves a fixed area alone and fills around it', () => {
    const { img, W, H } = dungeon()
    const fixedA = [frac(40, 40, W, H), frac(240, 40, W, H), frac(240, 200, W, H), frac(40, 200, W, H)]
    const res = findRooms(img, { seeds: [{ id: 'B', ...frac(460, 120, W, H) }], fixed: [fixedA], unkeyed: true })
    expect(inside(res.rooms.get('B'), frac(460, 120, W, H))).toBe(true)
    expect(res.unkeyed.some(u => inside(u.points, frac(140, 120, W, H)))).toBe(false)
  })
})

// Invented printed maps in colour, after the failures on real ones: a building on light paper as bright as its floor,
// thin walls drawn in a colour (light, with dark outlines), light grid lines, textured floors, furniture, labels,
// parts printed off each other's grid, a compass drawn with straight lines.

type RGB = [number, number, number]

function colorCanvas(w: number, h: number, seed = 1) {
  const data = new Uint8ClampedArray(w * h * 4)
  let state = seed
  const rand = () => { state = (state * 1103515245 + 12345) & 0x7fffffff; return state / 0x7fffffff }
  const set = (x: number, y: number, [r, g, b]: RGB) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = 4 * (y * w + x)
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255
  }
  const fill = ([x, y, rw, rh]: Rect, c: RGB) => { for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) set(i, j, c) }
  /** Paper: a light, mottled yellow-brown, with faint random strokes (no grid). */
  const paper = () => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = (rand() - 0.5) * 24 + 10 * Math.sin(x / 37) * Math.cos(y / 29)
      set(x, y, [222 + n, 200 + n, 150 + n])
    }
    for (let k = 0; k < (w * h) / 400; k++) {
      const x0 = Math.floor(rand() * w), y0 = Math.floor(rand() * h), len = 4 + Math.floor(rand() * 12), horiz = rand() < 0.5
      for (let t = 0; t < len; t++) set(horiz ? x0 + t : x0, horiz ? y0 : y0 + t, [170, 150, 110])
    }
  }
  /** Floor: a base colour with per-pixel noise, and planks' light streaks when `streaks`. */
  const floor = (r: Rect, base: RGB, streaks = false) => {
    const [x, y, rw, rh] = r
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) {
      const n = (rand() - 0.5) * 16 + (streaks && Math.floor(j / 6) % 3 === 0 ? 30 + 20 * Math.sin(i / 9) : 0)
      set(i, j, [base[0] + n, base[1] + n, base[2] + n])
    }
  }
  /** Grid lines over `r` only, `phase` pixels off the image's origin: a 1px line in `c`. */
  const grid = (r: Rect, step: number, c: RGB, phase = 0) => {
    const [x, y, rw, rh] = r
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) if ((i - phase) % step === 0 || (j - phase) % step === 0) set(i, j, c)
  }
  /** A wall drawn as a thin light band with dark outlines (2px tan, 1px dark either side). */
  const thinWall = ([x, y, rw, rh]: Rect) => {
    const vertical = rh > rw
    fill([x, y, rw, rh], [70, 45, 30])
    fill(vertical ? [x + 1, y, rw - 2, rh] : [x, y + 1, rw, rh - 2], [215, 180, 140])
  }
  /** A room label: white letters with a thick black outline, about a square across. */
  const label = (cx: number, cy: number, s: number) => {
    fill([cx - s / 2, cy - s / 3, s, (2 * s) / 3].map(Math.round) as Rect, [20, 20, 20])
    fill([cx - s / 2 + 3, cy - s / 3 + 3, s / 2 - 5, (2 * s) / 3 - 6].map(Math.round) as Rect, [250, 250, 250])
    fill([cx + 2, cy - s / 3 + 3, s / 2 - 5, (2 * s) / 3 - 6].map(Math.round) as Rect, [250, 250, 250])
  }
  return { img: { data, width: w, height: h } as RgbaImage, fill, paper, floor, grid, thinWall, label, rand, set }
}

const GREY: RGB = [168, 168, 170]
const DARK_WALL: RGB = [62, 48, 40]

/**
 * A building on paper in a dark frame: dark outer walls 8px thick, two rooms of grey floor on a 30px grid of light lines, split by a
 * thin coloured wall with a door a square wide, a long table in the east room, labels in both; a compass of straight
 * lines on the paper; a second building printed 11px off the first's grid, with one room on wooden planks.
 */
function printedMap() {
  const W = 900, H = 600, S = 30
  const c = colorCanvas(W, H, 7)
  c.paper()
  // The page's dark frame, which encloses the paper (a fill of it never reaches the image's edge).
  c.fill([0, 0, W, 14], [90, 30, 35]); c.fill([0, H - 14, W, 14], [90, 30, 35]); c.fill([0, 0, 14, H], [90, 30, 35]); c.fill([W - 14, 0, 14, H], [90, 30, 35])
  // Building 1: outer wall [60,60]..[480,330], inside [68,68]..[472,322].
  c.fill([60, 60, 420, 270], DARK_WALL)
  const inside: Rect = [68, 68, 404, 254]
  c.floor(inside, GREY)
  c.grid(inside, S, [205, 205, 208])
  // The split at x=270: a thin tan wall with dark outlines, a door (gap) a square wide from y=180 to 210.
  c.thinWall([268, 68, 5, 112]); c.thinWall([268, 210, 5, 112])
  // A long table in the east room (wood, solid), the pin on it.
  c.fill([350, 120, 34, 150], [110, 72, 40])
  c.label(170, 195, 34)
  // Building 2, east, off the grid by 11px: outer wall [560,100]..[860,460]; a west room of planks and an east room of
  // grey floor, split by a dark wall with a door.
  c.fill([560, 100, 300, 360], DARK_WALL)
  c.floor([568, 108, 140, 344], [176, 150, 128], true)
  c.floor([716, 108, 136, 344], GREY)
  c.grid([568, 108, 284, 344], S, [120, 105, 95], 11)
  c.fill([708, 108, 8, 344], DARK_WALL)
  c.fill([708, 260, 8, 30], GREY)
  c.label(640, 280, 34)
  c.label(785, 280, 34)
  // A compass on the paper: two long straight lines and a ring.
  c.fill([150, 380, 2, 180], [120, 95, 60]); c.fill([60, 469, 180, 2], [120, 95, 60])
  for (let t = 0; t < 360; t++) c.set(Math.round(151 + 50 * Math.cos(t * Math.PI / 180)), Math.round(470 + 50 * Math.sin(t * Math.PI / 180)), [120, 95, 60])
  return { ...c, W, H, S }
}

describe('findRooms on printed maps', () => {
  const m = printedMap()
  const { img, W, H } = m
  const seeds = [
    { id: 'west', ...frac(170, 195, W, H) }, // on its label
    { id: 'east', ...frac(367, 195, W, H) }, // on the table
    { id: 'planks', ...frac(640, 280, W, H) },
    { id: 'grey', ...frac(785, 280, W, H) },
  ]
  const res = findRooms(img, { seeds, unkeyed: true })
  const room = (id: string) => res.rooms.get(id)

  it('measures a grid drawn in light lines', () => {
    expect(res.grid).not.toBeNull()
    expect(Math.abs(res.grid! - 30)).toBeLessThan(1.5)
  })

  it('never takes the paper around a building, light as its floor, as a room or a passage', () => {
    for (const id of ['west', 'east', 'planks', 'grey']) expect(room(id)).toBeTruthy()
    // The paper beside each building, and the compass.
    for (const p of [[30, 30], [520, 200], [875, 300], [151, 470], [100, 470], [700, 540]]) {
      for (const id of ['west', 'east', 'planks', 'grey']) expect(inside(room(id), frac(p[0], p[1], W, H))).toBe(false)
      expect(res.unkeyed.some(u => inside(u.points, frac(p[0], p[1], W, H)))).toBe(false)
    }
    expect(res.unkeyed).toHaveLength(0)
  })

  it('splits rooms at a thin wall drawn in a colour, its doorway closed', () => {
    for (const p of [[80, 80], [255, 310], [120, 300]]) expect(inside(room('west'), frac(p[0], p[1], W, H))).toBe(true)
    for (const p of [[300, 80], [460, 310], [420, 195]]) expect(inside(room('west'), frac(p[0], p[1], W, H))).toBe(false)
  })

  it('takes in the furniture a pin sits on and the label it stands on', () => {
    for (const p of [[300, 80], [460, 310], [367, 130], [367, 260]]) expect(inside(room('east'), frac(p[0], p[1], W, H))).toBe(true)
    expect(inside(room('west'), frac(170, 195, W, H))).toBe(true)
  })

  it('fills a textured floor whole, on a part printed off the other\'s grid', () => {
    for (const p of [[575, 115], [700, 445], [640, 200]]) expect(inside(room('planks'), frac(p[0], p[1], W, H))).toBe(true)
    for (const p of [[730, 115], [845, 445]]) expect(inside(room('grey'), frac(p[0], p[1], W, H))).toBe(true)
    expect(inside(room('planks'), frac(800, 280, W, H))).toBe(false)
    expect(inside(room('grey'), frac(640, 280, W, H))).toBe(false)
  })
})

describe('outlines', () => {
  it('traces a shape\'s outer boundary along pixel edges, ignoring holes', () => {
    // An L of 3x3 with a hole in the middle of its square part.
    const w = 5, h = 5
    const m = new Uint8Array(w * h)
    for (const [x, y] of [[1, 1], [2, 1], [3, 1], [1, 2], [3, 2], [1, 3], [2, 3], [3, 3], [1, 4]]) m[y * w + x] = 1
    const ring = traceOuter(m, w, h)
    expect(ring).toEqual([{ x: 1, y: 1 }, { x: 4, y: 1 }, { x: 4, y: 4 }, { x: 2, y: 4 }, { x: 2, y: 5 }, { x: 1, y: 5 }])
  })

  it('simplifies a closed outline', () => {
    const ring: Pt[] = [{ x: 0, y: 0 }, { x: 5, y: 0.2 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
    expect(simplifyClosed(ring, 1)).toHaveLength(4)
  })
})

describe('withPlayerAreas', () => {
  const sq = (x: number) => [{ x, y: 0 }, { x: x + 0.1, y: 0 }, { x: x + 0.1, y: 0.1 }, { x, y: 0.1 }]
  const map = { title: 'Crypt', imageId: 'crypt.png', pins: [
    { id: 'a', name: 'A', x: 0.05, y: 0.05, pcs: [] },
    { id: 'p', name: 'Passage', x: 0.35, y: 0.05, pcs: [] },
  ] }
  it('sends only the revealed areas, masks the map, and drops a passage\'s pin', () => {
    const out = withPlayerAreas(map, [
      { id: 'a', key: '1', revealed: true, area: { points: sq(0) } },
      { id: 'b', key: '2', area: { points: sq(0.2) } },
      { id: 'p', revealed: true, area: { points: sq(0.3) } },
    ])
    expect(out.masked).toBe(true)
    expect(out.areas!.map(a => a.id)).toEqual(['a', 'p'])
    expect(out.pins.map(p => p.id)).toEqual(['a'])
  })
  it('leaves a map without areas as it was', () => {
    expect(withPlayerAreas(map, [{ id: 'a', key: '1', revealed: true }, { id: 'c', key: '3', area: { points: [], manual: true } }])).toBe(map)
  })
})
