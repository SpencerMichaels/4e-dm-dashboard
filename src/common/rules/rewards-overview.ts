// The Rewards page's overview, one row per level: everything is bucketed by its derived level (@common/story-levels:
// marks, else its Part's entry level, else the adventure's start), never stored. Each level has XP per PC earned (from
// what's done) and planned (every encounter at that level: an event's, a place's or one in neither, and every quest)
// against what the next level takes (PHB p. 29, RC p. 85), magic items and gold as found / placed / budget (the budget
// from the level's plan, `levels/<n>.json`), and encounters done / planned. Every number is for the party size the
// adventure is designed for, as encounters and treasure are planned for it.

import type { Encounter, LevelPlan, Quest, Treasure, TreasureMode, TreasureSlot } from '../types'
import type { StoryLevels } from '../story-levels'
import { questXp, xpToNextLevel } from './rewards'
import { xpShares } from './companions'
import { planSlots, stageTotal, tallyTreasure, treasureBudget, type ItemFacts, type TreasureTally } from './treasure'

export interface FoundPlacedBudget {
  /** Found by the party. */
  found: number
  /** Everything in the plan at this level: placed somewhere or not, found or not. */
  placed: number
  budget: number
}

export interface LevelOverview {
  /**
   * XP per PC: `earned` from the encounters and quests done, `planned` from all of them (`fromEncounters` and
   * `fromQuests` its two parts); `need`, what the next level takes (none at 30).
   */
  xp: { earned: number; planned: number; fromEncounters: number; fromQuests: number; need?: number }
  items: FoundPlacedBudget
  gp: FoundPlacedBudget
  encounters: { done: number; planned: number }
}

/**
 * One level's overview. `encounters` carry their XP for the whole party (main's `encounterXp`; undefined while it
 * loads counts as none), divided among `partySize` and the `companions` going with the party (each takes a full share,
 * DMG2 p. 33); quests are priced at the level (`questXp`) for that many shares. Treasure ignores companions (DMG2 p. 33).
 */
export function levelOverview({ level, partySize, companions = 0, encounters, quests, tally, budget }: {
  level: number
  partySize: number
  companions?: number
  encounters: readonly { done?: boolean; xp: number | undefined }[]
  quests: readonly Pick<Quest, 'kind' | 'done'>[]
  tally: TreasureTally
  budget: { items: number; gp: number }
}): LevelOverview {
  const size = xpShares(partySize, companions)
  const encounterEach = (e: { xp: number | undefined }) => (e.xp ?? 0) / size
  const questEach = (q: Pick<Quest, 'kind'>) => questXp(q.kind, level, size) / size
  const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0)
  const fromEncounters = sum(encounters, encounterEach)
  const fromQuests = sum(quests, questEach)
  return {
    xp: {
      earned: Math.round(sum(encounters.filter(e => e.done), encounterEach) + sum(quests.filter(q => q.done), questEach)),
      planned: Math.round(fromEncounters + fromQuests),
      fromEncounters: Math.round(fromEncounters), fromQuests: Math.round(fromQuests),
      need: xpToNextLevel(level),
    },
    items: { found: tally.items.found, placed: stageTotal(tally.items), budget: budget.items },
    gp: { found: Math.round(tally.gp.found), placed: Math.round(stageTotal(tally.gp)), budget: Math.round(budget.gp) },
    encounters: { done: encounters.filter(e => e.done).length, planned: encounters.length },
  }
}

/** How a level's treasure is budgeted: as its plan says, or DMG parcels. */
export const planMode = (plan: Pick<LevelPlan, 'treasure'> | undefined): TreasureMode => plan?.treasure?.mode ?? 'dmg'

/**
 * A treasure filling a slot of another level's plan than the level it derives (a mark moved it after the slot was
 * filled). A slot filled before `slotLevel` was written belongs to the level it derives.
 */
export const slotMismatch = (t: Pick<Treasure, 'slot' | 'slotLevel'>, level: number): boolean => !!t.slot && t.slotLevel != null && t.slotLevel !== level

