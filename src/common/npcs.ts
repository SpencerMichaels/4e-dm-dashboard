// NPCs (docs/story-and-npcs-plan.md): their attitudes, who is where, and a new one.

import type { Npc, NpcAttitude } from './types'

/**
 * The attitudes toward the party, friendliest first: PF2e's attitude conditions (Pathfinder Player Core pp. 444, 447),
 * since 4e defines none. `token` is the theme's color for each (theme.css `--att-*`).
 */
export const ATTITUDES: readonly { id: NpcAttitude; label: string; token: string }[] = [
  { id: 'helpful', label: 'Helpful', token: '--att-helpful' },
  { id: 'friendly', label: 'Friendly', token: '--att-friendly' },
  { id: 'indifferent', label: 'Indifferent', token: '--att-indifferent' },
  { id: 'unfriendly', label: 'Unfriendly', token: '--att-unfriendly' },
  { id: 'hostile', label: 'Hostile', token: '--att-hostile' },
]

export const attitudeOf = (id: NpcAttitude | undefined) => ATTITUDES.find(a => a.id === id)

/** The NPCs whose usual place is `locationId` (not those in places inside it), by name. */
export function npcsAt<T extends Pick<Npc, 'name' | 'locationId'>>(npcs: readonly T[], locationId: string): T[] {
  return npcs.filter(n => n.locationId === locationId).sort(byName)
}

export const byName = (a: Pick<Npc, 'name'>, b: Pick<Npc, 'name'>) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })

/**
 * The NPCs to save when location `id` is deleted: those there move to the place holding it (`up`), as PCs do, or to
 * no place at the top level.
 */
export function npcsMovedOnDelete<T extends Pick<Npc, 'locationId'>>(npcs: readonly T[], id: string, up: string | undefined): T[] {
  return npcs.filter(n => n.locationId === id).map(n => {
    const { locationId: _, ...rest } = n
    return (up ? { ...rest, locationId: up } : rest) as T
  })
}

export function newNpc(id: string, name: string, now: string, patch: Partial<Npc> = {}): Npc {
  return { id, name, createdAt: now, updatedAt: now, ...patch }
}
