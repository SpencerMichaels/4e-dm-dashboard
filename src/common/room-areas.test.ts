import { describe, expect, it } from 'vitest'
import { estimateGrid, findRooms, fitGrid, luminance, type Pt, type RgbaImage, type RoomResult } from './room-areas'
import { cellAt, cellKey, decodeSquares, encodeSquares, type Cell } from './map-grid'
import { blockCells, mapFromRooms, matchBlocks, seedsOf } from './map-blocks'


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


/** Whether the square under an image point (0-1) is among the squares, on the result's grid. */
const inside = (res: RoomResult, W: number, H: number) => (cells: Cell[] | null | undefined, p: Pt) =>
  !!cells && !!res.grid && cells.some(c => cellKey(c) === cellKey(cellAt(res.grid!, { x: p.x * W, y: p.y * H })))
/** The squares of a rectangle of a 20px grid, [col0, row0, col1, row1] inclusive. */
const block = (c0: number, r0: number, c1: number, r1: number): string[] => {
  const out: string[] = []
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push(cellKey([c, r, 0]))
  return out
}
const keys = (cells: Cell[] | null | undefined) => new Set((cells ?? []).map(cellKey))

describe('findRooms', () => {
  it('measures the grid from its thin lines, and fits its lattice', () => {
    const { img } = dungeon()
    const g = estimateGrid(luminance(img), img.width, img.height)
    expect(g).not.toBeNull()
    expect(Math.abs(g! - 20)).toBeLessThan(1)
    const grid = fitGrid(img)!
    expect(Math.abs(grid.size - 20)).toBeLessThan(0.2)
    // Lines at multiples of 20: the lattice's corner on one (offset 0, or a whole square).
    for (const o of [grid.x, grid.y]) expect(Math.min(o % 20, 20 - (o % 20))).toBeLessThan(1)
    expect(grid.regions).toBeUndefined()
  })

  it('gives each pinned room the squares of its floor, the doorways closed', () => {
    const { img, W, H } = dungeon()
    // A's pin is on its label (nudged to the floor); B's off centre.
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(140, 120, W, H) }, { id: 'B', ...frac(420, 80, W, H) }] })
    // A is [40, 40, 200, 160]: columns 2-11, rows 2-9 of the 20px grid, exactly.
    expect(keys(res.rooms.get('A'))).toEqual(new Set(block(2, 2, 11, 9)))
    expect(keys(res.rooms.get('B'))).toEqual(new Set(block(18, 2, 27, 9)))
  })

  it('makes passages of the floor no pin reached; one through a doorway without a door is one', () => {
    const { img, W, H } = dungeon()
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(140, 120, W, H) }, { id: 'B', ...frac(460, 120, W, H) }], unkeyed: true })
    const at = inside(res, W, H)
    const holding = (x: number, y: number) => res.unkeyed.filter(u => at(u.cells, frac(x, y, W, H)))
    // The corridor A-B; room C and the corridor down to it from B, open to each other (nothing drawn between them).
    expect(holding(300, 120)).toHaveLength(1)
    expect(holding(460, 410)).toHaveLength(1)
    expect(holding(460, 270)[0]).toBe(holding(460, 410)[0])
    expect(holding(140, 120)).toHaveLength(0)
    expect(holding(460, 120)).toHaveLength(0)
    expect(res.unkeyed).toHaveLength(2)
    // Each one's point is on one of its squares.
    for (const u of res.unkeyed) expect(at(u.cells, u.at)).toBe(true)
    // No square is two places'.
    const all = [...res.rooms.values(), ...res.unkeyed.map(u => u.cells)].flatMap(c => (c ?? []).map(cellKey))
    expect(new Set(all).size).toBe(all.length)
  })

  it('gives the floor no pin reached to blocks, and again from scratch, keeping their Hidden', () => {
    const { img, W, H } = dungeon()
    const seeds = [{ id: 'A', ...frac(140, 120, W, H) }, { id: 'B', ...frac(460, 120, W, H) }]
    const res = findRooms(img, { seeds, unkeyed: true })
    const rooms = [...res.rooms.values()].flatMap(c => (c ?? []).map(cellKey))
    const blocks = matchBlocks(undefined, res.unkeyed.map(u => u.cells), rooms)
    expect(blocks).toHaveLength(2)
    expect(blocks.every(b => !b.revealed && !b.manual)).toBe(true)
    const owned = [...rooms, ...blocks.flatMap(b => blockCells(b).map(cellKey))]
    expect(new Set(owned).size).toBe(owned.length)
    // The DM reveals the corridor A-B and paints the other block's last square as a block of their own.
    const at = inside(res, W, H)
    const corridor = blocks.find(b => at(blockCells(b), frac(300, 120, W, H)))!
    const other = blocks.find(b => b !== corridor)!
    const painted = { id: 'mine', squares: encodeSquares(blockCells(other).slice(-1)), manual: true }
    const before = [{ ...corridor, revealed: true }, { ...other, squares: encodeSquares(blockCells(other).slice(0, -1)) }, painted]
    // Again, from scratch (nothing fixed, as LocationEditor runs it): the blocks as first found, the corridor still revealed.
    const res2 = findRooms(img, { seeds, unkeyed: true })
    const again = matchBlocks(before, res2.unkeyed.map(u => u.cells), [...res2.rooms.values()].flatMap(c => (c ?? []).map(cellKey)))
    expect(again).toHaveLength(2)
    expect(again.find(b => b.id === corridor.id)).toEqual({ ...corridor, revealed: true })
    expect(again.find(b => b.id === other.id)?.squares).toEqual(other.squares)
    expect(again.some(b => b.id === 'mine' || b.manual)).toBe(false)
  })

  it('Find rooms from scratch refills an erased room, a reset one and a deleted block (the DM\'s House of Night G11 and its hallway, 2026-11-29)', () => {
    const { img, W, H } = dungeon()
    const pins = { A: frac(140, 120, W, H), B: frac(460, 120, W, H), C: frac(460, 410, W, H) }
    const first = findRooms(img, { seeds: Object.entries(pins).map(([id, p]) => ({ id, ...p })), unkeyed: true })
    const at = inside(first, W, H)
    const corridorAB = first.unkeyed.find(u => at(u.cells, frac(300, 120, W, H)))!.cells
    // A erased to nothing in the rooms view (`manual`, no squares), B painted over the corridor A-B, whose block the DM
    // then deleted, C with no area (never found, or reset).
    const places = [
      { id: 'A', mapPos: pins.A, area: { squares: [], manual: true } },
      { id: 'B', mapPos: pins.B, area: { squares: encodeSquares([...first.rooms.get('B')!, ...corridorAB]), manual: true } },
      { id: 'C', mapPos: pins.C },
    ]
    const res = findRooms(img, { seeds: places.flatMap(seedsOf), unkeyed: true })
    const out = mapFromRooms(places, res.rooms, res.unkeyed.map(u => u.cells), [])
    // Every room as the first run found it, none the DM's; the corridor A-B a block again, hidden.
    for (const id of ['A', 'B', 'C']) expect(keys(decodeSquares(out.areas.get(id)))).toEqual(keys(first.rooms.get(id)))
    expect(out.blocks).toHaveLength(first.unkeyed.length)
    const corridor = out.blocks.find(b => at(blockCells(b), frac(300, 120, W, H)))
    expect(corridor && keys(blockCells(corridor))).toEqual(keys(corridorAB))
    expect(out.blocks.every(b => !b.revealed && !b.manual)).toBe(true)
    expect(out.found).toBe(3 + first.unkeyed.length)
    const all = [...[...out.areas.values()].flatMap(s => decodeSquares(s).map(cellKey)), ...out.blocks.flatMap(b => blockCells(b).map(cellKey))]
    expect(new Set(all).size).toBe(all.length)
  })
  it('works the same on a big map (downscaled for the fill)', () => {
    const { img, W, H } = dungeon(3)
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(420, 360, W, H) }, { id: 'B', ...frac(1380, 360, W, H) }], unkeyed: true })
    expect(Math.abs(res.grid!.size - 60)).toBeLessThan(1)
    const at = inside(res, W, H)
    expect(at(res.rooms.get('A'), frac(130, 130, W, H))).toBe(true)
    expect(at(res.rooms.get('A'), frac(900, 360, W, H))).toBe(false)
    expect(at(res.rooms.get('B'), frac(1650, 580, W, H))).toBe(true)
    expect(res.rooms.get('A')).toHaveLength(80)
    expect(res.unkeyed).toHaveLength(2)
  })

  it('uses the grid it is given', () => {
    const { img, W, H } = dungeon()
    // Half a square off the drawn grid: the squares follow the given one, those half on A's floor A's, and the corners
    // too (a quarter on it, between two of A's squares: `joinSquares`).
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(140, 120, W, H) }], grid: { size: 20, x: 10, y: 10 } })
    expect(res.grid).toEqual({ size: 20, x: 10, y: 10 })
    expect(keys(res.rooms.get('A'))).toEqual(new Set(block(1, 1, 11, 9)))
  })

  it('finds nothing on a map without a grid', () => {
    const c = canvas(300, 200)
    c.fill([40, 40, 200, 120], FLOOR)
    const res = findRooms(c.img, { seeds: [{ id: 'X', x: 0.5, y: 0.5 }], unkeyed: true })
    expect(res.grid).toBeNull()
    expect(res.rooms.get('X')).toBeNull()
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
    const at = inside(res, W, H)
    expect(at(res.rooms.get('L'), { x: 0.1, y: 0.2 })).toBe(true)
    expect(at(res.rooms.get('L'), { x: 0.9, y: 0.2 })).toBe(false)
    expect(at(res.rooms.get('R'), { x: 0.9, y: 0.8 })).toBe(true)
  })

  it('splits a room holding two pins between them', () => {
    const W = 600, H = 300
    const c = canvas(W, H)
    c.fill([20, 20, 360, 160], FLOOR)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'L', ...frac(90, 100, W, H) }, { id: 'R', ...frac(310, 100, W, H) }] })
    const at = inside(res, W, H)
    expect(at(res.rooms.get('L'), frac(30, 30, W, H))).toBe(true)
    expect(at(res.rooms.get('L'), frac(370, 170, W, H))).toBe(false)
    expect(at(res.rooms.get('R'), frac(370, 170, W, H))).toBe(true)
  })

  it('leaves squares already decided alone and fills around them', () => {
    const { img, W, H } = dungeon()
    const fixedA = block(2, 2, 11, 9).map(k => { const [c, r] = k.slice(2).split(',').map(Number); return [c, r, 0] as Cell })
    const res = findRooms(img, { seeds: [{ id: 'B', ...frac(460, 120, W, H) }], fixed: fixedA, unkeyed: true })
    const at = inside(res, W, H)
    expect(at(res.rooms.get('B'), frac(460, 120, W, H))).toBe(true)
    expect(res.unkeyed.some(u => at(u.cells, frac(140, 120, W, H)))).toBe(false)
  })
})

