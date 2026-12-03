import { describe, expect, it } from 'vitest'
import { deriveTabs, arrivalEvent, withPlaceTab, withoutTab, livePins, noteExists, togglePin, unpin, withRecent, withNote, RECENT_NOTES, type PlayNote, groupHistory, groupsOf, mapHolder, sameTabs, tabCast, tabEvents, tabName, tabNearby, withVisit, revealedByMove, withoutArrivedPlace, HISTORY_LENGTH, type PlayTabRecord } from './play'

const at = '2026-11-30T00:00:00.000Z'
const loc = (id: string, parentId?: string, extra: Record<string, unknown> = {}) => ({ id, name: id[0].toUpperCase() + id.slice(1), parentId, description: '', tags: [], createdAt: at, updatedAt: at, ...extra })
// The town (root, with a map, letter T) holds the inn (T1, with its own map, letter I) and the docks (T2); the inn holds the hall (I1) and the cellar (I2).
const locations = [
  loc('town', undefined, { mapImageId: 'town.png', keyPrefix: 'T' }),
  loc('inn', 'town', { key: '1', mapImageId: 'inn.png', keyPrefix: 'I' }),
  loc('docks', 'town', { key: '2' }),
  loc('hall', 'inn', { key: '1' }),
  loc('cellar', 'inn', { key: '2' }),
  loc('chapel', 'town', { key: '3' }),
]
const pc = (id: string, locationId?: string) => ({ id, name: id[0].toUpperCase() + id.slice(1), locationId })
let n = 0
const newId = () => `new${++n}`

describe('groupsOf', () => {
  it('groups the PCs by place, in party order, PCs with none at the top level', () => {
    expect(groupsOf([pc('a', 'inn'), pc('b', 'docks'), pc('c', 'inn'), pc('d'), pc('e', 'gone')], locations, 'town')).toEqual([
      { placeId: 'inn', pcs: ['a', 'c'] }, { placeId: 'docks', pcs: ['b'] }, { placeId: 'town', pcs: ['d', 'e'] },
    ])
  })
})

describe('deriveTabs', () => {
  const together: PlayTabRecord = { id: 't1', pcs: ['a', 'b', 'c'], placeId: 'inn', pulled: ['ev'], cast: ['npc'] }

  it('one tab while the party is together; a first load opens nothing', () => {
    const r = deriveTabs([{ placeId: 'inn', pcs: ['a', 'b'] }], [], 'town', () => 'first')
    expect(r.tabs).toEqual([{ id: 'first', pcs: ['a', 'b'], placeId: 'inn' }])
    expect(r.opened).toEqual([])
  })

  it('moving some PCs opens a tab for them; the PCs who stay keep the tab and what it holds', () => {
    const r = deriveTabs([{ placeId: 'inn', pcs: ['b', 'c'] }, { placeId: 'docks', pcs: ['a'] }], [together], 'town', () => 'split')
    expect(r.tabs).toEqual([{ ...together, pcs: ['b', 'c'] }, { id: 'split', pcs: ['a'], placeId: 'docks' }])
    expect(r.opened).toEqual(['split'])
  })

  it('moving most of the group still leaves the tab with those who stay', () => {
    const r = deriveTabs([{ placeId: 'inn', pcs: ['c'] }, { placeId: 'docks', pcs: ['a', 'b'] }], [together], 'town', () => 'moved')
    expect(r.tabs.map(t => [t.id, t.pcs])).toEqual([['t1', ['c']], ['moved', ['a', 'b']]])
  })

  it('a group moving together takes its tab along', () => {
    const r = deriveTabs([{ placeId: 'docks', pcs: ['a', 'b', 'c'] }], [together], 'town', newId)
    expect(r.tabs).toEqual([{ ...together, placeId: 'docks' }])
    expect(r.opened).toEqual([])
  })

  it('PCs rejoining another group close their tab, which leaves focus to the tab holding them', () => {
    const before: PlayTabRecord[] = [{ id: 't1', pcs: ['b', 'c'], placeId: 'inn' }, { id: 't2', pcs: ['a'], placeId: 'docks', pulled: ['x'] }]
    const r = deriveTabs([{ placeId: 'inn', pcs: ['a', 'b', 'c'] }], before, 'town', newId)
    expect(r.tabs.map(t => t.id)).toEqual(['t1'])
    expect(r.heirs).toEqual({ t2: 't1' })
    // The same, the other way round: the inn's group joins the docks.
    const r2 = deriveTabs([{ placeId: 'docks', pcs: ['a', 'b', 'c'] }], before, 'town', newId)
    expect(r2.tabs.map(t => [t.id, t.pulled])).toEqual([['t2', ['x']]])
    expect(r2.heirs).toEqual({ t1: 't2' })
  })

  it('keeps ids across a reshuffle: each tab to the group that stayed at its place', () => {
    const before: PlayTabRecord[] = [{ id: 't1', pcs: ['a', 'b'], placeId: 'inn' }, { id: 't2', pcs: ['c', 'd'], placeId: 'docks' }]
    // b goes to the docks, d to the inn.
    const r = deriveTabs([{ placeId: 'inn', pcs: ['a', 'd'] }, { placeId: 'docks', pcs: ['b', 'c'] }], before, 'town', newId)
    expect(r.tabs.map(t => [t.id, t.placeId, t.pcs])).toEqual([['t1', 'inn', ['a', 'd']], ['t2', 'docks', ['b', 'c']]])
  })

  it('a tab with no PCs (none active) gives way to the first group, opening nothing', () => {
    const none = deriveTabs([], [], 'town', () => 'empty')
    expect(none.tabs).toEqual([{ id: 'empty', pcs: [], placeId: 'town' }])
    const r = deriveTabs([{ placeId: 'inn', pcs: ['a'] }], none.tabs, 'town', () => 'g')
    expect(r.opened).toEqual([])
    expect(r.tabs.map(t => t.pcs)).toEqual([['a']])
  })

  it('compares saved tabs by what they say', () => {
    expect(sameTabs([together], [{ ...together }])).toBe(true)
    expect(sameTabs([together], [{ ...together, cast: [] }])).toBe(false)
    expect(sameTabs([{ id: 'x', pcs: [], placeId: 'p' }], [{ id: 'x', pcs: [], placeId: 'p', pulled: [] }])).toBe(true)
  })
})


