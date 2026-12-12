import { describe, expect, it } from 'vitest'
import { blockKey, mapAreas, mapFromRooms, matchBlocks, middlePoint, paintMap, paintedOnMap, placeFromBlock, revealAllOnMap, withBlocksRevealed } from './map-blocks'
import { cellKey, decodeSquares, encodeSquares, ownerOf, type Cell } from './map-grid'

const row = (r: number, c0: number, c1: number): Cell[] => Array.from({ length: c1 - c0 + 1 }, (_, i) => [c0 + i, r, 0])
const keys = (squares: string[] | undefined) => decodeSquares(squares).map(cellKey).sort()

describe('matchBlocks', () => {
  it('keeps a block\'s id and Hidden where the floor overlaps it most; new floor is a new hidden block; floor no longer found goes', () => {
    const before = [
      { id: 'hall', squares: encodeSquares(row(0, 0, 5)), revealed: true },
      { id: 'gone', squares: encodeSquares(row(9, 0, 1)), revealed: true },
    ]
    const out = matchBlocks(before, [row(0, 1, 6), row(4, 0, 2)])
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({ id: 'hall', squares: encodeSquares(row(0, 1, 6)), revealed: true })
    expect(out[1].id).not.toBe('gone')
    expect(out[1].revealed).toBeUndefined()
    expect(keys(out[1].squares)).toEqual(row(4, 0, 2).map(cellKey).sort())
  })

  it('one old block goes to the piece overlapping it most (a hall found split keeps its Hidden on its larger part)', () => {
    const out = matchBlocks([{ id: 'hall', squares: encodeSquares(row(0, 0, 9)), revealed: true }], [row(0, 0, 1), row(0, 3, 9)])
    expect(out.find(b => b.id === 'hall')?.squares).toEqual(encodeSquares(row(0, 3, 9)))
    expect(out.filter(b => b.revealed)).toHaveLength(1)
  })

  it('replaces the DM\'s painted blocks too, keeping their id and Hidden on the floor found again; no square is a room\'s and a block\'s', () => {
    const mine = { id: 'mine', squares: encodeSquares(row(2, 0, 3)), manual: true, revealed: true }
    const out = matchBlocks([mine], [row(2, 2, 6), row(3, 0, 2)], [cellKey([0, 3, 0])])
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({ id: 'mine', squares: encodeSquares(row(2, 2, 6)), revealed: true })
    expect(keys(out[1].squares)).toEqual(row(3, 1, 2).map(cellKey).sort())
    expect(out.every(b => !b.manual)).toBe(true)
  })

  it('a block deleted before is found again, a new hidden block', () => {
    const out = matchBlocks([], [row(0, 0, 9)])
    expect(out).toHaveLength(1)
    expect(out[0].revealed).toBeUndefined()
    expect(keys(out[0].squares)).toEqual(row(0, 0, 9).map(cellKey).sort())
  })
})

describe('mapFromRooms', () => {
  it('replaces every area: found again, no longer the DM\'s; none found or no pin, none; unchanged, left alone', () => {
    const places = [
      { id: 'same', area: { squares: encodeSquares(row(0, 0, 2)) } },
      { id: 'painted', area: { squares: encodeSquares(row(1, 0, 2)), manual: true } },
      { id: 'erased', area: { squares: [], manual: true } },
      { id: 'unpinned', area: { squares: encodeSquares(row(3, 0, 2)) } },
      { id: 'never' },
    ]
    const rooms = new Map<string, Cell[] | null>([['same', row(0, 0, 2)], ['painted', row(1, 0, 2)], ['erased', row(2, 0, 2)], ['never', null]])
    const out = mapFromRooms(places, rooms, [row(4, 0, 5)], [{ id: 'hall', squares: encodeSquares(row(4, 0, 1)), revealed: true, manual: true }])
    expect([...out.areas.keys()].sort()).toEqual(['erased', 'painted', 'unpinned'])
    expect(out.areas.get('painted')).toEqual(encodeSquares(row(1, 0, 2)))
    expect(out.areas.get('erased')).toEqual(encodeSquares(row(2, 0, 2)))
    expect(out.areas.get('unpinned')).toBeUndefined()
    expect(out.blocks).toEqual([{ id: 'hall', squares: encodeSquares(row(4, 0, 5)), revealed: true }])
    expect(out.found).toBe(4)
  })

  it('counts what the DM painted since the last Find rooms', () => {
    expect(paintedOnMap([{ area: { squares: [], manual: true } }, { area: { squares: ['0: 1'] } }, {}], [{ id: 'b', squares: ['1: 1'], manual: true }, { id: 'c', squares: ['2: 1'] }])).toEqual({ rooms: 1, blocks: 1 })
  })
})