// Invented reproductions of what the DM saw on real maps (2026-11-20): a hallway cut into pieces where it narrows, a
// key printed in each of three closets, cells off a corridor through door bars.

/** A white door bar across a gap in a wall: light, thin, about two thirds of a square. */
const GREY_FLOOR = 180
const doorBar = (c: ReturnType<typeof canvas>, [x, y, w, h]: Rect) => c.fill([x, y, w, h], 250)

describe('findRooms: hallways, keys of several rooms, pockets', () => {
  it('a hallway narrowing and widening around a room, no wall across it, is one passage', () => {
    // A building's floor [40, 40, 320, 240] on rock; the keyed room R inside it, its walls rock 6px thick, a door bar
    // in its south wall. Around R the hallway is a square wide on the west, a square and a half on the north, four
    // squares on the east, three on the south (the manor's hallway around its courtyard came out as five pieces).
    const W = 400, H = 320
    const c = canvas(W, H)
    c.fill([40, 40, 320, 240], FLOOR)
    c.fill([60, 70, 220, 150], 40)
    c.fill([66, 76, 208, 138], FLOOR)
    c.grid(20)
    c.fill([162, 214, 16, 6], FLOOR)
    doorBar(c, [163, 214, 14, 6])
    c.label(170, 145)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(170, 145, W, H) }], unkeyed: true })
    const at = inside(res, W, H)
    expect(res.unkeyed).toHaveLength(1)
    const hall = res.unkeyed[0].cells
    for (const p of [[150, 55], [50, 150], [320, 150], [170, 250], [50, 55], [340, 265]]) expect(at(hall, frac(p[0], p[1], W, H))).toBe(true)
    expect(at(hall, frac(170, 145, W, H))).toBe(false)
    expect(at(res.rooms.get('R'), frac(100, 100, W, H))).toBe(true)
  })

  it('a place with a pin in each of its rooms gets all of them', () => {
    // Three closets along a hall, the same key printed in each (the manor's A13, the Chandlery's C5).
    const W = 360, H = 220
    const c = canvas(W, H)
    for (const x of [40, 120, 200]) c.fill([x, 40, 60, 60], FLOOR)
    c.fill([40, 120, 280, 60], FLOOR)
    for (const x of [60, 140, 220]) c.fill([x, 100, 20, 20], FLOOR) // doorways
    c.grid(20)
    for (const x of [70, 150, 230]) c.label(x, 70)
    const seeds = [70, 150, 230].map(x => ({ id: 'C', ...frac(x, 70, W, H) }))
    const res = findRooms(c.img, { seeds, unkeyed: true })
    const at = inside(res, W, H)
    for (const x of [50, 130, 210, 90, 170, 250]) expect(at(res.rooms.get('C'), frac(x, 50, W, H))).toBe(true)
    expect(at(res.rooms.get('C'), frac(180, 150, W, H))).toBe(false)
    expect(res.unkeyed.filter(u => at(u.cells, frac(180, 150, W, H)))).toHaveLength(1)
  })

  it('small rooms opening onto one place alone are its; one opening onto two places stays out', () => {
    // A corridor a square wide (the pin K on its label, which fills it), cells a square wide off it through door bars
    // in its north and south walls (the manor's A15); a room L to the north, and one cell between L and the corridor
    // with a door bar into each.
    // A grey floor, as the books' (their white door bars are lighter than it).
    const W = 440, H = 260
    const c = canvas(W, H)
    c.fill([40, 120, 320, 20], GREY_FLOOR) // the corridor, y 120-140
    const cells: Rect[] = [[60, 80, 20, 34], [140, 146, 20, 34], [220, 146, 20, 34]]
    for (const r of cells) c.fill(r, GREY_FLOOR)
    c.fill([240, 20, 120, 40], GREY_FLOOR) // L, y 20-60
    c.fill([300, 66, 20, 48], GREY_FLOOR) // the cell between L and the corridor, y 66-114
    c.grid(20)
    doorBar(c, [62, 114, 16, 6]); doorBar(c, [142, 140, 16, 6]); doorBar(c, [222, 140, 16, 6])
    doorBar(c, [302, 60, 16, 6]); doorBar(c, [302, 114, 16, 6])
    c.label(190, 130)
    c.label(300, 40)
    const res = findRooms(c.img, { seeds: [{ id: 'K', ...frac(190, 130, W, H) }, { id: 'L', ...frac(300, 40, W, H) }], unkeyed: true })
    const at = inside(res, W, H)
    const K = res.rooms.get('K')
    for (const p of [[50, 130], [350, 130], [70, 95], [150, 165], [230, 165]]) expect(at(K, frac(p[0], p[1], W, H))).toBe(true)
    expect(at(K, frac(310, 90, W, H))).toBe(false)
    expect(at(res.rooms.get('L'), frac(310, 90, W, H))).toBe(false)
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
  const at = inside(res, W, H)

  it('measures a grid drawn in light lines, and the part printed off it as a region of its own', () => {
    expect(res.grid).not.toBeNull()
    expect(Math.abs(res.grid!.size - 30)).toBeLessThan(0.3)
    const regions = res.grid!.regions ?? []
    expect(regions).toHaveLength(1)
    // Building 2 ([560, 100]..[860, 460]), its lines 11px off building 1's.
    const [x0, y0, x1, y1] = regions[0].box
    expect(x0).toBeGreaterThan(500); expect(x0).toBeLessThan(575); expect(y0).toBeGreaterThan(20); expect(y0).toBeLessThan(115)
    expect(x1).toBeGreaterThan(845); expect(y1).toBeGreaterThan(445)
    expect(Math.min(Math.abs(regions[0].x % 30 - 11), Math.abs(regions[0].x % 30 - 11 - 30))).toBeLessThan(1.5)
  })

  it('never takes the paper around a building, light as its floor, as a room or a passage', () => {
    for (const id of ['west', 'east', 'planks', 'grey']) expect(room(id)).toBeTruthy()
    // The paper beside each building, and the compass.
    for (const p of [[30, 30], [520, 200], [875, 300], [151, 470], [100, 470], [700, 540]]) {
      for (const id of ['west', 'east', 'planks', 'grey']) expect(at(room(id), frac(p[0], p[1], W, H))).toBe(false)
      expect(res.unkeyed.some(u => at(u.cells, frac(p[0], p[1], W, H)))).toBe(false)
    }
    expect(res.unkeyed).toHaveLength(0)
  })

  it('splits rooms at a thin wall drawn in a colour, its doorway closed', () => {
    for (const p of [[80, 80], [255, 310], [120, 300]]) expect(at(room('west'), frac(p[0], p[1], W, H))).toBe(true)
    for (const p of [[300, 80], [460, 310], [420, 195]]) expect(at(room('west'), frac(p[0], p[1], W, H))).toBe(false)
  })

  it('takes in the furniture a pin sits on and the label it stands on', () => {
    for (const p of [[300, 80], [460, 310], [367, 130], [367, 260]]) expect(at(room('east'), frac(p[0], p[1], W, H))).toBe(true)
    expect(at(room('west'), frac(170, 195, W, H))).toBe(true)
  })

  it('fills a textured floor whole, on a part printed off the other\'s grid', () => {
    // Squares half off its floor (its walls are not on its grid lines) are not its: points a little in from its corners.
    for (const p of [[590, 130], [690, 430], [640, 200]]) expect(at(room('planks'), frac(p[0], p[1], W, H))).toBe(true)
    for (const p of [[745, 130], [830, 430]]) expect(at(room('grey'), frac(p[0], p[1], W, H))).toBe(true)
    expect(at(room('planks'), frac(800, 280, W, H))).toBe(false)
    expect(at(room('grey'), frac(640, 280, W, H))).toBe(false)
  })
})