describe('tabs with no PCs', () => {
  const party: PlayTabRecord = { id: 'p', pcs: ['a', 'b'], placeId: 'inn', pulled: ['e1'], cast: ['n1'] }
  const mill: PlayTabRecord = { id: 'm', pcs: [], placeId: 'docks', noPcs: true, pulled: ['e2', 'e1'], cast: ['n2'] }

  it('opens one on a place, or finds the tab already there', () => {
    const r = withPlaceTab([party], 'docks', () => 'm')
    expect(r).toEqual({ tabs: [party, { id: 'm', pcs: [], placeId: 'docks', noPcs: true }], id: 'm', created: true })
    expect(withPlaceTab(r.tabs, 'docks', () => 'other')).toMatchObject({ id: 'm', created: false })
    expect(withPlaceTab([party], 'inn', () => 'other')).toMatchObject({ id: 'p', created: false, tabs: [party] })
  })

  it('stays, with its id, while no PCs come; the party tab is untouched', () => {
    const r = deriveTabs([{ placeId: 'inn', pcs: ['a', 'b'] }], [party, mill], 'town', newId)
    expect(r.tabs).toEqual([party, mill])
    expect(r).toMatchObject({ opened: [], heirs: {}, merged: {} })
    // With no active PCs: the tab for nobody at the top level, beside it.
    expect(deriveTabs([], [party, mill], 'town', newId).tabs.map(t => [t.id, t.placeId, !!t.noPcs])).toEqual([['p', 'town', false], ['m', 'docks', true]])
  })

  it('closes by its id; a tab with PCs never does', () => {
    expect(withoutTab([party, mill], 'm')).toEqual([party])
    expect(withoutTab([party, mill], 'p')).toEqual([party, mill])
  })

  it('PCs moving to its place join it: it keeps its id and what it holds, and gets focus', () => {
    const r = deriveTabs([{ placeId: 'inn', pcs: ['a'] }, { placeId: 'docks', pcs: ['b'] }], [party, mill], 'town', newId)
    expect(r.tabs).toEqual([{ ...party, pcs: ['a'] }, { id: 'm', pcs: ['b'], placeId: 'docks', pulled: ['e2', 'e1'], cast: ['n2'] }])
    expect(r.opened).toEqual(['m'])
    expect(r.merged).toEqual({})
  })

  it('a whole group arriving merges it into the PCs\' tab: its id wins, pulled events and cast of both', () => {
    const r = deriveTabs([{ placeId: 'docks', pcs: ['a', 'b'] }], [party, mill], 'town', newId)
    expect(r.tabs).toEqual([{ id: 'p', pcs: ['a', 'b'], placeId: 'docks', pulled: ['e1', 'e2'], cast: ['n1', 'n2'] }])
    expect(r.merged).toEqual({ m: 'p' })
    expect(r.heirs).toEqual({ m: 'p' })
    expect(r.opened).toEqual([])
  })

  it('keeps every id stable across moves', () => {
    const ids = (ts: PlayTabRecord[]) => ts.map(t => t.id)
    let tabs = [party, mill]
    tabs = deriveTabs([{ placeId: 'inn', pcs: ['a'] }, { placeId: 'chapel', pcs: ['b'] }], tabs, 'town', () => 'c').tabs
    expect(ids(tabs)).toEqual(['p', 'm', 'c'])
    tabs = deriveTabs([{ placeId: 'inn', pcs: ['a'] }, { placeId: 'docks', pcs: ['b'] }], tabs, 'town', () => 'never').tabs
    // b's tab took him to the docks, where the tab with no PCs merges into it.
    expect(ids(tabs)).toEqual(['p', 'c'])
    expect(tabs[1]).toMatchObject({ placeId: 'docks', pcs: ['b'], pulled: ['e2', 'e1'] })
    expect(sameTabs([mill], [{ ...mill, noPcs: undefined }])).toBe(false)
  })
})

