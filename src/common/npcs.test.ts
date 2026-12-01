import { describe, expect, it } from 'vitest'
import { ATTITUDES, attitudeOf, companionPc, companionsFollow, companionsOf, creatureSourceKey, listedCreatures, newNpc, npcSaved, npcsAt, npcsByPart, npcsMoved, npcsMovedOnDelete, ownCreatureId, ownCreaturesOf } from './npcs'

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

describe('where NPCs are, and companions', () => {
  const at = '2026-12-01T10:00:00.000Z'
  const pcs = [{ id: 'p1', locationId: 'inn' }, { id: 'p2', locationId: 'harbor' }, { id: 'p3' }]

  it('moves NPCs with history, newest first; one already there stays as it is', () => {
    const all = [npc('a', 'Maud', 'town'), npc('b', 'Ansel', 'inn')]
    const moved = npcsMoved(all, ['a', 'b'], 'inn', pcs, at)
    expect(moved.map(n => n.id)).toEqual(['a'])
    expect(moved[0].locationId).toBe('inn')
    expect(moved[0].placeHistory).toEqual([{ locationId: 'town', left: at }])
    const again = npcsMoved(moved, ['a'], 'harbor', pcs, '2026-12-01T11:00:00.000Z')[0]
    expect(again.placeHistory?.map(v => v.locationId)).toEqual(['inn', 'town'])
    // To no place: the place it left is kept.
    expect(npcsMoved(moved, ['a'], undefined, pcs, at)[0]).not.toHaveProperty('locationId')
  })

  it('a companion moved away from its PC leaves the party; moved to its PC it stays', () => {
    const c = { ...npc('c', 'Orryn', 'harbor'), with: 'p1' }
    expect(npcsMoved([c], ['c'], 'town', pcs, at)[0]).not.toHaveProperty('with')
    expect(npcsMoved([c], ['c'], 'inn', pcs, at)[0].with).toBe('p1')
  })

  it('records history on a save, and takes a new companion to its PC', () => {
    const stored = npc('c', 'Orryn', 'town')
    const moved = npcSaved(stored, { ...stored, locationId: 'harbor' }, pcs, at)
    expect(moved.placeHistory).toEqual([{ locationId: 'town', left: at }])
    // History is main's: what the renderer sends is ignored.
    expect(npcSaved(stored, { ...stored, placeHistory: [{ locationId: 'x', left: at }] }, pcs, at)).not.toHaveProperty('placeHistory')
    const joined = npcSaved(stored, { ...stored, with: 'p1' }, pcs, at)
    expect(joined.locationId).toBe('inn')
    expect(joined.placeHistory).toEqual([{ locationId: 'town', left: at }])
    // A PC with no place: so is its companion.
    expect(npcSaved(stored, { ...stored, with: 'p3' }, pcs, at)).not.toHaveProperty('locationId')
    // A companion moved elsewhere leaves; a `with` naming no PC is dropped.
    const comp = { ...npc('c', 'Orryn', 'inn'), with: 'p1' }
    expect(npcSaved(comp, { ...comp, locationId: 'town' }, pcs, at)).not.toHaveProperty('with')
    expect(npcSaved(comp, { ...comp, name: 'Orryn the Bold' }, pcs, at).with).toBe('p1')
    expect(npcSaved(null, { ...comp, with: 'gone' }, pcs, at)).not.toHaveProperty('with')
  })

  it('companions follow their PC when it moves, with history; dead ones stay', () => {
    const all = [{ ...npc('c', 'Orryn', 'inn'), with: 'p1' }, { ...npc('d', 'Dead Dog', 'inn'), with: 'p1', dead: true }, { ...npc('e', 'Elsewhere', 'harbor'), with: 'p2' }, npc('f', 'Free', 'inn')]
    const moved = companionsFollow(all, [{ id: 'p1', locationId: 'chapel' }], at)
    expect(moved.map(n => n.id)).toEqual(['c'])
    expect(moved[0].locationId).toBe('chapel')
    expect(moved[0].placeHistory).toEqual([{ locationId: 'inn', left: at }])
  })

  it('lists the living companions of PCs, and the PC one goes with', () => {
    const all = [{ ...npc('c', 'Orryn'), with: 'p1' }, { ...npc('d', 'Dog'), with: 'p1', dead: true }, { ...npc('e', 'Ely'), with: 'p2' }]
    expect(companionsOf(all, ['p1']).map(n => n.id)).toEqual(['c'])
    expect(companionsOf(all, ['p1', 'p2']).map(n => n.id)).toEqual(['e', 'c'])
    expect(companionPc(all[0], pcs)?.id).toBe('p1')
    expect(companionPc(all[1], pcs)).toBeUndefined()
  })
})
