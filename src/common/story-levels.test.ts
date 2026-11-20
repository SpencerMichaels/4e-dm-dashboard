// levelOf on the skeletons of three real adventures (invented names, the books' mark positions): a 4th-level module in
// two Parts with no marks, and two adventure-path books each spanning levels 1-4 whose level-ups fall mid-Part.

import { describe, expect, it } from 'vitest'
import type { Arc, Encounter, Location, Part, Quest, StoryEvent, Treasure } from './types'
import { byNumber, levelSourceText, markWarningText, newMarkLevel, readingOrder, runLevel, storyLevels, type StoryLevelsInput } from './story-levels'

const at = '2026-11-20T00:00:00.000Z'
const arc = (id: string, order: number, extra: Partial<Arc> = {}): Arc => ({ id, name: id, order, createdAt: at, updatedAt: at, ...extra })
const part = (id: string, order: number, arcId: string | null = 'a1', extra: Partial<Part> = {}): Part =>
  ({ id, ...(arcId && { arcId }), name: id, order, createdAt: at, updatedAt: at, ...extra }) as Part
const event = (id: string, partId: string | undefined, number: string, extra: Partial<StoryEvent> = {}): StoryEvent =>
  ({ id, ...(partId && { partId }), number, name: id, notes: '', createdAt: at, updatedAt: at, ...extra })
const place = (id: string, extra: Partial<Location> = {}): Location => ({ id, name: id, description: '', tags: [], createdAt: at, updatedAt: at, ...extra })
const encounter = (id: string, extra: Partial<Encounter> = {}) => ({ id, ...extra }) as Encounter
const quest = (id: string, extra: Partial<Quest> = {}): Quest => ({ id, name: id, kind: 'minor', createdAt: at, updatedAt: at, ...extra })
const treasure = (id: string, extra: Partial<Treasure> = {}): Treasure => ({ id, createdAt: at, updatedAt: at, ...extra })

describe('story levels: a 4th-level module in one Arc and two Parts, no marks', () => {
  // The Midnight Mirror's skeleton: everything is level 4, from the start.
  const input: StoryLevelsInput = {
    adventure: { startLevel: 4 },
    arcs: [arc('a1', 0)],
    parts: [part('town', 0), part('manor', 1)],
    events: [event('arrival', 'town', '1'), event('ball', 'town', '2', { when: 'The evening of the ball' }), event('mirror', 'manor', '1'), event('escape', 'manor', '2')],
    locations: [place('village', { partId: 'town' }), place('inn', { parentId: 'village' }), place('manor-house', { partId: 'manor' }), place('gallery', { parentId: 'manor-house' }), place('woods')],
    encounters: [encounter('brawl', { eventId: 'arrival' }), encounter('guards', { locationId: 'gallery' }), encounter('wolves', { partId: 'manor' }), encounter('loose')],
    quests: [quest('find-mirror', { partId: 'manor' }), quest('award', { eventId: 'escape' })],
    treasures: [treasure('chest', { locationId: 'gallery' }), treasure('reward', { questId: 'find-mirror' }), treasure('purse', { eventId: 'ball' }), treasure('stash', { partId: 'town' })],
  }
  const L = storyLevels(input)

  it('puts everything at level 4 from the start', () => {
    for (const map of [L.events, L.places, L.encounters, L.quests, L.treasures]) for (const d of map.values()) expect(d).toMatchObject({ level: 4, source: { kind: 'start' } })
    expect([...L.parts.values()].map(p => [p.entry.level, p.min, p.max, p.number])).toEqual([[4, 4, 4, 1], [4, 4, 4, 2]])
    expect(L.arcs.get('a1')?.start.level).toBe(4)
    expect([L.minLevel, L.maxLevel]).toEqual([4, 4])
    expect(L.warnings).toEqual([])
  })

  it('has a When-event without a mark follow the party, and what takes its level from it too', () => {
    expect(L.events.get('ball')?.followsParty).toBe(true)
    expect(L.events.get('arrival')?.followsParty).toBeUndefined()
    expect(L.treasures.get('purse')?.followsParty).toBe(true)
  })
})