describe('arriving', () => {
  const ev = (id: string, where?: string[], done?: boolean) => ({ id, where, done })

  it('arriving opens the one event there not done; with two, none', () => {
    const events = [ev('a', ['docks']), ev('b', ['docks'], true), ev('c', ['hall']), ev('d', ['inn'])]
    expect(arrivalEvent(events, 'docks', locations)?.id).toBe('a')
    expect(arrivalEvent(events, 'chapel', locations)).toBeUndefined()
    expect(arrivalEvent([...events, ev('e', ['docks', 'inn'])], 'docks', locations)).toBeUndefined()
    // Only events here, not those inside.
    expect(arrivalEvent(events, 'inn', locations)?.id).toBe('d')
  })
})
describe('tabName', () => {
  it('names the group and its place as a reference', () => {
    expect(tabName({ pcs: ['a', 'b'], placeId: 'hall' }, [pc('a'), pc('b')], locations)).toBe('A, B · Hall (I1)')
    expect(tabName({ pcs: [], placeId: 'town' }, [], locations)).toBe('Town')
  })
})

describe('location history', () => {
  it('a move puts the place left first, each place once, kept short', () => {
    let h = withVisit(undefined, 'inn', 'docks', '1')
    h = withVisit(h, 'docks', 'chapel', '2')
    h = withVisit(h, 'chapel', 'inn', '3')
    h = withVisit(h, 'inn', 'docks', '4')
    expect(h?.map(v => v.locationId)).toEqual(['inn', 'chapel', 'docks'])
    expect(withVisit(h, 'docks', 'docks', '5')).toEqual(h)
    expect(withVisit(undefined, undefined, 'inn', '5')).toBeUndefined()
    let long = undefined as ReturnType<typeof withVisit>
    for (let i = 0; i < 30; i++) long = withVisit(long, `p${i}`, `p${i + 1}`, String(i).padStart(2, '0'))
    expect(long).toHaveLength(HISTORY_LENGTH)
  })

  it("a group's history merges its PCs', newest first, without where it is and places gone", () => {
    const a = { placeHistory: [{ locationId: 'docks', left: '3' }, { locationId: 'chapel', left: '1' }] }
    const b = { placeHistory: [{ locationId: 'gone', left: '4' }, { locationId: 'inn', left: '2' }, { locationId: 'docks', left: '0' }] }
    expect(groupHistory([a, b], locations, 'inn')).toEqual([{ placeId: 'docks' }, { placeId: 'chapel' }])
    expect(groupHistory([a, b], locations, 'hall')).toEqual([{ placeId: 'docks' }, { placeId: 'inn' }, { placeId: 'chapel' }])
  })
})

