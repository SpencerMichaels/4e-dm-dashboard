import { describe, expect, it } from 'vitest'
import type { CombatantState } from '../types'
import { deadNpcIds, defeatedCarriers, defeatedNpcs } from './npc-fates'

const fighter = (id: string, patch: Partial<CombatantState>): CombatantState => ({
  id, name: id, isPC: false, hp: 10, maxHp: 20, tempHp: 0, conditions: [], effects: [], usedPowers: {}, usedActionPoints: 0,
  kind: 'creature', ...patch,
})

describe('defeatedNpcs', () => {
  const npcs = [{ id: 'n1', name: 'Mirela Vane' }, { id: 'n2', name: 'Old Tobin' }, { id: 'n3', name: 'Grave Already', dead: true }, { id: 'n4', name: 'Twin' }]

  it('asks about each NPC whose every combatant is defeated, once, by its name now', () => {
    const combatants = [
      fighter('a', { npcId: 'n1', hp: 0, name: 'Mirela' }),
      fighter('b', { npcId: 'n2', hp: 5 }),
      fighter('c', { npcId: 'n3', hp: 0 }),
      fighter('d', { npcId: 'n4', hp: 0 }), fighter('e', { npcId: 'n4', dead: true, hp: 3 }),
      fighter('f', { hp: 0 }),
      fighter('g', { npcId: 'gone', hp: 0 }),
    ]
    expect(defeatedNpcs(combatants, npcs)).toEqual([{ id: 'n1', name: 'Mirela Vane' }, { id: 'n4', name: 'Twin' }])
  })

  it('leaves out an NPC with a combatant still standing', () => {
    expect(defeatedNpcs([fighter('a', { npcId: 'n4', hp: 0 }), fighter('b', { npcId: 'n4', hp: 1 })], npcs)).toEqual([])
  })
})

describe('deadNpcIds', () => {
  it('marks only those answered Dead', () => {
    expect(deadNpcIds({ n1: 'dead', n2: 'knocked-out', n4: 'dead' })).toEqual(['n1', 'n4'])
  })
})

describe('defeatedCarriers', () => {
  it('offers what each defeated NPC foe carries, dead already or not, never a companion\'s', () => {
    const combatants = [
      fighter('a', { npcId: 'n1', hp: 0 }),
      fighter('b', { npcId: 'n2', hp: 5 }),
      fighter('c', { npcId: 'n3', hp: 0 }),
      fighter('d', { npcId: 'orryn', hp: 0, ally: true }),
      fighter('e', { npcId: 'n4', hp: 0 }), fighter('f', { npcId: 'n4', hp: 2 }),
    ]
    expect(defeatedCarriers(combatants)).toEqual(['n1', 'n3'])
  })
})
