// What the location page shows of each place at a glance (location-tree.ts, location-map.ts): the path of places
// holding it (the banner), its encounter (EncounterCell), what its treasure not yet found is worth, and the PCs in it.

import { useMemo } from 'react'
import type { Location, Npc, PlayerCharacter } from '@common/types'
import { ancestorsOf } from '@common/location-tree'
import { npcsOnPin, pcPlace, pcsWithin, placeLabel } from '@common/location-map'
import { byName } from '@common/npcs'
import { isActivePc } from '@common/rules/party'
import { isSkillChallenge } from '@common/rules/rewards'
import { useFrames } from '../../hooks/use-story'
import { treasureShare } from '@common/rules/treasure'
import { useAdventureStore } from '../../stores/adventure-store'
import { openPlace } from './open-place'
import { gp, usePlaces } from '../treasure/treasure-data'
import { useItemFacts } from '../treasure/item-refs'
import { encounterDifficulty, encounterLevel, levelDifficulty } from '../creature/dnd4e-utils'
import { plannedByTarget } from '@common/rules/encounter-target'
import { Icon } from '../shared/Icon'
import { DifficultyPill } from './location-encounters'
import { NpcChip, PcChip, type PinNpc, type PinPc } from './location-pin'
import type { MenuItem } from './location-menus'

const FITS = { overflow: 'visible' } as const

/**
 * A place's encounter: its level and its difficulty for the party it's planned for, its Part's level and the adventure's
 * party size (without a Part, the party's level now); none for a skill challenge.
 */
export function useEncounterFacts(holder: string | { eventId: string }, xp: Record<string, number>, party: { level: number | undefined; size: number }) {
  // A place's (its id), or a story event's.
  const e = useAdventureStore(s => s.encounters.find(x => typeof holder === 'string' ? x.locationId === holder : x.eventId === holder.eventId))
  const frames = useFrames()
  if (!e) return null
  const total = xp[e.id] ?? 0
  const size = frames.partySize
  const frame = frames.runLevel(e)
  const alone = isSkillChallenge(e)
  // Holding nothing yet with a target level (@common/rules/encounter-target): its XP is the target's budget, its level
  // the target, its difficulty the target's against the level it is fought at, marked as a target (a hollow pill).
  const target = plannedByTarget(e) ? e.targetLevel! : undefined
  return {
    encounter: e, alone, target, level: target ?? (total > 0 ? encounterLevel(total, size) : undefined),
    difficulty: alone || frame == null ? undefined
      : target != null ? { ...levelDifficulty(target, frame), target: true }
      : total > 0 ? encounterDifficulty(total, size, frame) : undefined,
  }
}

/** A place's encounter (or a story event's, `eventId`) at a glance: its level and difficulty for the party it's planned for, a skill challenge as such, done marked. */
export function EncounterCell({ locationId, eventId, xp, party }: { locationId?: string; eventId?: string; xp: Record<string, number>; party: { level: number | undefined; size: number } }) {
  const f = useEncounterFacts(eventId ? { eventId } : locationId ?? '', xp, party)
  if (!f) return <span style={{ ...FITS, color: 'var(--muted)' }}>–</span>
  return (
    <span className="location-tree-encounter" style={{ ...FITS, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: f.encounter.done ? 0.55 : 1, whiteSpace: 'nowrap' }}
      title={f.encounter.done ? 'Done' : undefined}>
      {/* The level alone: the column's header ("Encounter (level)") says what the number is. */}
      {f.alone ? 'Skill challenge' : f.level != null
        ? <span className="encounter-cell-level" style={{ minWidth: '2ch', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{f.level}</span>
        : 'Empty'}
      {f.difficulty && <DifficultyPill difficulty={f.difficulty} />}
      {f.encounter.done && <Icon name="check" label="done" />}
    </span>
  )
}

/** The places that hold this one, outermost first (the adventure's root, its top level, first), each a link to its page. */
export function LocationPath({ location, style }: { location: Location; style?: React.CSSProperties }) {
  const locations = useAdventureStore(s => s.locations)
  const path = ancestorsOf(locations, location.id)
  if (!path.length) return null
  return (
    <nav className="location-path" aria-label="Where this location is" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, fontFamily: 'var(--font-ui)', fontSize: 'var(--font-size-sm)', fontWeight: 400, ...style }}>
      {path.map(l => (
        <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <a href="#" className="location-path-link" onClick={e => { e.preventDefault(); openPlace(l.id) }}
            style={{ color: 'inherit', textDecoration: 'none' }}>{l.name || 'Unnamed location'}</a>
          <Icon name="chevron-right" />
        </span>
      ))}
    </nav>
  )
}

export interface Worth { items: number; gp: number }

