import { describe, expect, it } from 'vitest'
import type { Treasure } from '../types'
import { partOverview } from './rewards-overview'
import { tallyTreasure, treasureBudget, type ItemFacts } from './treasure'

const at = '2026-11-19T00:00:00.000Z'
const money = (id: string, gp: number, more: Partial<Treasure> = {}): Treasure => ({ id, createdAt: at, updatedAt: at, money: { text: id, gp }, ...more })
const item = (id: string, more: Partial<Treasure> = {}): Treasure => ({ id, createdAt: at, updatedAt: at, item: { compendiumId: id }, ...more })
const facts: Record<string, ItemFacts> = {
  sword: { name: 'Sword', level: 4, consumable: false, priceGp: 840 },
  cloak: { name: 'Cloak', level: 5, consumable: false, priceGp: 1000 },
  potion: { name: 'Potion', level: 1, consumable: true, priceGp: 50, potion: true },
}

describe('a Part\'s overview', () => {
  // Level 2 for five PCs: the DMG's parcels hold four magic items and 1,040 gp (DMG pp. 125-129).
  const treasures = [
    money('purse', 40, { found: true, locationId: 'inn' }),
    money('chest', 300, { locationId: 'chapel' }),
    item('sword', { locationId: 'chapel' }),
    item('cloak', { partId: 'p2' }),
    item('potion', { found: true, questId: 'q' }),
  ]
  const tally = tallyTreasure(treasures, t => t.item ? facts[t.item.compendiumId!] : undefined, t => !t.partId, () => 2)
  const overview = partOverview({
    level: 2, partySize: 5, tally, budget: treasureBudget('dmg', 2, 5),
    // 625 and 1,000 XP for the party: 125 and 200 each.
    encounters: [{ done: true, xp: 625 }, { xp: 1000 }, { xp: undefined }],
    // A minor quest shares one level 2 monster (125 XP, DMG p. 122): 25 each; a major one gives each PC 125.
    quests: [{ kind: 'minor', done: true }, { kind: 'major' }],
  })

  it('counts XP per PC earned (done) and planned (all) against the next level (PHB p. 29)', () => {
    expect(overview.xp).toEqual({ earned: 125 + 25, planned: 125 + 200 + 25 + 125, need: 1250 })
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
    const top = partOverview({ level: 30, partySize: 5, encounters: [], quests: [], tally, budget: { items: 0, gp: 0 } })
    expect(top.xp).toEqual({ earned: 0, planned: 0, need: undefined })
    expect(top.encounters).toEqual({ done: 0, planned: 0 })
  })
})
