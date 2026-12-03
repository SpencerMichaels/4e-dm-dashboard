// Collision-aware label placement for maps and graphs (the location page's pins and connections, the Player window's
// map, the storyline graph's links): every label takes the first of its candidate positions where it overlaps no label
// already placed and no obstacle (a pin's marker, a PC's chips, a card); a label whose full form finds no free position
// shows its short form (a pin's key alone), and one with no room even for that is left out (its full text stays in the
// tooltip, and shows on hover or focus). Labels never overlap: they stay readable.
// Placement is greedy in the order given, so a caller passing a stable order (a pin's key, then its name) gets the same
// placement on every render. Short forms claim room first, so a crowded map keeps every key it can.


export interface Pt { x: number; y: number }
export interface Size { w: number; h: number }
/** A box on the screen: its top left corner and its size. */
export interface Rect { x: number; y: number; w: number; h: number }

/** A place a label may go: the point `at`, the label aligned to it by fractions of its size (0.5, 0 = centred under it). */
export interface Candidate { x: number; y: number; ax: number; ay: number }

export interface LabelRequest {
  id: string
  /** Its full form's size (key and name). */
  full: Size
  /** Its short form's size (a pin's key alone), or none (a label with no short form is left out instead). */
  short?: Size | null
  /** Where it may go, best first. */
  candidates: Candidate[]
  /** Placed in full at its first candidate whatever it covers (a label being typed). */
  pinned?: boolean
  /** Where it must stay (the visible box): a candidate reaching outside is passed over. */
  bounds?: Rect
  /**
   * What goes with it (a pin's chips, 2026-12-02): `gap` under the label when the label takes its first candidate (the
   * stack: marker, label, chips), else at `under` (under the marker). Kept clear of labels either way.
   */
  attached?: { size: Size; under: Rect; gap?: number }
}

/** Something labels keep off: a marker, a card. `owner` (a label's id) doesn't keep its own label off. */
export interface Obstacle extends Rect { owner?: string }

export type LabelForm = 'full' | 'short' | 'none'
export interface Placement { form: LabelForm; rect: Rect; candidate: number; /** Where what goes with it is (`LabelRequest.attached`). */ attached?: Rect }

export const rectAt = (c: Candidate, s: Size): Rect => ({ x: c.x - c.ax * s.w, y: c.y - c.ay * s.h, w: s.w, h: s.h })

/** Whether two boxes overlap by more than `slack` pixels each way (touching is fine). */
export function overlaps(a: Rect, b: Rect, slack = 0.5): boolean {
  return a.x + a.w - slack > b.x && b.x + b.w - slack > a.x && a.y + a.h - slack > b.y && b.y + b.h - slack > a.y
}

/** Whether `r` lies inside `b`. */
export const within = (r: Rect, b: Rect) => r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h

/**
 * Places every label, in the order given (which decides who gets the better spots). Every label with a short form
 * first claims room for it (so every pin keeps at least its key where there is any room), then each label in turn
 * takes its full form where that is free (else keeps its short one), and those with no room for either are left out
 * ('none', at their first candidate, for a hover to show them there). A pinned label is placed first, in full.
 * `previous` (the last placement) gives hysteresis: in each of those passes a label tries the candidate it had first
 * (in either form), so it keeps its place while that stays free, and labels don't flicker
 * between places frame to frame as the view zooms; who gets room, keys first, is decided as before.
 */
export function placeLabels(labels: readonly LabelRequest[], obstacles: readonly Obstacle[] = [], previous?: ReadonlyMap<string, Placement>): Map<string, Placement> {
  const placed = new Map<string, Rect[]>()
  const out = new Map<string, Placement>()
  const free = (r: Rect, id: string) => ![...placed].some(([k, rs]) => k !== id && rs.some(p => overlaps(p, r))) && !obstacles.some(o => o.owner !== id && overlaps(o, r))
  // The order a label tries its candidates in: the one it had first, then the rest best first.
  const order = (l: LabelRequest): number[] => {
    const all = l.candidates.map((_, i) => i)
    const was = previous?.get(l.id)
    if (!was || was.form === 'none' || was.candidate >= all.length) return all
    return [was.candidate, ...all.filter(i => i !== was.candidate)]
  }
  // What goes with a label (a pin's chips): under it at its first candidate (the stack), else at `under`.
  const attachedAt = (l: LabelRequest, i: number, r: Rect): Rect | undefined => {
    const a = l.attached
    if (!a) return undefined
    return i === 0 ? { x: r.x + r.w / 2 - a.size.w / 2, y: r.y + r.h + (a.gap ?? 0), w: a.size.w, h: a.size.h } : a.under
  }
  const set = (l: LabelRequest, form: LabelForm, r: Rect, i: number) => {
    const att = attachedAt(l, i, r)
    placed.set(l.id, att ? [r, att] : [r])
    out.set(l.id, { form, rect: r, candidate: i, ...(att && { attached: att }) })
  }
  const take = (l: LabelRequest, form: LabelForm, size: Size): boolean => {
    for (const i of order(l)) {
      const r = rectAt(l.candidates[i], size)
      if (l.bounds && !within(r, l.bounds)) continue
      const att = attachedAt(l, i, r)
      // Under its label the stack must be free; elsewhere the label must keep off its own attached block too.
      if (!free(r, l.id) || (att && i === 0 && !free(att, l.id)) || (att && i > 0 && overlaps(att, r))) continue
      set(l, form, r, i)
      return true
    }
    return false
  }
  const open = labels.filter(l => l.candidates.length)
  for (const l of open) if (l.pinned) set(l, 'full', rectAt(l.candidates[0], l.full), 0)
  const rest = open.filter(l => !l.pinned)
  for (const l of rest) if (l.short) take(l, 'short', l.short)
  // Its own short form doesn't keep its full form off (`free` skips its own id); taking the full one replaces it.
  for (const l of rest) take(l, 'full', l.full)
  // Left out, its label goes nowhere, but what goes with it stays (under the marker).
  for (const l of rest) if (!out.has(l.id)) {
    const r = rectAt(l.candidates[0], l.full)
    out.set(l.id, { form: 'none', rect: r, candidate: 0, ...(l.attached && { attached: l.attached.under }) })
    if (l.attached) placed.set(l.id, [l.attached.under])
  }
  return out
}

