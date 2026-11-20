import { describe, expect, it } from 'vitest'
import type { EventLink, Part, StoryEvent } from './types'
import { byNumber, canLinkEvents, eventsAt, eventsWithin, linkedByEvents, whereFromLinks, whereOf, whereOfEvents, whereOnDelete, newEventLink, eventsOfPart, frontier, incomingEvents, linkedIds, linksOfEvent, nextEventNumber, repointLinks, shortList, storyOrder, storyPart, storyParts, unlinkFromEvent } from './story-events'
import { encounterPart, storyOf, treasurePart } from './story'
import { storyLevels } from './story-levels'

const ev = (id: string, partId: string | undefined, number: string, more: Partial<StoryEvent> = {}): StoryEvent =>
  ({ id, partId, number, name: id, notes: '', createdAt: '', updatedAt: '', ...more })
const link = (a: string, b: string): EventLink => ({ id: `${a}-${b}`, a, b, createdAt: '', updatedAt: '' })
const part = (id: string, order: number): Part => ({ id, arcId: 'arc', name: `Level ${order + 1}`, order, createdAt: '', updatedAt: '' })

const parts = [part('p1', 0), part('p2', 1)]
const story = storyOf({ startLevel: 3 }, parts)

describe('event numbers', () => {
  it('numbers a new event after the highest plain number in its Part', () => {
    const events = [ev('a', 'p1', '1'), ev('b', 'p1', '2a'), ev('c', 'p1', '3'), ev('d', 'p2', '7'), ev('e', undefined, '2')]
    expect(nextEventNumber(events, 'p1')).toBe('4')
    expect(nextEventNumber(events, 'p2')).toBe('8')
    expect(nextEventNumber(events, undefined)).toBe('3')
    expect(nextEventNumber(events, 'new')).toBe('1')
  })

  it('orders a storyline by number, "2" < "2a" < "10", then the events in no Part last', () => {
    const events = [ev('ten', 'p1', '10'), ev('twoA', 'p1', '2a'), ev('two', 'p1', '2'), ev('late', 'p2', '1'), ev('loose', undefined, '1')]
    expect(eventsOfPart(events, 'p1').map(e => e.id)).toEqual(['two', 'twoA', 'ten'])
    expect([...events].sort(byNumber).map(e => e.id).slice(0, 2)).toEqual(['late', 'loose'])
    expect(storyOrder(events, parts).map(e => e.id)).toEqual(['two', 'twoA', 'ten', 'late', 'loose'])
  })
})

describe('where the story is', () => {
  // 1 leads to 2 and 3; 3 leads to 4 (in Part 2); "Interlude" has a When; 5 has no incoming link.
  const events = [
    ev('one', 'p1', '1', { done: true }), ev('two', 'p1', '2'), ev('three', 'p1', '3', { done: true }),
    ev('four', 'p2', '1'), ev('interlude', 'p1', '4', { when: 'first return to town' }), ev('five', 'p2', '2'),
  ]
  const links = [link('one', 'two'), link('one', 'three'), link('three', 'four'), link('two', 'five')]

  it('knows an event\'s incoming events', () => {
    expect(incomingEvents(events, links, 'two').map(e => e.id)).toEqual(['one'])
    expect(incomingEvents(events, links, 'one')).toEqual([])
  })

  it('is the events not done whose incoming events are all done, or that have a When', () => {
    expect(frontier(events, links).map(e => e.id)).toEqual(['two', 'four', 'interlude'])
    // Two done: five opens up.
    const later = events.map(e => e.id === 'two' ? { ...e, done: true } : e)
    expect(frontier(later, links).map(e => e.id)).toEqual(['four', 'interlude', 'five'])
  })

  it('puts the current Part at the first frontier event without a When, in story order', () => {
    expect(storyPart(story, events, links)?.part.id).toBe('p1')
    const later = events.map(e => ['two', 'interlude'].includes(e.id) ? { ...e, done: true } : e)
    expect(storyPart(story, later, links)?.part.id).toBe('p2')
    expect(storyPart(story, events.map(e => ({ ...e, done: true })), links)).toBeUndefined()
  })

  it('pins every Part holding a frontier event without a When, in reading order (Parts run side by side)', () => {
    expect(storyParts(story, events, links).map(p => p.part.id)).toEqual(['p1', 'p2'])
    // Only the interlude left in Part 1: a When never pins its Part.
    const later = events.map(e => e.id === 'two' ? { ...e, done: true } : e)
    expect(storyParts(story, later, links).map(p => p.part.id)).toEqual(['p2'])
    expect(storyParts(story, events.map(e => ({ ...e, done: true })), links)).toEqual([])
  })

  it('names a few Parts, or the first and how many more', () => {
    expect(shortList(['Part 2', 'Part 3'])).toEqual({ shown: ['Part 2', 'Part 3'], more: 0 })
    expect(shortList(['Part 2', 'Part 3', 'Part 5'])).toEqual({ shown: ['Part 2'], more: 2 })
  })
})

