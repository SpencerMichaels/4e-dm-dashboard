// A Part's rewards as the Rewards page's overview shows them, one row per Part (one level each): XP per PC earned
// (from what's done) and planned (everything in it) against what the next level takes (PHB p. 29, RC p. 85), magic
// items and gold as found / placed / budget, and encounters done / planned. Every number is for the party size the
// adventure is designed for, as encounters and treasure are planned for it.

import type { Quest } from '../types'
import { questXp, xpToNextLevel } from './rewards'
import { stageTotal, type TreasureTally } from './treasure'

export interface FoundPlacedBudget {
  /** Found by the party. */
  found: number
  /** Everything in the plan at this level: placed somewhere or not, found or not. */
  placed: number
  budget: number
}

export interface PartOverview {
  /** XP per PC: `earned` from the encounters and quests done, `planned` from all of them; `need`, what the next level takes (none at 30). */
  xp: { earned: number; planned: number; need?: number }
  items: FoundPlacedBudget
  gp: FoundPlacedBudget
  encounters: { done: number; planned: number }
}

/**
 * One Part's overview. `encounters` carry their XP for the whole party (main's `encounterXp`; undefined while it
 * loads counts as none), divided among `partySize`; quests are priced at the Part's level (`questXp`).
 */
export function partOverview({ level, partySize, encounters, quests, tally, budget }: {
  level: number
  partySize: number
  encounters: readonly { done?: boolean; xp: number | undefined }[]
  quests: readonly Pick<Quest, 'kind' | 'done'>[]
  tally: TreasureTally
  budget: { items: number; gp: number }
}): PartOverview {
  const size = Math.max(1, partySize)
  const encounterEach = (e: { xp: number | undefined }) => (e.xp ?? 0) / size
  const questEach = (q: Pick<Quest, 'kind'>) => questXp(q.kind, level, size) / size
  const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0)
  return {
    xp: {
      earned: Math.round(sum(encounters.filter(e => e.done), encounterEach) + sum(quests.filter(q => q.done), questEach)),
      planned: Math.round(sum(encounters, encounterEach) + sum(quests, questEach)),
      need: xpToNextLevel(level),
    },
    items: { found: tally.items.found, placed: stageTotal(tally.items), budget: budget.items },
    gp: { found: Math.round(tally.gp.found), placed: Math.round(stageTotal(tally.gp)), budget: Math.round(budget.gp) },
    encounters: { done: encounters.filter(e => e.done).length, planned: encounters.length },
  }
}