// Invented reproductions of what the DM saw on real maps (2026-11-20, second review): squares cut by a diagonal or a
// curved wall, rock a little darker than the floor past a thin broken wall, a room's corridor up to a door, the rest of
// a room past a narrowing, closets smaller than a square.

/** Each 20px square's share of floor (pixels lighter than the rock: the floor or its grid lines), by cell key. */
function floorShares(img: RgbaImage, step = 20) {
  const out = new Map<string, number>()
  for (let r = 0; r < Math.floor(img.height / step); r++) for (let c = 0; c < Math.floor(img.width / step); c++) {
    let n = 0
    for (let y = r * step; y < (r + 1) * step; y++) for (let x = c * step; x < (c + 1) * step; x++) if (img.data[4 * (y * img.width + x)] > 150) n++
    out.set(cellKey([c, r, 0]), n / (step * step))
  }
  return out
}

/** Every square at least `most` floor is the place's; none under `least` is. */
function expectShares(res: RoomResult, img: RgbaImage, cells: Cell[] | null | undefined, most: number, least: number) {
  const have = keys(cells)
  let partial = 0
  for (const [k, share] of floorShares(img)) {
    if (share >= most) expect(have.has(k), `${k} (${share.toFixed(2)} floor)`).toBe(true)
    if (share < least) expect(have.has(k), `${k} (${share.toFixed(2)} floor)`).toBe(false)
    if (share >= most && share < 0.6) partial++
  }
  expect(res.grid).not.toBeNull()
  return partial
}

