import { describe, it, expect } from 'vitest'
import { adventureCall, linksIn, problemsOf, type AdventureDeps } from './adventure-tools'
import type { Adventure, EntityType } from '../../common/types'

/** An open adventure in memory, standing in for main's store and commands. */
function memory() {
  const db = new Map<string, Map<string, Record<string, any>>>()
  const table = (t: string) => db.get(t) ?? db.set(t, new Map()).get(t)!
  let adventure: Adventure | null = { id: 'adv', name: 'Test', systemId: 'dnd-4e', createdAt: 't0', lastOpenedAt: 't0', rootLocationId: 'root' }
  table('location').set('root', { id: 'root', name: 'Test', description: '', tags: [] })
  table('arc').set('arc1', { id: 'arc1', name: 'Arc 1', order: 0 })
  table('part').set('p1', { id: 'p1', arcId: 'arc1', name: '', order: 0 })
  let n = 0
  const calls: string[] = []
  const deps: AdventureDeps = {
    active: async () => adventure,
    list: async (t: EntityType) => [...table(t).values()],
    get: async (t, id) => table(t).get(id) ?? null,
    save: async (t, r) => { calls.push(`save ${t} ${r.id}`); const saved = t === 'location' && !r.parentId && r.id !== 'root' ? { ...r, parentId: 'root' } : r; table(t).set(r.id, saved); return saved },
    remove: async (t, id) => { calls.push(`delete ${t} ${id}`); table(t).delete(id) },
    update: async patch => (adventure = { ...adventure!, ...patch }),
    create: async name => (adventure = { id: 'new', name, systemId: 'dnd-4e', createdAt: 't', lastOpenedAt: 't' }),
    open: async id => id === 'adv' ? adventure : null,
    importImage: async path => `img-${path.split('/').pop()}`,
    partAdd: async (arcId, index) => { const p = { id: `p${++n + 1}`, arcId: arcId ?? 'arc1', name: '', order: index ?? 9 }; table('part').set(p.id, p); return p as any },
    partMove: async () => {}, partDelete: async id => { table('part').delete(id) }, arcDelete: async () => {},
    newId: () => `id${++n}`,
    now: () => 'now',
  }
  return { deps, table, calls, close: () => { adventure = null } }
}

