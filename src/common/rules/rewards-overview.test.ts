import { describe, expect, it } from 'vitest'
import type { Encounter, Quest, Treasure } from '../types'
import { storyLevels } from '../story-levels'
import { levelOverview, rewardsByLevel, slotMismatch, fillsSlot } from './rewards-overview'
import { tallyTreasure, treasureBudget, type ItemFacts } from './treasure'

const at = '2026-11-19T00:00:00.000Z'
const money = (id: string, gp: number, more: Partial<Treasure> = {}): Treasure => ({ id, createdAt: at, updatedAt: at, money: { text: id, gp }, ...more })
const item = (id: string, more: Partial<Treasure> = {}): Treasure => ({ id, createdAt: at, updatedAt: at, item: { compendiumId: id }, ...more })
const facts: Record<string, ItemFacts> = {
  sword: { name: 'Sword', level: 4, consumable: false, priceGp: 840 },
  cloak: { name: 'Cloak', level: 5, consumable: false, priceGp: 1000 },
  potion: { name: 'Potion', level: 1, consumable: true, priceGp: 50, potion: true },
}

describe('a level\'s overview', () => {
  // Level 2 for five PCs: the DMG's parcels hold four magic items and 1,040 gp (DMG pp. 125-129).
  const treasures = [
    money('purse', 40, { found: true, locationId: 'inn' }),
    money('chest', 300, { locationId: 'chapel' }),
    item('sword', { locationId: 'chapel' }),
    item('cloak', { partId: 'p2' }),
    item('potion', { found: true, questId: 'q' }),
  ]
  const tally = tallyTreasure(treasures, t => t.item ? facts[t.item.compendiumId!] : undefined, t => !t.partId, () => 2)
  const overview = levelOverview({
    level: 2, partySize: 5, tally, budget: treasureBudget('dmg', 2, 5),
    // 625 and 1,000 XP for the party: 125 and 200 each.
    encounters: [{ done: true, xp: 625 }, { xp: 1000 }, { xp: undefined }],
    // A minor quest shares one level 2 monster (125 XP, DMG p. 122): 25 each; a major one gives each PC 125.
    quests: [{ kind: 'minor', done: true }, { kind: 'major' }],
  })

  it('counts XP per PC earned (done) and planned (all) against the next level (PHB p. 29)', () => {
    expect(overview.xp).toEqual({ earned: 125 + 25, planned: 125 + 200 + 25 + 125, fromEncounters: 325, fromQuests: 150, need: 1250 })
  })

  it('counts magic items and gold found, placed (everything in the plan) and budgeted', () => {
    // Both permanent items are above level 2: magic items. The potion counts at its price.
    expect(overview.items).toEqual({ found: 0, placed: 2, budget: 4 })
    expect(overview.gp).toEqual({ found: 40 + 50, placed: 40 + 300 + 50, budget: 1040 })
  })

  it('counts encounters done of those planned', () => {
    expect(overview.encounters).toEqual({ done: 1, planned: 3 })
  })

  it('has no next level at 30', () => {
    const top = levelOverview({ level: 30, partySize: 5, encounters: [], quests: [], tally, budget: { items: 0, gp: 0 } })
    expect(top.xp).toEqual({ earned: 0, planned: 0, fromEncounters: 0, fromQuests: 0, need: undefined })
    expect(top.encounters).toEqual({ done: 0, planned: 0 })
  })
})