describe('tabEvents', () => {
  const ev = (id: string, where: string[] | undefined, number: string, extra: Record<string, unknown> = {}) => ({ id, where, number, name: id, notes: '', partId: 'p1', ...extra })
  const parts = [{ id: 'p1', order: 0 }]
  it('lists what happens here and what was pulled in, never the events of places inside unless Nearby says so', () => {
    const events = [ev('meet', ['inn'], '2'), ev('fight', ['cellar'], '1'), ev('far', ['docks'], '3'), ev('free', undefined, '4'), ev('toast', ['inn'], '1')]
    const rows = tabEvents(events, { locations, placeId: 'inn', pulled: ['free', 'meet', 'gone'], parts })
    expect(rows.map(r => [r.event.id, r.band, r.pulled])).toEqual([['toast', 'here', false], ['meet', 'here', false], ['free', 'pulled', true]])
  })
  it('bands Here, Pulled in, Next, Nearby; each event once, in its strongest; story order within a band', () => {
    const events = [
      ev('meet', ['inn'], '5'), ev('fight', ['cellar'], '1'), ev('deep', ['vault'], '2'), ev('dock', ['docks'], '3'),
      ev('after', ['chapel'], '6'), ev('before', undefined, '0'), ev('open', ['far'], '9'), ev('fromOpen', undefined, '8'),
      ev('pulledAndNear', ['docks'], '4'),
    ]
    const nested = [...locations, loc('vault', 'cellar', { key: '1' }), loc('far', 'town', { key: '4' })]
    const rows = tabEvents(events, {
      locations: nested, placeId: 'inn', pulled: ['pulledAndNear'], open: 'open',
      links: [{ a: 'meet', b: 'after' }, { a: 'before', b: 'meet' }, { a: 'open', b: 'fromOpen' }, { a: 'after', b: 'far2' }],
      nearby: [{ id: 'docks', kind: 'connection' }, { id: 'cellar', kind: 'inside' }, { id: 'chapel', kind: 'map' }],
      parts,
    })
    expect(rows.map(r => [r.event.id, r.band, r.at, r.atKind])).toEqual([
      ['meet', 'here', undefined, undefined],
      ['pulledAndNear', 'pulled', undefined, undefined],
      // Linked to an event here (either way) or to the one open in Notes; "after" is also Nearby, Next wins.
      ['before', 'next', undefined, undefined],
      ['after', 'next', undefined, undefined],
      ['fromOpen', 'next', undefined, undefined],
      // At a Nearby place (a connection, a place directly inside); the vault, inside the cellar, is not near.
      ['fight', 'nearby', 'cellar', 'inside'],
      ['dock', 'nearby', 'docks', 'connection'],
    ])
  })
})

describe('tabEvents: Around', () => {
  const ev = (id: string, where: string[] | undefined, number: string) => ({ id, where, number, name: id, notes: '', partId: 'p1' })
  const parts = [{ id: 'p1', order: 0 }]
  // The town (root) holds the manor, which holds its west wing, which holds the study.
  const nested = [...locations, loc('manor', 'town', { key: '5' }), loc('wing', 'manor', { key: '1' }), loc('study', 'wing', { key: '1' })]
  it('lists the events of places holding this one (nearest first), not the top level, after Here and Pulled in, before Next', () => {
    const events = [
      ev('haunt', ['manor'], '1'), ev('draft', ['wing'], '2'), ev('town', ['town'], '3'), ev('read', ['study'], '4'),
      ev('pulled', ['manor'], '5'), ev('after', undefined, '6'), ev('both', ['wing', 'study'], '7'),
    ]
    const rows = tabEvents(events, {
      locations: nested, placeId: 'study', rootId: 'town', pulled: ['pulled'], links: [{ a: 'read', b: 'after' }, { a: 'read', b: 'haunt' }], parts,
    })
    expect(rows.map(r => [r.event.id, r.band, r.at])).toEqual([
      ['read', 'here', undefined],
      ['both', 'here', undefined],
      ['pulled', 'pulled', undefined],
      // Two levels up too; Around wins over Next.
      ['haunt', 'around', 'manor'],
      ['draft', 'around', 'wing'],
      ['after', 'next', undefined],
    ])
  })
  it('a place at the top level has no Around', () => {
    const rows = tabEvents([ev('town', ['town'], '1')], { locations: nested, placeId: 'manor', rootId: 'town', parts })
    expect(rows).toEqual([])
  })
})

