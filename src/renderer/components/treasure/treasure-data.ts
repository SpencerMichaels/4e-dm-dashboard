// Treasure records and each level's treasure plan (`levels/<n>.json`) in the open adventure: saving them, and what the
// treasure views need around them (the party, where a treasure is placed, its derived level).

import { useMemo, useReducer, useRef } from 'react'
import type { EntityType, LevelPlan, Part, Quest, Treasure, TreasureMode, TreasurePlan } from '@common/types'
import { generateId } from '@common/utils/id'
import { BASE_PARTY_SIZE, planSlots, tallyTreasure, treasureBudget, type ItemFacts } from '@common/rules/treasure'
import { isActivePc, partyLevel } from '@common/rules/party'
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

/** How a level's treasure is budgeted: as its plan says, or DMG parcels. */
export const planMode = (plan: Pick<LevelPlan, 'treasure'> | undefined): TreasureMode => plan?.treasure?.mode ?? 'dmg'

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
  const frames = useFrames()
  return useMemo(() => {
    const placeOf = (t: Treasure): { kind: 'location' | 'event' | 'quest'; id: string; name: string } | null => {
      if (t.eventId) { const ev = events.find(x => x.id === t.eventId); if (ev) return { kind: 'event', id: ev.id, name: ev.name } }
      if (t.locationId) { const l = locations.find(x => x.id === t.locationId); if (l) return { kind: 'location', id: l.id, name: l.name } }
      if (t.questId) { const q = quests.find(x => x.id === t.questId); if (q) return { kind: 'quest', id: q.id, name: q.name } }
      return null
    }
    return { locations, quests, events, placeOf, frameOf: frames.treasureFrame, partOf: frames.treasurePart }
  }, [locations, quests, events, frames])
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

export function createQuest(patch: Partial<Quest> & { partId: string }): Promise<unknown> {
  const q: Quest = { id: generateId(), name: 'New quest', kind: 'minor', createdAt: now(), updatedAt: now(), ...patch }
  return window.api.entity.save('quest', q as unknown as Record<string, unknown>)
}

/**
 * A level's treasure as the Rewards page meters it: its plan's mode, its treasures, its slots and budget (for the
 * designed party size), and their tally by stage. `placed` says whether a treasure's place exists; `frameOf` is its
 * level frame.
 */
export function levelTreasure(level: number, plan: Pick<LevelPlan, 'treasure'> | undefined, treasures: Treasure[], partySize: number,
  facts: (t: Treasure) => ItemFacts | null | undefined, placed: (t: Treasure) => boolean, frameOf: (t: Treasure) => number | undefined) {
  const mode = planMode(plan)
  const here = treasures.filter(t => frameOf(t) === level)
  return {
    mode, treasures: here,
    slots: planSlots(mode, level, partySize, plan?.treasure?.rolled),
    budget: treasureBudget(mode, level, partySize, plan?.treasure?.rolled),
    tally: tallyTreasure(here, facts, placed, frameOf),
  }
}
