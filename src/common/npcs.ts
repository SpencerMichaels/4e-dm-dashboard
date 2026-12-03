// NPCs (docs/story-and-npcs-plan.md): their attitudes, who is where, and a new one.

import type { Monster } from '@kit'
import type { EncounterCreature, Facing, Npc, NpcAttitude, NpcCreature, PlayerCharacter } from './types'
import { markdownText } from './utils/markdown-excerpt'
import { withVisit } from './play'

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

/** The NPCs at `locationId` now (not those in places inside it), by name. */
export function npcsAt<T extends Pick<Npc, 'name' | 'locationId'>>(npcs: readonly T[], locationId: string): T[] {
  return npcs.filter(n => n.locationId === locationId).sort(byName)
}

export const byName = (a: Pick<Npc, 'name'>, b: Pick<Npc, 'name'>) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })

/**
 * The NPCs to save when location `id` is deleted: those there move to the place holding it (`up`), as PCs do, or to
 * no place when there is none (only the root, never deleted, has no parent).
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

// ── Its creature (step 3): linked, or its own ──

/** Its own creature's record id, if it has one (not a linked one). */
export const ownCreatureId = (npc: Pick<Npc, 'creature'>): string | undefined => npc.creature && 'ownId' in npc.creature ? npc.creature.ownId : undefined

/** Whether a creature record is an NPC's own: listed nowhere, it belongs to its NPC. */
export const isNpcOwn = (record: { npcId?: string }) => !!record.npcId

/** The creature records to list for picking (the Creatures page, the encounter builder, links): an NPC's own are left out. */
export const listedCreatures = <R extends { npcId?: string }>(records: readonly R[]): R[] => records.filter(r => !isNpcOwn(r))

/**
 * Where a linked creature is, as the authoring service names a copy's source (`create_draft`'s `from`):
 * `published/monster/<id>`, `library/monster/<id>`, or `adventure/<adventureId>/monster/<id>`. An own creature has none.
 */
export function creatureSourceKey(creature: NpcCreature, adventureId: string): string | undefined {
  if ('compendiumId' in creature) return `published/monster/${creature.compendiumId}`
  if ('libraryId' in creature) return `library/monster/${creature.libraryId}`
  if ('creatureId' in creature) return `adventure/${adventureId}/monster/${creature.creatureId}`
  return undefined
}

/**
 * The creature records to delete with NPC `npcId`: those marked as its own (its `ownId`, and any whose link was lost),
 * never another NPC's or a listed creature, even one its `ownId` names by mistake.
 */
export function ownCreaturesOf(npcId: string, records: readonly { id: string; npcId?: string }[]): string[] {
  return records.filter(r => r.npcId === npcId).map(r => r.id)
}

// ── In combat (step 4): an encounter row naming an NPC ──

/** Its creature as an encounter row's reference: its own creature is a creature record of the adventure. */
export function npcCreatureRef(c: NpcCreature): Pick<EncounterCreature, 'creatureId' | 'libraryId' | 'compendiumId'> {
  if ('ownId' in c) return { creatureId: c.ownId }
  if ('creatureId' in c) return { creatureId: c.creatureId }
  if ('libraryId' in c) return { libraryId: c.libraryId }
  return { compendiumId: c.compendiumId }
}

/**
 * An NPC row's creature as the NPC: its name, its background (as the creature's description, plain text), its portrait
 * and its token, each one it lacks falling back to the creature's, never a blank. The stat block stays the creature's.
 */
export function asNpc<T extends { monster: Monster; imageId?: string; tokenImageId?: string; facing?: Facing }>(base: T, npc: Npc): T & { npcId: string; npcName: string; knownAs?: string; nameRevealed?: boolean } {
  const background = markdownText(npc.background)
  return {
    ...base,
    monster: background ? { ...base.monster, description: background } : base.monster,
    imageId: npc.imageId ?? base.imageId,
    tokenImageId: npc.tokenImageId ?? base.tokenImageId,
    // Its facing goes with the art shown: the NPC's portrait's, else the creature's.
    facing: npc.imageId ? npc.facing : base.imageId ? base.facing : npc.facing,
    npcId: npc.id,
    npcName: npc.name.trim() || base.monster.name,
    knownAs: npc.knownAs?.trim() || undefined,
    nameRevealed: npc.nameRevealed || undefined,
  }
}

/** An encounter row's name: its rename, else its NPC's name, else its creature's. */
export const encounterRowName = (ec: Pick<EncounterCreature, 'overrideName'>, row: { npcName?: string; monster: Pick<Monster, 'name'> }) =>
  ec.overrideName || row.npcName || row.monster.name

/**
 * The NPCs page's groups: the Parts in story order, each with the NPCs its events' notes link that no earlier Part's
 * do (each NPC listed once, under the first Part linking it), then the events in no Part ("No part"), then the NPCs no
 * event links ("Not in the story yet"). Empty groups are left out; each group is by name.
 */
