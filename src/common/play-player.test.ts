import { describe, expect, it } from 'vitest'
import type { Location, Npc, PlayerCharacter } from './types'
import {
  applyPlayerAction, facingAt, flippedAt, focusedTab, insertKey, INSERT_WIDTH, keepPlayerStates, npcArt, playerInserts, sceneOfTab, stageLayout,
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
  it('shows a place, replacing its map; the stage stays', () => {
    expect(applyPlayerAction({ map: 'town', stage: ['npc:spy'] }, { kind: 'show', locationId: 'inn' })).toEqual({ show: 'inn', stage: ['npc:spy'] })
  })
  it('shows a map over what is shown, keeping the place for when it goes', () => {
    expect(applyPlayerAction({ show: 'inn' }, { kind: 'map', locationId: 'town' })).toEqual({ show: 'inn', map: 'town' })
  })
  it('starts from nothing, and empties to nothing', () => {
    expect(applyPlayerAction(undefined, { kind: 'show', locationId: 'chapel' })).toEqual({ show: 'chapel' })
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
    expect(applyPlayerAction({ show: 'inn' }, { kind: 'set-stage', stage: ['b', 'a'], speaking: 'a' })).toEqual({ show: 'inn', stage: ['b', 'a'], speaking: 'a' })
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
  it('a new tab starts with a copy of the state of the tab its PCs came from (none from nowhere)', () => {
    const next = keepPlayerStates([{ id: 'a', pcs: ['x'], placeId: 'inn' }, { id: 'b', pcs: ['y'], placeId: 'chapel' }, { id: 'c', pcs: ['w'], placeId: 'town' }],
      [{ id: 'a', pcs: ['x', 'w'], placeId: 'inn', player: { show: 'inn' } }, { id: 'b', pcs: ['y'], placeId: 'chapel', player: { show: 'chapel' } }])
    expect(next.map(t => t.player)).toEqual([{ show: 'inn' }, { show: 'chapel' }, { show: 'inn' }])
    expect(next[2].player).not.toBe(next[0].player)
    expect(keepPlayerStates([{ id: 'n', pcs: ['q'], placeId: 'town' }], stored)[0].player).toBeUndefined()
  })
})
