import { describe, expect, it } from 'vitest'
import type { EventLink, Location, Part, PlayerCharacter, StoryEvent } from './types'
import { STUB, contentBounds, eventPositions, fitBounds, graphBounds, gridPos, inRect, rectExit, reversedLink, storylineLinks, stubText } from './story-graph'
import { frontierPlace, locationsStart } from './story-events'
import { trimCurve, trimCurveOutside } from './location-connections'

const ev = (id: string, partId: string | undefined, number: string, more: Partial<StoryEvent> = {}): StoryEvent =>
  ({ id, partId, number, name: id, notes: '', createdAt: '', updatedAt: '', ...more })
const link = (a: string, b: string, more: Partial<EventLink> = {}): EventLink => ({ id: `${a}-${b}`, a, b, createdAt: '', updatedAt: '', ...more })
const part = (id: string, order: number): Part => ({ id, arcId: 'arc', name: '', order, createdAt: '', updatedAt: '' })
const place = (id: string, more: Partial<Location> = {}): Location => ({ id, name: id, description: '', tags: [], createdAt: '', updatedAt: '', ...more } as Location)
const pc = (id: string, locationId?: string): PlayerCharacter => ({ id, name: id, playerName: '', active: true, locationId, createdAt: '', updatedAt: '' } as PlayerCharacter)

describe('laying out events without a position', () => {
  it('puts them in a grid near the origin, three across, in canvas units, by their place in the storyline', () => {
    expect(gridPos(0)).toEqual({ x: 200, y: 90 })
    expect(gridPos(2)).toEqual({ x: 1000, y: 90 })
    expect(gridPos(3)).toEqual({ x: 200, y: 270 })
  })

  it('keeps an event\'s own position, and never moves the others when one is given a position', () => {
    const before = eventPositions([ev('a', 'p', '1'), ev('b', 'p', '2'), ev('c', 'p', '3')])
    const after = eventPositions([ev('a', 'p', '1', { pos: { x: -350, y: 2400 } }), ev('b', 'p', '2'), ev('c', 'p', '3')])
    expect(after.get('a')).toEqual({ x: -350, y: 2400 })
    expect(after.get('b')).toEqual(before.get('b'))
    expect(after.get('c')).toEqual(before.get('c'))
  })
})

describe('a Part\'s links', () => {
  const here = [ev('a', 'p1', '1'), ev('b', 'p1', '2')]
  const all = [...here, ev('c', 'p2', '1', { name: 'The flooded undercroft' }), ev('d', undefined, '1')]

  it('draws lines between its events and stubs to events elsewhere, out or in', () => {
    const { lines, stubs } = storylineLinks([link('a', 'b'), link('b', 'c'), link('d', 'a'), link('c', 'd'), link('a', 'gone')], here, all)
    expect(lines.map(l => l.link.id)).toEqual(['a-b'])
    expect(stubs.map(s => [s.link.id, s.near.id, s.far.id, s.out])).toEqual([['b-c', 'b', 'c', true], ['d-a', 'a', 'd', false]])
  })

  it('names a stub\'s far end by its Part and number, "from" for a link coming in', () => {
    expect(stubText({ number: '1', name: 'The flooded undercroft' }, { number: 3 }, true)).toBe('Part 3 · 1 The flooded undercroft')
    expect(stubText({ number: '1', name: 'Wreckers' }, undefined, false)).toBe('from No part · 1 Wreckers')
  })

  it('reverses a link with its arc kept in place', () => {
    expect(reversedLink(link('a', 'b', { arc: { along: 0.3, across: 0.2 } }))).toMatchObject({ a: 'b', b: 'a', arc: { along: 0.7, across: -0.2 } })
    expect(reversedLink(link('a', 'b')).arc).toBeUndefined()
  })
})

describe('card edges', () => {
  it('finds where a ray leaves a card', () => {
    expect(rectExit({ x: 100, y: 100 }, { w: 75, h: 20 }, { x: 1, y: 0 })).toEqual({ x: 175, y: 100 })
    expect(rectExit({ x: 100, y: 100 }, { w: 75, h: 20 }, { x: 0, y: -1 })).toEqual({ x: 100, y: 80 })
    const d = { x: Math.SQRT1_2, y: Math.SQRT1_2 }
    const p = rectExit({ x: 0, y: 0 }, { w: 75, h: 20 }, d)
    expect(p.y).toBeCloseTo(20)
    expect(p.x).toBeCloseTo(20)
  })

  it('trims a line to the cards at its ends', () => {
    const a = { x: 0, y: 0 }, b = { x: 300, y: 0 }
    const t = trimCurveOutside(a, { x: 150, y: 0 }, b, inRect(a, { w: 75, h: 20 }), inRect(b, { w: 50, h: 20 }))!
    expect(t.p.x).toBeCloseTo(75, 0)
    expect(t.q.x).toBeCloseTo(250, 0)
    // Overlapping cards: nothing between them.
    expect(trimCurveOutside(a, { x: 30, y: 0 }, { x: 60, y: 0 }, inRect(a, { w: 75, h: 20 }), inRect({ x: 60, y: 0 }, { w: 75, h: 20 }))).toBeNull()
    // The markers' circles still trim as before.
    expect(trimCurve(a, { x: 150, y: 0 }, b, 18)!.p.x).toBeCloseTo(18, 0)
  })
})

