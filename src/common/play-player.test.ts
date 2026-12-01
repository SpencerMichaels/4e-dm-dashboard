import { describe, expect, it } from 'vitest'
import type { Location, Npc, PlayerCharacter } from './types'
import {
  applyPlayerAction, facingAt, flippedAt, focusedTab, insertKey, INSERT_WIDTH, keepPlayerStates, moved, npcArt, playerInserts, playerShows, sceneOfTab, stageLayout,
  STAGE_APART, type TabPlayer,
} from './play-player'
import type { PlayTabRecord } from './play'

const at = '2026-11-30T00:00:00.000Z'
const loc = (id: string, parentId?: string, extra: Partial<Location> = {}): Location =>
  ({ id, name: id[0].toUpperCase() + id.slice(1), parentId, description: '', tags: [], createdAt: at, updatedAt: at, ...extra }) as Location
// The town (root, with a map) holds the inn (its banner amber, revealed) and the chapel (its banner blue, hidden).
const locations = [
  loc('town', undefined, { mapImageId: 'town.png' }),
  loc('inn', 'town', { key: '1', sceneImageId: 'amber.png', revealed: true, mapPos: { x: 0.3, y: 0.4 } }),
  loc('chapel', 'town', { key: '2', sceneImageId: 'blue.png', mapPos: { x: 0.6, y: 0.2 } }),
]
const pcs = [{ id: 'vela', name: 'Vela', playerName: '', imageId: 'vela.png', facing: 'left', locationId: 'chapel', active: true, createdAt: at, updatedAt: at }] as PlayerCharacter[]
const npcs = [
  { id: 'spy', name: 'Sefton Vane', knownAs: 'the hooded stranger', imageId: 'spy.png', createdAt: at, updatedAt: at },
  { id: 'host', name: 'Maud Callow', tokenImageId: 'maud-token.png', createdAt: at, updatedAt: at },
] as Npc[]
const world = { locations, pcs, npcs }