describe('story levels: a book of levels 1-4 in four Parts, marks on a prison and its dungeon', () => {
  // The Haunting of Harrowstone's skeleton: the prison is level 2 and its dungeon level 3; town events in Parts Two
  // and Three run side by side (When-events) and follow the party.
  const input: StoryLevelsInput = {
    adventure: { startLevel: 1 },
    arcs: [arc('a1', 0, { endLevel: 4 })],
    parts: [part('p1', 0), part('p2', 1), part('p3', 2), part('p4', 3)],
    events: [
      event('funeral', 'p1', '1'), event('will', 'p1', '2'), event('mob', 'p1', '3'),
      event('enter-prison', 'p2', '1', { notes: '[Gallows Prison](location:prison)' }),
      event('first-haunt', 'p2', '2', { when: 'The first night in town' }),
      event('cellblock-fight', 'p2', '3'),
      event('second-haunt', 'p3', '1', { when: 'Any night after the first' }),
      event('library', 'p3', '2'),
      event('wardens-fall', 'p4', '1'),
    ],
    locations: [
      place('town', { partId: 'p1' }), place('cemetery', { parentId: 'town' }),
      place('prison', { partId: 'p2', levelMark: 2 }), place('cells', { parentId: 'prison' }),
      place('dungeon', { parentId: 'prison', levelMark: 3 }), place('torture', { parentId: 'dungeon' }),
      place('lighthouse', { partId: 'p4' }),
    ],
    encounters: [encounter('ghouls', { eventId: 'enter-prison' }), encounter('cell-ghost', { locationId: 'cells' }), encounter('torturer', { locationId: 'torture' }),
      encounter('haunt', { eventId: 'second-haunt' }), encounter('warden', { locationId: 'lighthouse' })],
  }
  const L = storyLevels(input)

  it('gives the prison level 2 and its dungeon level 3, each from its own mark, inherited down the tree', () => {
    expect(L.places.get('prison')).toEqual({ level: 2, source: { kind: 'place', locationId: 'prison' } })
    expect(L.places.get('cells')).toEqual({ level: 2, source: { kind: 'place', locationId: 'prison' } })
    expect(L.places.get('torture')).toEqual({ level: 3, source: { kind: 'place', locationId: 'dungeon' } })
    expect(L.encounters.get('cell-ghost')?.level).toBe(2)
    expect(L.encounters.get('torturer')?.level).toBe(3)
  })

  it('never takes an event\'s level from a place it links: Part Two\'s events are at its entry level', () => {
    expect(L.events.get('enter-prison')).toEqual({ level: 1, source: { kind: 'start' } })
    expect(L.encounters.get('ghouls')?.level).toBe(1)
  })

  it('enters Part Three at the highest mark of Part Two\'s places, and Part Four at the same', () => {
    expect(L.parts.get('p2')).toMatchObject({ entry: { level: 1 }, min: 1, max: 3 })
    expect(L.parts.get('p3')?.entry).toEqual({ level: 3, source: { kind: 'place', locationId: 'dungeon' } })
    expect(L.parts.get('p4')?.entry.level).toBe(3)
    expect(L.encounters.get('warden')?.level).toBe(3)
    expect(L.arcs.get('a1')).toEqual({ start: { level: 1, source: { kind: 'start' } }, end: 4 })
  })

  it('has the town\'s When-events follow the party', () => {
    expect(L.events.get('first-haunt')).toMatchObject({ level: 1, followsParty: true })
    expect(L.events.get('second-haunt')).toMatchObject({ level: 3, followsParty: true })
    expect(L.encounters.get('haunt')?.followsParty).toBe(true)
    expect(L.events.get('library')?.followsParty).toBeUndefined()
  })

  it('warns, never refuses, for a place marked lower than a place holding it', () => {
    const low = storyLevels({ ...input, locations: input.locations!.map(l => l.id === 'dungeon' ? { ...l, levelMark: 1 } : l) })
    expect(low.places.get('dungeon')?.level).toBe(1)
    expect(low.warningsOf('dungeon')).toEqual([{ on: 'place', id: 'dungeon', mark: 1, inEffect: 2, reason: 'below-holder', from: { kind: 'place', locationId: 'prison' } }])
  })
})

