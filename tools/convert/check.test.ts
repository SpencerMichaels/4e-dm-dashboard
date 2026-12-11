import { describe, it, expect } from 'vitest'
import { checkContent } from './check'

describe('convert:check', () => {
  it('passes a sound content.json', () => {
    const { errors } = checkContent({
      root: { name: 'Testmoor', description: 'The [mill](location:mill).' },
      parts: [{ id: 'p1', name: 'One' }],
      locations: [{ id: 'mill', name: 'Mill', partId: 'p1', description: '> The wheel creaks.\n\nA moderate Perception check (DC 12) finds the ledger.' }],
      events: [{ id: 'e1', partId: 'p1', name: 'Arrival', notes: '', where: ['root'] }],
      encounters: [{ id: 'x1', eventId: 'e1', name: '', challenges: [{ challengeId: 'sc1' }] }],
      challenges: [{ id: 'sc1', name: 'Haggle', level: 3, complexity: 1, primarySkills: [{ skill: 'Diplomacy', dc: 'moderate', text: 'Talk the price down.' }] }],
    } as any)
    expect(errors).toEqual([])
  })

  it('finds what would break the build or the book', () => {
    const { errors, warnings } = checkContent({
      locations: [
        { id: 'mill', name: 'Mill', parentId: 'nowhere', description: '> The wheel creaks near [Ann](npc:ann).\n\nSee [the mill](location:mill). A DC 15 Perception check finds 40 gp.' },
        { id: 'mill', name: 'Again' },
      ],
      treasure: [{ id: 't1', locationId: 'mill', item: { itemId: 'gone' } }],
    } as any)
    expect(errors).toEqual([
      'locations: id mill twice',
      'locations mill (Mill): parentId names no location nowhere',
      'locations mill (Mill): link to no npc ann',
      'locations mill (Mill): links to itself',
      'locations mill (Mill): a link inside read-aloud ("The wheel creaks near [Ann](npc:ann)....")',
      'treasure t1: item names no item gone',
    ])
    expect(warnings).toEqual(['locations mill (Mill): PF number "DC 15 Perception"', '1 coin amounts in text: check each is a 4e value (converted by the treasure factor)'])
  })
})