describe('findRooms: walls off the grid', () => {
  it('a diagonal hallway has the squares its walls cut in half', () => {
    // A hallway four squares wide running at 45 degrees from a room in the north-west to one in the south-east; its
    // walls (rock) cut every square along them, a third of them floor.
    const W = 440, H = 440
    const c = canvas(W, H)
    c.fill([20, 20, 100, 100], FLOOR)
    c.fill([320, 320, 100, 100], FLOOR)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(x - y) <= 36 && x + y > 200 && x + y < 680) c.fill([x, y, 1, 1], FLOOR)
    // Doors where it meets the rooms: a wall across it, a door bar in it.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(x + y - 240) <= 3 && Math.abs(x - y) <= 40 && Math.abs(x - y) > 12) c.fill([x, y, 1, 1], 40)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(x + y - 640) <= 3 && Math.abs(x - y) <= 40 && Math.abs(x - y) > 12) c.fill([x, y, 1, 1], 40)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'NW', ...frac(70, 70, W, H) }, { id: 'SE', ...frac(370, 370, W, H) }, { id: 'hall', ...frac(220, 220, W, H) }], unkeyed: true })
    // Only the stretch between the doors is the hallway's.
    const hall = res.rooms.get('hall')
    const shares = floorShares(c.img)
    let partial = 0
    for (const [k, share] of shares) {
      const [col, row] = k.slice(2).split(',').map(Number), sum = (col + row + 1) * 20
      if (sum < 270 || sum > 610) continue
      if (share >= 0.3) expect(keys(hall).has(k), `${k} (${share.toFixed(2)} floor)`).toBe(true)
      if (share < 0.15) expect(keys(hall).has(k), `${k} (${share.toFixed(2)} floor)`).toBe(false)
      if (share >= 0.3 && share < 0.6) partial++
    }
    expect(partial).toBeGreaterThan(6)
  })

  it('a round room has the squares its curved wall cuts', () => {
    const W = 400, H = 360
    const c = canvas(W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - 160) ** 2 + (y - 160) ** 2 <= 92 ** 2) c.fill([x, y, 1, 1], FLOOR)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(160, 160, W, H) }], unkeyed: true })
    expect(expectShares(res, c.img, res.rooms.get('R'), 0.3, 0.15)).toBeGreaterThan(4)
  })

  it('a room with a corner cut at 45 degrees has the half squares along it', () => {
    const W = 400, H = 340
    const c = canvas(W, H)
    c.fill([40, 40, 240, 200], FLOOR)
    // The north-west corner cut off along a diagonal of the grid, its wall 4px past it: the squares along it a third floor, as a thick wall leaves them.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x + y < 184) c.fill([x, y, 1, 1], 40)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(180, 150, W, H) }], unkeyed: true })
    expect(expectShares(res, c.img, res.rooms.get('R'), 0.3, 0.15)).toBeGreaterThan(2)
  })
})