describe('story levels: a book of levels 1-4 in three Parts, marks mid-Part on a basement and on an event', () => {
  // Battle of Bloodmarch Hill's skeleton: a house's basement in Part 1 is level 2, the barricade waves mid-Part 2 level
  // 3; Part 2's other sites derive 2 and Part 3's tomb 3, with no marks of their own.
  const input: StoryLevelsInput = {
    adventure: { startLevel: 1 },
    arcs: [arc('a1', 0)],
    parts: [part('p1', 0), part('p2', 1), part('p3', 2)],
    events: [
      event('sickness', 'p1', '1'), event('plague-house', 'p1', '2'), event('cure', 'p1', '3'),
      event('muster', 'p2', '1'), event('scouting', 'p2', '2'), event('barricade', 'p2', '3', { levelMark: 3 }), event('aftermath', 'p2', '4'), event('rally', 'p2', '3a'),
      event('descent', 'p3', '1'),
    ],
    locations: [
      place('village', { partId: 'p1' }), place('house', { parentId: 'village' }), place('basement', { parentId: 'house', levelMark: 2 }),
      place('mill', { partId: 'p2' }), place('watchtower', { partId: 'p2' }),
      place('tomb', { partId: 'p3' }), place('crypt', { parentId: 'tomb' }),
    ],
    encounters: [encounter('rats', { locationId: 'basement' }), encounter('zombies', { locationId: 'house' }), encounter('mill-fight', { locationId: 'mill' }),
      encounter('wave', { eventId: 'barricade' }), encounter('patrol', { partId: 'p2' }), encounter('king', { locationId: 'crypt' })],
    quests: [quest('hold-the-line', { eventId: 'barricade' }), quest('save-village', { partId: 'p1' })],
    treasures: [treasure('basement-cache', { locationId: 'basement' }), treasure('loot', { questId: 'hold-the-line' }), treasure('grave-goods', { partId: 'p3' })],
  }
  const L = storyLevels(input)

  it('raises the basement to 2 in Part 1, and only it', () => {
    expect(L.places.get('basement')).toEqual({ level: 2, source: { kind: 'place', locationId: 'basement' } })
    expect(L.places.get('house')?.level).toBe(1)
    expect(L.encounters.get('rats')?.level).toBe(2)
    expect(L.encounters.get('zombies')?.level).toBe(1)
    expect(L.events.get('cure')?.level).toBe(1)
    expect(L.treasures.get('basement-cache')?.level).toBe(2)
    expect(L.quests.get('save-village')?.level).toBe(1)
  })

  it('derives 2 for Part 2\'s other sites, from the basement', () => {
    expect(L.parts.get('p2')?.entry).toEqual({ level: 2, source: { kind: 'place', locationId: 'basement' } })
    for (const id of ['mill', 'watchtower']) expect(L.places.get(id)?.level).toBe(2)
    expect(L.events.get('muster')?.level).toBe(2)
    expect(L.encounters.get('patrol')?.level).toBe(2)
  })

  it('makes the barricade waves and what follows them level 3, in number order', () => {
    expect(L.events.get('scouting')?.level).toBe(2)
    expect(L.events.get('barricade')).toEqual({ level: 3, source: { kind: 'event', eventId: 'barricade' } })
    expect(L.events.get('rally')?.level).toBe(3)
    expect(L.events.get('aftermath')?.level).toBe(3)
    expect(L.encounters.get('wave')?.level).toBe(3)
    expect(L.quests.get('hold-the-line')?.level).toBe(3)
    expect(L.treasures.get('loot')?.level).toBe(3)
    expect(L.parts.get('p2')).toMatchObject({ min: 2, max: 3 })
  })

  it('derives 3 for Part 3\'s tomb without a mark of its own', () => {
    expect(L.parts.get('p3')?.entry).toEqual({ level: 3, source: { kind: 'event', eventId: 'barricade' } })
    expect(L.places.get('crypt')?.level).toBe(3)
    expect(L.encounters.get('king')?.level).toBe(3)
    expect(L.treasures.get('grave-goods')?.level).toBe(3)
    expect(L.maxLevel).toBe(3)
    expect(L.warnings).toEqual([])
  })

  it('warns for an event mark lower than the level in effect, and keeps the mark', () => {
    const low = storyLevels({ ...input, events: input.events!.map(e => e.id === 'descent' ? { ...e, levelMark: 2 } : e) })
    expect(low.events.get('descent')?.level).toBe(2)
    expect(low.warningsOf('descent')).toMatchObject([{ on: 'event', mark: 2, inEffect: 3, reason: 'below-in-effect' }])
  })
})

