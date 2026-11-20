// Until 2026-11-20 a Part's storyline graph was a finite 1200x900 sheet, and an event's `pos` was 0-1 of its width and
// height (as a map pin's `mapPos`). Now the canvas is unbounded and `pos` is in canvas units (@common/story-graph). When
// an adventure whose `storyVersion` is below 3 opens, every event with a `pos` gets it times the old sheet's size
// (x * 1200, y * 900); events without one keep none (their grid cells moved to canvas units with them). Link arcs are
// fractions of their link's length, so they keep their shape and need nothing.
//
// Every event changed is first copied to `events/_legacy-v3-<file>`, and a rerun (a crash before adventure.json got
// `storyVersion: 3`) takes the position from that copy, never from the file it already converted, nor from an older
// migration's `_legacy-` copies. So a second run gives the same result. The caller writes `storyVersion: 3` afterwards.

import { existsSync } from 'fs'
import { join } from 'path'
import type { StoryEvent } from '@common/types'
import { ENTITY_DIRS } from '@common/adventure-records'
import { atomicWriteJson, listJsonFiles, readJson } from './file-io'

/** The `storyVersion` this migration brings an adventure to (the current one: new adventures start at it). */
export const STORY_VERSION = 3

/** The old sheet's size, frozen (STORY_CANVAS in src/common/story-graph.ts until 2026-11-20). */
const OLD_SHEET = { w: 1200, h: 900 }

const BACKUP = '_legacy-v3-'

/** A position on the old sheet (0-1) in canvas units, to a tenth of a unit. */
export function sheetToCanvas(pos: { x: number; y: number }): { x: number; y: number } {
  const r = (n: number) => Math.round(n * 10) / 10
  return { x: r(pos.x * OLD_SHEET.w), y: r(pos.y * OLD_SHEET.h) }
}

/** Converts the event positions of the adventure in `adventureDir`; returns how many events changed. */
export async function migrateStoryV3(adventureDir: string, at = new Date().toISOString()): Promise<{ converted: number }> {
  const dir = join(adventureDir, ENTITY_DIRS.event)
  let converted = 0
  for (const file of await listJsonFiles(dir)) {
    const path = join(dir, file), backup = join(dir, `${BACKUP}${file}`)
    const current = await readJson<StoryEvent>(path)
    if (!current) continue
    const before = existsSync(backup) ? await readJson<StoryEvent>(backup) : null
    const old = before ? before.pos : current.pos
    if (!old) continue
    const pos = sheetToCanvas(old)
    if (current.pos && current.pos.x === pos.x && current.pos.y === pos.y) continue
    if (!before) await atomicWriteJson(backup, current)
    await atomicWriteJson(path, { ...current, pos, updatedAt: at })
    converted++
  }
  return { converted }
}
