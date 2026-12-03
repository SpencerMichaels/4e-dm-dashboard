// End Combat's question about NPCs (docs/story-and-npcs-plan.md, step 4): a defeated NPC fighter may be dead or only
// knocked out (a DM may want them alive). Dead marks the NPC dead; Knocked out changes nothing.

import type { CombatantState, Npc } from '../types'
import { isDefeated } from './facts'

export type NpcFate = 'dead' | 'knocked-out'

/**
 * The NPCs to ask about when combat ends: each NPC (once, however many combatants it fought as) whose every combatant
 * is defeated, unless it is already dead or gone. In the order they fought, named as the NPC is now.
 */
export function defeatedNpcs(combatants: readonly CombatantState[], npcs: readonly Pick<Npc, 'id' | 'name' | 'dead'>[]): { id: string; name: string }[] {
  const byNpc = new Map<string, CombatantState[]>()
  for (const c of combatants) if (c.npcId) byNpc.set(c.npcId, [...byNpc.get(c.npcId) ?? [], c])
  return [...byNpc].flatMap(([id, cs]) => {
    const npc = npcs.find(n => n.id === id)
    return npc && !npc.dead && cs.every(isDefeated) ? [{ id, name: npc.name || cs[0].baseName || cs[0].name }] : []
  })
}

/** The NPCs to mark dead: those answered Dead. */
export const deadNpcIds = (fates: Record<string, NpcFate>): string[] => Object.keys(fates).filter(id => fates[id] === 'dead')

/**
 * The NPCs whose carried treasure End Combat offers: each NPC fighting against the party (never a companion, `ally`)
 * whose every combatant is defeated, dead already or not. In the order they fought.
 */
export function defeatedCarriers(combatants: readonly CombatantState[]): string[] {
  const byNpc = new Map<string, CombatantState[]>()
  for (const c of combatants) if (c.npcId && !c.ally) byNpc.set(c.npcId, [...byNpc.get(c.npcId) ?? [], c])
  return [...byNpc].filter(([, cs]) => cs.every(isDefeated)).map(([id]) => id)
}
