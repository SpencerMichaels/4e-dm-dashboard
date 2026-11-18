import { describe, expect, it } from 'vitest'
import { ancestorsOf, canMoveInto, childrenOf, reparentOnDelete, treeRows } from './location-tree'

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

  it('lists events after the places beside them, and never moves anything into one', () => {
    const withEvent = [...town, { id: 'ambush', name: 'Ambush', parentId: 'saltmarsh', event: true }]
    expect(names(treeRows(withEvent))).toEqual(['Abbey ruins', 'Saltmarsh', '-Crypt', '--Room 2', '--Room 10', '-Old mill', '-Ambush'])
    expect(canMoveInto(withEvent, 'mill', 'ambush')).toBe(false)
  })

  it('moves a deleted place\'s contents up into its parent', () => {
    expect(reparentOnDelete(town, 'crypt').map(l => [l.id, l.parentId])).toEqual([['room10', 'saltmarsh'], ['room2', 'saltmarsh']])
    expect(reparentOnDelete(town, 'saltmarsh').map(l => [l.id, l.parentId])).toEqual([['crypt', undefined], ['mill', undefined]])
  })
})
