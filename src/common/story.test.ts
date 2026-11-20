import { describe, expect, it } from 'vitest'
import type { Arc, Location, Part } from './types'
import { currentPart, effectivePart, encounterPart, firstStory, insertPart, isOneShot, movePart, nextArcOrder, partDropTarget, partLevelsText, partOwnName, partsLeftByArc, partTitle, questPart, storyOf, treasurePart } from './story'

const at = '2026-11-19T00:00:00.000Z'
const arc = (id: string, order: number): Arc => ({ id, name: id, order, createdAt: at, updatedAt: at })
const part = (id: string, order: number, arcId: string | null = 'a1', extra: Partial<Part> = {}): Part =>
  ({ id, ...(arcId && { arcId }), name: id, order, createdAt: at, updatedAt: at, ...extra }) as Part
const place = (id: string, parentId?: string, partId?: string) => ({ id, name: id, description: '', tags: [], createdAt: at, updatedAt: at, ...(parentId && { parentId }), ...(partId && { partId }) }) as Location

describe('story: numbers and levels', () => {
  it('numbers Parts in reading order; with no marks every Part is at the start level', () => {
    const s = storyOf({ startLevel: 3 }, [part('c', 9), part('a', 0), part('b', 4)], { arcs: [arc('a1', 0)] })
    expect(s.parts.map(p => [p.part.id, p.number, p.level])).toEqual([['a', 1, 3], ['b', 2, 3], ['c', 3, 3]])
    expect(s.byId('b')?.number).toBe(2)
    expect(s.byId(undefined)).toBeUndefined()
  })

  it('reads Arcs in order, then their Parts, and gives a marked Part its mark', () => {
    const s = storyOf({ startLevel: 1 }, [part('x', 0, 'late', { levelMark: 4 }), part('y', 0, 'early'), part('z', 1, null)], { arcs: [arc('late', 1), arc('early', 0)] })
    expect(s.parts.map(p => [p.part.id, p.number, p.level])).toEqual([['y', 1, 1], ['x', 2, 4], ['z', 3, 4]])
  })

  it('says the levels a Part spans', () => {
    expect(partLevelsText({ minLevel: 2, maxLevel: 2 })).toBe('Level 2')
    expect(partLevelsText({ minLevel: 2, maxLevel: 3 })).toBe('Levels 2-3')
  })
})

describe('story: one-shots', () => {
  it('is a one-shot with exactly one Part, and an ordinary adventure from the second', () => {
    expect(isOneShot(storyOf({ startLevel: 4 }, [part('a', 0)]))).toBe(true)
    expect(isOneShot(storyOf({ startLevel: 4 }, [part('a', 0), part('b', 1)]))).toBe(false)
    expect(isOneShot(storyOf({ startLevel: 4 }, []))).toBe(false)
  })
})

