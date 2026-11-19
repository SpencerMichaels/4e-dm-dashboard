// What an encounter is called, and what it holds in a line. An encounter may have a name of its own; a location's
// encounter without one (or whose name is its location's, as encounters made for a location used to be named) is
// called after its location, live, so renaming the location renames it. Shared by the renderer's lists, links, panes
// and headers (adventure/encounter-name.ts) and by the tests.

import type { Encounter, Location } from './types'

type Named = Pick<Encounter, 'name' | 'locationId'>
type Place = Pick<Location, 'id' | 'name'>

const locationOf = (e: Named, locations: readonly Place[]) => e.locationId ? locations.find(l => l.id === e.locationId) : undefined

/** Its own name: set, and not its location's name (which counts as none). */
export function ownName(e: Named, locations: readonly Place[]): string | undefined {
  const name = e.name?.trim()
  if (!name) return undefined
  const place = locationOf(e, locations)
  return place && name === place.name.trim() ? undefined : name
}

/** What it is called: its own name, else its location's; an unplaced one without a name is "Unnamed encounter". */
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
 */
export function contentsLine(contents: EncounterContents, own?: string, done?: boolean): string {
  const byXp = (a: { name: string; xp: number }, b: { name: string; xp: number }) => b.xp - a.xp || a.name.localeCompare(b.name, 'en', { numeric: true })
  const counted = (g: { name: string; count: number }) => g.count > 1 ? `${g.count}× ${g.name}` : g.name
  const creatures = [...contents.creatures].sort(byXp)
  const more = creatures.slice(SHOWN).reduce((n, g) => n + g.count, 0)
  const parts = [
    [...creatures.slice(0, SHOWN).map(counted), ...(more ? [`+${more} more`] : [])].join(', '),
    [...contents.traps].sort(byXp).map(counted).join(', '),
    [...contents.challenges].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(', '),
  ].filter(Boolean)
  return [own, parts.length ? parts.join(' · ') : 'Empty', done ? 'done' : ''].filter(Boolean).join(' · ')
}
