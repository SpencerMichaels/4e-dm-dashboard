// Companion characters in encounters and XP (DMG2 p. 33, "Companion Characters in Play"): an NPC going with the party
// (`Npc.with`) is a party member when encounters are built, but its level may differ from the party's. The DMG2's rule
// for a companion a level above or below the party, which the DM applies to every companion whatever its level: "first
// determine your experience budget for the party as if the companion character didn't exist. Then add the experience
// value of a standard monster of the companion character's level to the encounter." So each companion in a fight raises
// the budget (and the difficulty target) by a standard monster of its level. "Companion characters gain a full share of
// the experience points earned by the party": XP is divided among the PCs and the companions. Treasure: "don't count
// the companion character as a party member" (the treasure budget is the PCs' alone, so nothing here touches it).

import { XP_BY_LEVEL } from '@kit'

const xpOf = (level: number) => XP_BY_LEVEL[Math.max(1, Math.min(30, Math.round(level)))] ?? 0

/** What the companions add to an encounter's budget: a standard monster of each one's level (DMG2 p. 33). */
export const companionXp = (levels: readonly number[]): number => levels.reduce((n, l) => n + xpOf(l), 0)

/**
 * The XP the party itself faces in an encounter of `total` XP with these companions on its side: the encounter less a
 * standard monster of each companion's level (DMG2 p. 33), never below none. Its level and difficulty are for the PCs.
 */
export const xpFacing = (total: number, levels: readonly number[]): number => Math.max(0, total - companionXp(levels))

/** How many shares XP is divided into: every PC and every companion takes a full share (DMG2 p. 33). */
export const xpShares = (partySize: number, companions: number): number => Math.max(1, partySize + Math.max(0, companions))