describe('story: inserting, moving and deleting, never refused', () => {
  const arcs = [arc('a1', 0), arc('a2', 1)]
  const make = (order: number, arcId: string | undefined) => part('new', order, arcId ?? null)

  it('inserts a Part anywhere in an Arc, renumbering the Parts after it', () => {
    const parts = [part('p1', 0, 'a1'), part('p2', 5, 'a1'), part('p3', 0, 'a2')]
    expect(insertPart(parts, arcs, make, 'a1')).toEqual({ part: part('new', 2, 'a1'), changed: [{ ...parts[1], order: 1 }] })
    const first = insertPart(parts, arcs, make, 'a1', 0)
    expect(first.part.order).toBe(0)
    expect(first.changed.map(p => [p.id, p.order])).toEqual([['p1', 1], ['p2', 2]])
    expect(insertPart(parts, arcs, make, 'a2', 1).part).toEqual(part('new', 1, 'a2'))
    // No Arc at all (none exists, or none named): in no Arc.
    expect(insertPart([], [], make).part).toEqual(part('new', 0, null))
  })

  it('moves a Part into any Arc at any index, closing up the Arc it left', () => {
    const parts = [part('p1', 0, 'a1'), part('p2', 1, 'a1'), part('p3', 0, 'a2'), part('p4', 1, 'a2')]
    const moved = movePart(parts, arcs, 'p1', 1, 'a2')
    expect(moved.map(p => [p.id, p.arcId, p.order]).sort()).toEqual([['p1', 'a2', 1], ['p2', 'a1', 0], ['p4', 'a2', 2]])
    // Within its Arc.
    expect(movePart(parts, arcs, 'p2', 0, 'a1').map(p => [p.id, p.order]).sort()).toEqual([['p1', 1], ['p2', 0]])
    // Out of every Arc.
    expect(movePart(parts, arcs, 'p4', 0, undefined)).toEqual([{ ...part('p4', 0, null) }])
    expect(() => movePart(parts, arcs, 'nope', 0, 'a1')).toThrow()
  })

  it('deletes an Arc leaving its Parts in no Arc', () => {
    const parts = [part('p1', 0, 'a1'), part('p2', 1, 'a2')]
    expect(partsLeftByArc(parts, 'a2')).toEqual([part('p2', 1, null)])
    expect(partsLeftByArc(parts, 'gone')).toEqual([])
    expect(nextArcOrder(arcs)).toBe(2)
  })

  it('starts a new adventure with Arc 1 and one unnamed Part', () => {
    const s = firstStory({ arc: 'A', part: 'P' }, at)
    expect(s.arc).toMatchObject({ id: 'A', name: 'Arc 1', order: 0 })
    expect(s.part).toEqual({ id: 'P', arcId: 'A', name: '', order: 0, createdAt: at, updatedAt: at })
  })
})

describe('story: content belongs to parts', () => {
  const locations = [place('town', undefined, 'p1'), place('chapel', 'town'), place('crypt', 'chapel', 'p2'), place('vault', 'crypt'), place('wild'),
    { ...place('loop1', 'loop2') }, { ...place('loop2', 'loop1') }]
  const find = (id: string) => locations.find(l => l.id === id)!

  it("gives a place its own part, else the nearest holding place's (saying which), else none", () => {
    expect(effectivePart(locations, find('town'))).toEqual({ partId: 'p1' })
    expect(effectivePart(locations, find('chapel'))).toEqual({ partId: 'p1', from: find('town') })
    expect(effectivePart(locations, find('crypt'))).toEqual({ partId: 'p2' })
    expect(effectivePart(locations, find('vault'))?.from?.id).toBe('crypt')
    expect(effectivePart(locations, find('wild'))).toBeUndefined()
    expect(effectivePart(locations, find('loop1'))).toBeUndefined()
  })

  it("gives an encounter its place's part, else its own", () => {
    expect(encounterPart({ locationId: 'vault', partId: 'p9' }, locations)).toBe('p2')
    expect(encounterPart({ locationId: 'wild', partId: 'p9' }, locations)).toBe('p9')
    expect(encounterPart({ partId: 'p9' }, locations)).toBe('p9')
    expect(encounterPart({ locationId: 'deleted' }, locations)).toBeUndefined()
  })

  it("gives a quest its event's part, else its own; a treasure its quest's, else its place's, else its own", () => {
    const events = [{ id: 'e', partId: 'p4' }]
    expect(questPart({ eventId: 'e', partId: 'p9' }, events)).toBe('p4')
    expect(questPart({ partId: 'p9' }, events)).toBe('p9')
    const quests = [{ id: 'q', partId: 'p3' }, { id: 'award', eventId: 'e' }]
    expect(treasurePart({ questId: 'q', locationId: 'town', partId: 'p9' }, locations, quests)).toBe('p3')
    expect(treasurePart({ questId: 'award' }, locations, quests, events)).toBe('p4')
    expect(treasurePart({ locationId: 'chapel', partId: 'p9' }, locations, quests)).toBe('p1')
    expect(treasurePart({ questId: 'gone', partId: 'p9' }, locations, quests)).toBe('p9')
    expect(treasurePart({}, locations, quests)).toBeUndefined()
  })
})

