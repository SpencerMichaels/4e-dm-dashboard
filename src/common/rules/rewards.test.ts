import { describe, expect, it } from 'vitest'
import type { ChallengeProgress } from './rewards'
import { ADVANCEMENT_XP, challengeDc, challengeLevel, challengeOutcome, challengeSuccesses, challengeXp, encounterFrame, isSkillChallenge, questFrame, questXp, recordChallengeCheck, treasureFrame, xpLevelUps, xpToNextLevel } from './rewards'
import { storyOf } from '../story'

const at = '2026-11-19T00:00:00.000Z'
// Parts p1-p3 at levels 4-6; the town is in Part 1, its chapel inherits it, the crypt names Part 3.
const story = storyOf({ startLevel: 4 }, ['p1', 'p2', 'p3'].map((id, order) => ({ id, arcId: 'a', name: id, order, createdAt: at, updatedAt: at })))
const locations = [{ id: 'town', partId: 'p1' }, { id: 'chapel', parentId: 'town' }, { id: 'crypt', parentId: 'chapel', partId: 'p3' }, { id: 'wild' }]

describe('experience by level', () => {
  it('takes the Character Advancement table\'s steps (PHB p. 29, RC p. 85)', () => {
    for (let level = 1; level < 30; level++) expect(ADVANCEMENT_XP[level + 1]).toBeGreaterThan(ADVANCEMENT_XP[level])
    expect(xpToNextLevel(1)).toBe(1000)
    expect(xpToNextLevel(4)).toBe(1750)
    expect(xpToNextLevel(29)).toBe(175000)
    expect(xpToNextLevel(30)).toBeUndefined()
  })

  it("plans an encounter at its place's Part's level, else its own Part's", () => {
    expect(encounterFrame({ locationId: 'chapel' }, story, locations)).toBe(4)
    expect(encounterFrame({ locationId: 'crypt', partId: 'p2' }, story, locations)).toBe(6)
    expect(encounterFrame({ locationId: 'wild', partId: 'p2' }, story, locations)).toBe(5)
    expect(encounterFrame({ partId: 'p2' }, story, locations)).toBe(5)
    expect(encounterFrame({ locationId: 'wild' }, story, locations)).toBeUndefined()
    expect(encounterFrame({ partId: 'deleted' }, story, locations)).toBeUndefined()
  })

  it("plans a quest at its Part's level", () => {
    expect(questFrame({ partId: 'p3' }, story)).toBe(6)
    expect(questFrame({ partId: 'deleted' }, story)).toBeUndefined()
  })
})

describe('quest XP', () => {
  it('prices quests in standard monsters of their level (DMG p. 122, RC pp. 294-295)', () => {
    // A 10th-level major quest gives each PC 500 XP whatever the party's size (DMG p. 122).
    expect(questXp('major', 10, 5) / 5).toBe(500)
    expect(questXp('major', 10, 4)).toBe(2000)
    // A 9th-level minor quest is 400 XP shared: 100 each for four (DMG p. 122); a 1st-level one 20 each for five (RC p. 294).
    expect(questXp('minor', 9, 4) / 4).toBe(100)
    expect(questXp('minor', 1, 5) / 5).toBe(20)
    // Moderate: half a 1st-level monster to each PC, 50 XP (RC p. 295).
    expect(questXp('moderate', 1, 5) / 5).toBe(50)
  })
})