describe('where the Locations page opens', () => {
  const parts = [part('p1', 0), part('p2', 1)]
  const locations = [place('town'), place('chapel', { parentId: 'town' }), place('road')]
  const events = [
    ev('door', 'p1', '1', { done: true, where: ['chapel'] }),
    ev('nave', 'p1', '2', { where: ['gone', 'chapel'], notes: '[Road](location:road)' }),
    ev('fair', 'p1', '3', { when: 'market day', where: ['road'] }),
  ]
  const links = [link('door', 'nave')]

  it('opens where the party is', () => {
    expect(locationsStart(locations, [pc('ash', 'road')], events, links, parts)).toBe('road')
  })

  it('else at the first place a frontier event happens at (one without a When first), skipping places that are gone; never a mention', () => {
    expect(locationsStart(locations, [pc('ash')], events, links, parts)).toBe('chapel')
    expect(frontierPlace([events[0], { ...events[1], done: true }, events[2]], links, parts, locations)).toBe('road')
    // A link in the notes is a mention: it never says where.
    expect(frontierPlace([{ ...events[1], where: undefined }], [], parts, locations)).toBeUndefined()
  })

  it('else at the top level', () => {
    expect(locationsStart(locations, [], events.map(e => ({ ...e, done: true })), links, parts)).toBeUndefined()
  })
})

describe('fitting the graph to its cards', () => {
  const half = { w: 75, h: 20 }
  it('bounds the cards, each with room for its stubs', () => {
    expect(contentBounds([])).toBeNull()
    expect(contentBounds([{ at: { x: 200, y: 90 }, half }, { at: { x: 1000, y: 270 }, half, reach: 40 }]))
      .toEqual({ x0: 125, y0: 70, x1: 1115, y1: 330 })
  })
  it('shows a small storyline at actual size, centred', () => {
    const v = fitBounds({ w: 800, h: 600 }, { x0: 100, y0: 50, x1: 300, y1: 150 }, 24)
    expect(v.scale).toBe(1)
    expect(v.x + 200 * v.scale).toBe(400)
    expect(v.y + 100 * v.scale).toBe(300)
  })
  it('shrinks a large one to fit inside the margin', () => {
    const b = { x0: 0, y0: 0, x1: 2000, y1: 600 }
    const v = fitBounds({ w: 800, h: 600 }, b, 24)
    expect(v.scale).toBeCloseTo(752 / 2000)
    expect(v.x + b.x0 * v.scale).toBeCloseTo(24)
    expect(v.x + b.x1 * v.scale).toBeCloseTo(776)
    expect(v.y + b.y0 * v.scale).toBeGreaterThanOrEqual(24)
    expect(v.y + b.y1 * v.scale).toBeLessThanOrEqual(576)
  })
})

describe('fitting everything the graph draws', () => {
  const half = { w: 75, h: 20 }
  const card = (id: string, x: number, y: number) => ({ id, at: { x, y }, half })
  it('bounds cards anywhere, negative positions too, and grows by extra boxes', () => {
    expect(contentBounds([{ at: { x: -500, y: -200 }, half }], [{ x: 0, y: 0, w: 10, h: 10 }])).toEqual({ x0: -575, y0: -220, x1: 10, y1: 10 })
  })
  it('takes in a line\'s label on either side of its middle', () => {
    // A vertical line at the cards' left edge: its label goes right or left of its middle, past the cards' extent.
    const b = graphBounds({ cards: [card('a', 0, 0), card('b', 0, 600)], lines: [{ a: 'a', b: 'b', label: { w: 200, h: 18 } }], stubs: [] })!
    expect(b.x0).toBeLessThanOrEqual(-207)
    expect(b.x1).toBeGreaterThanOrEqual(207)
    expect(b.y0).toBe(-20)
    expect(b.y1).toBe(620)
  })
  it('takes in an arc\'s bulge', () => {
    const b = graphBounds({ cards: [card('a', 0, 0), card('b', 400, 0)], lines: [{ a: 'a', b: 'b', arc: { along: 0.5, across: 0.5 } }], stubs: [] })!
    // Half the length to the left of a→b (up the screen): 200 above the line.
    expect(b.y0).toBeCloseTo(-200)
  })
  it('takes in a stub, its ring and its label, pointing away from the cards\' centre', () => {
    const b = graphBounds({ cards: [card('a', 0, 0), card('b', 400, 0)], lines: [], stubs: [{ near: 'b', label: { w: 160, h: 18 } }] })!
    // b is right of the centre: its stub leaves its right edge (475), runs STUB on to its ring, and the label follows.
    expect(b.x1).toBeCloseTo(475 + STUB + 5 + 160)
    expect(b.x0).toBe(-75)
  })
  it('is null with no cards, and a Part with no events opens at actual size round the origin', () => {
    expect(graphBounds({ cards: [], lines: [], stubs: [] })).toBeNull()
    expect(fitBounds({ w: 800, h: 600 }, { x0: 0, y0: 0, x1: 0, y1: 0 }, 24)).toEqual({ scale: 1, x: 400, y: 300 })
  })
})
