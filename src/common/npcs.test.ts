import { describe, expect, it } from 'vitest'
import { ATTITUDES, attitudeOf, newNpc, npcsAt, npcsMovedOnDelete } from './npcs'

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