describe('tabCast', () => {
  const npcs = [
    { id: 'host', name: 'Host', locationId: 'inn' },
    { id: 'cook', name: 'Cook', locationId: 'cellar' },
    { id: 'spy', name: 'Spy', locationId: 'docks' },
    { id: 'priest', name: 'Priest', locationId: 'chapel' },
  ]
  it('lists the NPCs here (never those of places inside), those linked and fighting, the added, then the creatures and PCs, each NPC once', () => {
    const rows = tabCast({
      placeId: 'inn', locations, npcs,
      placeNotes: 'The [Host](npc:host) and [Spy](npc:spy) talk.',
      events: [{ id: 'meet', number: '2', name: 'Meeting', notes: 'With [Priest](npc:priest).' }],
      encounters: [{ id: 'e1', creatures: [{ npcId: 'spy', count: 1 }, { count: 3 }] }],
      pcs: ['a'], added: ['priest', 'nobody'],
    })
    // Each with its strongest reason only: none for those here, Mentioned, Encounter, Added; the cook (in the
    // cellar, inside the inn) is not here.
    expect(rows).toEqual([
      { kind: 'npc', id: 'host', why: '', added: false },
      { kind: 'npc', id: 'spy', why: 'Mentioned', added: false },
      { kind: 'npc', id: 'priest', why: 'Mentioned', added: true },
      { kind: 'creature', encounterId: 'e1', index: 1, count: 3, why: 'Encounter' },
      { kind: 'pc', id: 'a', why: 'This group' },
    ])
  })
  it('puts the group\'s companions after its PCs, in their own band, whatever else names them', () => {
    const rows = tabCast({
      placeId: 'inn', locations, placeNotes: '', events: [], encounters: [], pcs: ['a'], pcNames: { a: 'Vela' }, added: ['orryn'],
      npcs: [...npcs, { id: 'orryn', name: 'Orryn', locationId: 'inn', with: 'a' }, { id: 'fido', name: 'Fido', locationId: 'docks', with: 'b' },
        { id: 'ghost', name: 'Ghost', locationId: 'inn', with: 'a', dead: true }],
    })
    expect(rows.filter(r => r.kind === 'npc').map(r => r.id)).toEqual(['host', 'ghost', 'orryn'])
    expect(rows[rows.length - 1]).toEqual({ kind: 'npc', id: 'orryn', why: 'With Vela', added: true, companion: true })
  })
})

describe('tabNearby', () => {
  const connections = [{ id: 'c1', a: 'inn', b: 'chapel', label: 'the lane', createdAt: at, updatedAt: at }, { id: 'c2', a: 'docks', b: 'inn', secret: true, createdAt: at, updatedAt: at }]
  it('came from first, then connections, inside, linked, the cast\'s places and the same map, each place once', () => {
    const rows = tabNearby({
      placeId: 'inn', locations, connections, history: ['docks', 'chapel'],
      notes: [{ text: 'Go to the [Hall](location:hall) or [Chapel](location:chapel).' }],
      castNpcs: [{ name: 'Priest', locationId: 'chapel' }],
    })
    expect(rows.map(r => [r.id, r.kind, r.why])).toEqual([
      ['docks', 'came-from', ['Came from', 'Secret way', 'Same map']],
      ['chapel', 'connection', ['Connected via the lane', "In this place's notes", 'Priest is there', 'Same map']],
      ['hall', 'inside', ['Inside', "In this place's notes"]],
      ['cellar', 'inside', ['Inside']],
    ])
  })
  it('says where a link is: the place\'s notes, or the event (the first and "+N")', () => {
    const rows = tabNearby({
      placeId: 'hall', locations, connections: [], history: [], castNpcs: [],
      notes: [
        { text: 'Doors to the [Chapel](location:chapel).' },
        { text: 'Through the mirror to the [Docks](location:docks).', event: 'Entering the Mirror' },
        { text: 'The [Docks](location:docks) again, and the [Chapel](location:chapel).', event: 'The Bell' },
        { text: 'More of the [Docks](location:docks).', event: 'Low Tide' },
      ],
    })
    expect(rows.filter(r => r.kind === 'linked').map(r => [r.id, r.why])).toEqual([
      ['chapel', ["In this place's notes", 'In The Bell']],
      ['docks', ['In Entering the Mirror +2']],
    ])
  })
  it('never lists the place itself, and the top level has no neighbours', () => {
    expect(tabNearby({ placeId: 'town', locations, connections: [], history: ['town'], notes: [], castNpcs: [] }).map(r => r.id)).toEqual(['inn', 'docks', 'chapel'])
  })
})