describe('findRooms: rock, corridors and closets', () => {
  it('never takes rock a little darker than the floor past a thin wall broken in places', () => {
    // A room of floor on textured rock barely darker (half their difference in lightness is about the floor's
    // tolerance), its walls a dark line 2px wide with gaps, which the work scale blurs (the House of Night's basement);
    // the grid, 45px, printed faintly over the rock near the room too.
    const S = 45, W = 18 * S, H = 14 * S
    const c = canvas(W, H, 40)
    const room: Rect = [4 * S, 3 * S, 8 * S, 6 * S]
    const inRoom = (x: number, y: number) => x >= room[0] && x < room[0] + room[2] && y >= room[1] && y < room[1] + room[3]
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const line = x % S === 0 || y % S === 0
      if (inRoom(x, y)) c.fill([x, y, 1, 1], line ? 160 : FLOOR)
      else c.fill([x, y, 1, 1], line && x >= 2 * S && x < 14 * S && y >= S && y < 11 * S ? 175 : 140 + (((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0) % 25))
    }
    const [rx, ry, rw, rh] = room
    for (const [x, y, w, h] of [[rx - 2, ry - 2, rw + 4, 2], [rx - 2, ry + rh, rw + 4, 2], [rx - 2, ry - 2, 2, rh + 4], [rx + rw, ry - 2, 2, rh + 4]] as Rect[]) c.fill([x, y, w, h], 25)
    for (const [x, y, w, h] of [[rx + 2 * S, ry - 2, 10, 2], [rx + rw, ry + 3 * S, 2, 10], [rx + 5 * S, ry + rh, 10, 2]] as Rect[]) c.fill([x, y, w, h], 150)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(rx + rw / 2, ry + rh / 2, W, H) }], unkeyed: true })
    expect(res.grid && Math.abs(res.grid.size - S)).toBeLessThan(1)
    // The room's 8 x 6 squares, nothing outside it.
    const at = inside(res, W, H)
    expect(res.rooms.get('R')).toHaveLength(48)
    for (let y = ry + S / 2; y < ry + rh; y += S) for (let x = rx + S / 2; x < rx + rw; x += S) expect(at(res.rooms.get('R'), frac(x, y, W, H))).toBe(true)
  })

  it('a corridor out of a room, open to it, is the room\'s up to its door', () => {
    // Room R (2x2 squares) with a stub corridor narrower than a square east to a door into a hallway between two other
    // rooms (the manor's A16).
    const W = 440, H = 260
    const c = canvas(W, H)
    c.fill([40, 40, 60, 60], GREY_FLOOR) // R
    c.fill([100, 63, 54, 14], GREY_FLOOR) // its corridor
    c.fill([160, 20, 40, 220], GREY_FLOOR) // the hallway, north-south
    c.fill([154, 63, 6, 14], GREY_FLOOR); doorBar(c, [155, 63, 4, 14])
    c.fill([240, 20, 140, 80], GREY_FLOOR); c.fill([200, 50, 40, 20], GREY_FLOOR) // room N, open to the hallway
    c.fill([240, 160, 140, 80], GREY_FLOOR); c.fill([200, 190, 40, 20], GREY_FLOOR) // room S
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(70, 70, W, H) }, { id: 'N', ...frac(310, 60, W, H) }, { id: 'S', ...frac(310, 200, W, H) }], unkeyed: true })
    const at = inside(res, W, H)
    for (const x of [110, 130]) expect(at(res.rooms.get('R'), frac(x, 70, W, H))).toBe(true)
    expect(at(res.rooms.get('R'), frac(180, 70, W, H))).toBe(false)
  })

  it('the rest of a room past a narrowing, open to it and nothing else, is the room\'s', () => {
    // Room L (4x4 squares) opening a square and a half wide onto a larger dead end (6x6) through a thick wall: the
    // closing parts them; the dead end is no passage (the Chandlery's floor past its furnace).
    const W = 380, H = 200
    const c = canvas(W, H)
    c.fill([20, 40, 80, 80], FLOOR)
    c.fill([120, 20, 120, 120], FLOOR)
    c.fill([100, 60, 20, 30], FLOOR)
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'L', ...frac(60, 80, W, H) }], unkeyed: true })
    const at = inside(res, W, H)
    for (const p of [[130, 30], [230, 130], [180, 80]]) expect(at(res.rooms.get('L'), frac(p[0], p[1], W, H))).toBe(true)
    expect(res.unkeyed).toHaveLength(0)
  })

  it('closets smaller than a square, through a door bar, are their room\'s', () => {
    // A room with three closets 14px across off its north wall, each through a door bar (the House of Night's G15).
    const W = 320, H = 220
    const c = canvas(W, H)
    c.fill([40, 80, 240, 100], GREY_FLOOR)
    for (const x of [63, 143, 223]) { c.fill([x, 61, 14, 14], GREY_FLOOR); c.fill([x, 75, 14, 5], GREY_FLOOR); doorBar(c, [x, 75, 14, 5]) }
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(160, 130, W, H) }], unkeyed: true })
    const at = inside(res, W, H)
    for (const x of [70, 150, 230]) expect(at(res.rooms.get('R'), frac(x, 68, W, H))).toBe(true)
  })
})

// Invented reproductions of what the DM saw on Boroi Manor after Find rooms again (2026-11-20, third review): the tip of
// a diagonal wall's corner a little under a third floor, at a hallway's corner and in a vault's bow beside a statue; a
// square of a hallway pinched by pillars left out between the hallway's two pieces.

/** Each square's owner on a 20px grid, by "col,row": a room's id, or "block <n>". */
function owners(res: RoomResult) {
  const out = new Map<string, string>()
  for (const [id, cells] of res.rooms) for (const c of cells ?? []) out.set(`${c[0]},${c[1]}`, id)
  res.unkeyed.forEach((u, n) => { for (const c of u.cells) out.set(`${c[0]},${c[1]}`, `block ${n}`) })
  return out
}

describe('findRooms: squares between squares of one area', () => {
  it('a hallway has the corner squares a diagonal wall leaves a quarter floor', () => {
    // A building [40, 40]..[300, 260] round a room R (its walls 6px of rock, a door bar south); the hallway round R is
    // a block. Its north-east corner is cut by a diagonal 6px off the grid's, so the squares along it alternate nearly
    // whole and a quarter floor (the manor's hallway beside A5): the quarter ones have hallway on two sides.
    const W = 360, H = 300
    const c = canvas(W, H)
    c.fill([40, 40, 260, 220], GREY_FLOOR)
    c.fill([94, 94, 132, 112], 40); c.fill([100, 100, 120, 100], GREY_FLOOR)
    c.fill([150, 200, 20, 6], GREY_FLOOR)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x - y > 214) c.fill([x, y, 1, 1], 40)
    c.grid(20)
    doorBar(c, [151, 200, 18, 6])
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(160, 150, W, H) }], unkeyed: true })
    expect(res.unkeyed).toHaveLength(1)
    const own = owners(res), shares = floorShares(c.img)
    for (const k of ['13,2', '14,3']) {
      expect(shares.get(`0:${k}`)).toBeLessThan(0.3)
      expect(own.get(k), k).toBe('block 0')
    }
    for (const [k, share] of shares) if (share < 0.15) expect(own.has(k.slice(2)), k).toBe(false)
  })

  it('a room\'s pointed bow has its half squares, a statue in one', () => {
    // A room with a bow to the west, its point at the middle of a grid line; a dark round statue in the bow's upper half
    // square leaves it under a third floor (the manor's vault, A14).
    const W = 360, H = 300
    const c = canvas(W, H)
    c.fill([120, 80, 180, 120], FLOOR)
    for (let y = 80; y < 200; y++) for (let x = 40; x < 120; x++) if (Math.abs(y - 140) < (x - 40) * 0.75) c.fill([x, y, 1, 1], FLOOR)
    c.grid(20)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - 92, y - 140) < 8) c.fill([x, y, 1, 1], 60)
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(220, 140, W, H) }], unkeyed: true })
    const own = owners(res)
    // The bow's two squares at its widest, cut by its sides, the statue in the upper: both the room's.
    expect(own.get('2,6')).toBe('R')
    expect(own.get('2,7')).toBe('R')
    for (const [k, share] of floorShares(c.img)) if (share < 0.15) expect(own.has(k.slice(2)), k).toBe(false)
  })

  it('a hallway pinched by pillars is one block, the square between its pieces in it', () => {
    // Room R with a door north onto an L-shaped hallway a square wide (north, then down the east), which ends at a door
    // into room S; two pillars pinch the east stretch to 6px (the closing cuts it there, the pieces never meet along
    // half a square, and the pinched square was no one's).
    const W = 400, H = 300
    const c = canvas(W, H)
    c.fill([60, 60, 140, 120], GREY_FLOOR) // R
    c.fill([300, 200, 80, 80], GREY_FLOOR); c.fill([280, 240, 20, 20], GREY_FLOOR) // S, its doorway
    c.fill([20, 20, 260, 20], GREY_FLOOR); c.fill([260, 20, 20, 240], GREY_FLOOR) // the hallway
    c.fill([120, 40, 20, 20], GREY_FLOOR) // R's doorway
    c.grid(20)
    doorBar(c, [121, 52, 18, 5]); doorBar(c, [282, 241, 5, 18])
    c.fill([260, 100, 7, 20], 40); c.fill([273, 100, 7, 20], 40) // the pillars
    const res = findRooms(c.img, { seeds: [{ id: 'R', ...frac(130, 120, W, H) }, { id: 'S', ...frac(340, 240, W, H) }], unkeyed: true })
    expect(res.unkeyed).toHaveLength(1)
    const own = owners(res)
    for (const k of ['2,1', '13,1', '13,4', '13,5', '13,6', '13,12']) expect(own.get(k), k).toBe('block 0')
    expect(own.get('8,5')).toBe('R')
    expect(own.get('16,12')).toBe('S')
  })
})