describe('the Rewards page by derived level', () => {
  // Part 1 from level 1; Part 2 marked level 2, its keep marked level 3; Part 2's second event has a When.
  const parts = [{ id: 'p1', order: 0 }, { id: 'p2', order: 1, levelMark: 2 }]
  const events = [
    { id: 'ev1', partId: 'p1', number: '1', name: 'Arrival' },
    { id: 'ev2', partId: 'p2', number: '1', name: 'Ambush', when: 'on any return to town' },
  ]
  const locations = [{ id: 'inn', partId: 'p1' }, { id: 'keep', partId: 'p2', levelMark: 3 }]
  const enc = (id: string, more: Partial<Encounter>): Encounter => ({ id, name: id, creatures: [], createdAt: at, updatedAt: at, ...more } as Encounter)
  const encounters = [
    enc('fight-ev1', { eventId: 'ev1', done: true }),
    enc('fight-inn', { locationId: 'inn' }),
    enc('fight-loose', { partId: 'p2' }),
    enc('fight-keep', { locationId: 'keep' }),
    enc('fight-ev2', { eventId: 'ev2' }),
  ]
  const xp = { 'fight-ev1': 500, 'fight-inn': 500, 'fight-loose': 1000, 'fight-keep': 1500, 'fight-ev2': 250 }
  const quest = (id: string, more: Partial<Quest>): Quest => ({ id, name: id, kind: 'minor', createdAt: at, updatedAt: at, ...more })
  const quests = [quest('q1', { partId: 'p1', done: true }), quest('q2', { eventId: 'ev2', kind: 'major' })]
  const treasures = [
    // Its slot was level 2's when it was filled; the keep's mark has moved it to level 3.
    money('t-keep', 100, { locationId: 'keep', slot: 'dmg:5', slotLevel: 2 }),
    // Filled before slotLevel was written: the level it derives.
    money('t-inn', 50, { locationId: 'inn', slot: 'dmg:5' }),
    money('t-loose', 80, { partId: 'p2', slot: 'dmg:6', slotLevel: 2 }),
  ]
  const levels = storyLevels({ adventure: { startLevel: 1 }, parts, events, locations, encounters, quests, treasures })
  const spans = [...levels.parts].map(([id, p]) => ({ id, minLevel: p.min, maxLevel: p.max }))
  const rows = rewardsByLevel({
    levels, parts: spans, encounters, quests, treasures, plans: [], partySize: 5, encounterXp: xp,
    facts: () => undefined, placed: t => !t.partId,
  })
  const row = (level: number) => rows.find(r => r.level === level)!

  it('has a row per level from the lowest to the highest derived, each with the Parts touching it', () => {
    expect(rows.map(r => [r.level, r.partIds])).toEqual([[1, ['p1']], [2, ['p2']], [3, ['p2']]])
  })

  it('plans XP per level from event, place and unplaced encounters and quests', () => {
    // Level 1: 500 + 500 for five PCs (100 each), a minor quest sharing one level 1 monster (100 XP: 20 each).
    expect(row(1).overview.xp).toEqual({ earned: 100 + 20, planned: 220, fromEncounters: 200, fromQuests: 20, need: 1000 })
    // Level 2: Part 2's loose encounter (200 each), its When event's (50 each) and the event's major quest (125 each).
    expect(row(2).encounters.map(e => e.id)).toEqual(['fight-loose', 'fight-ev2'])
    expect(row(2).overview.xp).toEqual({ earned: 0, planned: 375, fromEncounters: 250, fromQuests: 125, need: 1250 })
    // Level 3: the keep's encounter, by the keep's mark.
    expect(row(3).encounters.map(e => e.id)).toEqual(['fight-keep'])
    expect(row(3).overview.xp.planned).toBe(300)
  })

  it('counts what follows the party at its derived level', () => {
    expect(row(2).followsParty).toEqual({ encounters: 1, quests: 1, treasures: 0 })
    expect(row(1).followsParty).toEqual({ encounters: 0, quests: 0, treasures: 0 })
  })

  it('flags treasure filling a slot of another level\'s plan', () => {
    expect(row(3).slotMismatches.map(t => t.id)).toEqual(['t-keep'])
    expect(row(1).slotMismatches).toEqual([])
    expect(row(2).slotMismatches).toEqual([])
    expect(slotMismatch({ slot: 'dmg:1', slotLevel: 2 }, 3)).toBe(true)
    expect(slotMismatch({ slot: 'dmg:1' }, 3)).toBe(false)
    expect(slotMismatch({ slotLevel: 2 }, 3)).toBe(false)
    expect(fillsSlot({ slot: 'dmg:1', slotLevel: 2 }, 3, [{ key: 'dmg:1' }])).toBe(false)
    expect(fillsSlot({ slot: 'dmg:1', slotLevel: 3 }, 3, [{ key: 'dmg:1' }])).toBe(true)
  })
})