describe('withoutArrivedPlace', () => {
  it('drops the place arrived at, opened for reference, and keeps everything else', () => {
    const notes = [{ kind: 'event' as const, id: 'meet' }, { kind: 'place' as const, id: 'docks' }, { kind: 'npc' as const, id: 'docks' }, { kind: 'place' as const, id: 'chapel' }, { kind: 'place' as const, id: 'docks' }]
    expect(withoutArrivedPlace(notes, 'docks')).toEqual([{ kind: 'event', id: 'meet' }, { kind: 'npc', id: 'docks' }, { kind: 'place', id: 'chapel' }])
    expect(withoutArrivedPlace(notes, 'inn')).toEqual(notes)
  })
})

describe('mapHolder', () => {
  it('its own map, else the map holding it with it (or the place holding it) selected', () => {
    expect(mapHolder(locations, 'inn')).toEqual({ holderId: 'inn' })
    expect(mapHolder(locations, 'hall')).toEqual({ holderId: 'inn', selectId: 'hall' })
    expect(mapHolder(locations, 'docks')).toEqual({ holderId: 'town', selectId: 'docks' })
    const deep = [...locations, loc('barrel', 'cellar')]
    expect(mapHolder(deep, 'barrel')).toEqual({ holderId: 'inn', selectId: 'cellar' })
  })
})

describe('pinned notes', () => {
  const world = {
    events: [{ id: 'ev' }], npcs: [{ id: 'maud' }], locations: [{ id: 'inn' }], pcs: [{ id: 'vela' }],
    encounters: [{ id: 'fight', creatures: [{}, {}] }],
  }
  it('pins at the end, and unpins what is pinned', () => {
    const one = togglePin(undefined, { kind: 'npc', id: 'maud' })
    const two = togglePin(one, { kind: 'event', id: 'ev' })
    expect(two).toEqual([{ kind: 'npc', id: 'maud' }, { kind: 'event', id: 'ev' }])
    expect(togglePin(two, { kind: 'npc', id: 'maud' })).toEqual([{ kind: 'event', id: 'ev' }])
    expect(unpin(two, { kind: 'event', id: 'ev' })).toEqual([{ kind: 'npc', id: 'maud' }])
    // The same id of another kind is another note.
    expect(togglePin(two, { kind: 'place', id: 'maud' })).toHaveLength(3)
  })
  it('drops the pins of deleted things', () => {
    const pins = [
      { kind: 'npc', id: 'maud' }, { kind: 'npc', id: 'gone' }, { kind: 'event', id: 'ev' }, { kind: 'place', id: 'inn' }, { kind: 'pc', id: 'vela' },
      { kind: 'creature', id: 'fight:1' }, { kind: 'creature', id: 'fight:2' }, { kind: 'creature', id: 'nofight:0' }, { kind: 'place', id: 'ev' },
    ] as const
    expect(livePins(pins as unknown as PlayNote[], world).map(p => `${p.kind}:${p.id}`)).toEqual(['npc:maud', 'event:ev', 'place:inn', 'pc:vela', 'creature:fight:1'])
    expect(noteExists({ kind: 'creature', id: 'fight:0' }, world)).toBe(true)
    expect(livePins(undefined, world)).toEqual([])
  })
  it('keeps recently viewed notes newest first, each once, a few', () => {
    let recent: PlayNote[] = []
    for (const id of ['a', 'b', 'a']) recent = withRecent(recent, { kind: 'npc', id })
    expect(recent.map(r => r.id)).toEqual(['a', 'b'])
    for (let i = 0; i < 20; i++) recent = withRecent(recent, { kind: 'event', id: `e${i}` })
    expect(recent).toHaveLength(RECENT_NOTES)
    expect(recent[0]).toEqual({ kind: 'event', id: 'e19' })
  })
})

