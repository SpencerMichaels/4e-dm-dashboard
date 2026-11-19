import { describe, expect, it } from 'vitest'
import type { EventLink, Location, Part, PlayerCharacter, StoryEvent } from './types'
import { eventPositions, gridPos, inRect, rectExit, reversedLink, storylineLinks, stubText } from './story-graph'
import { frontierPlace, locationsStart, milestoneMarks } from './story-events'
import { trimCurve, trimCurveOutside } from './location-connections'

const ev = (id: string, partId: string | undefined, number: string, more: Partial<StoryEvent> = {}): StoryEvent =>
  ({ id, partId, number, name: id, notes: '', createdAt: '', updatedAt: '', ...more })
const link = (a: string, b: string, more: Partial<EventLink> = {}): EventLink => ({ id: `${a}-${b}`, a, b, createdAt: '', updatedAt: '', ...more })
const part = (id: string, order: number): Part => ({ id, arcId: 'arc', name: '', order, createdAt: '', updatedAt: '' })
const place = (id: string, more: Partial<Location> = {}): Location => ({ id, name: id, description: '', tags: [], createdAt: '', updatedAt: '', ...more } as Location)
const pc = (id: string, locationId?: string): PlayerCharacter => ({ id, name: id, playerName: '', active: true, locationId, createdAt: '', updatedAt: '' } as PlayerCharacter)

describe('laying out events without a position', () => {
  it('puts them in a grid, three across, by their place in the storyline', () => {
    expect(gridPos(0)).toEqual({ x: 1 / 6, y: 0.1 })
    expect(gridPos(2)).toEqual({ x: 5 / 6, y: 0.1 })
    expect(gridPos(3).x).toBe(1 / 6)
    expect(gridPos(3).y).toBeCloseTo(0.3)
  })

  it('keeps an event\'s own position, and never moves the others when one is given a position', () => {
    const before = eventPositions([ev('a', 'p', '1'), ev('b', 'p', '2'), ev('c', 'p', '3')])
    const after = eventPositions([ev('a', 'p', '1', { pos: { x: 0.9, y: 0.9 } }), ev('b', 'p', '2'), ev('c', 'p', '3')])
    expect(after.get('a')).toEqual({ x: 0.9, y: 0.9 })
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

describe('level-up marks', () => {
  it('reads the next level on a Part\'s first milestone and flags any further one', () => {
    const marks = milestoneMarks([ev('a', 'p', '1'), ev('b', 'p', '2', { milestone: true }), ev('c', 'p', '3', { milestone: true }), ev('d', 'p', '4', { milestone: true })], 3)
    expect(marks.get('a')).toBeUndefined()
    expect(marks.get('b')).toEqual({ level: 4 })
    expect(marks.get('c')).toEqual({ level: 4, extra: true })
    expect(marks.get('d')).toEqual({ level: 4, extra: true })
  })
})

describe('where the Locations page opens', () => {
  const parts = [part('p1', 0), part('p2', 1)]
  const locations = [place('town'), place('chapel', { parentId: 'town' }), place('road')]
  const events = [
    ev('door', 'p1', '1', { done: true, notes: '[Chapel](location:chapel)' }),
    ev('nave', 'p1', '2', { notes: '[Gone](location:gone) then [Chapel](location:chapel)' }),
    ev('fair', 'p1', '3', { when: 'market day', notes: '[Road](location:road)' }),
  ]
  const links = [link('door', 'nave')]

  it('opens where the party is', () => {
    expect(locationsStart(locations, [pc('ash', 'road')], events, links, parts)).toBe('road')
  })

  it('else at the first place a frontier event links (one without a When first), skipping places that are gone', () => {
    expect(locationsStart(locations, [pc('ash')], events, links, parts)).toBe('chapel')
    expect(frontierPlace([events[0], { ...events[1], done: true }, events[2]], links, parts, locations)).toBe('road')
  })

  it('else at the top level', () => {
    expect(locationsStart(locations, [], events.map(e => ({ ...e, done: true })), links, parts)).toBeUndefined()
  })
})
