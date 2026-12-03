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

describe('label placement with hysteresis', () => {
  // Two pins side by side (G20 and G21), whose labels can't both go under their markers.
  const labels = [pin('g20', 100, 100, 90), pin('g21', 140, 100, 90)]
  const obstacles = [marker('g20', 100, 100), marker('g21', 140, 100)]

  it('keeps a label where it was while that place stays free, whatever the greedy order would pick', () => {
    // Placed afresh, g20 doesn't get the place under its marker; but last frame it had it, and g21 another: both keep theirs.
    expect(placeLabels(labels, obstacles).get('g20')!.candidate).not.toBe(0)
    const before = new Map([
      ['g21', { form: 'full' as const, rect: rectAt(labels[1].candidates[1], labels[1].full), candidate: 1 }],
      ['g20', { form: 'full' as const, rect: rectAt(labels[0].candidates[0], labels[0].full), candidate: 0 }],
    ])
    const kept = placeLabels(labels, obstacles, before)
    expect(kept.get('g21')!.candidate).toBe(1)
    expect(kept.get('g20')!.candidate).toBe(0)
    expect(overlaps(kept.get('g20')!.rect, kept.get('g21')!.rect)).toBe(false)
    // And again, frame after frame: no flicker.
    expect([...placeLabels(labels, obstacles, kept)]).toEqual([...kept])
  })

  it('moves a label once its place is taken', () => {
    const before = new Map([['g20', { form: 'full' as const, rect: rectAt(labels[0].candidates[0], labels[0].full), candidate: 0 }]])
    const block = { x: 40, y: 115, w: 120, h: 30 }
    const p = placeLabels([labels[0]], [obstacles[0], block], before).get('g20')!
    expect(p.candidate).not.toBe(0)
    expect(overlaps(p.rect, block)).toBe(false)
  })

  it('is unchanged by a pan: every label keeps its offset from its pin', () => {
    const at = [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 130, y: 110 }, { id: 'c', x: 115, y: 140 }, { id: 'd', x: 160, y: 95 }]
    const place = (dx: number, dy: number, previous?: Map<string, ReturnType<typeof placeLabels> extends Map<string, infer P> ? P : never>) =>
      placeLabels(at.map(p => pin(p.id, p.x + dx, p.y + dy, 80)), at.map(p => marker(p.id, p.x + dx, p.y + dy)), previous)
    // Settled (a label whose full form found room only once the others had theirs takes it on the next frame).
    let last = place(0, 0, place(0, 0))
    expect([...place(0, 0, last)]).toEqual([...last])
    for (const [dx, dy] of [[13.37, -7.1], [250.5, 80.25], [-999.9, 0.3]]) {
      const now = place(dx, dy, last)
      for (const p of at) {
        expect(now.get(p.id)!.form).toBe(last.get(p.id)!.form)
        expect(now.get(p.id)!.candidate).toBe(last.get(p.id)!.candidate)
      }
      last = now
    }
  })
})

describe('placeLabels: what goes with a label (a pin\'s chips)', () => {
  const at = { x: 100, y: 100 }
  const chips = { size: { w: 30, h: 10 }, under: { x: 85, y: 111, w: 30, h: 10 }, gap: 2 }
  it('stacks under its label when the label goes under the marker', () => {
    const p = placeLabels([{ id: 'a', full: { w: 60, h: 12 }, candidates: markerCandidates(at, 10), attached: chips }]).get('a')!
    expect(p.candidate).toBe(0)
    expect(p.attached).toEqual({ x: 85, y: p.rect.y + 12 + 2, w: 30, h: 10 })
  })
  it('goes under the marker when the label goes elsewhere, the label clear of it; others keep off both', () => {
    // Something under the marker's label place (not where the chips go): the label goes above, the chips stay under the marker.
    const out = placeLabels([{ id: 'a', full: { w: 60, h: 12 }, candidates: markerCandidates(at, 10), attached: chips }], [{ x: 60, y: 120, w: 80, h: 30 }])
    const p = out.get('a')!
    expect(p.candidate).toBe(1)
    expect(p.attached).toEqual(chips.under)
    // A label left out keeps its chips under the marker.
    const none = placeLabels([{ id: 'b', full: { w: 60, h: 12 }, candidates: [{ x: 0, y: 0, ax: 0, ay: 0 }], attached: chips }], [{ x: -10, y: -10, w: 100, h: 100 }]).get('b')!
    expect(none.form).toBe('none')
    expect(none.attached).toEqual(chips.under)
  })
})
