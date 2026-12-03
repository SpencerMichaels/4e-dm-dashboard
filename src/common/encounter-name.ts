// What an encounter is called, and what it holds in a line. An encounter may have a name of its own; a location's or a
// story event's encounter without one (or whose name is its holder's, as encounters made for a location used to be
// named) is called after its location or event, live, so renaming the holder renames it. Callers pass the holders, the
// locations and the events together (both have an id and a name). Shared by the renderer's lists, links, panes
// and headers (adventure/encounter-name.ts) and by the tests.

import type { Encounter, Location } from './types'

type Named = Pick<Encounter, 'name' | 'locationId' | 'eventId'>
type Place = Pick<Location, 'id' | 'name'>

/** Its holder: its event, else its location (`holders` lists both). */
const locationOf = (e: Named, holders: readonly Place[]) => {
  const id = e.eventId ?? e.locationId
  return id ? holders.find(l => l.id === id) : undefined
}

/** Its own name: set, and not its holder's name (which counts as none). */
export function ownName(e: Named, locations: readonly Place[]): string | undefined {
  const name = e.name?.trim()
  if (!name) return undefined
  const place = locationOf(e, locations)
  return place && name === place.name.trim() ? undefined : name
}

/** What it is called: its own name, else its location's or event's; one in neither without a name is "Unnamed encounter". */
export function encounterName(e: Named, locations: readonly Place[]): string {
  return ownName(e, locations) ?? locationOf(e, locations)?.name ?? 'Unnamed encounter'
}

/** What an encounter holds, as main resolves its rows (`CMD.COMBAT_ENCOUNTER_CONTENTS`): names, XP each, counts. */
export interface EncounterContents {
  creatures: { name: string; xp: number; count: number }[]
  traps: { name: string; xp: number; count: number }[]
  challenges: string[]
}

/** How many creature groups the line names before "+N more". */
const SHOWN = 3

/**
 * Its contents in a line, the most important first: its creature groups by XP per creature (level and rank both count,
 * so a solo or elite ranks above a standard of its level, minions last), then by name, three of them and "+N more", N
 * the creatures left out; then all its traps the same way, then its skill challenges by name. A count before a name
 * ("6× Decrepit Skeleton"; English plurals are not guessed). Its own name leads, "done" ends it:
 * "Skeletal Legion · 6× Decrepit Skeleton, 2× Skeleton, +3 more · Pit · Douse the Braziers · done".
 * Holding nothing, "Empty", or with a target level (@common/rules/encounter-target) "Target: level 6".
 */
export function contentsLine(contents: EncounterContents, own?: string, done?: boolean, target?: number): string {
  const byXp = (a: { name: string; xp: number }, b: { name: string; xp: number }) => b.xp - a.xp || a.name.localeCompare(b.name, 'en', { numeric: true })
  const counted = (g: { name: string; count: number }) => g.count > 1 ? `${g.count}× ${g.name}` : g.name
  const creatures = [...contents.creatures].sort(byXp)
  const more = creatures.slice(SHOWN).reduce((n, g) => n + g.count, 0)
  const parts = [
    [...creatures.slice(0, SHOWN).map(counted), ...(more ? [`+${more} more`] : [])].join(', '),
    [...contents.traps].sort(byXp).map(counted).join(', '),
    [...contents.challenges].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(', '),
  ].filter(Boolean)
  return [own, parts.length ? parts.join(' · ') : target != null ? `Target: level ${target}` : 'Empty', done ? 'done' : ''].filter(Boolean).join(' · ')
}
