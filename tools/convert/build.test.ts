import { describe, it, expect } from 'vitest'
import { itemDescription, outgoing, parentsFirst } from './build'

describe('convert:build', () => {
  it('drops working fields, imports images and renames what the app named', () => {
    const ids = { root: 'R00t', 'part-2': 'p9', 'item-key': 'it7' }
    expect(outgoing({ id: 'mill', parentId: 'root', partId: 'part-2', _map: 'maps/mill.png', _pages: [7], description: 'Near [the town](location:root) and [Ann](npc:ann).' }, ids, { 'maps/mill.png': 'img1.png' }))
      .toEqual({ id: 'mill', parentId: 'R00t', partId: 'p9', mapImageId: 'img1.png', description: 'Near [the town](location:R00t) and [Ann](npc:ann).' })
    expect(outgoing({ id: 'part-2', name: 'Part Two' }, ids)).toEqual({ id: 'p9', name: 'Part Two' })
    expect(itemDescription(['One.', { type: 'heading', text: 'Two' }])).toEqual([{ type: 'text', text: 'One.' }, { type: 'heading', text: 'Two' }])
    expect(outgoing({ id: 'e1', where: ['root', 'mill'], _banner: 'img/missing.png' }, ids)).toEqual({ id: 'e1', where: ['R00t', 'mill'] })
    expect(outgoing({ id: 't1', item: { itemId: 'item-key' }, locationId: 'mill' }, ids)).toEqual({ id: 't1', item: { itemId: 'it7' }, locationId: 'mill' })
  })

  it('orders places parents first', () => {
    const order = parentsFirst([{ id: 'k12', parentId: 'farm' }, { id: 'farm', parentId: 'town' }, { id: 'town' }, { id: 'k1', parentId: 'farm' }]).map(p => p.id)
    expect(order).toEqual(['town', 'farm', 'k12', 'k1'])
  })
})
