import { describe, expect, it } from 'vitest'
import type { Encounter } from '../types'
import { storyLevels } from '../story-levels'
import { cleanTargetLevel, difficultyTier, hasContents, plannedByTarget, plannedEncounterXp, targetBudget } from './encounter-target'
import { rewardsByLevel } from './rewards-overview'

const at = '2026-12-02T00:00:00.000Z'
const enc = (id: string, more: Partial<Encounter> = {}): Encounter => ({ id, name: id, creatures: [], tags: [], createdAt: at, updatedAt: at, ...more })

describe('the target encounter level (DMG pp. 56-57)', () => {
  it('budgets a standard monster of its level per character', () => {
    // DMG p. 57: a 7th-level encounter for five characters is five 7th-level monsters, 300 XP each.
    expect(targetBudget(7, 5)).toBe(1500)
    expect(targetBudget(1, 4)).toBe(400)
    expect(targetBudget(6, 6)).toBe(1500)
    expect(targetBudget(30, 5)).toBe(95000)
    // Out of range: the nearest level.
    expect(targetBudget(0, 5)).toBe(500)
    expect(targetBudget(35, 1)).toBe(19000)
  })

  it('rates a level against the party\'s: easy 1-2 below, standard at it or +1, hard +2 to +4 (DMG p. 56)', () => {
    expect([3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(l => difficultyTier(l, 6)))
      .toEqual(['Trivial', 'Easy', 'Easy', 'Standard', 'Standard', 'Hard', 'Hard', 'Hard', 'Deadly', 'Deadly'])
  })

  it('stores a whole level 1-30, or none', () => {
    expect(cleanTargetLevel(6)).toBe(6)
    expect(cleanTargetLevel(6.4)).toBe(6)
    expect(cleanTargetLevel(42)).toBe(30)
    expect(cleanTargetLevel(0)).toBeUndefined()
    expect(cleanTargetLevel(Number.NaN)).toBeUndefined()
    expect(cleanTargetLevel(undefined)).toBeUndefined()
  })

  it('counts the budget while the encounter holds nothing, its contents once it does', () => {
    const contents = () => 725
    expect(hasContents(enc('a'))).toBe(false)
    expect(plannedByTarget(enc('a', { targetLevel: 6 }))).toBe(true)
    expect(plannedEncounterXp(enc('a', { targetLevel: 6 }), contents, 5)).toBe(1250)
    expect(plannedEncounterXp(enc('a', { targetLevel: 6 }), contents, 4)).toBe(1000)
    // No target: what it holds (nothing here).
    expect(plannedEncounterXp(enc('a'), () => 0, 5)).toBe(0)
    // Anything in it: its own XP, the target staying the builder's budget.
    for (const more of [{ creatures: [{ compendiumId: 'm', count: 1 }] }, { traps: [{ compendiumId: 't', count: 1 }] }, { challenges: [{ compendiumId: 'c' }] }]) {
      const e = enc('b', { targetLevel: 6, ...more })
      expect(plannedByTarget(e)).toBe(false)
      expect(plannedEncounterXp(e, contents, 5)).toBe(725)
    }
  })

  it('plans the Rewards page\'s XP with an empty encounter\'s target', () => {
    const encounters = [enc('planned', { partId: 'p1', targetLevel: 3 }), enc('built', { partId: 'p1', targetLevel: 3, creatures: [{ compendiumId: 'm', count: 1 }] })]
    const xp = Object.fromEntries(encounters.map(e => [e.id, plannedEncounterXp(e, () => 300, 5)]))
    const levels = storyLevels({ adventure: { startLevel: 2 }, parts: [{ id: 'p1', order: 0 }], encounters })
    const [row] = rewardsByLevel({ levels, parts: [{ id: 'p1', minLevel: 2, maxLevel: 2 }], encounters, quests: [], treasures: [], plans: [], partySize: 5, encounterXp: xp, facts: () => undefined, placed: () => true })
    // 750 (five level 3 monsters) + 300, for five PCs.
    expect(row.overview.xp.fromEncounters).toBe((750 + 300) / 5)
  })
})