// Invented reproduction of the House of Night's dining room (G11), 2026-11-20: a room inside a hallway that wraps round
// it, entered by door bars, a long table under its pin, a stair in its corner with a label's leader line drawn across
// its wall from the hallway.

/** A building's floor with a hallway two squares wide round room R (its walls 6px of rock), door bars east and south. */
function ringHall(opts: { other?: boolean } = {}) {
  const W = 400, H = 400
  const c = canvas(W, H)
  c.fill([40, 40, 320, 320], GREY_FLOOR) // the building's floor: the hallway round R
  c.fill([114, 94, 132, 212], 40); c.fill([120, 100, 120, 200], GREY_FLOOR) // R: columns 6-11, rows 5-14
  // Q, a room off the hallway's east side through a door.
  if (opts.other) { c.fill([280, 94, 66, 66], 40); c.fill([286, 100, 54, 54], GREY_FLOOR); c.fill([280, 120, 6, 20], GREY_FLOOR) }
  c.grid(20)
  c.fill([136, 100, 6, 40], 40) // the stair's side wall
  for (let y = 102; y < 136; y += 6) c.fill([120, y, 16, 2], 120) // its steps
  c.fill([160, 140, 40, 120], 110); c.fill([164, 144, 32, 112], 140) // the table, dark wood
  c.fill([240, 190, 6, 20], GREY_FLOOR); doorBar(c, [240, 191, 6, 18]) // the east door
  c.fill([170, 300, 20, 6], GREY_FLOOR); doorBar(c, [171, 300, 18, 6]) // the south door
  if (opts.other) doorBar(c, [280, 121, 6, 18])
  // A label's leader line in the hallway ("Door to Floor"), white outlined in black, across R's north wall to the stair.
  for (let t = 0; t <= 40; t++) c.fill([98 + t, 68 + t, 5, 5], 20)
  for (let t = 0; t <= 40; t++) c.fill([99 + t, 69 + t, 3, 3], 250)
  return { ...c, W, H }
}

describe('findRooms: a room inside a hallway', () => {
  const room = new Set(block(6, 5, 11, 14))
  it('keeps the hallway out of the room, the table under its pin and the stair in it', () => {
    for (const other of [false, true]) {
      const { img, W, H } = ringHall({ other })
      const seeds = [{ id: 'R', ...frac(180, 200, W, H) }, ...(other ? [{ id: 'Q', ...frac(313, 127, W, H) }] : [])]
      const res = findRooms(img, { seeds, unkeyed: true })
      const R = keys(res.rooms.get('R'))
      for (const k of R) expect(room.has(k), `${other} ${k}`).toBe(true)
      for (const k of block(6, 5, 11, 14)) expect(R.has(k), `${other} ${k}`).toBe(true)
      expect(res.unkeyed, `${other}`).toHaveLength(1)
      const hall = keys(res.unkeyed[0].cells)
      for (const k of hall) expect(room.has(k), `${other} ${k}`).toBe(false)
      for (const k of [cellKey([3, 3, 0]), cellKey([15, 10, 0]), cellKey([9, 16, 0]), cellKey([3, 15, 0])]) expect(hall.has(k), `${other} ${k}`).toBe(true)
    }
  })

  it('keeps it out wherever in the room the pin is', () => {
    const { img, W, H } = ringHall()
    const bad: string[] = []
    // Near its corners and walls, on the stair, on and beside the table, by the doors.
    for (const [x, y] of [[124, 104], [130, 120], [146, 104], [236, 104], [236, 296], [124, 296], [180, 104], [124, 200], [236, 200], [180, 296], [162, 142], [198, 258], [180, 200], [150, 200], [210, 200], [234, 192], [178, 294]]) {
      const res = findRooms(img, { seeds: [{ id: 'R', ...frac(x, y, W, H) }], unkeyed: true })
      for (const k of keys(res.rooms.get('R'))) if (!room.has(k)) bad.push(`pin ${x},${y}: ${k}`)
    }
    expect(bad).toEqual([])
  }, 30_000)
})

// After the maps of two other books (2026-11-20): rock between a cellar's corridors near the floor's colour behind faint
// walls, and two pins in one open room where one pin's part came out a piece of its own.