describe('applyPlayerAction', () => {
  it('shows the group\'s place (following it) or another (until it moves), replacing a map; the stage stays', () => {
    expect(applyPlayerAction({ view: 'map', stage: ['npc:spy'] }, { kind: 'show', locationId: 'inn' }, 'inn')).toEqual({ view: 'banner', stage: ['npc:spy'] })
    expect(applyPlayerAction({ view: 'map' }, { kind: 'show', locationId: 'chapel' }, 'inn')).toEqual({ view: 'banner', at: 'chapel' })
  })
  it('shows the map holding a place: the group\'s follows it', () => {
    expect(applyPlayerAction({ view: 'banner', at: 'chapel' }, { kind: 'map', locationId: 'inn' }, 'inn')).toEqual({ view: 'map' })
    expect(applyPlayerAction({ view: 'banner' }, { kind: 'map', locationId: 'town' }, 'inn')).toEqual({ view: 'map', at: 'town' })
  })
  it('reads an older file\'s place and map as shown until the group moves', () => {
    expect(playerShows({ show: 'chapel' }, 'inn', locations)).toEqual({ view: 'banner', banner: 'chapel', following: false })
    expect(playerShows({ show: 'inn', map: 'town' }, 'inn', locations)).toEqual({ view: 'map', map: 'town', following: false })
    expect(moved({ show: 'chapel', stage: ['pc:vela'] })).toEqual({ view: 'banner', stage: ['pc:vela'] })
    expect(applyPlayerAction({ show: 'chapel' }, { kind: 'stage', who: 'pc:vela' }, 'inn')).toEqual({ view: 'banner', at: 'chapel', stage: ['pc:vela'] })
  })
  it('starts from nothing, and empties to nothing', () => {
    expect(applyPlayerAction(undefined, { kind: 'show', locationId: 'chapel' })).toEqual({ view: 'banner', at: 'chapel' })
    expect(applyPlayerAction({ stage: ['pc:vela'] }, { kind: 'clear-stage' })).toBeUndefined()
  })
  it('puts someone on stage at the end, or takes them off', () => {
    let s = applyPlayerAction(undefined, { kind: 'stage', who: 'npc:spy' })
    s = applyPlayerAction(s, { kind: 'stage', who: 'pc:vela' })
    expect(s).toEqual({ stage: ['npc:spy', 'pc:vela'] })
    expect(applyPlayerAction(s, { kind: 'stage', who: 'npc:spy' })).toEqual({ stage: ['pc:vela'] })
    expect(applyPlayerAction(s, { kind: 'unstage', who: 'pc:vela' })).toEqual({ stage: ['npc:spy'] })
  })
  it('one speaks; again, or someone off stage, nobody; taken off, they stop', () => {
    const s: TabPlayer = { stage: ['npc:spy', 'pc:vela'] }
    const speaking = applyPlayerAction(s, { kind: 'speak', who: 'pc:vela' })
    expect(speaking).toEqual({ stage: ['npc:spy', 'pc:vela'], speaking: 'pc:vela' })
    expect(applyPlayerAction(speaking, { kind: 'speak', who: 'pc:vela' })).toEqual(s)
    expect(applyPlayerAction(speaking, { kind: 'speak', who: 'npc:spy' })?.speaking).toBe('npc:spy')
    expect(applyPlayerAction(speaking, { kind: 'speak', who: null })).toEqual(s)
    expect(applyPlayerAction(s, { kind: 'speak', who: 'npc:host' })).toEqual(s)
    expect(applyPlayerAction(speaking, { kind: 'unstage', who: 'pc:vela' })).toEqual({ stage: ['npc:spy'] })
  })
  it('moves an insert, and puts a stage back as it was', () => {
    const s: TabPlayer = { stage: ['a', 'b', 'c'] }
    expect(applyPlayerAction(s, { kind: 'move-insert', who: 'a', to: 2 })?.stage).toEqual(['b', 'c', 'a'])
    expect(applyPlayerAction(s, { kind: 'move-insert', who: 'c', to: 0 })?.stage).toEqual(['c', 'a', 'b'])
    expect(applyPlayerAction({ view: 'banner' }, { kind: 'set-stage', stage: ['b', 'a'], speaking: 'a' })).toEqual({ view: 'banner', stage: ['b', 'a'], speaking: 'a' })
  })
})

describe('the stage layout', () => {
  for (let n = 1; n <= 7; n++) {
    it(`${n} on stage: in order, inside the window, toward the middle`, () => {
      const lay = stageLayout(n)
      const xs = lay.map(p => p.x)
      // Left to right, symmetric about the middle, every box inside the window.
      xs.forEach((x, i) => { if (i) expect(x).toBeGreaterThan(xs[i - 1]) })
      xs.forEach((x, i) => expect(x + xs[n - 1 - i]).toBeCloseTo(1))
      expect(xs[0] - INSERT_WIDTH / 2).toBeGreaterThanOrEqual(0)
      expect(xs[n - 1] + INSERT_WIDTH / 2).toBeLessThanOrEqual(1)
      // Up to four stand apart; more overlap, later ones over earlier ones, each still showing most of a half.
      const gap = n > 1 ? xs[1] - xs[0] : Infinity
      if (n <= STAGE_APART) expect(gap).toBeGreaterThanOrEqual(INSERT_WIDTH)
      else { expect(gap).toBeLessThan(INSERT_WIDTH); expect(gap).toBeGreaterThanOrEqual(INSERT_WIDTH / 2) }
      expect(lay.map(p => p.z)).toEqual(xs.map((_, i) => i + 1))
      // Facing: left of centre faces right, right of centre faces left, the middle one as drawn.
      xs.forEach(x => {
        if (x < 0.5 - 1e-9) { expect(facingAt(x, 'left')).toBe('right'); expect(facingAt(x)).toBe('right') }
        else if (x > 0.5 + 1e-9) { expect(facingAt(x, 'right')).toBe('left'); expect(facingAt(x, 'left')).toBe('left') }
        else { expect(facingAt(x, 'left')).toBe('left'); expect(facingAt(x, 'right')).toBe('right') }
      })
      if (n % 2) expect(xs[(n - 1) / 2]).toBeCloseTo(0.5)
    })
  }
  it('more overlap more', () => {
    const gaps = [5, 6, 7].map(n => { const l = stageLayout(n); return l[1].x - l[0].x })
    expect(gaps[0]).toBeGreaterThan(gaps[1])
    expect(gaps[1]).toBeGreaterThan(gaps[2])
  })
  it('the speaker comes to the front', () => {
    expect(stageLayout(6, 2).map(p => p.z)).toEqual([1, 2, 7, 4, 5, 6])
  })
  it('a portrait is mirrored when its art faces away from the middle', () => {
    expect(flippedAt(0.2, 'right')).toBe(false)
    expect(flippedAt(0.2, 'left')).toBe(true)
    expect(flippedAt(0.8, 'right')).toBe(true)
    expect(flippedAt(0.5, 'left')).toBe(false)
  })
})

