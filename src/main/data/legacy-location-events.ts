// Until 2026-11-19 an event was a location with `event: true`: something that happens in the place holding it, with a
// description, at most one encounter, traps and treasure. Events now belong to the story (`events/`, @common/story-events,
// docs/story-and-npcs-plan.md step 6). When an adventure opens, each event location becomes a story event, under the
// same id:
//
// - its name; its Part, the effective Part it had as a place in the tree (its own, else inherited from the places
//   holding it; none: "No part"); its number, the next free one in that Part, in the order the events were made;
//   a position on its Part's canvas in a simple grid;
// - its notes: a link to the place that held it first (`[Town](location:<id>)`), then its description; and that place
//   as its `where` (where it happens, never a parent);
// - its banner (`sceneImageId`) as `bannerImageId`, its traps;
// - its encounter (`locationId` the event) gets `eventId` instead, and so does its treasure.
//
// Then the location record goes (kept as `locations/_legacy-<file>`), and what pointed at it is repointed: entity links
// `[..](location:<id>)` in every note become `[..](event:<id>)` (the caller does adventure.json's, `repointEventLinks`), PCs and NPCs placed at the event move to the place
// that held it, and connections to it (events had none) are removed. Every other file changed is first kept as
// `_legacy-<file>` beside it (files starting with "_" are never listed). A crash midway reruns to the same result: the
// event keeps its id, and a rerun reads the event locations that are left.

import { existsSync } from 'fs'
import { readFile, rm } from 'fs/promises'
import { join } from 'path'
import type { Location, StoryEvent } from '@common/types'
import { ENTITY_DIRS } from '@common/adventure-records'
import { effectivePart } from '@common/story'
import { parentOf } from '@common/location-tree'
import { nextEventNumber, repointLinks } from '@common/story-events'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

type OldLocation = Location & { event?: boolean }

interface Entry<T> { file: string; path: string; value: T }

async function readAll<T>(dir: string): Promise<Entry<T>[]> {
  const out: Entry<T>[] = []
  for (const file of await listJsonFiles(dir)) {
    const value = await readJson<T>(join(dir, file))
    if (value) out.push({ file, path: join(dir, file), value })
  }
  return out
}

/** Writes a changed record, after keeping the original as `_legacy-<file>` (once). */
async function replace(dir: string, e: Entry<unknown>, next: unknown): Promise<void> {
  const backup = join(dir, `_legacy-${e.file}`)
  if (!existsSync(backup)) await atomicWriteJson(backup, e.value)
  await atomicWriteJson(e.path, next)
}

/** Every string in a JSON value with its links to `location:<id>` (for each id) made links to `event:<id>`. */
export function repointEventLinks(value: unknown, ids: readonly string[]): unknown {
  if (typeof value === 'string') return value.includes('](location:') ? ids.reduce((s, id) => repointLinks(s, 'location', 'event', id), value) : value
  if (Array.isArray(value)) return value.map(v => repointEventLinks(v, ids))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, repointEventLinks(v, ids)]))
  return value
}

/** Where a migrated event sits on its Part's canvas: four to a row, in its number order. */
export const gridPos = (i: number) => ({ x: Math.round(((i % 4) + 0.5) / 4 * 1000) / 1000, y: Math.round((0.1 + Math.floor(i / 4) * 0.2) * 1000) / 1000 })

const escapeLinkText = (s: string) => s.replace(/[[\]\\]/g, m => `\\${m}`)

export interface LocationEventsResult {
  /** The events made. */
  events: StoryEvent[]
  /** Their ids (the old location ids), for `repointEventLinks` on adventure.json. */
  ids: string[]
}

