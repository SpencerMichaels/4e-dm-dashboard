import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { migrateCampaignsToAdventures } from './migrate-adventures'

let root = ''
afterEach(() => rmSync(root, { recursive: true, force: true }))
const put = (path: string, text = '{}') => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text) }
const read = (path: string) => readFileSync(join(root, path), 'utf8')

describe('campaigns to adventures', () => {
  it('moves each campaign folder and renames campaign.json, keeping everything inside', () => {
    root = mkdtempSync(join(tmpdir(), 'migrate-adventures-'))
    put('campaigns/c1/campaign.json', '{"id":"c1"}')
    put('campaigns/c1/creatures/_legacy-old.json', 'legacy')
    put('campaigns/c1/assets/images/a.png', 'png')
    put('campaigns/c2/campaign.json', '{"id":"c2"}')
    put('library/creatures/x.json', 'lib')
    expect(migrateCampaignsToAdventures(root)).toEqual([])
    expect(existsSync(join(root, 'campaigns'))).toBe(false)
    expect(read('adventures/c1/adventure.json')).toBe('{"id":"c1"}')
    expect(read('adventures/c1/creatures/_legacy-old.json')).toBe('legacy')
    expect(read('adventures/c1/assets/images/a.png')).toBe('png')
    expect(read('adventures/c2/adventure.json')).toBe('{"id":"c2"}')
    expect(existsSync(join(root, 'adventures/c1/campaign.json'))).toBe(false)
    expect(read('library/creatures/x.json')).toBe('lib')
    // Run again: nothing to do, nothing changes.
    expect(migrateCampaignsToAdventures(root)).toEqual([])
    expect(read('adventures/c1/adventure.json')).toBe('{"id":"c1"}')
  })

  it('does nothing without campaigns', () => {
    root = mkdtempSync(join(tmpdir(), 'migrate-adventures-'))
    expect(migrateCampaignsToAdventures(root)).toEqual([])
    expect(existsSync(join(root, 'adventures'))).toBe(false)
  })

  it('never overwrites: what the new place already has stays, and the old copy is kept', () => {
    root = mkdtempSync(join(tmpdir(), 'migrate-adventures-'))
    put('campaigns/c1/campaign.json', 'old meta')
    put('campaigns/c1/encounters/e.json', 'old e')
    put('campaigns/c1/encounters/f.json', 'old f')
    put('adventures/c1/adventure.json', 'new meta')
    put('adventures/c1/encounters/e.json', 'new e')
    const log = migrateCampaignsToAdventures(root)
    expect(log.length).toBe(2)
    expect(read('adventures/c1/adventure.json')).toBe('new meta')
    expect(read('adventures/c1/campaign.json')).toBe('old meta')
    expect(read('adventures/c1/encounters/e.json')).toBe('new e')
    expect(read('adventures/c1/encounters/f.json')).toBe('old f')
    expect(read('campaigns/c1/encounters/e.json')).toBe('old e')
  })
})
