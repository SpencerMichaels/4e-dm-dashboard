import { describe, expect, it } from 'vitest'
import { ATTITUDES, attitudeOf, creatureSourceKey, listedCreatures, newNpc, npcsAt, npcsByPart, npcsMovedOnDelete, ownCreatureId, ownCreaturesOf } from './npcs'

const now = '2026-11-19T00:00:00.000Z'
const npc = (id: string, name: string, locationId?: string) => newNpc(id, name, now, locationId ? { locationId } : {})

describe('npcs', () => {
  it('lists the five attitudes, friendliest first', () => {
    expect(ATTITUDES.map(a => a.label)).toEqual(['Helpful', 'Friendly', 'Indifferent', 'Unfriendly', 'Hostile'])
    expect(attitudeOf('hostile')?.token).toBe('--att-hostile')
    expect(attitudeOf(undefined)).toBeUndefined()
  })

  it('finds the NPCs whose place is a location, by name, not those in places inside it', () => {
    const all = [npc('a', 'Maud', 'town'), npc('b', 'Ansel', 'town'), npc('c', 'Sorrel', 'harbor'), npc('d', 'Wren')]
    expect(npcsAt(all, 'town').map(n => n.id)).toEqual(['b', 'a'])
    expect(npcsAt(all, 'nowhere')).toEqual([])
  })

  it('moves the NPCs of a deleted location to the place holding it, or to none at the top level', () => {
    const all = [npc('a', 'Maud', 'nave'), npc('b', 'Ansel', 'vestry'), npc('c', 'Wren')]
    expect(npcsMovedOnDelete(all, 'nave', 'chapel')).toEqual([{ ...all[0], locationId: 'chapel' }])
    const cleared = npcsMovedOnDelete(all, 'nave', undefined)
    expect(cleared).toHaveLength(1)
    expect('locationId' in cleared[0]).toBe(false)
    expect(npcsMovedOnDelete(all, 'harbor', undefined)).toEqual([])
  })
})

describe('an NPC\'s creature', () => {
  it('tells its own creature from a linked one', () => {
    expect(ownCreatureId(npc('a', 'Maud'))).toBeUndefined()
    expect(ownCreatureId({ creature: { creatureId: 'c1' } })).toBeUndefined()
    expect(ownCreatureId({ creature: { ownId: 'c2' } })).toBe('c2')
  })

  it('lists creatures without the NPCs\' own', () => {
    const records = [{ id: 'c1' }, { id: 'c2', npcId: 'a' }, { id: 'c3', npcId: undefined }]
    expect(listedCreatures(records).map(r => r.id)).toEqual(['c1', 'c3'])
  })

  it('names a linked creature as a copy\'s source', () => {
    expect(creatureSourceKey({ compendiumId: 'm1' }, 'adv')).toBe('published/monster/m1')
    expect(creatureSourceKey({ libraryId: 'l1' }, 'adv')).toBe('library/monster/l1')
    expect(creatureSourceKey({ creatureId: 'c1' }, 'adv')).toBe('adventure/adv/monster/c1')
    expect(creatureSourceKey({ ownId: 'c2' }, 'adv')).toBeUndefined()
  })

  it('deletes only the creatures marked as the NPC\'s own with it', () => {
    const records = [{ id: 'c1' }, { id: 'c2', npcId: 'a' }, { id: 'c3', npcId: 'b' }, { id: 'c4', npcId: 'a' }]
    expect(ownCreaturesOf('a', records)).toEqual(['c2', 'c4'])
    expect(ownCreaturesOf('z', records)).toEqual([])
  })
})

describe('the NPCs page by Part', () => {
  const maud = npc('maud', 'Maud'), ansel = npc('ansel', 'Ansel'), sorrel = npc('sorrel', 'Sorrel'), ilse = npc('ilse', 'Ilse'), wenna = npc('wenna', 'Wenna')
  const notes = (...ids: string[]) => ({ notes: ids.map(id => `[${id}](npc:${id})`).join(' ') })

  it('lists each NPC once, under the first Part whose events link it, then No part, then the rest', () => {
    const groups = npcsByPart([maud, ansel, sorrel, ilse, wenna], [
      { partId: 'p1', events: [notes('maud')] },
      { partId: 'p2', events: [notes('sorrel', 'maud'), notes('ansel', 'gone')] },
      { partId: 'p3', events: [notes('maud')] },
      { partId: undefined, events: [notes('wenna')] },
    ])
    expect(groups.map(g => [g.partId ?? (g.rest ? 'rest' : 'none'), g.npcs.map(n => n.id)])).toEqual([
      ['p1', ['maud']], ['p2', ['ansel', 'sorrel']], ['none', ['wenna']], ['rest', ['ilse']],
    ])
  })

  it('leaves out empty groups', () => {
    expect(npcsByPart([maud], [{ partId: 'p1', events: [] }])).toEqual([{ partId: undefined, rest: true, npcs: [maud] }])
    expect(npcsByPart([], [{ partId: 'p1', events: [notes('maud')] }])).toEqual([])
  })
})