describe('story: the current part', () => {
  it("is the last Part entered at or below the party's level, else the first", () => {
    const s = storyOf({ startLevel: 3 }, [part('a', 0), part('b', 1, 'a1', { levelMark: 4 }), part('c', 2, 'a1', { levelMark: 6 })])
    expect(currentPart(s, 4)?.part.id).toBe('b')
    expect(currentPart(s, 5)?.part.id).toBe('b')
    expect(currentPart(s, 9)?.part.id).toBe('c')
    expect(currentPart(s, 1)?.part.id).toBe('a')
    expect(currentPart(s, undefined)?.part.id).toBe('a')
    expect(currentPart(storyOf(null, []), 2)).toBeUndefined()
  })
})

describe('story: names', () => {
  it("calls a Part by its number while it has no name of its own (or an old \"Level N\")", () => {
    const s = storyOf({ startLevel: 3 }, [{ ...part('a', 0), name: 'Level 1' }, { ...part('b', 1), name: 'The Old Chapel' }, { ...part('c', 2), name: ' ' }])
    expect(s.parts.map(p => partOwnName(p.part))).toEqual([undefined, 'The Old Chapel', undefined])
    expect(s.parts.map(partTitle)).toEqual(['Part 1', 'Part 2: The Old Chapel', 'Part 3'])
  })
})

describe('story: the Parts table', () => {
  const arcs = [arc('a1', 0), arc('a2', 1), arc('a3', 2)]
  // Arc 1: p1 p2 p3; Arc 2: p4; Arc 3 empty.
  const parts = [part('p1', 0), part('p2', 1), part('p3', 2), part('p4', 0, 'a2')]

  it('drops a dragged Part before or after the row it is over, in that row\'s Arc', () => {
    expect(partDropTarget(parts, arcs, 'p1', { partId: 'p3', after: true })).toEqual({ index: 2, arcId: 'a1' })
    expect(partDropTarget(parts, arcs, 'p3', { partId: 'p1', after: false })).toEqual({ index: 0, arcId: 'a1' })
    // Over a Part of another Arc: it joins that Arc there.
    expect(partDropTarget(parts, arcs, 'p1', { partId: 'p4', after: false })).toEqual({ index: 0, arcId: 'a2' })
    expect(partDropTarget(parts, arcs, 'p4', { partId: 'p2', after: false })).toEqual({ index: 1, arcId: 'a1' })
    // Where it already is, or over itself: nowhere.
    expect(partDropTarget(parts, arcs, 'p2', { partId: 'p1', after: true })).toBeUndefined()
    expect(partDropTarget(parts, arcs, 'p2', { partId: 'p2', after: true })).toBeUndefined()
  })

  it('drops a Part on an Arc\'s header first in that Arc, an empty one too, and every landing is taken', () => {
    expect(partDropTarget(parts, arcs, 'p1', { arcId: 'a2' })).toEqual({ index: 0, arcId: 'a2' })
    expect(partDropTarget(parts, arcs, 'p3', { arcId: 'a3' })).toEqual({ index: 0, arcId: 'a3' })
    expect(partDropTarget(parts, arcs, 'p1', { arcId: 'a1' })).toBeUndefined()
    for (const over of [{ arcId: 'a2' }, { arcId: 'a3' }, { partId: 'p4', after: true }, { partId: 'p1', after: false }]) {
      const t = partDropTarget(parts, arcs, 'p2', over)!
      const moved = movePart(parts, arcs, 'p2', t.index, t.arcId)
      expect(moved.find(p => p.id === 'p2')?.arcId).toBe(t.arcId)
    }
  })
})