describe('withNote', () => {
  const ev = (id: string): PlayNote => ({ kind: 'event', id })
  it('pushes a preview over a note opened otherwise, then replaces it with the next preview', () => {
    let s = withNote([ev('a')], false, ev('b'), true)
    expect(s).toEqual({ notes: [ev('a'), ev('b')], preview: true })
    s = withNote(s.notes, s.preview, { kind: 'npc', id: 'c' }, true)
    s = withNote(s.notes, s.preview, ev('d'), true)
    expect(s).toEqual({ notes: [ev('a'), ev('d')], preview: true })
  })
  it('pushes anything not a preview, even over a preview', () => {
    expect(withNote([ev('a'), ev('b')], true, ev('c'), false)).toEqual({ notes: [ev('a'), ev('b'), ev('c')], preview: false })
  })
  it('keeps the same note one, a deliberate open ending its preview', () => {
    expect(withNote([ev('a')], false, ev('a'), true)).toEqual({ notes: [ev('a')], preview: false })
    expect(withNote([ev('a')], true, ev('a'), true)).toEqual({ notes: [ev('a')], preview: true })
    expect(withNote([ev('a')], true, ev('a'), false)).toEqual({ notes: [ev('a')], preview: false })
  })
  it('a preview of the note under a preview goes back to it', () => {
    expect(withNote([ev('a'), ev('b')], true, ev('a'), true)).toEqual({ notes: [ev('a')], preview: false })
  })
  it('starts a stack with a preview', () => {
    expect(withNote([], false, ev('a'), true)).toEqual({ notes: [ev('a')], preview: true })
  })
})

describe('revealedByMove', () => {
  it('reveals the place an active PC moved to and every place holding it, never the root', () => {
    expect(revealedByMove(locations, [{ locationId: 'cellar' }], 'town').map(l => [l.id, (l as { revealed?: boolean }).revealed])).toEqual([['inn', true], ['cellar', true]])
    expect(revealedByMove(locations, [{ locationId: 'town' }], 'town')).toEqual([])
  })
  it('leaves out what is already revealed, so it is idempotent', () => {
    const shown = locations.map(l => l.id === 'inn' ? { ...l, revealed: true } : l)
    expect(revealedByMove(shown, [{ locationId: 'cellar', active: true }], 'town').map(l => l.id)).toEqual(['cellar'])
    const after = shown.map(l => l.id === 'cellar' ? { ...l, revealed: true } : l)
    expect(revealedByMove(after, [{ locationId: 'cellar' }], 'town')).toEqual([])
  })
  it('an inactive PC, or a PC nowhere or somewhere gone, reveals nothing', () => {
    expect(revealedByMove(locations, [{ locationId: 'cellar', active: false }, { locationId: undefined }, { locationId: 'gone' }], 'town')).toEqual([])
  })
  it('several PCs reveal each place once', () => {
    expect(revealedByMove(locations, [{ locationId: 'hall' }, { locationId: 'cellar' }, { locationId: 'docks' }], 'town').map(l => l.id)).toEqual(['inn', 'hall', 'cellar', 'docks'])
  })
})