describe('events and places', () => {
  const events = [
    ev('ambush', 'p2', '1', { where: ['chapel'], notes: '[Old Chapel](location:chapel) at dusk; see [Mira](npc:mira).' }),
    ev('vigil', 'p1', '2', { where: ['chapel', 'crypt'], notes: 'In [the chapel](location:chapel) and [the crypt](location:crypt).' }),
    ev('elsewhere', 'p1', '1', { where: ['town'], notes: '[Town](location:town) and [the mill](location:mill)' }),
  ]
  const locations = [{ id: 'town', name: 'Town' }, { id: 'chapel', name: 'Chapel', parentId: 'town' }, { id: 'crypt', name: 'Crypt', parentId: 'chapel' }, { id: 'mill', name: 'Mill' }]

  it('reads the links of one kind in a note, each once', () => {
    expect(linkedIds(events[1].notes, 'location')).toEqual(['chapel', 'crypt'])
    expect(linkedIds('[a](location:x) [b](location:x) [c](npc:x)', 'location')).toEqual(['x'])
    expect(linkedIds(undefined, 'location')).toEqual([])
  })

  it('lists the events whose Where holds a place, in story order; a mention in the notes is not where', () => {
    expect(eventsAt(events, 'chapel', parts).map(e => e.id)).toEqual(['vigil', 'ambush'])
    expect(eventsAt(events, 'crypt', parts).map(e => e.id)).toEqual(['vigil'])
    expect(eventsAt(events, 'mill', parts)).toEqual([])
  })

  it('groups the events in a place and in the places inside it, its own first, each event once', () => {
    const groups = eventsWithin(events, locations, 'town', parts)
    expect(groups.map(g => [g.at, g.events.map(e => e.id)])).toEqual([['town', ['elsewhere']], ['chapel', ['vigil', 'ambush']]])
    expect(eventsWithin(events, locations, 'chapel', parts).map(g => [g.at, g.events.map(e => e.id)])).toEqual([['chapel', ['vigil', 'ambush']]])
    expect(eventsWithin([ev('deep', 'p1', '9', { where: ['crypt'] })], locations, 'town', parts).map(g => g.at)).toEqual(['crypt'])
    expect(eventsWithin(events, locations, 'mill', parts)).toEqual([])
  })

  it('reads where, each place once, those still there', () => {
    expect(whereOf({ where: ['crypt', 'gone', 'crypt'] })).toEqual(['crypt', 'gone'])
    expect(whereOf({ where: ['crypt', 'gone'] }, locations)).toEqual(['crypt'])
    expect(whereOf({})).toEqual([])
    expect(whereOfEvents(events, locations)).toEqual(['chapel', 'crypt', 'town'])
  })

  it('sets Where from the notes\' links on request, keeping what is there, adding only places that exist', () => {
    expect(whereFromLinks({ notes: '[Town](location:town), [Gone](location:gone), [Mira](npc:mira)' }, locations)).toEqual(['town'])
    expect(whereFromLinks({ where: ['crypt'], notes: '[Mill](location:mill) [Crypt](location:crypt)' }, locations)).toEqual(['crypt', 'mill'])
    expect(whereFromLinks({ where: ['town'], notes: '[Town](location:town)' }, locations)).toBeUndefined()
  })

  it('a deleted place leaves Where for the place that held it, or goes', () => {
    const evs = [ev('a', 'p1', '1', { where: ['crypt', 'town'] }), ev('b', 'p1', '2', { where: ['crypt', 'chapel'] }), ev('c', 'p1', '3', { where: ['crypt'] }), ev('d', 'p1', '4', { where: ['mill'] })]
    expect(whereOnDelete(evs, 'crypt', 'chapel').map(e => [e.id, e.where])).toEqual([['a', ['chapel', 'town']], ['b', ['chapel']], ['c', ['chapel']]])
    expect(whereOnDelete(evs, 'crypt', undefined).map(e => [e.id, e.where])).toEqual([['a', ['town']], ['b', ['chapel']], ['c', undefined]])
  })

  it('repoints a link to another kind, keeping its text', () => {
    expect(repointLinks('[Ambush](location:a1) and [Inn](location:a10)', 'location', 'event', 'a1')).toBe('[Ambush](event:a1) and [Inn](location:a10)')
  })
})

