import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, statSync } from 'fs'
import { join } from 'path'

// Campaigns were renamed Adventures (2026-11-19): `<userData>/campaigns/<id>/campaign.json` became
// `<userData>/adventures/<id>/adventure.json`. Moves the old folders and files once, before anything
// reads them. Safe to run again: it never overwrites or deletes data, and a name already taken in the
// new place leaves the old one where it was (logged). Everything inside a folder, `_legacy-*` files
// included, moves with it untouched.

const OLD_ROOT = 'campaigns'
const NEW_ROOT = 'adventures'
const OLD_META = 'campaign.json'
const NEW_META = 'adventure.json'

const isDir = (p: string) => { try { return statSync(p).isDirectory() } catch { return false } }

/** Moves `from` to `to`; when `to` is a folder already, moves in only what it lacks. Removes `from` only once empty. */
function moveInto(from: string, to: string, log: string[]): void {
  if (!existsSync(to)) { renameSync(from, to); return }
  if (!isDir(from) || !isDir(to)) { log.push(`kept ${from}: ${to} exists`); return }
  for (const entry of readdirSync(from)) moveInto(join(from, entry), join(to, entry), log)
  if (readdirSync(from).length === 0) rmdirSync(from)
}

/** Returns what it could not move (empty when everything moved, or there was nothing to do). */
export function migrateCampaignsToAdventures(userData: string): string[] {
  const log: string[] = []
  const oldRoot = join(userData, OLD_ROOT)
  const newRoot = join(userData, NEW_ROOT)
  try {
    if (isDir(oldRoot)) {
      mkdirSync(newRoot, { recursive: true })
      moveInto(oldRoot, newRoot, log)
    }
    if (isDir(newRoot)) {
      for (const id of readdirSync(newRoot)) {
        const dir = join(newRoot, id)
        if (!isDir(dir) || !existsSync(join(dir, OLD_META))) continue
        if (existsSync(join(dir, NEW_META))) { log.push(`kept ${join(dir, OLD_META)}: ${NEW_META} exists`); continue }
        renameSync(join(dir, OLD_META), join(dir, NEW_META))
      }
    }
  } catch (err) {
    log.push(`failed: ${err instanceof Error ? err.message : String(err)}`)
  }
  for (const line of log) console.warn(`[migrate] ${line}`)
  return log
}
