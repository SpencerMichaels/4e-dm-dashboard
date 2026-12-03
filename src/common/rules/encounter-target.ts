// An encounter's target level (DMG pp. 56-57, "Step-by-Step Encounters"): the DM chooses an encounter level, and its XP
// budget is the XP of a standard monster of that level times the number of characters (DMG p. 57, "Target XP Reward").
// Difficulty is the encounter level against the party's (DMG p. 56): easy one or two levels below, standard at its level
// or one above, hard two to four above. An encounter with a target and nothing in it yet is planned by it: its XP is the
// target's budget wherever it is counted (`plannedEncounterXp`); once it holds anything its own XP counts, the target
// staying the builder's budget.

import { XP_BY_LEVEL } from '@kit'
import type { Encounter } from '../types'

const clamp = (level: number) => Math.max(1, Math.min(30, Math.round(level)))

/** The XP budget of an encounter of `level` for `partySize` characters (DMG p. 57). */
export const targetBudget = (level: number, partySize: number): number =>
  Math.max(0, partySize) * (XP_BY_LEVEL[clamp(level)] ?? 0)

/** The app's difficulty tiers: the DMG's three (p. 56), with Trivial below Easy and Deadly above Hard. */
export type DifficultyTier = 'Trivial' | 'Easy' | 'Standard' | 'Hard' | 'Deadly'

/** An encounter level's difficulty for a party of `partyLevel` (DMG p. 56). */
export function difficultyTier(encounterLevel: number, partyLevel: number): DifficultyTier {
  const delta = encounterLevel - partyLevel
  if (delta <= -3) return 'Trivial'
  if (delta <= -1) return 'Easy'
  if (delta <= 1) return 'Standard'
  if (delta <= 4) return 'Hard'
  return 'Deadly'
}

/** A target level as stored: a whole level 1-30, or none. */
export const cleanTargetLevel = (n: number | undefined | null): number | undefined =>
  n == null || !Number.isFinite(n) || n < 1 ? undefined : clamp(n)

/** It holds nothing of its own yet: no creatures, traps or skill challenges. */
export const hasContents = (e: Pick<Encounter, 'creatures' | 'traps' | 'challenges'>): boolean =>
  e.creatures.length > 0 || !!e.traps?.length || !!e.challenges?.length

/** It is planned by its target alone: a target level and nothing in it yet. */
export const plannedByTarget = (e: Pick<Encounter, 'creatures' | 'traps' | 'challenges' | 'targetLevel'>): boolean =>
  cleanTargetLevel(e.targetLevel) != null && !hasContents(e)

/** Its XP where it is counted: the target's budget while it is planned by its target, else what it holds (`contentsXp`). */
export const plannedEncounterXp = (e: Pick<Encounter, 'creatures' | 'traps' | 'challenges' | 'targetLevel'>, contentsXp: () => number, partySize: number): number =>
  plannedByTarget(e) ? targetBudget(e.targetLevel!, partySize) : contentsXp()

/** "Target: level 6 encounter (DMG p. 56)". */
export const targetText = (level: number) => `Target: level ${level} encounter (DMG p. 56)`