describe('adventure tools', () => {
  it('creates records with what the dashboard starts them with, and reports dangling references', async () => {
    const m = memory()
    const r = await adventureCall(m.deps, 'save_records', { type: 'location', records: [
      { id: 'manor', name: 'Boroi Manor', keyPrefix: 'A' },
      { id: 'a8', name: 'Sitting Room', parentId: 'manor', key: '8', mapPos: { x: 0.5, y: 0.25 }, description: 'See [the cellar](location:nowhere).' },
    ] }) as any
    expect(r.saved.map((s: any) => s.id)).toEqual(['manor', 'a8'])
    expect(m.table('location').get('manor')).toMatchObject({ parentId: 'root', description: '', tags: [], createdAt: 'now', updatedAt: 'now' })
    expect(r.warnings).toEqual(['a8 (Sitting Room): description: link to no location nowhere'])
  })

  it('merges onto what is stored, null removing a field; replace keeps what main keeps', async () => {
    const m = memory()
    m.table('npc').set('n1', { id: 'n1', name: 'Anya', attitude: 'friendly', placeHistory: [{ placeId: 'x', at: 't' }], createdAt: 'c', updatedAt: 'u' })
    await adventureCall(m.deps, 'save_records', { type: 'npc', records: [{ id: 'n1', attitude: null, knownAs: 'the girl', placeHistory: [] }] })
    expect(m.table('npc').get('n1')).toEqual({ id: 'n1', name: 'Anya', knownAs: 'the girl', placeHistory: [{ placeId: 'x', at: 't' }], createdAt: 'c', updatedAt: 'now' })
    await adventureCall(m.deps, 'save_records', { type: 'npc', replace: true, records: [{ id: 'n1', name: 'Anya Boroi' }] })
    expect(m.table('npc').get('n1')).toEqual({ id: 'n1', name: 'Anya Boroi', placeHistory: [{ placeId: 'x', at: 't' }], createdAt: 'c', updatedAt: 'now' })
  })

  it('numbers new events in their Part, in the order given', async () => {
    const m = memory()
    m.table('event').set('e0', { id: 'e0', partId: 'p1', number: '3', name: 'Old', notes: '' })
    const r = await adventureCall(m.deps, 'save_records', { type: 'event', records: [{ name: 'Arrival', partId: 'p1' }, { name: 'Séance', partId: 'p1', where: ['root'] }] }) as any
    expect(r.saved.map((s: any) => s.number)).toEqual(['4', '5'])
    expect(r.warnings).toBeUndefined()
  })

  it('saves nothing when any record is refused', async () => {
    const m = memory()
    await expect(adventureCall(m.deps, 'save_records', { type: 'treasure', records: [
      { money: { text: '40 gp', gp: 40 }, locationId: 'root' },
      { money: { text: '10 gp', gp: 10 }, locationId: 'root', npcId: 'n1' },
    ] })).rejects.toThrow(/Nothing saved.*one holder at most/)
    expect(m.calls).toEqual([])
    await expect(adventureCall(m.deps, 'save_records', { type: 'part', records: [{ id: 'new-part', name: 'Part Two' }] })).rejects.toThrow(/part_add/)
    await expect(adventureCall(m.deps, 'save_records', { type: 'creature', records: [{ name: 'x' }] })).rejects.toThrow(/create_draft/)
    await expect(adventureCall(m.deps, 'save_records', { type: 'location', records: [{ id: '_x', name: 'x' }] })).rejects.toThrow(/id must be/)
  })

  it('checks what each type needs', () => {
    expect(problemsOf('quest', { name: 'Find the shard', kind: 'epic' })).toEqual(['kind must be minor, moderate or major'])
    expect(problemsOf('encounter', { name: '', locationId: 'a', eventId: 'b', targetLevel: 5 })).toEqual(['an encounter belongs to a place or an event, not both'])
    expect(problemsOf('level', { id: '4', level: 4 })).toEqual([])
    expect(problemsOf('location', { name: 'x', mapPos: { x: 2, y: 0 } })).toEqual(['mapPos must be {x, y} within 0-1 of its parent\'s map'])
    // A connection may end on a block: two blocks of one map are two ends.
    expect(problemsOf('connection', { a: 'map', aBlock: 'h1', b: 'map', bBlock: 'h2' })).toEqual([])
    expect(problemsOf('connection', { a: 'map', b: 'map' })).toEqual(['a and b must differ'])
    expect(linksIn('[A8](location:a8) and [Anya](npc:n1), [web](https://x.y)')).toEqual([{ kind: 'location', id: 'a8' }, { kind: 'npc', id: 'n1' }, { kind: 'https', id: '//x.y' }])
  })

  it('adds a Part through the story command, then names it', async () => {
    const m = memory()
    const p = await adventureCall(m.deps, 'part_add', { name: 'Through a Glass, Darkly', levelMark: 5 }) as any
    expect(m.table('part').get(p.id)).toMatchObject({ name: 'Through a Glass, Darkly', levelMark: 5, arcId: 'arc1' })
  })

  it('never deletes the root, and refuses Parts and Arcs in delete_records', async () => {
    const m = memory()
    await expect(adventureCall(m.deps, 'delete_records', { type: 'location', ids: ['root'] })).rejects.toThrow(/top level/)
    await expect(adventureCall(m.deps, 'delete_records', { type: 'part', ids: ['p1'] })).rejects.toThrow(/part_delete/)
    expect(await adventureCall(m.deps, 'delete_records', { type: 'location', ids: ['gone'] })).toEqual({ deleted: 0, missing: ['gone'] })
  })

  it('check_adventure lists dangling references, self links and doubled encounters', async () => {
    const m = memory()
    m.table('location').set('root', { ...m.table('location').get('root'), mapBlocks: [{ id: 'hall', squares: ['0: 0'] }] })
    m.table('connection').set('c1', { id: 'c1', a: 'root', aBlock: 'hall', b: 'root', bBlock: 'cellar' })
    m.table('event').set('e1', { id: 'e1', partId: 'p1', number: '1', name: 'Collapse', notes: 'See [Collapse](event:e1).', where: ['gone'] })
    m.table('encounter').set('x1', { id: 'x1', name: '', creatures: [], tags: [], locationId: 'root' })
    m.table('encounter').set('x2', { id: 'x2', name: '', creatures: [], tags: [], locationId: 'root' })
    const { problems } = await adventureCall(m.deps, 'check_adventure', {}) as { problems: string[] }
    expect(problems).toEqual([
      'event e1 (Collapse): where: no location gone',
      'event e1 (Collapse): notes: links to itself',
      'connection c1: bBlock: no block cellar on the map of root (it reads as that place)',
      'location root: 2 encounters (x1, x2); a place has one',
    ])
  })

  it('updates only the adventure\'s own fields, and needs an open adventure', async () => {
    const m = memory()
    expect(await adventureCall(m.deps, 'adventure_update', { startLevel: 4, partySize: 4, description: 'A town.' })).toMatchObject({ startLevel: 4, partySize: 4, description: 'A town.' })
    await expect(adventureCall(m.deps, 'adventure_update', { rootLocationId: 'x' })).rejects.toThrow(/sets name/)
    m.close()
    await expect(adventureCall(m.deps, 'records', { type: 'location' })).rejects.toThrow(/No adventure is open/)
    expect(await adventureCall(m.deps, 'adventure', {})).toEqual({ adventure: null })
  })
})