describe('the stage on the Player window', () => {
  it('names each insert as players know it, never the real name before the reveal', () => {
    const scene = sceneOfTab({ show: 'inn', stage: ['npc:spy', 'npc:host', 'pc:vela'], speaking: 'npc:spy' }, world)
    expect(scene.stage).toEqual([
      { key: insertKey('npc:spy'), name: 'the hooded stranger', imageId: 'spy.png', speaking: true },
      { key: insertKey('npc:host'), name: 'Maud Callow', imageId: 'maud-token.png' },
      { key: insertKey('pc:vela'), name: 'Vela', imageId: 'vela.png', facing: 'left' },
    ])
    expect(scene.backgroundImageId).toBe('amber.png')
    expect(JSON.stringify(scene)).not.toContain('Sefton')
    // Keys hold no name or id.
    expect(JSON.stringify(scene.stage?.map(i => i.key))).not.toMatch(/spy|host|vela/)
    const revealed = sceneOfTab({ stage: ['npc:spy'] }, { ...world, npcs: [{ ...npcs[0], nameRevealed: true }] })
    expect(revealed.stage?.[0].name).toBe('Sefton Vane')
  })
  it('an encounter creature\'s name comes from main, made player-safe here; unknown ones are left out', () => {
    const stageArt = (who: string) => who === 'creature:e:0' ? { name: 'Moss Troll', knownAs: 'a shadowy figure', imageId: 'troll.png', facing: 'left' as const } : undefined
    const scene = sceneOfTab({ stage: ['creature:e:0', 'creature:gone:3', 'npc:nobody'] }, { ...world, stageArt })
    expect(scene.stage).toEqual([{ key: insertKey('creature:e:0'), name: 'a shadowy figure', imageId: 'troll.png', facing: 'left' }])
    expect(JSON.stringify(scene)).not.toContain('Troll')
    expect(playerInserts(['creature:e:0'], undefined, () => ({ name: 'Moss Troll' }))[0].name).toBe('Moss Troll')
  })
  it('stands over a map too', () => {
    const scene = sceneOfTab({ map: 'town', stage: ['pc:vela'] }, world)
    expect(scene.map).toBeDefined()
    expect(scene.stage?.map(i => i.name)).toEqual(['Vela'])
  })
  it('an NPC without a portrait shows its creature\'s art, facing as that art does', () => {
    expect(npcArt(npcs[1], { imageId: 'troll.png', facing: 'left' })).toMatchObject({ imageId: 'troll.png', facing: 'left' })
    expect(npcArt({ ...npcs[1], imageId: 'maud.png', facing: 'right' }, { imageId: 'troll.png', facing: 'left' })).toMatchObject({ imageId: 'maud.png', facing: 'right' })
  })
})

