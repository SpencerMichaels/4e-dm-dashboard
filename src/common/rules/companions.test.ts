import { describe, expect, it } from 'vitest'
import { XP_BY_LEVEL } from '@kit'
import { companionXp, xpFacing, xpShares } from './companions'
import { levelOverview } from './rewards-overview'

// DMG2 p. 33, "Companion Characters in Play": a standard monster of the companion's level goes into the budget; a full
// XP share; treasure ignores it.
describe('companions', () => {
  it('adds a standard monster of each companion\'s level to the budget, at any level', () => {
    expect(companionXp([3])).toBe(XP_BY_LEVEL[3])
    expect(companionXp([3, 5])).toBe(XP_BY_LEVEL[3] + XP_BY_LEVEL[5])
    expect(companionXp([])).toBe(0)
  })

  it('leaves the party facing the encounter less the companions\' share', () => {
    // Five level-3 PCs and a level-3 companion against 6 standard level-3 monsters: a standard fight for the PCs.
    const total = 6 * XP_BY_LEVEL[3]
    expect(xpFacing(total, [3])).toBe(5 * XP_BY_LEVEL[3])
    // A level-5 companion offsets a level-5 monster, whatever the party's level.
    expect(xpFacing(total, [5])).toBe(total - XP_BY_LEVEL[5])
    expect(xpFacing(100, [5])).toBe(0)
  })

  it('divides XP among the PCs and the companions, a full share each', () => {
    expect(xpShares(5, 1)).toBe(6)
    expect(xpShares(5, 0)).toBe(5)
    expect(xpShares(0, 0)).toBe(1)
  })

  it('gives each PC its share of the encounter XP with companions in the party, never touching treasure', () => {
    const tally = { items: { found: 0, placed: 0, planned: 0 }, gp: { found: 0, placed: 0, planned: 0 }, potions: 0 }
    const budget = { items: 4, gp: 720 }
    const without = levelOverview({ level: 3, partySize: 5, encounters: [{ xp: 1200, done: true }], quests: [], tally, budget })
    const withOne = levelOverview({ level: 3, partySize: 5, companions: 1, encounters: [{ xp: 1200, done: true }], quests: [], tally, budget })
    expect(without.xp.earned).toBe(240)
    expect(withOne.xp.earned).toBe(200)
    expect(withOne.gp.budget).toBe(without.gp.budget)
    expect(withOne.items.budget).toBe(without.items.budget)
  })
})