describe('deleting an event', () => {
  it('takes the links from and to it', () => {
    const links = [link('a', 'b'), link('b', 'c'), link('c', 'd')]
    expect(linksOfEvent(links, 'b').map(l => l.id)).toEqual(['a-b', 'b-c'])
  })

  it('leaves its encounter and treasure in no event, keeping its Part', () => {
    expect(unlinkFromEvent({ id: 'e', eventId: 'x', updatedAt: '' }, 'p2', 'now')).toEqual({ id: 'e', partId: 'p2', updatedAt: 'now' })
    expect(unlinkFromEvent({ id: 't', eventId: 'x', partId: 'p1', updatedAt: '' }, undefined, 'now')).toEqual({ id: 't', partId: 'p1', updatedAt: 'now' })
  })
})

describe('an event\'s encounter and treasure take its Part', () => {
  const locations = [{ id: 'chapel', partId: 'p1' }]
  const events = [ev('ambush', 'p2', '1'), ev('loose', undefined, '1')]
  const quests = [{ id: 'q', partId: 'p1' }]

  it('reads an encounter\'s Part through its event, before any place or its own', () => {
    expect(encounterPart({ eventId: 'ambush', partId: 'p1' }, locations, events)).toBe('p2')
    expect(encounterPart({ eventId: 'loose', partId: 'p1' }, locations, events)).toBeUndefined()
    // Its event gone: its place's, else its own.
    expect(encounterPart({ eventId: 'gone', locationId: 'chapel' }, locations, events)).toBe('p1')
    const levels = storyLevels({ adventure: { startLevel: 3 }, parts: [part('p1', 0), { ...part('p2', 1), levelMark: 4 }], locations, events })
    expect(levels.encounter({ eventId: 'ambush' }).level).toBe(4)
    expect(levels.encounter({ eventId: 'loose' })).toEqual({ level: 3, source: { kind: 'start' } })
  })

  it('reads a treasure\'s Part through its quest, then its event', () => {
    expect(treasurePart({ eventId: 'ambush', partId: 'p1' }, locations, quests, events)).toBe('p2')
    expect(treasurePart({ questId: 'q', eventId: 'ambush' }, locations, quests, events)).toBe('p1')
    const levels = storyLevels({ adventure: { startLevel: 3 }, parts: [part('p1', 0), { ...part('p2', 1), levelMark: 4 }], locations, events, quests })
    expect(levels.treasure({ eventId: 'ambush' }).level).toBe(4)
    expect(levels.treasure({ eventId: 'gone', partId: 'p1' }).level).toBe(3)
  })
})

describe('what a Part\'s events link', () => {
  it('lists the places or NPCs its events link, in event order, each once', () => {
    const events = [ev('a', 'p1', '1', { notes: 'At [Chapel](location:chapel) with [Maud](npc:maud).' }), ev('b', 'p1', '2', { notes: '[Nave](location:nave), then [Chapel](location:chapel).' })]
    expect(linkedByEvents(events, 'location')).toEqual(['chapel', 'nave'])
    expect(linkedByEvents(events, 'npc')).toEqual(['maud'])
  })

  it('links two events once each way, never an event to itself', () => {
    const links = [newEventLink('l', 'a', 'b', '')]
    expect(links[0]).toMatchObject({ a: 'a', b: 'b' })
    expect(canLinkEvents(links, 'a', 'b')).toBe(false)
    expect(canLinkEvents(links, 'b', 'a')).toBe(true)
    expect(canLinkEvents(links, 'a', 'a')).toBe(false)
  })
})
