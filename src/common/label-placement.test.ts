import { describe, expect, it } from 'vitest'
import { compareKeys, lineCandidates, markerCandidates, overlaps, placeLabels, rectAt, stubCandidates, type LabelRequest, type Obstacle, type Rect } from './label-placement'

const R = 18
const marker = (id: string, x: number, y: number): Obstacle => ({ x: x - R - 1, y: y - R - 1, w: 2 * R + 2, h: 2 * R + 2, owner: id })
const pin = (id: string, x: number, y: number, w = 60, short: number | null = 20): LabelRequest =>
  ({ id, full: { w, h: 14 }, short: short == null ? null : { w: short, h: 14 }, candidates: markerCandidates({ x, y }, R) })
const noOverlaps = (rects: Rect[]) => rects.every((a, i) => rects.every((b, j) => i === j || !overlaps(a, b)))

describe('label placement', () => {
  it('puts a lone label under its marker', () => {
    const p = placeLabels([pin('a', 100, 100)], [marker('a', 100, 100)]).get('a')!
    expect(p.form).toBe('full')
    expect(p.candidate).toBe(0)
    expect(p.rect).toEqual({ x: 70, y: 119, w: 60, h: 14 })
  })

  it('moves a label off a neighbour: two pins side by side (G20 and G21) get different places, neither overlapping', () => {
    const labels = [pin('g20', 100, 100, 90), pin('g21', 140, 100, 90)]
    const obstacles = [marker('g20', 100, 100), marker('g21', 140, 100)]
    const placed = placeLabels(labels, obstacles)
    const a = placed.get('g20')!, b = placed.get('g21')!
    expect(a.form).toBe('full')
    expect(b.form).toBe('full')
    expect(a.candidate === 0 && b.candidate === 0).toBe(false)
    expect(overlaps(a.rect, b.rect)).toBe(false)
    for (const o of obstacles) for (const p of [a, b]) if (o.owner !== [...placed].find(([, v]) => v === p)![0]) expect(overlaps(o, p.rect)).toBe(false)
  })

  it('never overlaps in a crowded cluster: full where there is room, then the short form, then none', () => {
    const pts = Array.from({ length: 16 }, (_, i) => ({ id: `p${i}`, x: 100 + (i % 4) * 60, y: 100 + Math.floor(i / 4) * 60 }))
    const placed = placeLabels(pts.map(p => pin(p.id, p.x, p.y, 110)), pts.map(p => marker(p.id, p.x, p.y)))
    const shown = [...placed.values()].filter(p => p.form !== 'none')
    expect(noOverlaps(shown.map(p => p.rect))).toBe(true)
    // Nothing shown covers another pin's marker.
    for (const [id, p] of placed) if (p.form !== 'none') for (const q of pts) if (q.id !== id) expect(overlaps(marker(q.id, q.x, q.y), p.rect)).toBe(false)
    const forms = new Set([...placed.values()].map(p => p.form))
    expect(forms.has('full')).toBe(true)
    expect(forms.has('short')).toBe(true)
  })

  it('falls back to none for a label without a short form when nothing is free', () => {
    // A ring of obstacles round the marker leaves no room at all.
    const block: Obstacle = { x: 0, y: 0, w: 400, h: 400 }
    const p = placeLabels([pin('a', 200, 200, 60, null)], [block]).get('a')!
    expect(p.form).toBe('none')
  })

  it('is deterministic: the same input gives the same placement', () => {
    const labels = [pin('a', 100, 100, 90), pin('b', 130, 110, 90), pin('c', 115, 140, 90)]
    const obstacles = labels.map(l => marker(l.id, l.candidates[0].x, l.candidates[0].y - R - 1))
    expect([...placeLabels(labels, obstacles)]).toEqual([...placeLabels(labels, obstacles)])
  })

  it('places a pinned label (one being typed) first and in full, whatever it covers', () => {
    const block: Obstacle = { x: 0, y: 0, w: 400, h: 400 }
    const placed = placeLabels([pin('a', 200, 200), { ...pin('b', 200, 200), pinned: true }], [block])
    expect(placed.get('b')).toMatchObject({ form: 'full', candidate: 0 })
    expect(placed.get('a')!.form).toBe('none')
  })

  it('offers a line label beside the line, then the other side', () => {
    const across = lineCandidates({ x: 0, y: 0 }, { x: 1, y: 0 }, 6)
    expect(rectAt(across[0], { w: 20, h: 10 })).toEqual({ x: -10, y: -16, w: 20, h: 10 })
    expect(rectAt(across[1], { w: 20, h: 10 })).toEqual({ x: -10, y: 6, w: 20, h: 10 })
    const upright = lineCandidates({ x: 0, y: 0 }, { x: 0, y: 1 }, 8)
    expect(rectAt(upright[0], { w: 20, h: 10 })).toEqual({ x: 8, y: -5, w: 20, h: 10 })
  })

  it('offers a stub label straight on past its end first', () => {
    const c = stubCandidates({ x: 0, y: 0 }, { x: 1, y: 0 }, 5)
    expect(rectAt(c[0], { w: 20, h: 10 })).toEqual({ x: 5, y: -5, w: 20, h: 10 })
    expect(c).toHaveLength(5)
  })

  it('orders keys naturally', () => {
    expect(['10', '2', '3a', '3', undefined, '1'].sort(compareKeys)).toEqual(['1', '2', '3', '3a', '10', undefined])
  })
})

describe('label placement in a crowd', () => {
  it('keeps every key it can before giving room to long names', () => {
    // Three pins in a row, 60px apart: a long name under the middle one would cover both neighbours' keys.
    const labels = [pin('b', 160, 100, 140), pin('a', 100, 100, 140), pin('c', 220, 100, 140)]
    const obstacles = [marker('a', 100, 100), marker('b', 160, 100), marker('c', 220, 100)]
    const placed = placeLabels(labels, obstacles)
    expect([...placed.values()].every(p => p.form !== 'none')).toBe(true)
    expect(noOverlaps([...placed.values()].map(p => p.rect))).toBe(true)
  })

  it('passes over a candidate outside its bounds', () => {
    const l = { ...pin('a', 100, 100), bounds: { x: 0, y: 0, w: 400, h: 110 } }
    const p = placeLabels([l]).get('a')!
    expect(p.candidate).toBe(1)
    expect(p.rect.y + p.rect.h).toBeLessThanOrEqual(110)
  })
})
