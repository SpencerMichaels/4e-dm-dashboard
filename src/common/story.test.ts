import { describe, expect, it } from 'vitest'
import type { Arc, Location, Part } from './types'
import { addPart, currentPart, deleteArc, deletePart, effectivePart, encounterPart, firstStory, isConsistent, isOneShot, levelShiftsOnDelete, movePart, nextArcOrder, partDropTarget, partOwnName, partTitle, storyOf, treasurePart } from './story'

const at = '2026-11-19T00:00:00.000Z'
const arc = (id: string, order: number): Arc => ({ id, name: id, order, createdAt: at, updatedAt: at })
const part = (id: string, order: number, arcId = 'a1'): Part => ({ id, arcId, name: id, order, createdAt: at, updatedAt: at })
const place = (id: string, parentId?: string, partId?: string) => ({ id, name: id, description: '', tags: [], createdAt: at, updatedAt: at, ...(parentId && { parentId }), ...(partId && { partId }) }) as Location

describe('story: levels and numbers', () => {
  it('numbers Parts by their order and gives each the next level from the start level', () => {
    // Stored orders with a gap and out of file order: levels never gap.
    const s = storyOf({ startLevel: 3 }, [part('c', 9), part('a', 0), part('b', 4)])
    expect(s.parts.map(p => [p.part.id, p.number, p.level])).toEqual([['a', 1, 3], ['b', 2, 4], ['c', 3, 5]])
    expect(s.byId('b')?.level).toBe(4)
    expect(s.byId(undefined)).toBeUndefined()
    expect(s.atLevel(5)?.part.id).toBe('c')
    expect(s.atLevel(2)).toBeUndefined()
    expect(s.atLevel(6)).toBeUndefined()
    expect(s.nextLevel).toBe(6)
  })

  it('starts at level 1 without a start level, and breaks order ties by id', () => {
    const s = storyOf(null, [part('y', 0), part('x', 0)])
    expect(s.parts.map(p => [p.part.id, p.level])).toEqual([['x', 1], ['y', 2]])
  })
})

describe('story: one-shots', () => {
  it('is a one-shot with exactly one Part, and an ordinary adventure from the second', () => {
    expect(isOneShot(storyOf({ startLevel: 4 }, [part('a', 0)]))).toBe(true)
    expect(isOneShot(storyOf({ startLevel: 4 }, [part('a', 0), part('b', 1)]))).toBe(false)
    expect(isOneShot(storyOf({ startLevel: 4 }, []))).toBe(false)
  })
})

describe('story: arcs over consecutive parts', () => {
  const arcs = [arc('a1', 0), arc('a2', 1)]
  it('accepts arcs in order along the parts, and refuses an arc split by another', () => {
    expect(isConsistent([part('p1', 0, 'a1'), part('p2', 1, 'a2'), part('p3', 2, 'a2')], arcs)).toBe(true)
    expect(isConsistent([part('p1', 0, 'a1'), part('p2', 1, 'a2'), part('p3', 2, 'a1')], arcs)).toBe(false)
    expect(isConsistent([part('p1', 0, 'gone')], arcs)).toBe(false)
  })

  it('moves a part to an index and arc, renumbering, and refuses a move that would split an arc', () => {
    const parts = [part('p1', 0, 'a1'), part('p2', 1, 'a1'), part('p3', 2, 'a2'), part('p4', 3, 'a2')]
    // p1 to the end of Arc 2: it becomes level start+3.
    const moved = movePart(parts, arcs, 'p1', 3, 'a2')
    const after = parts.map(p => moved.find(m => m.id === p.id) ?? p)
    expect(storyOf({ startLevel: 1 }, after).parts.map(p => [p.part.id, p.part.arcId, p.level])).toEqual([['p2', 'a1', 1], ['p3', 'a2', 2], ['p4', 'a2', 3], ['p1', 'a2', 4]])
    // Only the files that changed are returned.
    expect(moved.map(p => p.id).sort()).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(movePart(parts, arcs, 'p4', 2, 'a2').map(p => p.id).sort()).toEqual(['p3', 'p4'])
    // The last part of Arc 1 may join Arc 2 in place.
    expect(movePart(parts, arcs, 'p2', 1, 'a2')).toEqual([{ ...parts[1], arcId: 'a2' }])
    expect(() => movePart(parts, arcs, 'p1', 3, 'a1')).toThrow(/consecutive/)
    expect(() => movePart(parts, arcs, 'nope', 0, 'a1')).toThrow()
    expect(() => movePart(parts, arcs, 'p1', 0, 'nope')).toThrow()
  })
})