// Blocks on a battle map (2026-12-02): the inn's map has a passage block "p" and a hall block "h".
describe('PCs on a block', () => {
  const blocked = locations.map(l => l.id === 'inn' ? { ...l, mapBlocks: [{ id: 'p', squares: ['0: 1..3'] }, { id: 'h', squares: ['2: 1'] }] } : l)
  const onBlock = (id: string, blockId?: string) => ({ ...pc(id, 'inn'), blockId })

  it('groups PCs on a block apart from those in its place and on other blocks; a block that is gone is its place', () => {
    expect(groupsOf([onBlock('a', 'p'), onBlock('b'), onBlock('c', 'p'), onBlock('d', 'h'), onBlock('e', 'gone')], blocked, 'town')).toEqual([
      { placeId: 'inn', blockId: 'p', pcs: ['a', 'c'] }, { placeId: 'inn', pcs: ['b', 'e'] }, { placeId: 'inn', blockId: 'h', pcs: ['d'] },
    ])
  })

  it('a group stepping onto a block takes its tab along; stepping off clears it; a tab with no PCs never takes a group on a block', () => {
    const tab: PlayTabRecord = { id: 't', pcs: ['a'], placeId: 'hall' }
    const r = deriveTabs([{ placeId: 'inn', blockId: 'p', pcs: ['a'] }], [tab], 'town', newId)
    expect(r.tabs).toEqual([{ id: 't', pcs: ['a'], placeId: 'inn', blockId: 'p' }])
    const back = deriveTabs([{ placeId: 'cellar', pcs: ['a'] }], r.tabs, 'town', newId)
    expect(back.tabs).toEqual([{ id: 't', pcs: ['a'], placeId: 'cellar' }])
    // Split: one stays on the block, one steps into the inn itself, where a tab with no PCs is open.
    const free: PlayTabRecord = { id: 'f', pcs: [], placeId: 'inn', noPcs: true }
    const split = deriveTabs([{ placeId: 'inn', blockId: 'p', pcs: ['a'] }, { placeId: 'inn', pcs: ['b'] }], [{ id: 't', pcs: ['a', 'b'], placeId: 'inn', blockId: 'p' }, free], 'town', () => 'n')
    expect(split.tabs).toEqual([{ id: 't', pcs: ['a'], placeId: 'inn', blockId: 'p' }, { id: 'f', pcs: ['b'], placeId: 'inn' }])
    expect(sameTabs([{ id: 't', pcs: ['a'], placeId: 'inn' }], [{ id: 't', pcs: ['a'], placeId: 'inn', blockId: 'p' }])).toBe(false)
  })

  it('names a tab on a block by its place, then "Passage"', () => {
    expect(tabName({ pcs: ['a'], placeId: 'inn', blockId: 'p' }, [pc('a')], blocked)).toBe('A · Inn (T1) · Passage')
  })

  it('history keeps blocks apart from their place; a block gone drops out', () => {
    let h = withVisit(undefined, 'inn', 'inn', '1', 'p', undefined)
    expect(h).toEqual([{ locationId: 'inn', blockId: 'p', left: '1' }])
    h = withVisit(h, 'inn', 'hall', '2')
    expect(h).toEqual([{ locationId: 'inn', left: '2' }, { locationId: 'inn', blockId: 'p', left: '1' }])
    expect(withVisit(h, 'inn', 'inn', '3', 'p', 'p')).toEqual(h)
    const pcs = [{ placeHistory: [...h!, { locationId: 'inn', blockId: 'gone', left: '0' }] }]
    expect(groupHistory(pcs, blocked, { placeId: 'hall' })).toEqual([{ placeId: 'inn' }, { placeId: 'inn', blockId: 'p' }])
    expect(groupHistory(pcs, blocked, { placeId: 'inn', blockId: 'p' })).toEqual([{ placeId: 'inn' }])
  })

  it('a move onto a block reveals it, its place and the places holding that, once', () => {
    const out = revealedByMove(blocked, [{ locationId: 'inn', blockId: 'p' }], 'town')
    expect(out.map(l => l.id)).toEqual(['inn'])
    expect((out[0] as { revealed?: boolean }).revealed).toBe(true)
    expect((out[0] as { mapBlocks?: unknown }).mapBlocks).toEqual([{ id: 'p', squares: ['0: 1..3'], revealed: true }, { id: 'h', squares: ['2: 1'] }])
    const after = blocked.map(l => l.id === 'inn' ? out[0] : l)
    expect(revealedByMove(after, [{ locationId: 'inn', blockId: 'p' }], 'town')).toEqual([])
  })

  it('Nearby lists the exits after Came from, blocks as rows of their own; never where the group stands', () => {
    const rows = tabNearby({
      placeId: 'inn', blockId: 'p', locations: blocked, connections: [], notes: [], castNpcs: [],
      history: [{ placeId: 'hall' }],
      exits: [{ spot: { placeId: 'hall' } }, { spot: { placeId: 'inn', blockId: 'h' } }, { spot: { placeId: 'cellar' }, secret: true, connection: true }, { spot: { placeId: 'inn', blockId: 'p' } }],
    })
    expect(rows.map(r => [r.id, r.kind, r.why[0]])).toEqual([
      ['hall', 'came-from', 'Came from'],
      ['block:inn:h', 'exit', 'Exit'],
      ['cellar', 'exit', 'Secret way'],
      ['docks', 'map', 'Same map'],
      ['chapel', 'map', 'Same map'],
    ])
    expect(rows[1].block).toEqual({ placeId: 'inn', blockId: 'h' })
  })
})
