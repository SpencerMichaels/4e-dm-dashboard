// How big a place's marker and the PC and NPC chips by it are on the DM's maps (2026-12-02, the DM: "They should be a
// reasonable fixed size relative to the map ... Text labels should stay screen-sized"): sized in the image's pixels, so
// they scale with the view like the map. On a battle map one grid square across (the lattice at the point, as the
// Player window's chips); on a map image without a grid, the printed keys' size (`printedKeySize`, measured round the
// pins) with a margin; else a 30th of the image's shorter side; on a blank sketch a 24th. Floors on the screen keep a
// marker clickable; chips too small to tell apart collapse into a count. Pure; the renderer measures the keys on the
// map image's pixels (as Find rooms reads them) and keeps the size per image.

import type { RgbaImage } from './room-areas'
import { luminance } from './room-areas'
import { latticeOf, regionAt, type MapGrid } from './map-grid'

interface Size { w: number; h: number }
interface Pt { x: number; y: number }

/** A ring's diameter round a printed key, as a share of the key's longer side. */
export const KEY_RING = 1.5
/** A marker on a map image with no grid and no printed keys found: this share of its shorter side. */
export const NO_KEY_SHARE = 1 / 30
/** A marker on a blank sketch: this share of its shorter side (as the Player window's chips, `PLAYER_CHIP_SHARE`). */
export const SKETCH_SHARE = 1 / 24
/** A chip's size as a share of the marker's. */
export const CHIP_SHARE = 0.6
/** The least a marker shows across on the screen (it stays clickable). */
export const MARKER_MIN_PX = 12
/** Under this on the screen, a pin's chips collapse into a count. */
export const CHIP_MIN_PX = 8

/**
 * A marker's size in the image's pixels, its place at `at` (0-1 of the image): a grid square there (the lattice of the
 * region holding it), else `keySize` (the printed keys' size) with a margin, else a share of the image's shorter side.
 */
export function markerImageSize(map: { grid?: MapGrid; keySize?: number | null; sketch?: boolean }, img: Size, at: Pt): number {
  if (map.sketch) return Math.min(img.w, img.h) * SKETCH_SHARE
  if (map.grid) return latticeOf(map.grid, regionAt(map.grid, { x: at.x * img.w, y: at.y * img.h })).size
  if (map.keySize) return map.keySize * KEY_RING
  return Math.min(img.w, img.h) * NO_KEY_SHARE
}

/** A marker's and its chips' sizes on the screen at `scale` (screen pixels per image pixel); `chip` null when they collapse into a count. */
export function pinScreenSizes(markerImage: number, scale: number): { marker: number; chip: number | null } {
  const chip = markerImage * CHIP_SHARE * scale
  return { marker: Math.max(MARKER_MIN_PX, markerImage * scale), chip: chip < CHIP_MIN_PX ? null : chip }
}

/** The gap before a pin's first NPC chip (after its PCs'), as a share of a chip. */
export const NPC_GAP = 0.4

/**
 * A pin's chips laid out in rows (2026-12-02, the DM: under its label, "as wide as the label"): at most `width` across
 * but never fewer than three a row (a short name doesn't make a tall column), the PCs' first, then the NPCs' after a
 * gap; each row centred. Each chip's centre from the block's top left, and the block's size.
 */
export function chipBlock(pcs: number, npcs: number, chip: number, width: number): { at: Pt[]; w: number; h: number } {
  const n = pcs + npcs
  if (!n) return { at: [], w: 0, h: 0 }
  const step = chip + 1, gap = chip * NPC_GAP
  const rowW = Math.max(width, 3 * step)
  // Greedy rows: each chip's width, the first NPC's with the gap before it (unless it starts a row).
  const rows: { x: number[]; w: number }[] = [{ x: [], w: 0 }]
  for (let i = 0; i < n; i++) {
    let row = rows[rows.length - 1]
    const lead = i === pcs && i > 0 && row.x.length ? gap : 0
    if (row.x.length && row.w + lead + step > rowW + 0.01) { row = { x: [], w: 0 }; rows.push(row) }
    const before = row.x.length && i === pcs && i > 0 ? gap : 0
    row.x.push(row.w + before + chip / 2)
    row.w += before + step
  }
  const w = Math.max(...rows.map(r => r.w - 1))
  const at = rows.flatMap((r, j) => r.x.map(x => ({ x: x + (w - (r.w - 1)) / 2, y: j * step + chip / 2 })))
  return { at, w, h: rows.length * step - 1 }
}