/**
 * Where a round marker's label may go, best first: under it (as the books print a key), over it, right and left of
 * it, then slid off centre under and over it, and at its four corners. `r` is the marker's radius, `gap` the space
 * between marker and label.
 */
export function markerCandidates(c: Pt, r: number, gap = 1): Candidate[] {
  const d = r * 0.72, slide = r * 0.6
  return [
    { x: c.x, y: c.y + r + gap, ax: 0.5, ay: 0 },
    { x: c.x, y: c.y - r - gap, ax: 0.5, ay: 1 },
    { x: c.x + r + gap + 2, y: c.y, ax: 0, ay: 0.5 },
    { x: c.x - r - gap - 2, y: c.y, ax: 1, ay: 0.5 },
    { x: c.x - slide, y: c.y + r + gap, ax: 0, ay: 0 },
    { x: c.x + slide, y: c.y + r + gap, ax: 1, ay: 0 },
    { x: c.x - slide, y: c.y - r - gap, ax: 0, ay: 1 },
    { x: c.x + slide, y: c.y - r - gap, ax: 1, ay: 1 },
    { x: c.x + d + gap, y: c.y + d + gap, ax: 0, ay: 0 },
    { x: c.x - d - gap, y: c.y + d + gap, ax: 1, ay: 0 },
    { x: c.x + d + gap, y: c.y - d - gap, ax: 0, ay: 1 },
    { x: c.x - d - gap, y: c.y - d - gap, ax: 1, ay: 1 },
  ]
}

/**
 * Where a line's label may go round its middle `mid` (`dir`: the line's direction there), `off` pixels from it: beside
 * it first (above a line that runs across, right of one that runs up and down), then the other side, then along it.
 */
export function lineCandidates(mid: Pt, dir: Pt, off: number): Candidate[] {
  const across = Math.abs(dir.x) >= Math.abs(dir.y)
  const above = { x: mid.x, y: mid.y - off, ax: 0.5, ay: 1 }, below = { x: mid.x, y: mid.y + off, ax: 0.5, ay: 0 }
  const right = { x: mid.x + off, y: mid.y, ax: 0, ay: 0.5 }, left = { x: mid.x - off, y: mid.y, ax: 1, ay: 0.5 }
  const corners = [
    { x: mid.x + off, y: mid.y - off, ax: 0, ay: 1 }, { x: mid.x - off, y: mid.y - off, ax: 1, ay: 1 },
    { x: mid.x + off, y: mid.y + off, ax: 0, ay: 0 }, { x: mid.x - off, y: mid.y + off, ax: 1, ay: 0 },
  ]
  return across ? [above, below, ...corners, right, left] : [right, left, ...corners, above, below]
}

/** Where a stub's label may go past its end `end` (`dir`: away from its pin), `off` pixels on: straight on, then turned either way. */
export function stubCandidates(end: Pt, dir: Pt, off: number): Candidate[] {
  const side = (d: number) => d > 0.35 ? 0 : d < -0.35 ? 1 : 0.5
  const at = (v: Pt): Candidate => ({ x: end.x + v.x * off, y: end.y + v.y * off, ax: side(v.x), ay: side(v.y) })
  const turn = (a: number): Pt => ({ x: dir.x * Math.cos(a) - dir.y * Math.sin(a), y: dir.x * Math.sin(a) + dir.y * Math.cos(a) })
  return [dir, turn(Math.PI / 4), turn(-Math.PI / 4), turn(Math.PI / 2), turn(-Math.PI / 2)].map(at)
}

/** Natural order of keys ("2" before "10", "3a" after "3"), the order pins claim their labels' places in. */
export function compareKeys(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}
