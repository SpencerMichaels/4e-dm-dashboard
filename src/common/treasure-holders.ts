// Who holds a treasure: a place (a location), a story event, a quest (its reward) or an NPC carrying it, one at most
// (none: unplaced). Granting asks for the treasure of several holders at once (End Combat: the encounter's place or
// event, and every defeated NPC carrying something), and an NPC deleted leaves what it carried where it was.

import type { Npc, Treasure } from './types'

export type TreasureHolder = { locationId: string } | { eventId: string } | { questId: string } | { npcId: string }

type Held = Pick<Treasure, 'locationId' | 'eventId' | 'questId' | 'npcId'>

/** `t` is held by `h`. */
export const heldBy = (t: Held, h: TreasureHolder): boolean =>
  'locationId' in h ? t.locationId === h.locationId
    : 'eventId' in h ? t.eventId === h.eventId
      : 'questId' in h ? t.questId === h.questId
        : t.npcId === h.npcId

/** The treasure the holders hold that the party hasn't found yet, in the holders' order (each once). */
export function ungrantedOf<T extends Held & Pick<Treasure, 'found'>>(treasures: readonly T[], holders: readonly TreasureHolder[]): T[] {
  const seen = new Set<T>()
  for (const h of holders) for (const t of treasures) if (!t.found && heldBy(t, h)) seen.add(t)
  return [...seen]
}

/** A treasure moved to `h`: every other holder cleared (they are exclusive). */
export const withHolder = <T extends Held>(t: T, h: TreasureHolder | null): T => {
  const { locationId: _l, eventId: _e, questId: _q, npcId: _n, ...rest } = t
  return { ...rest, ...(h ?? {}) } as T
}

/**
 * What an NPC carried, once it is deleted: left at the place it was (or held by no one there being none), keeping its
 * own Part. Returns the treasures changed.
 */
export function carriedOnNpcDelete<T extends Held>(treasures: readonly T[], npc: Pick<Npc, 'id' | 'locationId'>): T[] {
  return treasures.filter(t => t.npcId === npc.id).map(t => withHolder(t, npc.locationId ? { locationId: npc.locationId } : null))
}