describe('skill challenges', () => {
  it('needs 4-12 successes before 3 failures and is worth complexity x a standard monster (RC pp. 159, 293-294)', () => {
    expect([1, 2, 3, 4, 5].map(challengeSuccesses)).toEqual([4, 6, 8, 10, 12])
    // A 7th-level challenge of complexity 3 counts as three 7th-level threats, 900 XP (RC p. 293).
    expect(challengeXp(7, 3)).toBe(900)
    expect(challengeXp(30, 5)).toBe(95000)
    const enc = { creatures: [], challenges: [{ challengeId: 'bridge' }] }
    expect(isSkillChallenge(enc)).toBe(true)
    expect(isSkillChallenge({ ...enc, traps: [{ compendiumId: 't', count: 1 }] })).toBe(false)
    expect(isSkillChallenge({ creatures: [] })).toBe(false)
  })

  it('takes its level from the row, the challenge, or (following the party) the encounter', () => {
    expect(challengeLevel({ level: 9 }, { level: 5 }, 3)).toBe(9)
    expect(challengeLevel({}, { level: 5 }, 3)).toBe(5)
    expect(challengeLevel({}, { level: null }, 3)).toBe(3)
  })

  it('reads DC tiers off the DC by Level table (RC p. 126) and keeps printed DCs', () => {
    expect(challengeDc('moderate', 1)).toBe(12)
    expect(challengeDc('hard', 10)).toBe(26)
    expect(challengeDc('easy', 30)).toBe(24)
    expect(challengeDc(17, 4)).toBe(17)
    expect(challengeDc(undefined, 4)).toBeUndefined()
  })
})

describe('running a skill challenge', () => {
  it('ends at its successes or three failures, and counts no checks after (RC p. 158)', () => {
    let p: ChallengeProgress = {}
    for (let i = 0; i < 3; i++) p = recordChallengeCheck(1, p, 'success', 1)
    expect(challengeOutcome(1, p)).toBeUndefined()
    p = recordChallengeCheck(1, p, 'failure', 1)
    p = recordChallengeCheck(1, p, 'success', 1)
    expect(p).toMatchObject({ successes: 4, failures: 1 })
    expect(challengeOutcome(1, p)).toBe('success')
    expect(recordChallengeCheck(1, p, 'failure', 1)).toBe(p)
    // Taking one back reopens it; a count never goes below zero.
    p = recordChallengeCheck(1, p, 'success', -1)
    expect(challengeOutcome(1, p)).toBeUndefined()
    expect(recordChallengeCheck<ChallengeProgress>(2, {}, 'failure', -1).failures).toBeUndefined()
    const failed = [1, 2, 3].reduce<ChallengeProgress>(x => recordChallengeCheck(5, x, 'failure', 1), {})
    expect(challengeOutcome(5, failed)).toBe('failure')
  })
})

describe('treasure level frame', () => {
  const quests = [{ id: 'q', partId: 'p2' }]

  it("follows its quest's Part", () => {
    expect(treasureFrame({ questId: 'q', partId: 'p1' }, story, locations, quests)).toBe(5)
  })

  it("takes its place's Part, else its own (unplaced, or its quest or place gone)", () => {
    expect(treasureFrame({ locationId: 'chapel' }, story, locations, quests)).toBe(4)
    expect(treasureFrame({ partId: 'p3' }, story, locations, quests)).toBe(6)
    expect(treasureFrame({ questId: 'deleted', partId: 'p2' }, story, locations, quests)).toBe(5)
    expect(treasureFrame({ locationId: 'deleted', partId: 'p2' }, story, locations, quests)).toBe(5)
    expect(treasureFrame({ locationId: 'wild' }, story, locations, quests)).toBeUndefined()
  })
})

describe('level-ups by XP', () => {
  it('marks the event after which the planned XP reaches each next level, from the start level\'s total', () => {
    // From level 2 (1,000 XP): level 3 at 2,250 (after b: 2,300), levels 4 and 5 at 3,750 and 5,500 (after d: 5,600).
    const xp: Record<string, number> = { a: 700, b: 600, c: 0, d: 3300 }
    const marks = xpLevelUps(['a', 'b', 'c', 'd'].map(id => ({ id })), id => xp[id], 2)
    expect([...marks]).toEqual([['b', [3]], ['d', [4, 5]]])
  })

  it('stops at level 30 and ignores events without XP', () => {
    expect([...xpLevelUps([{ id: 'x' }], () => 10_000_000, 29)]).toEqual([['x', [30]]])
    expect(xpLevelUps([{ id: 'x' }], () => NaN, 1).size).toBe(0)
  })
})
