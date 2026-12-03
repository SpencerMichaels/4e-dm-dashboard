// Treasure records and each level's treasure plan (`levels/<n>.json`) in the open adventure: saving them, and what the
// treasure views need around them (the party, where a treasure is placed, its derived level).

import { useMemo, useReducer, useRef } from 'react'
import type { EntityType, LevelPlan, Part, Quest, Treasure, TreasurePlan } from '@common/types'
import { generateId } from '@common/utils/id'
import { BASE_PARTY_SIZE } from '@common/rules/treasure'
export { levelTreasure, planMode } from '@common/rules/rewards-overview'
import { isActivePc, partyLevel } from '@common/rules/party'
import { placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useFrames } from '../../hooks/use-story'

const now = () => new Date().toISOString()

export const saveTreasure = (t: Treasure) => window.api.entity.save('treasure', { ...t, updatedAt: now() } as unknown as Record<string, unknown>)
export const deleteTreasure = (id: string) => window.api.entity.delete('treasure', id)

/** A new treasure: in a place or quest (taking its Part), or with `partId`, in none. */
export function createTreasure(patch: Partial<Treasure>): Promise<unknown> {
  const t: Treasure = { id: generateId(), createdAt: now(), updatedAt: now(), ...patch }
  return saveTreasure(t)
}


/** A level's plan (none until its treasure mode is changed or rolled). */
export const useLevelPlan = (level: number): LevelPlan | undefined => useAdventureStore(s => s.levelPlans.find(p => p.level === level))

/** Saves a level's treasure plan (`levels/<level>.json`). */
export const saveLevelPlan = (level: number, treasure: TreasurePlan) =>
  window.api.entity.save('level', { id: String(level), level, treasure, updatedAt: now() } satisfies LevelPlan as unknown as Record<string, unknown>)

export const savePart = (part: Part) => window.api.entity.save('part', { ...part, updatedAt: now() } as unknown as Record<string, unknown>)

/** The active party: its level (undefined with no levelled PC) and size (the books' five when none is active). */
export function useParty(): { level: number | undefined; size: number } {
  const pcs = useAdventureStore(s => s.playerCharacters)
  return useMemo(() => {
    const active = pcs.filter(isActivePc).length
    return { level: partyLevel(pcs), size: active || BASE_PARTY_SIZE }
  }, [pcs])
}

/**
 * Where a treasure is, resolved: its place (a location), its story event or its quest, or null (unplaced, or the place
 * was deleted); and its level frame (`treasureFrame`: its Part's level, through its quest, its event, its place, or
 * its own).
 */
export function usePlaces() {
  const locations = useAdventureStore(s => s.locations)
  const quests = useAdventureStore(s => s.quests)
  const events = useAdventureStore(s => s.events)
  const npcs = useAdventureStore(s => s.npcs)
  const frames = useFrames()
  return useMemo(() => {
    const placeOf = (t: Treasure): { kind: 'location' | 'event' | 'quest' | 'npc'; id: string; name: string } | null => {
      if (t.eventId) { const ev = events.find(x => x.id === t.eventId); if (ev) return { kind: 'event', id: ev.id, name: ev.name } }
      if (t.locationId) { const l = locations.find(x => x.id === t.locationId); if (l) return { kind: 'location', id: l.id, name: placeLabel(l, locations) } }
      if (t.questId) { const q = quests.find(x => x.id === t.questId); if (q) return { kind: 'quest', id: q.id, name: q.name } }
      if (t.npcId) { const n = npcs.find(x => x.id === t.npcId); if (n) return { kind: 'npc', id: n.id, name: n.name } }
      return null
    }
    return { locations, quests, events, npcs, placeOf, frameOf: frames.treasureFrame, partOf: frames.treasurePart }
  }, [locations, quests, events, npcs, frames])
}

export const gp = (n: number) => `${Math.round(n).toLocaleString('en-US')} gp`

/**
 * A record being edited in place (a treasure, a quest): edits apply to the latest version at once and are
 * saved whole, and a broadcast older than the last edit is ignored, so quick edits to several fields never
 * undo each other.
 */
export function useLiveRecord<T extends { id: string; updatedAt: string }>(record: T, type: EntityType): [T, (patch: Partial<T>) => void] {
  const latest = useRef(record)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  if (record.updatedAt > latest.current.updatedAt || record.id !== latest.current.id) latest.current = record
  const update = (patch: Partial<T>) => {
    latest.current = { ...latest.current, ...patch, updatedAt: now() }
    rerender()
    void window.api.entity.save(type, latest.current as unknown as Record<string, unknown>)
  }
  return [latest.current, update]
}

export const useLiveTreasure = (t: Treasure) => useLiveRecord(t, 'treasure')

/** A new quest (Minor; in a Part, `partId`, or on an event, `eventId`: a story award, at the event's level). */
export async function createQuest(patch: Partial<Quest>): Promise<Quest> {
  const q: Quest = { id: generateId(), name: 'New quest', kind: 'minor', createdAt: now(), updatedAt: now(), ...patch }
  await window.api.entity.save('quest', q as unknown as Record<string, unknown>)
  return q
}


/** A slot's name from its key, as the plans label them ("dmg:2" Parcel 2, "dmg:+1" Extra parcel 1, "rc:3:money" Treasure 3). */
export const slotName = (key: string) => {
  const [mode, n] = key.split(':')
  if (mode === 'dmg') return n?.startsWith('+') ? `Extra parcel ${n.slice(1)}` : `Parcel ${n?.replace(/[a-z]$/, '')}`
  if (mode === 'rc') return `Treasure ${n}`
  return key
}

/** "Fills Parcel 2 of level 3's plan, but is at level 4 now: a level mark moved it". */
export const slotMismatchText = (t: Pick<Treasure, 'slot' | 'slotLevel'>, level: number) =>
  `Fills ${slotName(t.slot ?? '')} of level ${t.slotLevel}'s plan, but is at level ${level} now: a level mark moved it. Empty the slot, or move the treasure back`