describe('per-tab scenes', () => {
  const inn: PlayTabRecord = { id: 'a', pcs: ['brannoc'], placeId: 'inn', player: { show: 'inn', stage: ['npc:host'] } }
  const chapel: PlayTabRecord = { id: 'b', pcs: ['vela'], placeId: 'chapel', player: { show: 'chapel' } }
  const tabs = [inn, chapel]

  it('each tab has its own background and stage; switching tabs switches the scene', () => {
    expect(sceneOfTab(focusedTab(tabs, 'a')?.player, world)).toEqual({ mode: 'story', locationId: 'inn', backgroundImageId: 'amber.png', title: 'Inn',
      stage: [{ key: insertKey('npc:host'), name: 'Maud Callow', imageId: 'maud-token.png' }] })
    expect(sceneOfTab(focusedTab(tabs, 'b')?.player, world)).toEqual({ mode: 'story', locationId: 'chapel', backgroundImageId: 'blue.png', title: 'Chapel' })
  })
  it('the first tab drives the Player window until one has focus (or after the focused one closed)', () => {
    expect(focusedTab(tabs, null)?.id).toBe('a')
    expect(focusedTab(tabs, 'gone')?.id).toBe('a')
    expect(focusedTab([], 'a')).toBeUndefined()
  })
  it('a tab with nothing shown shows players nothing', () => {
    expect(sceneOfTab(undefined, world)).toEqual({ mode: 'story' })
    expect(sceneOfTab({ show: 'gone' }, world)).toEqual({ mode: 'story' })
  })
  it('a map shows only what players may see, shared by every tab (pins are the places\' own)', () => {
    const scene = sceneOfTab({ show: 'inn', map: 'town' }, world)
    expect(scene.mapOf).toEqual({ locationId: 'town' })
    expect(scene.title).toBe('Town')
    // The inn is revealed; the hidden chapel shows because Vela is there.
    expect(scene.map?.pins.map(p => p.id)).toEqual(['inn', 'chapel'])
    expect(sceneOfTab({ map: 'town' }, { ...world, pcs: [] }).map?.pins.map(p => p.id)).toEqual(['inn'])
  })
})

describe('keepPlayerStates', () => {
  const stored: PlayTabRecord[] = [
    { id: 'a', pcs: ['x'], placeId: 'inn', player: { show: 'inn' } },
    { id: 'b', pcs: ['y'], placeId: 'chapel', player: { show: 'chapel', stage: ['npc:spy'] } },
  ]
  it('keeps main\'s state for each tab the DM window saves, whatever it sent', () => {
    const stale: TabPlayer = { show: 'town' }
    expect(keepPlayerStates([{ id: 'a', pcs: ['x', 'y'], placeId: 'inn', player: stale }], stored)).toEqual([{ id: 'a', pcs: ['x', 'y'], placeId: 'inn', player: { show: 'inn' } }])
  })
  it('a tab that closed drops its state', () => {
    const next = keepPlayerStates([{ id: 'a', pcs: ['x', 'y'], placeId: 'inn' }], stored)
    expect(next).toEqual([{ id: 'a', pcs: ['x', 'y'], placeId: 'inn', player: { show: 'inn' } }])
    expect(JSON.stringify(next)).not.toContain('chapel')
  })
  it('a new tab starts with the view and stage of the tab its PCs came from, on its own place (none from nowhere)', () => {
    const next = keepPlayerStates([{ id: 'a', pcs: ['x'], placeId: 'inn' }, { id: 'b', pcs: ['y'], placeId: 'chapel' }, { id: 'c', pcs: ['w'], placeId: 'town' }],
      [{ id: 'a', pcs: ['x', 'w'], placeId: 'inn', player: { view: 'banner', stage: ['npc:spy'] } }, { id: 'b', pcs: ['y'], placeId: 'chapel', player: { show: 'chapel' } }])
    expect(next.map(t => t.player)).toEqual([{ view: 'banner', stage: ['npc:spy'] }, { show: 'chapel' }, { view: 'banner', stage: ['npc:spy'] }])
    expect(next[2].player).not.toBe(next[0].player)
    expect(sceneOfTab(next[2].player, world, next[2].placeId).locationId).toBe('town')
    expect(keepPlayerStates([{ id: 'n', pcs: ['q'], placeId: 'town' }], stored)[0].player).toBeUndefined()
  })
})