/**
 * The printed keys' size on a map image (its pixels): round each pin's point (0-1), the dark or light glyphs standing
 * out from the paper there (the key "A8" its letters together), their box's longer side; the median over the pins.
 * Null when none is found clearly (a glyph run reaching the window's edge is a wall or a line, not a key).
 */
export function printedKeySize(img: RgbaImage, points: readonly Pt[]): number | null {
  const { width: W, height: H } = img
  const lum = luminance(img)
  const R = Math.max(8, Math.round(Math.min(W, H) / 14))
  const sizes: number[] = []
  for (const p of points) {
    const cx = Math.round(p.x * W), cy = Math.round(p.y * H)
    const x0 = Math.max(0, cx - R), x1 = Math.min(W - 1, cx + R), y0 = Math.max(0, cy - R), y1 = Math.min(H - 1, cy + R)
    const ww = x1 - x0 + 1, wh = y1 - y0 + 1
    if (ww < 8 || wh < 8) continue
    // The paper: the window's median luminance; a glyph pixel stands out from it.
    const values: number[] = []
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) values.push(lum[y * W + x])
    values.sort((a, b) => a - b)
    const bg = values[values.length >> 1]
    const ink = new Uint8Array(ww * wh)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (Math.abs(lum[y * W + x] - bg) > 70) ink[(y - y0) * ww + (x - x0)] = 1
    // Its pieces (4-connected), each with its box.
    const label = new Int32Array(ww * wh).fill(-1)
    const boxes: { x0: number; y0: number; x1: number; y1: number; edge: boolean }[] = []
    for (let i = 0; i < ink.length; i++) {
      if (!ink[i] || label[i] >= 0) continue
      const k = boxes.length, b = { x0: ww, y0: wh, x1: -1, y1: -1, edge: false }
      boxes.push(b)
      const stack = [i]
      label[i] = k
      while (stack.length) {
        const j = stack.pop()!
        const x = j % ww, y = (j - x) / ww
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y)
        if (x === 0 || y === 0 || x === ww - 1 || y === wh - 1) b.edge = true
        for (const m of [x > 0 ? j - 1 : -1, x < ww - 1 ? j + 1 : -1, j - ww, j + ww]) if (m >= 0 && m < ink.length && ink[m] && label[m] < 0) { label[m] = k; stack.push(m) }
      }
    }
    // The glyphs at the point (within a quarter of the window), then those beside them (a key's other letters).
    const px = cx - x0, py = cy - y0, near = R / 4
    const dist = (b: typeof boxes[number]) => Math.hypot(Math.max(b.x0 - px, 0, px - b.x1), Math.max(b.y0 - py, 0, py - b.y1))
    const taken = new Set(boxes.map((b, k) => dist(b) <= near ? k : -1).filter(k => k >= 0))
    if (!taken.size) continue
    let u = { x0: ww, y0: wh, x1: -1, y1: -1 }
    const grow = () => { for (const k of taken) { const b = boxes[k]; u = { x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1) } } }
    grow()
    for (let changed = true; changed;) {
      changed = false
      const g = Math.max(2, 0.5 * (u.y1 - u.y0 + 1))
      boxes.forEach((b, k) => {
        if (taken.has(k)) return
        const dx = Math.max(b.x0 - u.x1, u.x0 - b.x1, 0), dy = Math.max(b.y0 - u.y1, u.y0 - b.y1, 0)
        if (dx <= g && dy <= g * 0.5 && b.y1 - b.y0 <= 2 * (u.y1 - u.y0 + 1)) { taken.add(k); changed = true }
      })
      if (changed) grow()
    }
    if ([...taken].some(k => boxes[k].edge)) continue
    const size = Math.max(u.x1 - u.x0 + 1, u.y1 - u.y0 + 1)
    if (size >= 4 && size <= R) sizes.push(size)
  }
  if (!sizes.length) return null
  sizes.sort((a, b) => a - b)
  return sizes[sizes.length >> 1]
}