describe('story: adding and deleting', () => {
  const arcs = [arc('a1', 0), arc('a2', 1)]
  const make = (order: number, arcId: string) => part('new', order, arcId)

  it('adds a part after the last, in its arc or a later one', () => {
    const parts = [part('p1', 0, 'a1'), part('p2', 5, 'a1')]
    expect(addPart(parts, arcs, 2, 'end', make)).toEqual({ part: part('new', 6, 'a1'), startLevel: 2 })
    expect(addPart(parts, arcs, 2, 'end', make, 'a2').part.arcId).toBe('a2')
    expect(addPart([part('p1', 0, 'a2')], arcs, 2, 'end', make, 'a1').part.arcId).toBe('a2')
  })

  it('adds a part before the first only above level 1, lowering the start level so the others keep theirs', () => {
    const parts = [part('p1', 0, 'a1')]
    const r = addPart(parts, arcs, 4, 'start', make)
    expect(r).toEqual({ part: part('new', -1, 'a1'), startLevel: 3 })
    const s = storyOf({ startLevel: r.startLevel }, [...parts, r.part])
    expect(s.byId('p1')?.level).toBe(4)
    expect(s.byId('new')?.level).toBe(3)
    expect(() => addPart(parts, arcs, 1, 'start', make)).toThrow(/level 1/)
    expect(() => addPart(parts, [], 1, 'end', make)).toThrow()
  })

  it('deletes a part: the later ones shift down, its content goes to the part now at its level (else the previous)', () => {
    const parts = [part('p1', 0), part('p2', 1), part('p3', 2)]
    const mid = deletePart(parts, 'p2')
    expect(mid.heir).toBe('p3')
    expect(mid.changed).toEqual([{ ...parts[2], order: 1 }])
    expect(deletePart(parts, 'p3')).toEqual({ heir: 'p2', changed: [] })
    expect(() => deletePart([part('p1', 0)], 'p1')).toThrow(/at least one/)
  })

  it('deletes an arc into the previous one (else the next), never the last', () => {
    const parts = [part('p1', 0, 'a1'), part('p2', 1, 'a2')]
    expect(deleteArc(arcs, parts, 'a2')).toEqual({ heir: 'a1', changed: [{ ...parts[1], arcId: 'a1' }] })
    expect(deleteArc(arcs, parts, 'a1').heir).toBe('a2')
    expect(() => deleteArc([arc('a1', 0)], parts, 'a1')).toThrow()
    expect(nextArcOrder(arcs)).toBe(2)
  })

  it('starts a new adventure with Arc 1 and one part at the party level', () => {
    const s = firstStory(4, { arc: 'A', part: 'P' }, at)
    expect(s.startLevel).toBe(4)
    expect(s.arc).toMatchObject({ id: 'A', name: 'Arc 1', order: 0 })
    expect(s.part).toMatchObject({ id: 'P', arcId: 'A', name: 'Level 4', order: 0 })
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

  it("gives a treasure its quest's part, else its place's, else its own", () => {
    const quests = [{ id: 'q', partId: 'p3' }]
    expect(treasurePart({ questId: 'q', locationId: 'town', partId: 'p9' }, locations, quests)).toBe('p3')
    expect(treasurePart({ locationId: 'chapel', partId: 'p9' }, locations, quests)).toBe('p1')
    expect(treasurePart({ questId: 'gone', partId: 'p9' }, locations, quests)).toBe('p9')
    expect(treasurePart({}, locations, quests)).toBeUndefined()
  })
})

describe('story: the current part', () => {
  it("is the part at the party's level, else the nearest end, else the first", () => {
    const s = storyOf({ startLevel: 3 }, [part('a', 0), part('b', 1)])
    expect(currentPart(s, 4)?.part.id).toBe('b')
    expect(currentPart(s, 9)?.part.id).toBe('b')
    expect(currentPart(s, 1)?.part.id).toBe('a')
    expect(currentPart(s, undefined)?.part.id).toBe('a')
    expect(currentPart(storyOf(null, []), 2)).toBeUndefined()
  })
})

describe('story: names', () => {
  it("calls a Part by its number while its name is the level it was made with", () => {
    const s = storyOf({ startLevel: 3 }, [{ ...part('a', 0), name: 'Level 1' }, { ...part('b', 1), name: 'The Old Chapel' }, { ...part('c', 2), name: ' ' }])
    expect(s.parts.map(p => partOwnName(p.part))).toEqual([undefined, 'The Old Chapel', undefined])
    expect(s.parts.map(partTitle)).toEqual(['Part 1', 'Part 2: The Old Chapel', 'Part 3'])
  })
})

describe('story: the Parts table', () => {
  const arcs = [arc('a1', 0), arc('a2', 1), arc('a3', 2)]
  // Arc 1: p1 p2 p3; Arc 2: p4; Arc 3 empty.
  const parts = [part('p1', 0), part('p2', 1), part('p3', 2), part('p4', 3, 'a2')]

  it('lists the later Parts\' level changes when one is deleted', () => {
    const s = storyOf({ startLevel: 2 }, parts)
    expect(levelShiftsOnDelete(s, 'p2').map(x => [x.info.part.id, x.from, x.to])).toEqual([['p3', 4, 3], ['p4', 5, 4]])
    expect(levelShiftsOnDelete(s, 'p4')).toEqual([])
    expect(levelShiftsOnDelete(s, 'gone')).toEqual([])
  })

  it('drops a dragged Part before or after the row it is over, in that row\'s Arc', () => {
    expect(partDropTarget(parts, arcs, 'p1', { partId: 'p3', after: true })).toEqual({ index: 2, arcId: 'a1' })
    expect(partDropTarget(parts, arcs, 'p3', { partId: 'p1', after: false })).toEqual({ index: 0, arcId: 'a1' })
    // Between two Parts of another Arc, or before its first: it joins that Arc.
    expect(partDropTarget(parts, arcs, 'p1', { partId: 'p4', after: false })).toEqual({ index: 2, arcId: 'a2' })
    expect(partDropTarget(parts, arcs, 'p4', { partId: 'p2', after: false })).toEqual({ index: 1, arcId: 'a1' })
    // Where it already is, or over itself: nowhere.
    expect(partDropTarget(parts, arcs, 'p2', { partId: 'p1', after: true })).toBeUndefined()
    expect(partDropTarget(parts, arcs, 'p2', { partId: 'p2', after: true })).toBeUndefined()
  })

  it('drops a Part on an Arc\'s header first in that Arc, an empty one too', () => {
    expect(partDropTarget(parts, arcs, 'p1', { arcId: 'a2' })).toEqual({ index: 2, arcId: 'a2' })
    expect(partDropTarget(parts, arcs, 'p3', { arcId: 'a3' })).toEqual({ index: 3, arcId: 'a3' })
    expect(partDropTarget(parts, arcs, 'p1', { arcId: 'a1' })).toBeUndefined()
    // Every landing keeps the Arcs over consecutive Parts.
    for (const over of [{ arcId: 'a2' }, { arcId: 'a3' }, { partId: 'p4', after: true }]) {
      const t = partDropTarget(parts, arcs, 'p2', over)!
      expect(() => movePart(parts, arcs, 'p2', t.index, t.arcId)).not.toThrow()
    }
  })
})
