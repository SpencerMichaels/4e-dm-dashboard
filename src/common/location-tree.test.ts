import { describe, expect, it } from 'vitest'
import { ancestorsOf, canMoveInto, childrenOf, hasPage, pageFor, parentOf, reparentOnDelete, rootOf, treeRows } from './location-tree'

const loc = (id: string, name: string, parentId?: string) => ({ id, name, parentId })
const town = [
  loc('saltmarsh', 'Saltmarsh'),
  loc('crypt', 'Crypt', 'saltmarsh'),
  loc('room10', 'Room 10', 'crypt'),
  loc('room2', 'Room 2', 'crypt'),
  loc('mill', 'Old mill', 'saltmarsh'),
  loc('wilds', 'Abbey ruins'),
]
const names = (rows: { location: { name: string }; depth: number }[]) => rows.map(r => `${'-'.repeat(r.depth)}${r.location.name}`)

describe('location tree', () => {
  it('lists each place under its parent, by name with numbers in order', () => {
    expect(names(treeRows(town))).toEqual(['Abbey ruins', 'Saltmarsh', '-Crypt', '--Room 2', '--Room 10', '-Old mill'])
    expect(treeRows(town).find(r => r.location.id === 'crypt')?.hasChildren).toBe(true)
  })

  it('hides a collapsed place\'s contents', () => {
    expect(names(treeRows(town, new Set(['crypt'])))).toEqual(['Abbey ruins', 'Saltmarsh', '-Crypt', '-Old mill'])
  })

  it('keeps what a search matches and the places that hold it, expanded', () => {
    expect(names(treeRows(town, new Set(['saltmarsh']), l => l.name === 'Room 2'))).toEqual(['Saltmarsh', '-Crypt', '--Room 2'])
  })

  it('treats a missing parent as the top level', () => {
    const rows = treeRows([loc('a', 'Lost', 'gone')])
    expect(names(rows)).toEqual(['Lost'])
    expect(childrenOf([loc('a', 'Lost', 'gone')], undefined).map(l => l.id)).toEqual(['a'])
  })

  it('still lists places caught in a parent loop', () => {
    const rows = treeRows([loc('a', 'A', 'b'), loc('b', 'B', 'a')])
    expect(rows.map(r => r.location.id).sort()).toEqual(['a', 'b'])
    expect(ancestorsOf([loc('a', 'A', 'b'), loc('b', 'B', 'a')], 'a').map(l => l.id)).toEqual(['b'])
  })

  it('gives the path outermost first', () => {
    expect(ancestorsOf(town, 'room2').map(l => l.id)).toEqual(['saltmarsh', 'crypt'])
    expect(ancestorsOf(town, 'saltmarsh')).toEqual([])
  })

  it('never moves a place into itself or a place inside it', () => {
    expect(canMoveInto(town, 'saltmarsh', 'room2')).toBe(false)
    expect(canMoveInto(town, 'crypt', 'crypt')).toBe(false)
    expect(canMoveInto(town, 'mill', 'crypt')).toBe(true)
    expect(canMoveInto(town, 'crypt', undefined)).toBe(true)
  })

  it('moves a deleted place\'s contents up into its parent', () => {
    expect(reparentOnDelete(town, 'crypt').map(l => [l.id, l.parentId])).toEqual([['room10', 'saltmarsh'], ['room2', 'saltmarsh']])
    expect(reparentOnDelete(town, 'saltmarsh').map(l => [l.id, l.parentId])).toEqual([['crypt', undefined], ['mill', undefined]])
  })

  it('has the adventure\'s root at the top: every path starts at it, and deleting a place in it moves its contents into it', () => {
    // The root (the setting) holds the town and the ruins.
    const world = [loc('karpad', 'Karpad'), ...town.map(l => l.parentId ? l : { ...l, parentId: 'karpad' })]
    expect(rootOf(world, 'karpad')?.name).toBe('Karpad')
    expect(rootOf(world, 'gone')).toBeUndefined()
    expect(rootOf(world, undefined)).toBeUndefined()
    expect(parentOf(world, world[0])).toBeUndefined()
    expect(childrenOf(world, undefined).map(l => l.id)).toEqual(['karpad'])
    expect(childrenOf(world, 'karpad').map(l => l.id)).toEqual(['wilds', 'saltmarsh'])
    expect(ancestorsOf(world, 'room2').map(l => l.id)).toEqual(['karpad', 'saltmarsh', 'crypt'])
    expect(ancestorsOf(world, 'karpad')).toEqual([])
    expect(names(treeRows(world))).toEqual(['Karpad', '-Abbey ruins', '-Saltmarsh', '--Crypt', '---Room 2', '---Room 10', '--Old mill'])
    expect(reparentOnDelete(world, 'saltmarsh').map(l => [l.id, l.parentId])).toEqual([['crypt', 'karpad'], ['mill', 'karpad']])
  })

  it('gives a page only to containers: the root, a place with a map or with places inside it', () => {
    const world = [
      loc('karpad', 'Karpad'),
      { ...loc('manor', 'Boroi Manor', 'karpad'), mapImageId: 'img' },
      loc('shrine', 'Shrine', 'manor'),
      loc('cellar', 'Cellar', 'manor'),
      loc('vault', 'Vault', 'cellar'),
      { ...loc('chapel', 'Chapel', 'karpad'), mapSketch: true },
      loc('well', 'Well', 'karpad'),
    ]
    const page = (id: string) => world.find(l => l.id === id)!
    expect(world.filter(l => hasPage(world, l)).map(l => l.id)).toEqual(['karpad', 'manor', 'cellar', 'chapel'])
    expect(pageFor(world, 'karpad')).toEqual({ pageId: 'karpad' })
    expect(pageFor(world, 'manor')).toEqual({ pageId: 'manor' })
    expect(pageFor(world, 'chapel')).toEqual({ pageId: 'chapel' })
    expect(pageFor(world, 'shrine')).toEqual({ pageId: 'manor', selectId: 'shrine' })
    expect(pageFor(world, 'vault')).toEqual({ pageId: 'cellar', selectId: 'vault' })
    expect(pageFor(world, 'well')).toEqual({ pageId: 'karpad', selectId: 'well' })
    expect(pageFor(world, 'gone')).toBeUndefined()
    // A root with nothing in it, or an orphan, still has its page.
    expect(hasPage([loc('only', 'Only')], loc('only', 'Only'))).toBe(true)
    expect(hasPage(world, page('well'))).toBe(false)
  })
})
