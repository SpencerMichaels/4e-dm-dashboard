import { afterAll, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Monster, Trap } from '@kit'
import { scaffold } from '@common/authoring/core'
import { newRecord, rehomeRefs } from '@common/adventure-records'

const root = mkdtempSync(join(tmpdir(), 'move-entry-'))
vi.mock('electron', () => ({ app: { getPath: () => root } }))
const store = await import('./adventure-store')
const library = await import('./library-store')
const { moveEntry } = await import('./move-entry')
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('references follow a shared entry', () => {
  it('rewrites each kind of reference both ways, and leaves others alone', () => {
    const encounter = {
      creatures: [{ creatureId: 'x', count: 1, monsterTemplates: ['adventure:x', 'Lich'], monsterTheme: { name: 'adventure:x' } }, { compendiumId: 'x', count: 1 }],
      traps: [{ trapId: 'x', count: 1 }, { trapId: 'y', count: 1 }],
    }
    expect(rehomeRefs('creature', encounter, 'x', true)).toBe(true)
    expect(rehomeRefs('template', encounter, 'x', true)).toBe(true)
    expect(rehomeRefs('theme', encounter, 'x', true)).toBe(true)
    expect(rehomeRefs('trap', encounter, 'x', true)).toBe(true)
    expect(encounter).toEqual({
      creatures: [{ libraryId: 'x', count: 1, monsterTemplates: ['library:x', 'Lich'], monsterTheme: { name: 'library:x' } }, { compendiumId: 'x', count: 1 }],
      traps: [{ libraryId: 'x', count: 1 }, { trapId: 'y', count: 1 }],
    })
    const pc = { conditions: [{ kind: 'disease', libraryId: 'rot', stage: 1 }, { kind: 'effect', id: 'rot', name: 'Cursed' }] }
    expect(rehomeRefs('disease', pc, 'rot', false)).toBe(true)
    expect(pc).toEqual({ conditions: [{ kind: 'disease', diseaseId: 'rot', stage: 1 }, { kind: 'effect', id: 'rot', name: 'Cursed' }] })
    expect(rehomeRefs('disease', pc, 'rot', false)).toBe(false)
    const treasure = { level: 5, item: { itemId: 'sword', itemLevel: 6 }, locationId: 'l1' }
    expect(rehomeRefs('item', treasure, 'sword', true)).toBe(true)
    expect(treasure).toEqual({ level: 5, item: { libraryId: 'sword', itemLevel: 6 }, locationId: 'l1' })
    expect(rehomeRefs('item', { money: { text: '40 gp', gp: 40 } }, 'sword', true)).toBe(false)
  })

  it('counts treasure as a use of a Library item', async () => {
    const c = await store.createAdventure('Hoard')
    await store.openAdventure(c.id)
    await store.saveEntity('treasure', { id: 't1', level: 3, item: { libraryId: 'lamp' }, createdAt: '', updatedAt: '' })
    expect(await library.libraryUsage('item', 'lamp')).toEqual([{ adventureId: c.id, name: 'Hoard', uses: 1 }])
  })
})