/** Whether a treasure fills one of these slots of level `level`'s plan. */
export const fillsSlot = (t: Pick<Treasure, 'slot' | 'slotLevel'>, level: number, slots: readonly Pick<TreasureSlot, 'key'>[]): boolean =>
  !!t.slot && !slotMismatch(t, level) && slots.some(s => s.key === t.slot)

/**
 * A level's treasure: its plan's mode, the treasures at that level (`levelOf`), its slots and budget (for the designed
 * party size), and their tally by stage. `placed` says whether a treasure's place exists.
 */
export function levelTreasure(level: number, plan: Pick<LevelPlan, 'treasure'> | undefined, treasures: readonly Treasure[], partySize: number,
  facts: (t: Treasure) => ItemFacts | null | undefined, placed: (t: Treasure) => boolean, levelOf: (t: Treasure) => number | undefined) {
  const mode = planMode(plan)
  const here = treasures.filter(t => levelOf(t) === level)
  return {
    mode, treasures: here,
    slots: planSlots(mode, level, partySize, plan?.treasure?.rolled),
    budget: treasureBudget(mode, level, partySize, plan?.treasure?.rolled),
    tally: tallyTreasure(here, facts, placed, levelOf),
  }
}

/** One row of the Rewards page. */
export interface LevelRewards {
  level: number
  /** The Parts whose levels include it, in reading order. */
  partIds: string[]
  encounters: Encounter[]
  quests: Quest[]
  treasures: Treasure[]
  overview: LevelOverview
  mode: TreasureMode
  potions: number
  /** Its treasure filling a slot of another level's plan. */
  slotMismatches: Treasure[]
  /** Its encounters, quests and treasure that follow the party (fought at the party's level, counted here). */
  followsParty: { encounters: number; quests: number; treasures: number }
}

/**
 * The Rewards page's rows: one per level from the lowest to the highest any record derives, its content bucketed by
 * derived level. `parts` are the story's Parts in reading order with their spans.
 */
export function rewardsByLevel({ levels, parts, encounters, quests, treasures, plans, partySize, companions = 0, encounterXp, facts, placed }: {
  levels: StoryLevels
  parts: readonly { id: string; minLevel: number; maxLevel: number }[]
  encounters: readonly Encounter[]
  quests: readonly Quest[]
  treasures: readonly Treasure[]
  plans: readonly Pick<LevelPlan, 'level' | 'treasure'>[]
  partySize: number
  /** Companions going with the party: XP shares, never treasure (DMG2 p. 33). */
  companions?: number
  encounterXp: Readonly<Record<string, number | undefined>>
  facts: (t: Treasure) => ItemFacts | null | undefined
  placed: (t: Treasure) => boolean
}): LevelRewards[] {
  const of = {
    encounter: (e: Encounter) => levels.encounter(e),
    quest: (q: Quest) => levels.quest(q),
    treasure: (t: Treasure) => levels.treasure(t),
  }
  const rows: LevelRewards[] = []
  for (let level = levels.minLevel; level <= levels.maxLevel; level++) {
    const plan = plans.find(p => p.level === level)
    const fights = encounters.filter(e => of.encounter(e).level === level)
    const own = quests.filter(q => of.quest(q).level === level).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    const t = levelTreasure(level, plan, treasures, partySize, facts, placed, x => of.treasure(x).level)
    rows.push({
      level,
      partIds: parts.filter(p => p.minLevel <= level && level <= p.maxLevel).map(p => p.id),
      encounters: fights, quests: own, treasures: t.treasures, mode: t.mode, potions: t.tally.potions,
      overview: levelOverview({ level, partySize, companions, encounters: fights.map(e => ({ done: e.done, xp: encounterXp[e.id] })), quests: own, tally: t.tally, budget: t.budget }),
      slotMismatches: t.treasures.filter(x => slotMismatch(x, level)),
      followsParty: {
        encounters: fights.filter(e => of.encounter(e).followsParty).length,
        quests: own.filter(q => of.quest(q).followsParty).length,
        treasures: t.treasures.filter(x => of.treasure(x).followsParty).length,
      },
    })
  }
  return rows
}
