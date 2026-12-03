import { describe, expect, it } from 'vitest'
import type { Treasure } from './types'
import { carriedOnNpcDelete, heldBy, ungrantedOf, withHolder } from './treasure-holders'
import { storyLevels } from './story-levels'
import { treasurePart } from './story'

const at = '2026-12-02T00:00:00.000Z'
const money = (id: string, more: Partial<Treasure> = {}): Treasure => ({ id, createdAt: at, updatedAt: at, money: { text: id, gp: 10 }, ...more })

describe('treasure holders', () => {
  const treasures = [
    money('chest', { locationId: 'vault' }),
    money('found', { locationId: 'vault', found: true }),
    money('purse', { npcId: 'mirela' }),
    money('ring', { npcId: 'tobin' }),
    money('reward', { questId: 'q1' }),
    money('altar', { eventId: 'ev1' }),
  ]

  it('tells who holds a treasure', () => {
    expect(heldBy(treasures[2], { npcId: 'mirela' })).toBe(true)
    expect(heldBy(treasures[2], { locationId: 'vault' })).toBe(false)
    expect(heldBy(treasures[5], { eventId: 'ev1' })).toBe(true)
  })

  it('offers the place\'s treasure and what the defeated NPCs carry, not yet found, once each', () => {
    expect(ungrantedOf(treasures, [{ locationId: 'vault' }, { npcId: 'mirela' }, { npcId: 'mirela' }]).map(t => t.id)).toEqual(['chest', 'purse'])
    expect(ungrantedOf(treasures, [{ eventId: 'ev1' }, { npcId: 'tobin' }]).map(t => t.id)).toEqual(['altar', 'ring'])
    expect(ungrantedOf(treasures, [])).toEqual([])
  })

  it('keeps one holder at most', () => {
    const moved = withHolder(money('x', { locationId: 'vault', partId: 'p1' }), { npcId: 'mirela' })
    expect(moved).toMatchObject({ npcId: 'mirela', partId: 'p1' })
    expect(moved.locationId).toBeUndefined()
    expect(withHolder(money('x', { npcId: 'mirela' }), null).npcId).toBeUndefined()
  })

  it('leaves what a deleted NPC carried at its place, or with no holder', () => {
    expect(carriedOnNpcDelete(treasures, { id: 'mirela', locationId: 'mill' })).toEqual([{ ...treasures[2], npcId: undefined, locationId: 'mill' }].map(({ npcId: _, ...t }) => t))
    const left = carriedOnNpcDelete([money('y', { npcId: 'tobin', partId: 'p2' })], { id: 'tobin' })
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ partId: 'p2' })
    expect(left[0].npcId).toBeUndefined()
    expect(left[0].locationId).toBeUndefined()
  })

  it('puts what an NPC carries at the level and Part of where the NPC is now', () => {
    const parts = [{ id: 'p1', order: 0 }, { id: 'p2', order: 1, levelMark: 4 }]
    const locations = [{ id: 'mill', partId: 'p2' }, { id: 'keep', parentId: 'mill', levelMark: 6 }]
    const npcs = [{ id: 'mirela', locationId: 'keep' }, { id: 'tobin' }]
    const carried = [money('purse', { npcId: 'mirela' }), money('ring', { npcId: 'tobin', partId: 'p2' }), money('lost', { npcId: 'gone' })]
    const levels = storyLevels({ adventure: { startLevel: 1 }, parts, locations, treasures: carried, npcs })
    expect(levels.treasures.get('purse')?.level).toBe(6)
    // An NPC nowhere: the treasure's own Part, else the start.
    expect(levels.treasures.get('ring')?.level).toBe(4)
    expect(levels.treasures.get('lost')?.level).toBe(1)
    // Moving the NPC moves it.
    const moved = storyLevels({ adventure: { startLevel: 1 }, parts, locations, treasures: carried, npcs: [{ id: 'mirela', locationId: 'mill' }, { id: 'tobin' }] })
    expect(moved.treasures.get('purse')?.level).toBe(4)
    expect(treasurePart(carried[0], locations, [], [], npcs)).toBe('p2')
    expect(treasurePart(carried[1], locations, [], [], npcs)).toBe('p2')
  })
})
