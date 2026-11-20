// Colours for a battle map's areas while the DM fixes its squares (the Location page's painting view): every room and
// block filled in a colour of a fixed palette (`--area-0` … in theme.css), no two touching areas (sharing a square's
// edge or corner) the same, so a square given to the wrong one stands out. Greedy colouring, stable across edits: an
// area keeps the colour it had while no neighbour kept it first.

import { cellKey, type Cell } from './map-grid'

/** How many colours the palette has (`--area-0` … `--area-9` in theme.css). */
export const AREA_COLORS = 10

/** Which areas touch which: two areas are neighbours when a square of one shares an edge or a corner with one of the other (in the same lattice). */
export function areaNeighbours(areas: ReadonlyMap<string, readonly Cell[]>): Map<string, Set<string>> {
  const owner = new Map<string, string>()
  for (const [id, cells] of areas) for (const c of cells) owner.set(cellKey(c), id)
  const out = new Map<string, Set<string>>([...areas.keys()].map(id => [id, new Set<string>()]))
  for (const [id, cells] of areas) {
    for (const [c, r, k] of cells) {
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
        if (!dc && !dr) continue
        const other = owner.get(cellKey([c + dc, r + dr, k]))
        if (other && other !== id) { out.get(id)!.add(other); out.get(other)!.add(id) }
      }
    }
  }
  return out
}

/**
 * A colour (0 … `count` - 1) for each area with squares, none the same as a neighbour's while the palette allows. An
 * area keeps its colour in `before` while no neighbour already kept it (the larger area first); the others take, in
 * order of most neighbours, the free colour used least so far (else the one fewest neighbours have).
 */
export function colorAreas(areas: ReadonlyMap<string, readonly Cell[]>, before: ReadonlyMap<string, number> = new Map(), count = AREA_COLORS): Map<string, number> {
  const live = new Map([...areas].filter(([, cells]) => cells.length))
  const near = areaNeighbours(live)
  const out = new Map<string, number>()
  const used = new Array<number>(count).fill(0)
  const size = (id: string) => live.get(id)!.length
  const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  const keep = [...live.keys()].filter(id => { const c = before.get(id); return c !== undefined && c >= 0 && c < count })
    .sort((a, b) => size(b) - size(a) || byId(a, b))
  for (const id of keep) {
    const c = before.get(id)!
    if ([...near.get(id)!].some(n => out.get(n) === c)) continue
    out.set(id, c)
    used[c]++
  }
  const rest = [...live.keys()].filter(id => !out.has(id)).sort((a, b) => near.get(b)!.size - near.get(a)!.size || size(b) - size(a) || byId(a, b))
  for (const id of rest) {
    const taken = new Array<number>(count).fill(0)
    for (const n of near.get(id)!) { const c = out.get(n); if (c !== undefined) taken[c]++ }
    let best = -1
    for (let c = 0; c < count; c++) {
      if (taken[c]) continue
      if (best < 0 || used[c] < used[best]) best = c
    }
    if (best < 0) best = taken.indexOf(Math.min(...taken))
    out.set(id, best)
    used[best]++
  }
  return out
}
