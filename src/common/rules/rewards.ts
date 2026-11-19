// Experience by level frame. A character needs the Character Advancement table's total XP to reach
// each level (PHB p. 29, RC p. 85, the same numbers); each PC earns its share of an encounter's XP.
// Encounters, quests and treasure are planned for a party level (their level frame): their Part's level
// (@common/story), for the party size the adventure is designed for.

import type { Encounter, EncounterChallenge, Location, Quest, QuestKind, Treasure } from '../types'
import { encounterPart, treasurePart, type EventParts, type Story } from '../story'
import type { ChallengeSkill, SkillChallenge } from '@kit'
import { dcTable } from './benchmarks'
import { monsterXp } from '@kit'

/** Total XP to reach each level (PHB p. 29, RC p. 85). */
export const ADVANCEMENT_XP: Record<number, number> = {
  1: 0, 2: 1000, 3: 2250, 4: 3750, 5: 5500, 6: 7500, 7: 10000, 8: 13000, 9: 16500, 10: 20500,
  11: 26000, 12: 32000, 13: 39000, 14: 47000, 15: 57000, 16: 69000, 17: 83000, 18: 99000, 19: 119000, 20: 143000,
  21: 175000, 22: 210000, 23: 255000, 24: 310000, 25: 375000, 26: 450000, 27: 550000, 28: 675000, 29: 825000, 30: 1000000,
}

/** XP a character earns from reaching `level` to reaching the next; undefined at 30. */
export const xpToNextLevel = (level: number): number | undefined => level >= 30 ? undefined : ADVANCEMENT_XP[level + 1] - ADVANCEMENT_XP[level]

type Places = readonly Pick<Location, 'id' | 'parentId' | 'partId'>[]
type Parts = Pick<Story<{ id: string; order: number }>, 'byId'>

/** The level an encounter is planned for: its Part's (its event's, else its place's, else its own); undefined with no Part. */
export const encounterFrame = (e: Pick<Encounter, 'locationId' | 'partId' | 'eventId'>, story: Parts, locations: Places, events: EventParts = []): number | undefined =>
  story.byId(encounterPart(e, locations, events))?.level

/** A quest's level: its Part's; undefined when its Part is gone. */
export const questFrame = (q: Pick<Quest, 'partId'>, story: Parts): number | undefined => story.byId(q.partId)?.level

/**
 * A treasure's level frame, the level whose budget it counts toward: its Part's (its quest's, else its event's, else
 * its place's, else its own); undefined with no Part.
 */
export const treasureFrame = (t: Pick<Treasure, 'questId' | 'locationId' | 'partId' | 'eventId'>, story: Parts, locations: Places, quests: readonly Pick<Quest, 'id' | 'partId'>[], events: EventParts = []): number | undefined =>
  story.byId(treasurePart(t, locations, quests, events))?.level

export const QUEST_KIND_LABELS: Record<QuestKind, string> = { minor: 'Minor', moderate: 'Moderate', major: 'Major' }

/**
 * A quest's XP for the whole party, priced in standard monsters of its level (DMG p. 120, RC p. 292):
 * a major quest gives each PC one monster's XP, a whole encounter's worth (DMG p. 122, RC p. 294); a minor
 * quest gives one monster's XP, shared (DMG p. 122, RC p. 294); a moderate quest is the RC's minor quest
 * "to carry more weight": up to half a monster's XP to each PC (RC pp. 294-295).
 */
export function questXp(kind: QuestKind, level: number, partySize: number): number {
  const monster = monsterXp(Math.min(30, Math.max(1, level)), 'standard')
  if (kind === 'major') return monster * partySize
  if (kind === 'moderate') return Math.round(monster / 2) * partySize
  return monster
}

/** Successes a skill challenge of a complexity needs, before 3 failures (RC p. 159). */
export const challengeSuccesses = (complexity: number) => 2 * Math.min(5, Math.max(1, complexity)) + 2
export const CHALLENGE_FAILURES = 3

/** A skill challenge's XP: as many standard monsters of its level as its complexity (RC pp. 293-294, DMG p. 121). */
export const challengeXp = (level: number, complexity: number) => Math.min(5, Math.max(1, complexity)) * monsterXp(Math.min(30, Math.max(1, level)), 'standard')

/**
 * A challenge's level in an encounter: the row's own, else the challenge's, else (a challenge that follows the
 * party's level) the encounter's frame.
 */
export const challengeLevel = (row: Pick<EncounterChallenge, 'level'>, challenge: Pick<SkillChallenge, 'level'> | null | undefined, frame: number | undefined): number =>
  row.level ?? challenge?.level ?? frame ?? 1

/** A skill check's DC at a level: a tier of the DC by Level table (RC p. 126), or the printed number. */
export const challengeDc = (dc: ChallengeSkill['dc'], level: number): number | undefined =>
  typeof dc === 'number' ? dc : dc ? dcTable[Math.min(30, Math.max(1, level))][dc] : undefined

/** An encounter that is only skill challenges (no creatures or traps), standing on its own. */
export const isSkillChallenge = (e: Pick<Encounter, 'challenges' | 'creatures' | 'traps'>) => !!e.challenges?.length && e.creatures.length === 0 && !e.traps?.length

/** A challenge's progress: checks that succeeded and failed so far. */
export type ChallengeProgress = Pick<EncounterChallenge, 'successes' | 'failures'>

/**
 * How a skill challenge ended, from its progress: success at its complexity's successes, failure at three
 * failures (RC p. 158), or undefined while it runs. Either way the party completes it and earns its XP (RC p. 158).
 */
export function challengeOutcome(complexity: number, p: ChallengeProgress): 'success' | 'failure' | undefined {
  if ((p.successes ?? 0) >= challengeSuccesses(complexity)) return 'success'
  if ((p.failures ?? 0) >= CHALLENGE_FAILURES) return 'failure'
  return undefined
}

/** Counts one check (delta 1) or takes one back (-1); no new checks count once the challenge has ended. */
export function recordChallengeCheck<P extends ChallengeProgress>(complexity: number, p: P, outcome: 'success' | 'failure', delta: 1 | -1): P {
  if (delta > 0 && challengeOutcome(complexity, p)) return p
  const key = outcome === 'success' ? 'successes' : 'failures'
  const n = Math.max(0, (p[key] ?? 0) + delta)
  return { ...p, [key]: n || undefined }
}

/**
 * Where the XP planned so far reaches each next level, approximately (the Story page's "≈ Level N by XP"): walking the
 * events in story order from the total XP of `startLevel`, each adding its XP per PC, the event after which the total
 * first reaches a level's (PHB p. 29) gets that level. Returns the levels reached after each event that reaches one.
 */
export function xpLevelUps(events: readonly { id: string }[], xpPerPc: (id: string) => number, startLevel: number): Map<string, number[]> {
  const marks = new Map<string, number[]>()
  let total = ADVANCEMENT_XP[Math.min(30, Math.max(1, startLevel))]
  let next = startLevel + 1
  for (const e of events) {
    total += Math.max(0, xpPerPc(e.id) || 0)
    const reached: number[] = []
    while (next <= 30 && total >= ADVANCEMENT_XP[next]) reached.push(next++)
    if (reached.length) marks.set(e.id, reached)
  }
  return marks
}