describe('findRooms: rock on the grid, two pins in one room', () => {
  it('never takes the rock a corridor goes round, its colour near the floor\'s and its walls faint', () => {
    // A corridor a square wide round a block of rock 4 squares across (the Plague House cellar): brown rock a little
    // darker than the grey floor, walls a faint outline 2px wide the floor's tolerance takes for floor, the grid on the
    // floor only.
    const S = 40, W = 14 * S, H = 12 * S
    const c = colorCanvas(W, H, 3)
    c.floor([0, 0, W, H], [95, 72, 55])
    const loop = ([[4, 3, 6, 1], [4, 8, 6, 1], [4, 3, 1, 6], [9, 3, 1, 6]] as Rect[]).map(r => r.map(n => n * S) as Rect)
    for (const [x, y, w, h] of loop) c.fill([x - 2, y - 2, w + 4, h + 4], [62, 56, 50])
    for (const r of loop) { c.floor(r, [132, 126, 118]); c.grid(r, S, [100, 96, 92]) }
    const res = findRooms(c.img, { seeds: [{ id: 'A', ...frac(4.5 * S, 5.5 * S, W, H) }], unkeyed: true, grid: { size: S, x: 0, y: 0 } })
    const A = keys(res.rooms.get('A'))
    for (const k of [...block(4, 3, 9, 3), ...block(4, 8, 9, 8), ...block(4, 4, 4, 7), ...block(9, 4, 9, 7)]) expect(A.has(k), k).toBe(true)
    // Of the rock inside, its corners at most (two walls drawn on their edges read as the grid).
    const rock = block(5, 4, 8, 7).filter(k => A.has(k))
    expect(rock.length).toBeLessThanOrEqual(4)
    for (const k of block(6, 4, 7, 7)) expect(A.has(k), k).toBe(false)
  })

  it('splits a room between two pins when one pin\'s part came out as a piece the other\'s room took', () => {
    // Hall A (5 x 4 squares) open to a bay B (4 x 1.4) east of it; a slit from the bay to a room too big for an area
    // (`maxFraction`), so the bay's own fill is refused, and the bay, cut off at the slit, is a dead end open to A
    // alone, which takes it (Harrowstone's guard post and mess hall).
    const S = 40, W = 16 * S, H = 10 * S
    const c = colorCanvas(W, H, 5)
    c.fill([0, 0, W, H], [40, 40, 40])
    const rects: Rect[] = [[2 * S, 2 * S, 5 * S, 4 * S], [7 * S, Math.round(3.3 * S), 4 * S, Math.round(1.4 * S)], [11 * S, Math.round(3.8 * S), S, Math.round(0.4 * S)], [12 * S, Math.round(0.5 * S), 3 * S, 9 * S]]
    for (const r of rects) { c.floor(r, [228, 228, 228]); c.grid(r, S, [160, 160, 160]) }
    const a = frac(4.5 * S, 4 * S, W, H), b = frac(9 * S, 4 * S, W, H)
    const res = findRooms(c.img, { seeds: [{ id: 'A', ...a }, { id: 'B', ...b }], unkeyed: true, maxFraction: 0.15, grid: { size: S, x: 0, y: 0 } })
    const at = inside(res, W, H)
    expect(at(res.rooms.get('A'), a)).toBe(true)
    expect(at(res.rooms.get('B'), b)).toBe(true)
    const A = keys(res.rooms.get('A'))
    for (const k of keys(res.rooms.get('B'))) expect(A.has(k), k).toBe(false)
    for (const k of block(2, 2, 6, 5)) expect(A.has(k), k).toBe(true)
  })
})

describe('fitGrid: the grid, not a texture finer than it or a multiple of it', () => {
  /** A 640x560 map, its floor [40, 40, 560, 480] of the given colour on dark rock. */
  const floorMap = (floor: number) => { const c = canvas(640, 560); c.fill([40, 40, 560, 480], floor); return c }

  it('a fine texture of short flecks over the whole map is no grid: the ruled lines are', () => {
    // Grid lines a square (40px) apart on the floor, and light flecks (3px strokes) every 11px everywhere, rock and floor:
    // their period shows across and down as clearly as the grid's (a cracked stone wall's, a dashed border's).
    const c = floorMap(200)
    c.grid(40, 150)
    const get = (x: number, y: number) => c.img.data[4 * (y * 640 + x)]
    const lighter = (x: number, y: number) => { if (x < 640 && y < 560) { const i = 4 * (y * 640 + x); c.img.data[i] = c.img.data[i + 1] = c.img.data[i + 2] = get(x, y) + 40 } }
    for (let y = 2; y < 560; y += 11) for (let x = 2; x < 640; x += 11) for (let k = 0; k < 3; k++) { lighter(x + k, y); lighter(x, y + k) }
    const grid = fitGrid(c.img)!
    expect(Math.abs(grid.size - 40)).toBeLessThan(0.3)
    for (const o of [grid.x, grid.y]) expect(Math.min(o % 40, 40 - (o % 40))).toBeLessThan(1)
  })

  it('tiles two squares wide, their seams heavier than the grid lines between them: the grid is the finer lattice', () => {
    // Seams 3px wide every 80px, and thin faint lines halfway between them: the squares are 40px.
    const c = floorMap(180)
    for (let y = 40; y < 520; y++) {
      for (let x = 40; x < 600; x++) {
        const i = 4 * (y * 640 + x)
        const v = x % 80 < 3 || y % 80 < 3 ? 120 : x % 80 === 40 || y % 80 === 40 ? 168 : 180
        c.img.data[i] = c.img.data[i + 1] = c.img.data[i + 2] = v
      }
    }
    const lum = luminance(c.img)
    expect(Math.abs(estimateGrid(lum, 640, 560)! - 40)).toBeLessThan(0.5)
    const grid = fitGrid(c.img)!
    expect(Math.abs(grid.size - 40)).toBeLessThan(0.3)
    // A seam's middle (1px into it) or a thin line: every 40px from 1, give or take a pixel.
    for (const o of [grid.x, grid.y]) expect(Math.min((o - 1 + 40) % 40, 40 - ((o - 1 + 40) % 40))).toBeLessThan(1.5)
  })
})