describe('sharing an entry with every adventure', () => {
  it('moves it into the Library with its art, references, and working copy, and back while no other adventure uses it', async () => {
    const c = await store.createAdventure('Shared')
    await store.openAdventure(c.id)
    const trap = newRecord('pit', scaffold('trap', 'Spiked pit', 2) as Trap, '2026-11-14T00:00:00.000Z')
    await store.saveEntity('trap', { ...trap, art: { imageId: 'pit.png' } })
    mkdirSync(join(root, 'adventures', c.id, 'assets', 'images'), { recursive: true })
    writeFileSync(join(root, 'adventures', c.id, 'assets', 'images', 'pit.png'), 'png')
    await store.saveEntity('encounter', { id: 'e1', name: 'Pit room', creatures: [], traps: [{ trapId: 'pit', count: 1 }] })
    await store.saveEntity('location', { id: 'l1', name: 'Hall', traps: [{ trapId: 'pit' }] })
    const moves: string[][] = []
    const moveDraft = async (from: string, to: string, id: string) => { moves.push([from, to, id]) }

    expect(await moveEntry('trap', 'pit', true, moveDraft)).toEqual(['encounter', 'location'])
    expect(await store.getEntity('trap', 'pit')).toBeNull()
    expect(await library.getLibraryRecord('trap', 'pit')).toMatchObject({ id: 'pit', art: { imageId: 'pit.png' }, content: { name: 'Spiked pit' } })
    expect(existsSync(join(root, 'library', 'assets', 'images', 'pit.png'))).toBe(true)
    expect(await store.getEntity('encounter', 'e1')).toMatchObject({ traps: [{ libraryId: 'pit', count: 1 }] })
    expect(await store.getEntity('location', 'l1')).toMatchObject({ traps: [{ libraryId: 'pit' }] })
    expect(moves).toEqual([[c.id, 'library', 'pit']])
    await expect(moveEntry('trap', 'pit', true, moveDraft)).rejects.toThrow('No such adventure entry')

    // Another adventure uses it: it stays in the Library.
    mkdirSync(join(root, 'adventures', 'other', 'encounters'), { recursive: true })
    writeFileSync(join(root, 'adventures', 'other', 'adventure.json'), JSON.stringify({ id: 'other', name: 'Other adventure' }))
    writeFileSync(join(root, 'adventures', 'other', 'encounters', 'e.json'), JSON.stringify({ id: 'e', traps: [{ libraryId: 'pit', count: 1 }] }))
    await expect(moveEntry('trap', 'pit', false, moveDraft)).rejects.toThrow('Other adventures use it: Other adventure')
    rmSync(join(root, 'adventures', 'other'), { recursive: true })

    expect(await moveEntry('trap', 'pit', false, moveDraft)).toEqual(['encounter', 'location'])
    expect(await library.getLibraryRecord('trap', 'pit')).toBeNull()
    expect(await store.getEntity('trap', 'pit')).toMatchObject({ id: 'pit', content: { name: 'Spiked pit' } })
    expect(await store.getEntity('encounter', 'e1')).toMatchObject({ traps: [{ trapId: 'pit', count: 1 }] })
    expect(moves[1]).toEqual(['library', c.id, 'pit'])
  })
})

describe('an NPC\'s creature and the Library', () => {
  it('a linked creature follows its entry into the Library and counts as a use there; its own creature never moves', async () => {
    const c = await store.createAdventure('Cast')
    await store.openAdventure(c.id)
    const at = '2026-11-19T00:00:00.000Z'
    await store.saveEntity('creature', newRecord('bandit', scaffold('monster', 'Bandit', 2) as Monster, at))
    await store.saveEntity('creature', { ...newRecord('maud', scaffold('monster', 'Maud', 3) as Monster, at), npcId: 'n2' })
    await store.saveEntity('npc', { id: 'n1', name: 'Ansel', creature: { creatureId: 'bandit' }, createdAt: at, updatedAt: at })
    await store.saveEntity('npc', { id: 'n2', name: 'Maud', creature: { ownId: 'maud' }, createdAt: at, updatedAt: at })
    const moveDraft = async () => {}

    expect(await moveEntry('creature', 'bandit', true, moveDraft)).toEqual(['npc'])
    expect(await store.getEntity('npc', 'n1')).toMatchObject({ creature: { libraryId: 'bandit' } })
    expect(await store.getEntity('npc', 'n2')).toMatchObject({ creature: { ownId: 'maud' } })
    expect(await library.libraryUsage('creature', 'bandit')).toEqual([{ adventureId: c.id, name: 'Cast', uses: 1 }])
    expect(await moveEntry('creature', 'bandit', false, moveDraft)).toEqual(['npc'])
    expect(await store.getEntity('npc', 'n1')).toMatchObject({ creature: { creatureId: 'bandit' } })

    await expect(moveEntry('creature', 'maud', true, moveDraft)).rejects.toThrow('stays with its NPC')
    expect(await store.getEntity('creature', 'maud')).toMatchObject({ npcId: 'n2' })
  })

  it('leaves an NPC\'s own creatures out of the creature index', () => {
    const at = '2026-11-19T00:00:00.000Z'
    const rows = store.creatureIndexEntries([
      newRecord('bandit', scaffold('monster', 'Bandit', 2) as Monster, at),
      { ...newRecord('maud', scaffold('monster', 'Maud', 3) as Monster, at), npcId: 'n2' },
    ], 'Custom')
    expect(rows.map(r => r.name)).toEqual(['Bandit'])
  })
})