describe('story levels: Arcs, Parts in none, marks on Parts', () => {
  it('starts an Arc at the previous Arc\'s end, else at the level in effect there', () => {
    const L = storyLevels({
      adventure: { startLevel: 1 },
      arcs: [arc('b1', 0, { endLevel: 5 }), arc('b2', 1), arc('b3', 2)],
      parts: [part('x', 0, 'b1', { levelMark: 3 }), part('y', 0, 'b2'), part('z', 0, 'b3', { levelMark: 7 }), part('loose', 0, null)],
    })
    expect(L.parts.get('x')?.entry).toEqual({ level: 3, source: { kind: 'part', partId: 'x' } })
    expect(L.parts.get('y')?.entry).toEqual({ level: 5, source: { kind: 'arc', arcId: 'b1' } })
    expect(L.arcs.get('b3')?.start.level).toBe(5)
    expect(L.parts.get('z')?.entry.level).toBe(7)
    // A Part in no Arc comes after every Arc's.
    expect(L.parts.get('loose')).toMatchObject({ entry: { level: 7 }, number: 4 })
  })

  it('warns for a Part mark or an Arc end lower than the level in effect', () => {
    const L = storyLevels({ adventure: { startLevel: 4 }, arcs: [arc('b1', 0, { endLevel: 3 })], parts: [part('x', 0, 'b1', { levelMark: 2 })] })
    expect(L.parts.get('x')?.entry.level).toBe(2)
    expect([L.minLevel, L.maxLevel]).toEqual([2, 4])
    expect(L.warnings.map(w => [w.on, w.id])).toEqual([['part', 'x']])
    const end = storyLevels({ adventure: { startLevel: 4 }, arcs: [arc('b1', 0, { endLevel: 3 })], parts: [] })
    expect(end.warnings.map(w => [w.on, w.id, w.inEffect])).toEqual([['arc', 'b1', 4]])
  })

  it('puts what has no Part, or names one that is gone, at the start level', () => {
    const L = storyLevels({ adventure: { startLevel: 2 }, parts: [], events: [event('e', undefined, '1'), event('m', 'gone', '1', { levelMark: 6 })],
      encounters: [encounter('x', { partId: 'gone' })], quests: [quest('q')] })
    expect(L.events.get('e')?.level).toBe(2)
    expect(L.events.get('m')?.level).toBe(6)
    expect(L.encounters.get('x')).toEqual({ level: 2, source: { kind: 'start' } })
    expect(L.levelOf('quest', 'q').level).toBe(2)
    expect(L.levelOf('encounter', 'nothing').level).toBe(2)
    expect(L.encounter({ eventId: 'm' }).level).toBe(6)
  })

  it('is memoised: the same lists give the same result, a changed one a new result', () => {
    const parts = [part('x', 0)]
    const adventure = { startLevel: 1 }
    const a = storyLevels({ adventure, parts })
    expect(storyLevels({ adventure, parts })).toBe(a)
    expect(storyLevels({ adventure, parts: [...parts] })).not.toBe(a)
  })
})