/**
 * What each place's treasure not yet found is worth, by location id, counted as the Rewards page counts it
 * (`treasureShare` at the treasure's level frame): its magic items, and the rest (money, consumables, items at or
 * below the level) in gp.
 */
export function useUnfoundWorth(): Map<string, Worth> {
  const treasures = useAdventureStore(s => s.treasures)
  const itemFacts = useItemFacts()
  const { frameOf } = usePlaces()
  return useMemo(() => {
    const worth = new Map<string, Worth>()
    for (const t of treasures) {
      if (!t.locationId || t.found) continue
      const share = treasureShare(t, t.item ? itemFacts(t.item) : undefined, frameOf(t))
      const w = worth.get(t.locationId) ?? { items: 0, gp: 0 }
      worth.set(t.locationId, { items: w.items + (share.item ? 1 : 0), gp: w.gp + share.gp })
    }
    return worth
  }, [treasures, itemFacts, frameOf])
}

/** "2 items · 1,250 gp", leaving out a part that is none; empty when there is nothing. */
export function worthText(w: Worth | undefined): string {
  if (!w) return ''
  return [w.items && `${w.items} ${w.items === 1 ? 'item' : 'items'}`, w.gp && gp(w.gp)].filter(Boolean).join(' · ')
}

/** The active PCs (stable while the store's PCs are). */
export function useActivePcs(): PlayerCharacter[] {
  const pcs = useAdventureStore(s => s.playerCharacters)
  return useMemo(() => pcs.filter(isActivePc), [pcs])
}

/** The active PCs in a place (or inside it) as a pin's chips show them. */
export function pinPcs(locations: readonly Location[], pcs: readonly PlayerCharacter[], id: string): PinPc[] {
  return pcsWithin(locations, pcs, id).map(pc => {
    const at = pcPlace(locations, pc)
    return { id: pc.id, name: pc.name || '?', color: pc.color, imageId: pc.tokenImageId, inside: at !== id, at: locations.find(l => l.id === at)?.name }
  })
}

/** The PC being dragged (its chip), for the places it may be dropped on. */
export const draggedPc: { id: string | null } = { id: null }

/** PC chips; draggable onto a pin or a row (`draggable`). */
export function PcChips({ pcs, draggable }: { pcs: PinPc[]; draggable?: boolean }) {
  return <>{pcs.map(pc => (
    <PcChip key={pc.id} pc={pc} title={pc.inside ? `${pc.name} in ${pc.at}` : pc.name}
      onDragStart={draggable ? e => { draggedPc.id = pc.id; e.dataTransfer.setData('text/plain', pc.name); e.dataTransfer.effectAllowed = 'move'; e.stopPropagation() } : undefined} />
  ))}</>
}

/**
 * The NPCs in a place and in the places directly inside it (dashed), as a pin's chips and the table's Who show them
 * (DM side: every one, dead ones too), by name; nothing deeper (`npcsOnPin`).
 */
export function pinNpcs(locations: readonly Location[], npcs: readonly Npc[], id: string): PinNpc[] {
  return npcsOnPin(locations, npcs, id).sort((a, b) => byName(a.npc, b.npc)).map(({ npc: n, inside }) => ({
    id: n.id, name: n.name || '?', imageId: n.tokenImageId, inside, dead: n.dead,
    at: locations.find(l => l.id === n.locationId)?.name,
  }))
}

/** The NPC being dragged (its chip), for the places it may be dropped on. */
export const draggedNpc: { id: string | null } = { id: null }

/** A chip's tooltip: its name, where it is when that's a place inside the pin, and its state. */
const npcChipTitle = (n: PinNpc) => [n.inside ? `${n.name} in ${n.at}` : n.name, n.dead && 'dead'].filter(Boolean).join(', ')

/** NPC chips (after the PC chips); draggable onto a pin or a row (`draggable`). */
export function NpcChips({ npcs, draggable }: { npcs: PinNpc[]; draggable?: boolean }) {
  return <>{npcs.map(n => (
    <NpcChip key={n.id} npc={n} title={npcChipTitle(n)}
      onDragStart={draggable ? e => { draggedNpc.id = n.id; e.dataTransfer.setData('text/plain', n.name); e.dataTransfer.effectAllowed = 'move'; e.stopPropagation() } : undefined} />
  ))}</>
}