export function npcsByPart<T extends Pick<Npc, 'id' | 'name'>>(npcs: readonly T[], partEvents: readonly { partId: string | undefined; events: readonly { notes: string }[] }[]):
  { partId: string | undefined; rest?: true; npcs: T[] }[] {
  const seen = new Set<string>()
  const byId = new Map(npcs.map(n => [n.id, n]))
  const groups: { partId: string | undefined; rest?: true; npcs: T[] }[] = []
  for (const g of partEvents) {
    const ids = [...new Set(g.events.flatMap(e => [...e.notes.matchAll(/\]\(npc:([^)\s]+)\)/g)].map(m => m[1])))].filter(id => byId.has(id) && !seen.has(id))
    ids.forEach(id => seen.add(id))
    if (ids.length) groups.push({ partId: g.partId, npcs: ids.map(id => byId.get(id)!).sort(byName) })
  }
  const rest = npcs.filter(n => !seen.has(n.id))
  if (rest.length) groups.push({ partId: undefined, rest: true, npcs: [...rest].sort(byName) })
  return groups
}

// ── Where they are, and companions (2026-12-01) ──
// One place field, `Npc.locationId`: where the NPC is now. Prep sets it, play moves it, and main keeps a history of
// the places it left (`placeHistory`, newest first, @common/play `withVisit`), as for PCs. A companion goes with a PC
// (`Npc.with`): wherever that PC goes, it goes too.

type Placed = Pick<Npc, 'locationId' | 'blockId' | 'placeHistory'>
type Pc = Pick<PlayerCharacter, 'id' | 'locationId' | 'blockId'>

/** `npc` at `locationId` (none: no place) and on `blockId` of its map (none: the place itself), with the place it left at the front of its history. */
function placedAt<T extends Placed>(npc: T, history: Placed, locationId: string | undefined, at: string, blockId?: string): T {
  const next = { ...npc }
  if (locationId) next.locationId = locationId; else delete next.locationId
  if (locationId && blockId) next.blockId = blockId; else delete next.blockId
  const visits = withVisit(history.placeHistory, history.locationId, locationId, at, history.blockId, blockId)
  if (visits?.length) next.placeHistory = visits; else delete next.placeHistory
  return next
}

/** The PC a companion goes with, while it is alive and that PC exists. */
export function companionPc<P extends { id: string }>(npc: Pick<Npc, 'with' | 'dead'>, pcs: readonly P[]): P | undefined {
  return npc.with && !npc.dead ? pcs.find(p => p.id === npc.with) : undefined
}

/** The living companions going with any of these PCs, by name. */
export function companionsOf<T extends Pick<Npc, 'name' | 'with' | 'dead'>>(npcs: readonly T[], pcIds: readonly string[]): T[] {
  return npcs.filter(n => !!n.with && !n.dead && pcIds.includes(n.with)).sort(byName)
}

/**
 * NPCs moved to `locationId` (a drag, Move NPCs, Move to…): each one not there already goes, its history kept. A
 * companion moved anywhere but where its PC is leaves the party.
 */
export function npcsMoved<T extends Placed & Pick<Npc, 'id' | 'with'>>(npcs: readonly T[], ids: readonly string[], locationId: string | undefined, pcs: readonly Pc[], at: string): T[] {
  return npcs.filter(n => ids.includes(n.id) && (n.locationId !== locationId || !!n.blockId)).map(n => {
    const next = placedAt(n, n, locationId, at)
    const pc = n.with ? pcs.find(p => p.id === n.with) : undefined
    if (n.with && (!pc || pc.locationId !== locationId)) delete next.with
    return next
  })
}

/**
 * An NPC about to be saved, given what is stored: its history is main's (the stored one, with the place it left on a
 * move). Going with a PC (a new `with`) takes it to that PC's place (and block); moved anywhere else while going with
 * one, it leaves the party. A `with` naming no PC is dropped. Moved to another place, it is off any block.
 */
export function npcSaved<T extends Placed & Pick<Npc, 'with'>>(stored: (Placed & Pick<Npc, 'with'>) | null | undefined, next: T, pcs: readonly Pc[], at: string): T {
  const out = { ...next }
  const pc = out.with ? pcs.find(p => p.id === out.with) : undefined
  let blockId = out.locationId === stored?.locationId ? out.blockId : undefined
  if (out.with && !pc) delete out.with
  else if (pc && out.with !== stored?.with) {
    if (pc.locationId) out.locationId = pc.locationId; else delete out.locationId
    blockId = pc.blockId
  } else if (pc && stored && out.locationId !== stored.locationId && out.locationId !== pc.locationId) delete out.with
  return placedAt(out, stored ?? {}, out.locationId, at, blockId)
}

/** The companions of PCs that moved (`moved`: each PC where it is now), each going where its PC went (its block too), its history kept. */
export function companionsFollow<T extends Placed & Pick<Npc, 'with' | 'dead'>>(npcs: readonly T[], moved: readonly Pc[], at: string): T[] {
  return npcs.flatMap(n => {
    const pc = companionPc(n, moved)
    return pc && (n.locationId !== pc.locationId || (n.blockId ?? '') !== (pc.blockId ?? '')) ? [placedAt(n, n, pc.locationId, at, pc.blockId)] : []
  })
}