describe('findRooms: openings between areas', () => {
  const sideKeys = (cells: Cell[]) => new Set(cells.map(cellKey))

  it('records the sides a doorway opens, between a room and a passage, and none through a wall', () => {
    const { img, W, H } = dungeon()
    const res = findRooms(img, { seeds: [{ id: 'A', ...frac(140, 120, W, H) }, { id: 'B', ...frac(420, 80, W, H) }], unkeyed: true })
    const right = sideKeys(res.openings.right), down = sideKeys(res.openings.down)
    // A (columns 2-11) opens into the corridor A-B (y 110-130: rows 5 and 6) through its east doorway.
    expect([...right].filter(k => k.startsWith('0:11,')).sort()).toEqual(['0:11,5', '0:11,6'])
    // The corridor opens into B (from column 17, its square at the doorway, into B's column 18).
    expect([...right].some(k => /^0:17,[56]$/.test(k))).toBe(true)
    // B opens down into the corridor B-C (columns 22-23 at x 450-470), its bottom row 9.
    expect([...down].filter(k => k.endsWith(',9')).length).toBeGreaterThan(0)
    // Nothing between A and B directly, nor along A's other walls.
    for (const k of right) expect(k).not.toMatch(/^0:(2|3|4|5|6|7|8|9|10),/)
  })

  it('a door bar on the wall between two rooms opens it; a wall without one does not', () => {
    // Three rooms in a row on a 20px grid, walls 6px of rock centred on the lines x 200 and x 400; a door bar across a
    // doorway in the first wall (rows 6-7), the second wall solid.
    const W = 600, H = 360
    const c = canvas(W, H)
    c.fill([40, 40, 157, 280], GREY_FLOOR); c.fill([203, 40, 194, 280], GREY_FLOOR); c.fill([403, 40, 157, 280], GREY_FLOOR)
    c.fill([197, 124, 6, 32], GREY_FLOOR)
    doorBar(c, [198, 126, 4, 28])
    c.grid(20)
    const res = findRooms(c.img, { seeds: [{ id: 'P', ...frac(100, 200, W, H) }, { id: 'Q', ...frac(300, 200, W, H) }, { id: 'S', ...frac(480, 200, W, H) }] })
    const right = [...sideKeys(res.openings.right)]
    expect(right.filter(k => k.startsWith('0:9,')).length).toBeGreaterThan(0)
    expect(right.filter(k => k.startsWith('0:19,'))).toEqual([])
  })
})

// The DM's House of Night (2026-12-11): its walls a thin dark line only a little off the grey floor's colour, so a group's
// floor colour taken from a pin on a darker floor made them floor, and the room inside the hallway ring took the hallway;
// which pin came first decided it (the places listed by key or by file). And Find rooms recorded open sides through every
// wall a break in its line let the floor cross, and round a room's rounded corners.
describe('findRooms: a room ringed by a hallway, its walls faint lines', () => {
  const W = 400, H = 400
  const GREY = 140, DARK = 122
  function faintWalls() {
    const data = new Uint8ClampedArray(W * H * 4)
    const set = ([x, y, w, h]: Rect, [r, g, b]: [number, number, number]) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = 4 * (j * W + i); data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255 }
    }
    const grey = (v: number): [number, number, number] => [v, v, v]
    const LINE: [number, number, number] = [72, 58, 52] // a dark brown line: only a little further from the floor than the floor's own shades
    set([0, 0, W, H], grey(20)) // rock
    set([40, 40, 320, 320], grey(GREY)) // the building: the hallway round R
    set([280, 40, 80, 60], grey(DARK)) // D, in its north-east corner, a darker floor
    // The grid, thin darker lines on the floors.
    for (let y = 40; y < 360; y++) for (let x = 40; x < 360; x++) if (x % 20 === 0 || y % 20 === 0) set([x, y, 1, 1], grey(data[4 * (y * W + x)] - 22))
    const box = (x0: number, y0: number, x1: number, y1: number) => {
      set([x0 - 1, y0 - 1, x1 - x0 + 3, 3], LINE); set([x0 - 1, y1 - 1, x1 - x0 + 3, 3], LINE)
      set([x0 - 1, y0 - 1, 3, y1 - y0 + 3], LINE); set([x1 - 1, y0 - 1, 3, y1 - y0 + 3], LINE)
    }
    box(120, 100, 240, 300) // R: columns 6-11, rows 5-14
    box(40, 40, 100, 80) // E: columns 2-4, rows 2-3
    box(40, 300, 100, 360) // F: columns 2-4, rows 15-17
    set([279, 39, 3, 63], LINE); set([279, 99, 83, 3], LINE) // D's walls
    const bar = (r: Rect) => set(r, grey(250))
    bar([239, 201, 3, 18]) // R's east door (row 10)
    bar([161, 299, 18, 3]) // R's south door (column 8)
    bar([61, 79, 18, 3]) // E's door, F's, D's
    bar([61, 299, 18, 3])
    bar([301, 99, 18, 3])
    return { data, width: W, height: H }
  }
  const room = new Set(block(6, 5, 11, 14))
  const seeds = { R: frac(150, 150, W, H), E: frac(70, 60, W, H), F: frac(70, 330, W, H), D: frac(320, 70, W, H) }
  const run = (order: (keyof typeof seeds)[]) => findRooms(faintWalls(), { seeds: order.map(id => ({ id, ...seeds[id] })), unkeyed: true, grid: { size: 20, x: 0, y: 0 } })

  it('the room keeps to its walls whichever pin comes first; the hallway is a block', () => {
    const results = [run(['D', 'R', 'E', 'F']), run(['R', 'E', 'F', 'D']), run(['F', 'E', 'D', 'R'])]
    for (const res of results) {
      expect([...keys(res.rooms.get('R'))].sort()).toEqual([...room].sort())
      expect(res.unkeyed).toHaveLength(1)
      for (const k of keys(res.unkeyed[0].cells)) expect(room.has(k)).toBe(false)
    }
    const same = (res: RoomResult) => JSON.stringify({ rooms: [...res.rooms].sort(), unkeyed: res.unkeyed, openings: res.openings })
    expect(same(results[1])).toBe(same(results[0]))
    expect(same(results[2])).toBe(same(results[0]))
  })

  it('records the doors as openings, and no side through a wall', () => {
    const res = run(['D', 'R', 'E', 'F'])
    const right = res.openings.right.map(cellKey), down = res.openings.down.map(cellKey)
    // Round R: its east door from its column 11 into the hallway, its south door from its row 14; nothing else.
    expect(right.filter(k => /^0:(5|11),(5|6|7|8|9|10|11|12|13|14)$/.test(k))).toEqual(['0:11,10'])
    expect(down.filter(k => /^0:(6|7|8|9|10|11),(4|14)$/.test(k))).toEqual(['0:8,14'])
    // E, F and D: their doors alone.
    expect(down).toContain('0:3,3')
    expect(down).toContain('0:3,14')
    expect(down).toContain('0:15,4')
    expect(right.length + down.length).toBe(5)
  })
})