/** Migrates the adventure in `adventureDir`. Returns the events made (none when there were no event locations). */
export async function migrateLocationEvents(adventureDir: string, at = new Date().toISOString()): Promise<LocationEventsResult> {
  const dir = (type: keyof typeof ENTITY_DIRS) => join(adventureDir, ENTITY_DIRS[type])
  const locations = await readAll<OldLocation>(dir('location'))
  const moving = locations.filter(l => l.value.event)
  if (!moving.length) return { events: [], ids: [] }
  const all = locations.map(l => l.value)
  const ids = moving.map(l => l.value.id)
  const gone = new Set(ids)
  // The place holding each event (never another event).
  const holder = (l: OldLocation) => { const p = parentOf(all, l); return p && !gone.has(p) ? all.find(x => x.id === p) : undefined }

  // The events, in the order they were made, numbered after those already in their Part.
  const existing = (await readAll<StoryEvent>(dir('event'))).map(e => e.value).filter(e => !gone.has(e.id))
  const made: StoryEvent[] = []
  const ordered = [...moving].sort((a, b) => (a.value.createdAt ?? '').localeCompare(b.value.createdAt ?? '') || a.value.name.localeCompare(b.value.name))
  for (const { value: l } of ordered) {
    const partId = effectivePart(all, l)?.partId
    const parent = holder(l)
    const link = parent ? `[${escapeLinkText(parent.name || 'Unnamed location')}](location:${parent.id})` : ''
    const notes = [link, l.description?.trim() ?? ''].filter(Boolean).join('\n\n')
    const inPart = [...existing, ...made].filter(e => (e.partId ?? undefined) === partId)
    const ev: StoryEvent = {
      id: l.id,
      ...(partId && { partId }),
      number: nextEventNumber(inPart, partId),
      name: l.name,
      notes,
      ...(parent && { where: [parent.id] }),
      ...(l.sceneImageId && { bannerImageId: l.sceneImageId }),
      pos: gridPos(inPart.length),
      ...(l.traps?.length && { traps: l.traps }),
      createdAt: l.createdAt || at,
      updatedAt: at,
    }
    made.push(ev)
    await atomicWriteJson(join(dir('event'), `${ev.id}.json`), ev)
  }

  // Their encounters and treasure follow them.
  for (const type of ['encounter', 'treasure'] as const) {
    for (const e of await readAll<{ locationId?: string; eventId?: string }>(dir(type))) {
      if (!e.value.locationId || !gone.has(e.value.locationId)) continue
      const { locationId, ...rest } = e.value
      await replace(dir(type), e, { ...rest, eventId: locationId })
    }
  }

  // PCs and NPCs at an event go to the place that held it.
  const up = new Map(moving.map(l => [l.value.id, holder(l.value)?.id]))
  for (const type of ['player-character', 'npc'] as const) {
    for (const e of await readAll<{ locationId?: string }>(dir(type))) {
      if (!e.value.locationId || !gone.has(e.value.locationId)) continue
      const to = up.get(e.value.locationId)
      const { locationId: _, ...rest } = e.value
      await replace(dir(type), e, to ? { ...rest, locationId: to } : rest)
    }
  }

  // Connections to an event (the app never made them) go.
  for (const c of await readAll<{ a: string; b: string }>(dir('connection'))) {
    if (!gone.has(c.value.a) && !gone.has(c.value.b)) continue
    const backup = join(dir('connection'), `_legacy-${c.file}`)
    if (!existsSync(backup)) await atomicWriteJson(backup, c.value)
    await rm(c.path, { force: true })
  }

  // Links to them in every note held by a record (the adventure's own description is the caller's: `repointEventLinks`).
  const noted = ['location', 'npc', 'connection', 'quest', 'arc', 'part', 'event', 'encounter', 'treasure', 'player-character', 'event-link'] as const
  for (const type of noted) {
    for (const e of await readAll<unknown>(dir(type))) {
      if (type === 'location' && gone.has((e.value as { id: string }).id)) continue
      const next = repointEventLinks(e.value, ids)
      if (JSON.stringify(next) === JSON.stringify(e.value)) continue
      // The events written above are this migration's own: no copy of them is kept.
      if (type === 'event') await atomicWriteJson(e.path, next)
      else await replace(dir(type), e, next)
    }
  }
  // adventure.json is the caller's to write (it holds the adventure's record while opening it): a copy is kept here.
  const meta = join(adventureDir, 'adventure.json')
  if (existsSync(meta)) {
    const value = JSON.parse(await readFile(meta, 'utf-8'))
    const backup = join(adventureDir, '_legacy-adventure.json')
    if (JSON.stringify(repointEventLinks(value, ids)) !== JSON.stringify(value) && !existsSync(backup)) await atomicWriteJson(backup, value)
  }

  // Last, the event locations go (kept as `_legacy-<file>`).
  for (const l of moving) {
    const backup = join(dir('location'), `_legacy-${l.file}`)
    if (!existsSync(backup)) await atomicWriteJson(backup, l.value)
    await rm(l.path, { force: true })
  }
  for (const ev of made) console.log(`[location events] "${ev.name}" is now story event ${ev.number}${ev.partId ? ` in ${ev.partId}` : ' in no Part'}`)
  return { events: made, ids }
}