describe('paintMap', () => {
  const places = [{ id: 'r1', area: { squares: encodeSquares(row(0, 0, 3)) } }]
  const blocks = [{ id: 'b1', squares: encodeSquares(row(1, 0, 3)) }, { id: 'b2', squares: encodeSquares(row(2, 0, 0)), revealed: true }]

  it('paints a block: it takes the squares from a room and becomes the DM\'s', () => {
    const out = paintMap(places, blocks, blockKey('b1'), row(0, 2, 3), true)
    expect(keys(out.places.get('r1')!.length ? encodeSquares(out.places.get('r1')!) : [])).toEqual(row(0, 0, 1).map(cellKey).sort())
    expect(out.blocks).toHaveLength(2)
    expect(out.blocks![0]).toMatchObject({ id: 'b1', manual: true })
    expect(keys(out.blocks![0].squares)).toEqual([...row(0, 2, 3), ...row(1, 0, 3)].map(cellKey).sort())
    expect(out.blocks![1]).toBe(blocks[1])
  })

  it('painting a room takes squares from blocks; a block left with none goes', () => {
    const out = paintMap(places, blocks, 'r1', [[0, 2, 0], [0, 1, 0]], true)
    expect(out.places.get('r1')).toHaveLength(6)
    expect(out.blocks!.map(b => b.id)).toEqual(['b1'])
    expect(out.blocks![0].manual).toBeUndefined()
    expect(keys(out.blocks![0].squares)).toEqual(row(1, 1, 3).map(cellKey).sort())
  })

  it('a new block from a stroke (its id not yet on the map), the DM\'s; taking squares off a block', () => {
    const out = paintMap(places, blocks, blockKey('new1'), [[5, 5, 0], [0, 1, 0]], true)
    expect(out.blocks!.map(b => b.id)).toEqual(['b1', 'b2', 'new1'])
    expect(out.blocks![2]).toMatchObject({ id: 'new1', manual: true })
    expect(keys(out.blocks![2].squares)).toEqual([cellKey([0, 1, 0]), cellKey([5, 5, 0])].sort())
    const off = paintMap(places, blocks, blockKey('b2'), [[0, 2, 0]], false)
    expect(off.blocks!.map(b => b.id)).toEqual(['b1'])
    expect(off.places.size).toBe(0)
    // Nothing changes: null.
    expect(paintMap(places, blocks, blockKey('new2'), [[9, 9, 0]], false).blocks).toBeNull()
  })

  it('erasing (no target) takes squares off whatever had them: rooms and blocks, the blocks the DM\'s, an emptied one gone', () => {
    const out = paintMap(places, blocks, null, [[3, 0, 0], [3, 1, 0], [0, 2, 0], [7, 7, 0]], false)
    expect(keys(encodeSquares(out.places.get('r1')!))).toEqual(row(0, 0, 2).map(cellKey).sort())
    expect(out.blocks!.map(b => b.id)).toEqual(['b1'])
    expect(out.blocks![0].manual).toBe(true)
    expect(keys(out.blocks![0].squares)).toEqual(row(1, 0, 2).map(cellKey).sort())
    expect(paintMap(places, blocks, null, [[9, 9, 0]], false)).toEqual({ places: new Map(), blocks: null })
  })

  it('ownerOf names a square\'s room or block, or none (empty)', () => {
    const areas = mapAreas(places, blocks)
    expect(ownerOf(areas, [1, 0, 0])).toBe('r1')
    expect(ownerOf(areas, [0, 2, 0])).toBe(blockKey('b2'))
    expect(ownerOf(areas, [0, 2, 1])).toBeNull()
  })
})

describe('Make a place', () => {
  it('gives the place the block\'s squares and Hidden, and a point at its middle square', () => {
    expect(placeFromBlock({ id: 'b', squares: ['0: 1..3'], revealed: true, manual: true })).toEqual({ area: { squares: ['0: 1..3'], manual: true }, revealed: true })
    expect(placeFromBlock({ id: 'b', squares: ['0: 1..3'] })).toEqual({ area: { squares: ['0: 1..3'] } })
    expect(middlePoint({ size: 10, x: 0, y: 0 }, row(0, 1, 3), 100, 50)).toEqual({ x: 0.25, y: 0.1 })
    expect(middlePoint({ size: 10, x: 0, y: 0 }, [], 100, 50)).toBeNull()
  })
})

describe('revealAllOnMap', () => {
  const locations = [
    { id: 'manor', name: 'Manor', parentId: 'root', revealed: true },
    { id: 'hall', name: 'Hall', parentId: 'manor', revealed: true },
    { id: 'study', name: 'Study', parentId: 'manor' },
    { id: 'cellar', name: 'Cellar', parentId: 'manor', revealed: true },
    { id: 'vault', name: 'Vault', parentId: 'cellar', revealed: true },
    { id: 'garden', name: 'Garden', parentId: 'root', revealed: true },
  ]
  const blocks = [{ id: 'b1', squares: ['0: 0'], revealed: true }, { id: 'b2', squares: ['1: 0'] }]

  it('hides the shown places directly on the map and its shown blocks; never the holder, its siblings or a sub-map\'s places', () => {
    const out = revealAllOnMap(locations, 'manor', blocks, false)
    expect(out.places).toEqual([{ id: 'cellar', revealed: true }, { id: 'hall', revealed: true }])
    expect(out.blocks).toEqual([{ id: 'b1', revealed: true }])
  })

  it('shows the hidden ones', () => {
    const out = revealAllOnMap(locations, 'manor', blocks, true)
    expect(out.places).toEqual([{ id: 'study', revealed: undefined }])
    expect(out.blocks).toEqual([{ id: 'b2', revealed: undefined }])
    expect(revealAllOnMap(locations, 'cellar', undefined, true)).toEqual({ places: [], blocks: [] })
  })

  it('sets and puts back blocks\' states, hidden stored as no field', () => {
    const hidden = withBlocksRevealed(blocks, new Map([['b1', false]]))
    expect(hidden[0]).toEqual({ id: 'b1', squares: ['0: 0'] })
    expect(hidden[1]).toBe(blocks[1])
    expect(withBlocksRevealed(hidden, new Map([['b1', true]]))[0]).toEqual(blocks[0])
  })
})
