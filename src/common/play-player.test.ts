import { describe, expect, it } from 'vitest'
import type { Location, Npc, PlayerCharacter } from './types'
import { applyPlayerAction, focusedTab, keepPlayerStates, sceneOfTab, type TabPlayer } from './play-player'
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
const pcs = [{ id: 'vela', name: 'Vela', playerName: '', locationId: 'chapel', active: true, createdAt: at, updatedAt: at }] as PlayerCharacter[]
const npcs = [
  { id: 'spy', name: 'Sefton Vane', knownAs: 'the hooded stranger', imageId: 'spy.png', createdAt: at, updatedAt: at },
] as Npc[]
const world = { locations, pcs, npcs }

describe('applyPlayerAction', () => {
  it('shows a place, replacing its map and a portrait', () => {
    expect(applyPlayerAction({ map: 'town', portrait: 'spy' }, { kind: 'show', locationId: 'inn' })).toEqual({ show: 'inn' })
  })
  it('shows a map over what is shown, keeping the place for when it goes', () => {
    expect(applyPlayerAction({ show: 'inn' }, { kind: 'map', locationId: 'town' })).toEqual({ show: 'inn', map: 'town' })
  })
  it('a portrait replaces the map, over the place shown', () => {
    expect(applyPlayerAction({ show: 'inn', map: 'town' }, { kind: 'portrait', npcId: 'spy' })).toEqual({ show: 'inn', portrait: 'spy' })
  })
  it('starts from nothing', () => {
    expect(applyPlayerAction(undefined, { kind: 'show', locationId: 'chapel' })).toEqual({ show: 'chapel' })
  })
})

describe('per-tab scenes', () => {
  const inn: PlayTabRecord = { id: 'a', pcs: ['brannoc'], placeId: 'inn', player: { show: 'inn' } }
  const chapel: PlayTabRecord = { id: 'b', pcs: ['vela'], placeId: 'chapel', player: { show: 'chapel' } }
  const tabs = [inn, chapel]

  it('each tab has its own background; switching tabs switches the scene', () => {
    expect(sceneOfTab(focusedTab(tabs, 'a')?.player, world)).toEqual({ mode: 'story', locationId: 'inn', backgroundImageId: 'amber.png', title: 'Inn' })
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
  it('an NPC\'s portrait carries the name players know, never the real one before the reveal', () => {
    const hidden = sceneOfTab({ show: 'inn', portrait: 'spy' }, world)
    expect(hidden.portrait).toEqual({ name: 'the hooded stranger', imageId: 'spy.png', npcId: 'spy' })
    expect(hidden.backgroundImageId).toBe('amber.png')
    expect(JSON.stringify(hidden)).not.toContain('Sefton')
    const revealed = sceneOfTab({ portrait: 'spy' }, { ...world, npcs: [{ ...npcs[0], nameRevealed: true }] })
    expect(revealed.portrait?.name).toBe('Sefton Vane')
  })
})

describe('keepPlayerStates', () => {
  const stored: PlayTabRecord[] = [
    { id: 'a', pcs: ['x'], placeId: 'inn', player: { show: 'inn' } },
    { id: 'b', pcs: ['y'], placeId: 'chapel', player: { show: 'chapel' } },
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