describe('the Player window follows its group', () => {
  // The moor has no map, and nothing above it has one; the inn and the chapel are on the town's map.
  const places = [...locations, loc('moor', undefined, { sceneImageId: 'grey.png' }), loc('cellar', 'inn', { mapImageId: 'cellar.png', sceneImageId: 'dark.png' })]
  const w = { ...world, locations: places }
  const tab = (placeId: string, player?: TabPlayer): PlayTabRecord => ({ id: 'a', pcs: ['x'], placeId, ...(player && { player }) })
  const move = (player: TabPlayer | undefined, from: string, to: string) => keepPlayerStates([tab(to)], [tab(from, player)])[0]

  it('showing a place\'s banner, it shows the new place\'s', () => {
    const t = move({ view: 'banner', stage: ['pc:vela'] }, 'inn', 'chapel')
    expect(t.player).toEqual({ view: 'banner', stage: ['pc:vela'] })
    expect(sceneOfTab(t.player, w, t.placeId)).toMatchObject({ locationId: 'chapel', backgroundImageId: 'blue.png', title: 'Chapel' })
  })
  it('showing a map, it shows the map holding the new place: its own, else the closest up, else its banner', () => {
    const shows = (to: string) => { const t = move({ view: 'map' }, 'inn', to); return playerShows(t.player, t.placeId, places) }
    expect(shows('chapel')).toEqual({ view: 'map', map: 'town', following: true })
    expect(shows('cellar')).toEqual({ view: 'map', map: 'cellar', following: true })
    expect(shows('moor')).toEqual({ view: 'map', banner: 'moor', following: true })
    const t = move({ view: 'map' }, 'chapel', 'cellar')
    expect(sceneOfTab(t.player, w, t.placeId).mapOf).toEqual({ locationId: 'cellar' })
  })
  it('showing nothing, it shows nothing', () => {
    expect(move(undefined, 'inn', 'chapel').player).toBeUndefined()
    expect(sceneOfTab(move({ stage: ['pc:vela'] }, 'inn', 'chapel').player, w, 'chapel')).toMatchObject({ mode: 'story', stage: [{ name: 'Vela' }] })
    expect(sceneOfTab(undefined, w, 'chapel')).toEqual({ mode: 'story' })
  })
  it('another place shown stays until the group moves, which brings it back to following', () => {
    const shown = applyPlayerAction({ view: 'banner' }, { kind: 'show', locationId: 'moor' }, 'inn')
    expect(keepPlayerStates([tab('inn')], [tab('inn', shown)])[0].player).toEqual({ view: 'banner', at: 'moor' })
    expect(sceneOfTab(shown, w, 'inn').locationId).toBe('moor')
    const t = move(shown, 'inn', 'chapel')
    expect(t.player).toEqual({ view: 'banner' })
    expect(sceneOfTab(t.player, w, t.placeId).locationId).toBe('chapel')
  })
  it('a tab split off by a move starts on its own place, as a map when the tab it came from showed one', () => {
    const next = keepPlayerStates([tab('inn'), { id: 'b', pcs: ['y'], placeId: 'cellar' }],
      [{ id: 'a', pcs: ['x', 'y'], placeId: 'inn', player: { view: 'map', at: 'moor' } }])
    expect(next[0].player).toEqual({ view: 'map', at: 'moor' })
    expect(next[1].player).toEqual({ view: 'map' })
    expect(playerShows(next[1].player, 'cellar', places).map).toBe('cellar')
  })
})
