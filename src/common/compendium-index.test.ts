import { describe, expect, it } from 'vitest'
import type { Item } from '@kit'
import { itemIndexRow } from './compendium-index'

describe('item index rows', () => {
  // Only what itemIndexRow reads.
  const item = (patch: Partial<Item>): Item => ({
    id: 'i1', name: 'Thing', category: 'item', level: 5, rarity: 'common', levels: [{ level: 5, price: 50 }],
    properties: [], powers: [], sources: [{ book: 'Fixture Guide' }], ...patch,
  } as unknown as Item)

  it('marks potions (itemType "Potion") for the DMG\'s potion guideline', () => {
    expect(itemIndexRow(item({ subtype: 'Consumable', itemType: 'Potion' })).potion).toBe(true)
    expect(itemIndexRow(item({ subtype: 'Consumable', itemType: 'Elixir' })).potion).toBeUndefined()
    expect(itemIndexRow(item({})).potion).toBeUndefined()
  })
})