describe('story levels: order and text', () => {
  it('reads Parts by Arc order, then their own', () => {
    expect(readingOrder([part('a', 0, 'late'), part('b', 1, 'early'), part('c', 0, 'early'), part('d', 0, null)], [arc('late', 1), arc('early', 0)]).map(p => p.id)).toEqual(['c', 'b', 'a', 'd'])
  })
  it('numbers events "2" < "2a" < "10"', () => {
    expect([event('x', 'p', '10'), event('y', 'p', '2a'), event('z', 'p', '2')].sort(byNumber).map(e => e.number)).toEqual(['2', '2a', '10'])
  })
  it('says where a level comes from', () => {
    expect(levelSourceText({ kind: 'start' })).toBe('start')
    expect(levelSourceText({ kind: 'place', locationId: 'b' }, { place: () => 'Plague House basement' })).toBe('from Plague House basement')
  })
})

describe('what follows the party at run time', () => {
  // A When event with no mark: counted at its derived level, fought at the party's level now.
  const L = storyLevels({
    adventure: { startLevel: 2 }, parts: [part('p', 0, null)],
    events: [event('raid', 'p', '1', { when: 'whenever they rest in town' }), event('gate', 'p', '2', { levelMark: 3 })],
    encounters: [encounter('raiders', { eventId: 'raid' }), encounter('guards', { eventId: 'gate' })],
  })

  it('is fought at the party\'s level, the rest at their derived level', () => {
    expect(L.encounters.get('raiders')).toMatchObject({ level: 2, followsParty: true })
    expect(runLevel(L.encounters.get('raiders')!, 4)).toBe(4)
    expect(runLevel(L.encounters.get('guards')!, 4)).toBe(3)
  })

  it('keeps its derived level with no levelled PC', () => {
    expect(runLevel(L.encounters.get('raiders')!, undefined)).toBe(2)
  })
})

describe('level marks as the UI shows them', () => {
  const names = { event: (id: string) => ({ gate: 'The gate falls' } as Record<string, string>)[id], place: (id: string) => ({ keep: 'Old Keep' } as Record<string, string>)[id] }

  it('says why a conflicting mark is flagged, naming where the level in effect comes from', () => {
    expect(markWarningText({ on: 'event', id: 'x', mark: 2, inEffect: 3, reason: 'below-in-effect', from: { kind: 'event', eventId: 'gate' } }, names))
      .toBe('Level 2 is below level 3, already in effect here (from The gate falls): raise it, or remove the mark')
    expect(markWarningText({ on: 'part', id: 'x', mark: 1, inEffect: 4, reason: 'below-in-effect', from: { kind: 'start' } }, names))
      .toBe("Level 1 is below level 4, already in effect here (the adventure's start): raise it, or remove the mark")
    expect(markWarningText({ on: 'place', id: 'cellar', mark: 2, inEffect: 5, reason: 'below-holder', from: { kind: 'place', locationId: 'keep' } }, names))
      .toBe('Level 2 is below level 5 of Old Keep, which holds it: raise it, or remove the mark')
  })

  it('flags a mark set below the level in effect on an event, a place and a Part, and no other', () => {
    const L = storyLevels({
      adventure: { startLevel: 3 },
      parts: [part('p1', 0, null, { levelMark: 2 }), part('p2', 1, null)],
      events: [event('e1', 'p2', '1', { levelMark: 1 }), event('e2', 'p2', '2', { levelMark: 5 })],
      locations: [place('keep', { levelMark: 6 }), place('cellar', { parentId: 'keep', levelMark: 4 })],
    })
    expect(L.warningsOf('p1').map(w => w.inEffect)).toEqual([3])
    expect(L.warningsOf('e1').map(w => w.inEffect)).toEqual([2])
    expect(L.warningsOf('e2')).toEqual([])
    expect(L.warningsOf('cellar').map(w => [w.reason, w.inEffect])).toEqual([['below-holder', 6]])
    expect(L.warningsOf('keep')).toEqual([])
  })

  it('offers a new mark one above the level in effect, at most 30', () => {
    expect(newMarkLevel(4)).toBe(5)
    expect(newMarkLevel(30)).toBe(30)
  })
})