/** A place's chips: the active PCs' first, then the NPCs' (each draggable); past `max` of them, "+N" (its tooltip names the rest: a table cell stays one line). */
export function PlaceChips({ pcs, npcs, draggable, max }: { pcs: PinPc[]; npcs: PinNpc[]; draggable?: boolean; max?: number }) {
  if (max == null || pcs.length + npcs.length <= max) return <><PcChips pcs={pcs} draggable={draggable} /><NpcChips npcs={npcs} draggable={draggable} /></>
  const shownPcs = pcs.slice(0, max), shownNpcs = npcs.slice(0, Math.max(0, max - pcs.length))
  const rest = [...pcs.slice(max), ...npcs.slice(shownNpcs.length)]
  return <><PcChips pcs={shownPcs} draggable={draggable} /><NpcChips npcs={shownNpcs} draggable={draggable} /><span className="place-chips-more" title={rest.map(c => c.name).join(', ')}>+{rest.length}</span></>
}

/** Moves NPCs to a place, together; main keeps where each came from (a companion moved away from its PC leaves the party). */
export async function moveNpcs(npcIds: string[], locationId: string | null) {
  await window.api.npc.move(npcIds, locationId)
}

/**
 * A dragged chip (a PC's or an NPC's) lands in a place: it moves there (a PC onto `blockId`, a block of that place's
 * map, too). Null: dropped where no place is, nothing moves.
 */
export function dropChip(locationId: string | null, blockId?: string) {
  const pcId = draggedPc.id, npcId = draggedNpc.id
  draggedPc.id = null
  draggedNpc.id = null
  if (!locationId) return
  const s = useAdventureStore.getState()
  const pc = pcId && s.playerCharacters.find(p => p.id === pcId)
  if (pc && (pc.locationId !== locationId || (pc.blockId ?? undefined) !== blockId)) void movePcs([pc.id], locationId, blockId)
  const npc = npcId && s.npcs.find(n => n.id === npcId)
  if (npc && (npc.locationId !== locationId || npc.blockId)) void moveNpcs([npc.id], locationId)
}

/** Whether a chip is being dragged (a drop target lights up). */
export const chipDragged = () => !!(draggedPc.id || draggedNpc.id)

/**
 * The Move NPCs ▸ submenu, beside Move PCs on a place's menu: each living NPC not there, by name, with where they are
 * now; none when every one is there.
 */
export function moveNpcsItems(placeId: string, npcs: readonly Npc[], locations: readonly Location[]): MenuItem[] {
  const away = npcs.filter(n => !n.dead && n.locationId !== placeId).sort(byName)
  if (!away.length) return []
  const where = (n: Npc) => { const l = n.locationId ? locations.find(x => x.id === n.locationId) : undefined; return l ? placeLabel(l, locations) : undefined }
  return [{
    label: 'Move NPCs', icon: 'user', title: 'Move an NPC here (or drag its chip onto a pin)',
    submenu: away.map((n): MenuItem => ({ label: n.name || 'Unnamed', hint: where(n) ? `in ${where(n)}` : undefined, onSelect: () => void moveNpcs([n.id], placeId) })),
  }]
}

/**
 * Moves PCs to a place, together (one broadcast: the dashboard's tabs reshape once); main keeps where each came from.
 * `blockId`: onto that block of the place's map (a passage; an exit on the map, Nearby's Exits).
 */
export async function movePcs(pcIds: string[], locationId: string, blockId?: string) {
  await window.api.pc.move(pcIds, locationId, blockId)
}

/** A chip's look at `size` pixels across (a pin's, sized with the map): its font and ring with it. */
export const chipStyle = (size: number): React.CSSProperties => ({ width: size, height: size, fontSize: Math.max(6, size * 0.42), marginLeft: 0 })
/** A PC chip's at `size`: its broad ring thinner when small. */
const pcChipStyle = (size: number): React.CSSProperties => ({ ...chipStyle(size), ...(size < 14 && { borderWidth: 1 }) })

/** A pin's chips one by one (PCs' first, then NPCs'), each `size` across, draggable onto a pin or a row; for a pin to lay out in rows. */
export function chipNodes(pcs: PinPc[], npcs: PinNpc[], size: number | null, draggable?: boolean): React.ReactNode[] {
  const style = size != null ? chipStyle(size) : undefined
  return [
    ...pcs.map(pc => <PcChip key={pc.id} pc={pc} style={size != null ? pcChipStyle(size) : undefined} title={pc.inside ? `${pc.name} in ${pc.at}` : pc.name}
      onDragStart={draggable ? e => { draggedPc.id = pc.id; e.dataTransfer.setData('text/plain', pc.name); e.dataTransfer.effectAllowed = 'move'; e.stopPropagation() } : undefined} />),
    ...npcs.map(n => <NpcChip key={n.id} npc={n} style={style} title={npcChipTitle(n)}
      onDragStart={draggable ? e => { draggedNpc.id = n.id; e.dataTransfer.setData('text/plain', n.name); e.dataTransfer.effectAllowed = 'move'; e.stopPropagation() } : undefined} />),
  ]
}
