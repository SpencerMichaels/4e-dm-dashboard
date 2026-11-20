import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateStoryV3, sheetToCanvas } from './legacy-story-v3'

const root = mkdtempSync(join(tmpdir(), 'legacy-story-v3-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** An adventure's events folder with invented events: two placed on the old sheet, one in its grid (no position). */
function fixture(name: string) {
  const dir = join(root, name), events = join(dir, 'events')
  mkdirSync(events, { recursive: true })
  const write = (file: string, data: object) => writeFileSync(join(events, file), JSON.stringify(data))
  const ev = (id: string, more: object = {}) => ({ id, partId: 'p1', number: id, name: `Event ${id}`, notes: '', createdAt: '', updatedAt: '', ...more })
  write('gate.json', ev('gate', { pos: { x: 0.25, y: 0.5 } }))
  write('crypt.json', ev('crypt', { pos: { x: 1, y: 0.1 }, when: 'at midnight' }))
  write('loose.json', ev('loose'))
  const read = (file: string) => JSON.parse(readFileSync(join(events, file), 'utf8'))
  return { dir, events, write, read, has: (file: string) => existsSync(join(events, file)) }
}

describe('migration v3: event positions in canvas units', () => {
  it('scales a 0-1 position by the old 1200x900 sheet', () => {
    expect(sheetToCanvas({ x: 0.25, y: 0.5 })).toEqual({ x: 300, y: 450 })
    expect(sheetToCanvas({ x: 1 / 6, y: 0.1 })).toEqual({ x: 200, y: 90 })
  })

  it('converts the positions, keeps everything else, leaves events without one alone, and backs up what it changes', async () => {
    const a = fixture('basic')
    const { converted } = await migrateStoryV3(a.dir, 'T')
    expect(converted).toBe(2)
    expect(a.read('gate.json')).toMatchObject({ pos: { x: 300, y: 450 }, name: 'Event gate', updatedAt: 'T' })
    expect(a.read('crypt.json')).toMatchObject({ pos: { x: 1200, y: 90 }, when: 'at midnight' })
    expect(a.read('loose.json')).not.toHaveProperty('pos')
    expect(a.read('_legacy-v3-gate.json').pos).toEqual({ x: 0.25, y: 0.5 })
    expect(a.has('_legacy-v3-loose.json')).toBe(false)
  })

  it('is idempotent: a rerun reads the backups, never converting twice', async () => {
    const a = fixture('rerun')
    await migrateStoryV3(a.dir, 'T')
    const { converted } = await migrateStoryV3(a.dir, 'U')
    expect(converted).toBe(0)
    expect(a.read('gate.json')).toMatchObject({ pos: { x: 300, y: 450 }, updatedAt: 'T' })
  })

  it('finishes a run that stopped after a backup, and keeps edits made since to the rest of the event', async () => {
    const a = fixture('crash')
    // The backup was written, then the run stopped before the event itself; the DM renamed it meanwhile.
    a.write('_legacy-v3-gate.json', a.read('gate.json'))
    a.write('gate.json', { ...a.read('gate.json'), name: 'The gatehouse' })
    await migrateStoryV3(a.dir, 'T')
    expect(a.read('gate.json')).toMatchObject({ pos: { x: 300, y: 450 }, name: 'The gatehouse' })
  })

  it('never reads an older migration\'s _legacy- copies as current', async () => {
    const a = fixture('older')
    a.write('_legacy-gate.json', { id: 'gate', pos: { x: 0.9, y: 0.9 } })
    a.write('_legacy-v2-gate.json', { id: 'gate', pos: { x: 0.8, y: 0.8 } })
    await migrateStoryV3(a.dir, 'T')
    expect(a.read('gate.json').pos).toEqual({ x: 300, y: 450 })
    expect(a.read('_legacy-gate.json').pos).toEqual({ x: 0.9, y: 0.9 })
    expect(a.has('_legacy-v3-_legacy-gate.json')).toBe(false)
  })

  it('does nothing for an adventure with no events', async () => {
    expect(await migrateStoryV3(join(root, 'none'), 'T')).toEqual({ converted: 0 })
  })
})
