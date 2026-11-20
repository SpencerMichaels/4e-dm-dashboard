import { describe, expect, it } from 'vitest'
import { AREA_COLORS, areaNeighbours, colorAreas } from './area-colors'
import type { Cell } from './map-grid'

const rect = (c0: number, r0: number, w: number, h: number, k = 0): Cell[] =>
  Array.from({ length: w * h }, (_, i) => [c0 + (i % w), r0 + Math.floor(i / w), k] as Cell)

const legal = (areas: Map<string, Cell[]>, colors: Map<string, number>) => {
  for (const [id, near] of areaNeighbours(areas)) for (const n of near) if (colors.get(id) === colors.get(n)) return `${id} and ${n}`
  return null
}

describe('areaNeighbours', () => {
  it('counts an edge or a corner as touching, in the same lattice only', () => {
    const areas = new Map<string, Cell[]>([
      ['a', rect(0, 0, 2, 2)],
      ['edge', rect(2, 0, 1, 1)],
      ['corner', rect(2, 2, 1, 1)],
      ['apart', rect(4, 0, 1, 1)],
      ['region', rect(0, 0, 1, 1, 1)],
    ])
    const n = areaNeighbours(areas)
    expect([...n.get('a')!].sort()).toEqual(['corner', 'edge'])
    expect([...n.get('apart')!]).toEqual([])
    expect([...n.get('region')!]).toEqual([])
  })
})

describe('colorAreas', () => {
  // A dungeon of rooms on a 3 by 3 grid of 3-square rooms, every one touching its eight neighbours (edges and corners).
  const grid = () => new Map<string, Cell[]>(Array.from({ length: 9 }, (_, i) => [`r${i}`, rect((i % 3) * 3, Math.floor(i / 3) * 3, 3, 3)]))

  it('never gives touching areas (by edge or corner) the same colour', () => {
    const areas = grid()
    const colors = colorAreas(areas)
    expect(legal(areas, colors)).toBeNull()
    expect(colors.size).toBe(9)
    for (const c of colors.values()) expect(c).toBeGreaterThanOrEqual(0), expect(c).toBeLessThan(AREA_COLORS)
  })

  it('leaves out areas with no squares', () => {
    expect(colorAreas(new Map([['a', rect(0, 0, 1, 1)], ['empty', []]])).has('empty')).toBe(false)
  })

  it('keeps every colour under a small edit (a square moved from one room to its neighbour)', () => {
    const areas = grid()
    const before = colorAreas(areas)
    // r0 takes r1's square at (3, 0).
    areas.set('r0', [...areas.get('r0')!, [3, 0, 0]])
    areas.set('r1', areas.get('r1')!.filter(c => !(c[0] === 3 && c[1] === 0)))
    const after = colorAreas(areas, before)
    expect(after).toEqual(before)
  })

  it('a new area takes a colour free of its neighbours; an area whose colour became illegal changes, the rest stay', () => {
    const areas = new Map<string, Cell[]>([['a', rect(0, 0, 2, 2)], ['b', rect(5, 0, 2, 2)]])
    const before = new Map([['a', 3], ['b', 3]])
    expect(colorAreas(areas, before)).toEqual(before)
    // b grows into touching a: the larger keeps 3, the other changes.
    areas.set('b', rect(2, 0, 5, 2))
    const after = colorAreas(areas, before)
    expect(after.get('b')).toBe(3)
    expect(after.get('a')).not.toBe(3)
    areas.set('new', rect(0, 2, 7, 1))
    const more = colorAreas(areas, after)
    expect(more.get('a')).toBe(after.get('a'))
    expect(more.get('b')).toBe(3)
    expect(legal(areas, more)).toBeNull()
  })

  it('with more neighbours than colours, still colours every area', () => {
    const hub = rect(0, 0, 30, 1)
    const areas = new Map<string, Cell[]>([['hub', hub], ...Array.from({ length: 15 }, (_, i) => [`s${i}`, [[i * 2, 1, 0] as Cell]] as [string, Cell[]])])
    const colors = colorAreas(areas)
    expect(colors.size).toBe(16)
    for (const [id, near] of areaNeighbours(areas)) if (id !== 'hub') for (const n of near) if (n !== 'hub') expect(colors.get(id)).not.toBe(colors.get(n))
  })
})
