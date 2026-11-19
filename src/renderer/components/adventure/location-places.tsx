// What the location page shows of each place at a glance (location-tree.ts, location-map.ts): the path of places
// holding it (the banner), its encounter (EncounterCell), what its treasure not yet found is worth, and the PCs in it.

import { useMemo } from 'react'
import type { Location, PlayerCharacter } from '@common/types'
import { ancestorsOf } from '@common/location-tree'
import { pcPlace, pcsWithin } from '@common/location-map'
import { isActivePc } from '@common/rules/party'
import { isSkillChallenge } from '@common/rules/rewards'
import { useFrames } from '../../hooks/use-story'
import { treasureShare } from '@common/rules/treasure'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { gp, usePlaces } from '../treasure/treasure-data'
import { useItemFacts } from '../treasure/item-refs'
import { encounterDifficulty, encounterLevel } from '../creature/dnd4e-utils'
import { Icon } from '../shared/Icon'
import { DifficultyPill } from './location-encounters'
import { PcChip, type PinPc } from './location-pin'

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
  const frame = frames.encounterFrame(e) ?? party.level
  const alone = isSkillChallenge(e)
  return {
    encounter: e, alone, level: total > 0 ? encounterLevel(total, size) : undefined,
    difficulty: !alone && total > 0 && frame != null ? encounterDifficulty(total, size, frame) : undefined,
  }
}

/** A place's encounter (or a story event's, `eventId`) at a glance: its level and difficulty for the party it's planned for, a skill challenge as such, done marked. */
export function EncounterCell({ locationId, eventId, xp, party }: { locationId?: string; eventId?: string; xp: Record<string, number>; party: { level: number | undefined; size: number } }) {
  const f = useEncounterFacts(eventId ? { eventId } : locationId ?? '', xp, party)
  if (!f) return <span style={{ ...FITS, color: 'var(--muted)' }}>–</span>
  return (
    <span className="location-tree-encounter" style={{ ...FITS, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: f.encounter.done ? 0.55 : 1, whiteSpace: 'nowrap' }}
      title={f.encounter.done ? 'Done' : undefined}>
      {f.alone ? 'Skill challenge' : f.level != null ? `Level ${f.level}` : 'Empty'}
      {f.difficulty && <DifficultyPill difficulty={f.difficulty} />}
      {f.encounter.done && <Icon name="check" label="done" />}
    </span>
  )
}

/** The places that hold this one, outermost first, after the adventure (its top level), each a link to its page. */
export function LocationPath({ location, style }: { location: Location; style?: React.CSSProperties }) {
  const locations = useAdventureStore(s => s.locations)
  const adventureName = useAdventureStore(s => s.adventure?.name)
  const setView = useUiStore(s => s.setView)
  const path = [{ id: undefined as string | undefined, name: adventureName || 'Adventure' }, ...ancestorsOf(locations, location.id)]
  return (
    <nav className="location-path" aria-label="Where this location is" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, fontFamily: 'var(--font-ui)', fontSize: 'var(--font-size-sm)', fontWeight: 400, ...style }}>
      {path.map(l => (
        <span key={l.id ?? ':top'} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <a href="#" className="location-path-link" onClick={e => { e.preventDefault(); setView({ type: 'location', locationId: l.id }) }}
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
    <PcChip key={pc.id} pc={pc} title={pc.inside ? `${pc.name} (in ${pc.at})` : pc.name}
      onDragStart={draggable ? e => { draggedPc.id = pc.id; e.dataTransfer.setData('text/plain', pc.name); e.dataTransfer.effectAllowed = 'move'; e.stopPropagation() } : undefined} />
  ))}</>
}

/** Moves PCs to a place. */
export async function movePcs(pcIds: string[], locationId: string) {
  const all = useAdventureStore.getState().playerCharacters
  for (const pc of all.filter(p => pcIds.includes(p.id) && p.locationId !== locationId)) {
    await window.api.entity.save('player-character', { ...pc, locationId, updatedAt: new Date().toISOString() })
  }
}
