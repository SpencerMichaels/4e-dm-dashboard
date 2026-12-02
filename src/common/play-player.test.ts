import { describe, expect, it } from 'vitest'
import type { Location, Npc, PlayerCharacter } from './types'
import {
  applyPlayerAction, autoSide, entryEdge, STAGE_MIN_SCALE, stageScale, exitEdge, focusedTab, insertFacing, insertKey, INSERT_HEIGHT, keepPlayerStates, mergePlayer, moved, npcArt, playerInserts, playerShows, sceneOfTab, stageLayout,
  PLATE_BORDER, PLATE_EM, STAGE_BAND, STAGE_MARGIN, STAGE_MIDDLE, stageClear, STAGE_OVERLAP, TURN_MARGIN, type StageSide, type StageSpot, type TabPlayer,
} from './play-player'
import type { PlayTabRecord } from './play'
import { playerPlaceKey } from './location-map'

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
  it('shows the group\'s place\'s art or the map holding it, either following the group; the stage stays', () => {
    expect(applyPlayerAction({ view: 'map', stage: ['npc:spy'] }, { kind: 'view', view: 'banner' })).toEqual({ view: 'banner', stage: ['npc:spy'] })
    expect(applyPlayerAction({ view: 'banner', event: 'trial' }, { kind: 'view', view: 'map' })).toEqual({ view: 'map' })
  })
  it('reads an older file\'s other place shown, or nothing shown, as following the group (its map as the map view)', () => {
    expect(playerShows({ show: 'chapel' }, 'inn', locations)).toEqual({ view: 'banner', banner: 'inn' })
    expect(playerShows({ view: 'banner', at: 'chapel' }, 'inn', locations)).toEqual({ view: 'banner', banner: 'inn' })
    expect(playerShows({ view: 'none' as 'banner' }, 'inn', locations)).toEqual({ view: 'banner', banner: 'inn' })
    expect(playerShows({ show: 'inn', map: 'town' }, 'inn', locations)).toEqual({ view: 'map', map: 'town' })
    expect(moved({ show: 'chapel', stage: ['pc:vela'] })).toEqual({ stage: ['pc:vela'] })
    expect(applyPlayerAction({ show: 'chapel', view: 'none' as 'banner' }, { kind: 'stage', who: 'pc:vela' })).toEqual({ stage: ['pc:vela'] })
  })
  it('starts from nothing, and empties to nothing', () => {
    expect(applyPlayerAction(undefined, { kind: 'view', view: 'map' })).toEqual({ view: 'map' })
    expect(applyPlayerAction({ stage: ['pc:vela'] }, { kind: 'clear-stage' })).toBeUndefined()
  })
  it('puts someone on stage on the side with fewer people (a tie: the right), at its edge, or takes them off', () => {
    let s = applyPlayerAction(undefined, { kind: 'stage', who: 'npc:spy' })
    expect(s).toEqual({ stage: ['npc:spy'] })
    s = applyPlayerAction(s, { kind: 'stage', who: 'pc:vela' })
    expect(s).toEqual({ stage: ['pc:vela', 'npc:spy'], sides: { 'pc:vela': 'left' } })
    s = applyPlayerAction(s, { kind: 'stage', who: 'npc:host' })
    s = applyPlayerAction(s, { kind: 'stage', who: 'pc:brannoc' })
    // Newcomers at their side's edge: the left's first, the right's last; slots count left to right.
    expect(s).toEqual({ stage: ['pc:brannoc', 'pc:vela', 'npc:spy', 'npc:host'], sides: { 'pc:brannoc': 'left', 'pc:vela': 'left' } })
    expect(applyPlayerAction(s, { kind: 'stage', who: 'npc:spy' })).toEqual({ stage: ['pc:brannoc', 'pc:vela', 'npc:host'], sides: { 'pc:brannoc': 'left', 'pc:vela': 'left' } })
    expect(applyPlayerAction(s, { kind: 'unstage', who: 'pc:vela' })).toEqual({ stage: ['pc:brannoc', 'npc:spy', 'npc:host'], sides: { 'pc:brannoc': 'left' } })
    expect(autoSide(undefined)).toBe('right')
    expect(autoSide({ stage: ['a', 'b'], sides: { a: 'left' } })).toBe('right')
    expect(autoSide({ stage: ['a', 'b'] })).toBe('left')
  })
  it('Stage left and Stage right put someone on that side at its edge, moving them from the other; already there, nothing', () => {
    const s: TabPlayer = { stage: ['a', 'b', 'c'], sides: { a: 'left' } }
    expect(applyPlayerAction(s, { kind: 'stage', who: 'c', side: 'left' })).toEqual({ stage: ['c', 'a', 'b'], sides: { c: 'left', a: 'left' } })
    expect(applyPlayerAction(s, { kind: 'stage', who: 'a', side: 'right' })).toEqual({ stage: ['b', 'c', 'a'] })
    expect(applyPlayerAction(s, { kind: 'stage', who: 'b', side: 'right' })).toEqual(s)
    expect(applyPlayerAction(s, { kind: 'stage', who: 'd', side: 'right' })).toEqual({ stage: ['a', 'b', 'c', 'd'], sides: { a: 'left' } })
  })
  it('a drag across the middle moves an insert to the other side; the left side\'s always come first', () => {
    const s: TabPlayer = { stage: ['a', 'b', 'c', 'd'], sides: { a: 'left', b: 'left' } }
    // a dropped between c and d, on the right.
    expect(applyPlayerAction(s, { kind: 'move-insert', who: 'a', to: 2, side: 'right' })).toEqual({ stage: ['b', 'c', 'a', 'd'], sides: { b: 'left' } })
    // d dropped in the open middle, on the left: the left side's inner end.
    expect(applyPlayerAction(s, { kind: 'move-insert', who: 'd', to: 2, side: 'left' })).toEqual({ stage: ['a', 'b', 'd', 'c'], sides: { a: 'left', b: 'left', d: 'left' } })
    // Reordered within its side.
    expect(applyPlayerAction(s, { kind: 'move-insert', who: 'a', to: 1 })).toEqual({ stage: ['b', 'a', 'c', 'd'], sides: s.sides })
    expect(applyPlayerAction(undefined, { kind: 'set-stage', stage: ['x', 'y'], sides: { y: 'left' } })).toEqual({ stage: ['y', 'x'], sides: { y: 'left' } })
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
  const right = (n: number) => Array<StageSide>(n).fill('right')
  const wide = { width: 1600, height: 900 }, square = { width: 1200, height: 900 }
  // The UI suite's figures (300 by 640), and the default full-body aspect.
  const frames = [
    ['16:9', { ...wide, arts: Array(10).fill(300 / 640) }], ['16:9 default', wide],
    ['4:3', { ...square, arts: Array(10).fill(300 / 640) }], ['4:3 default', square],
  ] as const
  const overlapOf = (lay: StageSpot[], i: number) => (lay[i - 1].width + lay[i].width) / 2 - (lay[i].x - lay[i - 1].x)
  for (const [name, frame] of frames) {
    for (const side of ['left', 'right'] as const) {
      it(`one side alone (${side}), 1 to 10, ${name}: in order, in the window, at one scale, apart until it is full`, () => {
        let last = 1
        for (let n = 1; n <= 10; n++) {
          const lay = stageLayout(Array<StageSide>(n).fill(side), undefined, frame)
          const xs = lay.map(p => p.x)
          xs.forEach((x, i) => { if (i) expect(x).toBeGreaterThan(xs[i - 1]) })
          xs.forEach((x, i) => expect(x + xs[n - 1 - i]).toBeCloseTo(1))
          if (n % 2) expect(xs[(n - 1) / 2]).toBeCloseTo(0.5)
          lay.forEach(p => { expect(p.x - p.width / 2).toBeGreaterThanOrEqual(-1e-9); expect(p.x + p.width / 2).toBeLessThanOrEqual(1 + 1e-9) })
          // Everyone at one scale and height, standing on the strip, the plates in it under their feet.
          expect(new Set(lay.map(p => p.scale)).size).toBe(1)
          expect(new Set(lay.map(p => p.height)).size).toBe(1)
          const k = lay[0].scale
          expect(k).toBeLessThanOrEqual(last); expect(last - k).toBeLessThanOrEqual(0.16); last = k
          expect(k).toBeGreaterThan(STAGE_MIN_SCALE)
          lay.forEach(p => {
            expect(p.height + p.strip).toBeLessThanOrEqual(1)
            expect(p.plateY * frame.height + (PLATE_EM * p.plateFont + PLATE_BORDER) / 2).toBeLessThanOrEqual(p.strip * frame.height + 1e-6)
          })
          // No one overlaps a neighbour by more than the allowed share while everyone stands at full size: they zoom
          // out before that, and fan out only once zoomed out.
          for (let i = 1; i < n; i++) if (overlapOf(lay, i) > STAGE_OVERLAP * Math.min(lay[i].width, lay[i - 1].width) + 1e-9) expect(k).toBeLessThan(1)
          expect(lay.map(p => p.z)).toEqual(xs.map((_, i) => i + 1))
          lay.forEach((p, i) => expect(p.facing).toBe(n % 2 && i === (n - 1) / 2 ? (side === 'left' ? 'right' : 'left') : p.x < 0.5 ? 'right' : 'left'))
          expect(lay.every(p => !p.twoSided && p.side === side)).toBe(true)
        }
      })
    }
  }
  it('at 16:9, one to four stand at full height with clear space between them; zooming out starts when the row is full', () => {
    for (const frame of [frames[0][1], frames[1][1]]) {
      const full = stageLayout(right(1), undefined, frame)[0].height
      expect(full).toBeCloseTo(INSERT_HEIGHT * (1 - stageLayout(right(1), undefined, frame)[0].strip), 6)
      for (let n = 1; n <= 4; n++) {
        const lay = stageLayout(right(n), undefined, frame)
        expect(lay[0].scale).toBe(1)
        expect(lay[0].height).toBe(full)
        for (let i = 1; i < n; i++) expect(overlapOf(lay, i)).toBeLessThan(-0.005)
      }
      expect(stageLayout(right(5), undefined, frame)[0].scale).toBeGreaterThan(0.95)
      expect(stageLayout(right(7), undefined, frame)[0].scale).toBeLessThan(1)
    }
    // A narrower window fills sooner: three stand full height at 4:3, four zoom out a little.
    expect(stageLayout(right(3), undefined, square)[0].scale).toBe(1)
    expect(stageLayout(right(4), undefined, square)[0].scale).toBeLessThan(1)
    expect(stageLayout(right(4), undefined, square)[0].scale).toBeGreaterThan(0.85)
  })
  it('the zoom: full size while the row fits, then a smooth curve toward a floor', () => {
    expect(stageScale(0.5)).toBe(1)
    expect(stageScale(1)).toBe(1)
    // At first about as fast as the row needs (it just fits), then easing off toward the floor.
    expect(stageScale(1.05)).toBeCloseTo(1 / 1.05, 2)
    const ks = [1.1, 1.3, 1.6, 2, 3].map(stageScale)
    ks.forEach((k, i) => { if (i) expect(k).toBeLessThan(ks[i - 1]); expect(k).toBeGreaterThan(STAGE_MIN_SCALE) })
    expect(stageScale(3)).toBeCloseTo(STAGE_MIN_SCALE, 2)
  })
  it('wide art alone fits in the window, standing shorter', () => {
    const lay = stageLayout(['right'], undefined, { ...square, arts: [3] })
    expect(lay[0].scale).toBeLessThan(1)
    expect(lay[0].width).toBeLessThanOrEqual(1 - 2 * STAGE_MARGIN + 1e-9)
  })
  it('a crowd\'s plates alternate between two rows, the strip growing for them; a sparse stage keeps one', () => {
    const one = stageLayout(right(3), undefined, frames[0][1]), ten = stageLayout(right(10), undefined, frames[0][1])
    expect(one.map(p => p.plateRow)).toEqual([0, 0, 0])
    expect(ten.map(p => p.plateRow)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1])
    expect(ten[0].strip).toBeGreaterThan(one[0].strip)
    expect(ten[1].plateY).toBeGreaterThan(ten[0].plateY)
    // Each row's plates have the room up to their row's next.
    expect(ten[0].plateRoom).toBeCloseTo(ten[2].x - ten[0].x)
    expect(one[0].plateRoom).toBeCloseTo(one[1].x - one[0].x)
    expect(stageLayout(right(1))[0].plateRoom).toBeUndefined()
  })
  it('the speaker comes to the front', () => {
    expect(stageLayout(right(6), 2).map(p => p.z)).toEqual([1, 2, 7, 4, 5, 6])
  })
  it('two sides face each other across an open middle, each group in its half', () => {
    const one = stageLayout(['left', 'right'])
    expect(one.map(p => p.facing)).toEqual(['right', 'left'])
    expect(one[0].x).toBeCloseTo((STAGE_MARGIN + 0.5 - STAGE_MIDDLE / 2) / 2)
    expect(one[0].x + one[1].x).toBeCloseTo(1)
    for (const frame of [frames[0][1], frames[2][1]]) {
      for (const sides of [['left', 'right'], ['left', 'left', 'right'], ['left', 'left', 'right', 'right'], ['left', 'left', 'right', 'right', 'right'], ['left', 'right', 'right', 'right']] as StageSide[][]) {
        const lay = stageLayout(sides, undefined, frame)
        expect(lay.every(p => p.twoSided)).toBe(true)
        expect(new Set(lay.map(p => p.scale)).size).toBe(1)
        lay.forEach(p => {
          expect(p.facing).toBe(p.side === 'left' ? 'right' : 'left')
          if (p.side === 'left') { expect(p.x - p.width / 2).toBeGreaterThanOrEqual(STAGE_MARGIN - 1e-9); expect(p.x + p.width / 2).toBeLessThanOrEqual(0.5 - STAGE_MIDDLE / 2 + 1e-9) }
          else { expect(p.x - p.width / 2).toBeGreaterThanOrEqual(0.5 + STAGE_MIDDLE / 2 - 1e-9); expect(p.x + p.width / 2).toBeLessThanOrEqual(1 - STAGE_MARGIN + 1e-9) }
        })
        for (let i = 1; i < lay.length; i++) if (lay[i].side === lay[i - 1].side && overlapOf(lay, i) > STAGE_OVERLAP * lay[i].width + 1e-9) expect(lay[0].scale).toBeLessThan(1)
      }
    }
    // Two a side at 16:9 stand full size; the inner ones over the outer ones.
    const lay = stageLayout(['left', 'left', 'right', 'right', 'right'])
    expect(stageLayout(['left', 'left', 'right', 'right'], undefined, frames[0][1])[0].scale).toBe(1)
    expect(lay.map(p => p.z)).toEqual([1, 2, 3, 2, 1])
    expect(stageLayout(['left', 'left', 'right', 'right', 'right'], 4)[4].z).toBe(6)
  })
  it('an insert enters by the edge behind it, already facing its resting way: never a turn on arrival', () => {
    for (const lay of [stageLayout(['left', 'right', 'right']), stageLayout(right(5)), stageLayout(['left'])]) {
      for (const spot of lay) {
        const facing = insertFacing('enter', spot)
        expect(facing).toBe(spot.facing)
        expect(entryEdge({ facing })).toBe(facing === 'right' ? 'left' : 'right')
      }
    }
  })
  it('shifting as others come and go, it keeps its facing until its resting way changes', () => {
    // Alone on the right, in the middle: it faces left. A second on the left: it stands on the right, still facing left.
    const alone = stageLayout(['right'])[0]
    expect(insertFacing('enter', alone)).toBe('left')
    expect(insertFacing('stay', stageLayout(['left', 'right'])[1], 'left')).toBe('left')
    // Moved to the other side, it turns.
    expect(insertFacing('stay', stageLayout(['left', 'right'])[0], 'left')).toBe('right')
    // One side alone: facing away from the middle, it turns only past the margin.
    const six = stageLayout(right(6))
    expect(six[2].x).toBeGreaterThan(0.5 - TURN_MARGIN)
    expect(insertFacing('stay', six[2], 'left')).toBe('left')
    expect(six[1].x).toBeLessThan(0.5 - TURN_MARGIN)
    expect(insertFacing('stay', six[1], 'left')).toBe('right')
    expect(insertFacing('stay', six[4], 'left')).toBe('left')
  })
  it('leaving, it turns to the edge it leaves by: the nearer one, in the middle its side\'s', () => {
    const lay = stageLayout(['left', 'right'])
    expect(insertFacing('leave', lay[0], 'right')).toBe('left')
    expect(insertFacing('leave', lay[1], 'left')).toBe('right')
    expect(exitEdge(stageLayout(['left'])[0])).toBe('left')
    expect(exitEdge(stageLayout(['right'])[0])).toBe('right')
  })
  it('with reduced motion nothing slides or turns: each faces its resting way', () => {
    const lay = stageLayout(['left', 'right'])
    for (const phase of ['enter', 'stay', 'leave'] as const) {
      expect(insertFacing(phase, lay[0], 'left', true)).toBe('right')
      expect(insertFacing(phase, lay[1], 'right', true)).toBe('left')
    }
  })
})

describe('the stage on the Player window', () => {
  it('names each insert as players know it, never the real name before the reveal', () => {
    const scene = sceneOfTab({ stage: ['npc:spy', 'npc:host', 'pc:vela'], speaking: 'npc:spy' }, world, 'inn')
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
  it('each insert says its side (the right unsaid)', () => {
    const scene = sceneOfTab({ stage: ['pc:vela', 'npc:host'], sides: { 'pc:vela': 'left' } }, world)
    expect(scene.stage?.map(i => [i.name, i.side])).toEqual([['Vela', 'left'], ['Maud Callow', undefined]])
  })
  it('stands over a map too', () => {
    const scene = sceneOfTab({ view: 'map', stage: ['pc:vela'] }, world, 'inn')
    expect(scene.map).toBeDefined()
    expect(scene.stage?.map(i => i.name)).toEqual(['Vela'])
  })
  it('an NPC without a portrait shows its creature\'s art, facing as that art does', () => {
    expect(npcArt(npcs[1], { imageId: 'troll.png', facing: 'left' })).toMatchObject({ imageId: 'troll.png', facing: 'left' })
    expect(npcArt({ ...npcs[1], imageId: 'maud.png', facing: 'right' }, { imageId: 'troll.png', facing: 'left' })).toMatchObject({ imageId: 'maud.png', facing: 'right' })
  })
})

describe('per-tab scenes', () => {
  const inn: PlayTabRecord = { id: 'a', pcs: ['brannoc'], placeId: 'inn', player: { stage: ['npc:host'] } }
  const chapel: PlayTabRecord = { id: 'b', pcs: ['vela'], placeId: 'chapel' }
  const scene = (id: string) => { const t = focusedTab(tabs, id); return sceneOfTab(t?.player, world, t?.placeId) }
  const tabs = [inn, chapel]

  it('each tab has its own background and stage; switching tabs switches the scene', () => {
    expect(scene('a')).toEqual({ mode: 'story', locationId: 'inn', backgroundImageId: 'amber.png',
      stage: [{ key: insertKey('npc:host'), name: 'Maud Callow', imageId: 'maud-token.png' }] })
    expect(scene('b')).toEqual({ mode: 'story', locationId: 'chapel', backgroundImageId: 'blue.png' })
  })
  it('the first tab drives the Player window until one has focus (or after the focused one closed)', () => {
    expect(focusedTab(tabs, null)?.id).toBe('a')
    expect(focusedTab(tabs, 'gone')?.id).toBe('a')
    expect(focusedTab([], 'a')).toBeUndefined()
  })
  it('a banner shows without its place\'s name', () => {
    expect(JSON.stringify(scene('b'))).not.toContain('Chapel')
  })
  it('a tab whose group is in no place (or a place gone) shows players nothing', () => {
    expect(sceneOfTab(undefined, world)).toEqual({ mode: 'story' })
    expect(sceneOfTab({ show: 'inn' }, world, 'gone')).toEqual({ mode: 'story' })
  })
  it('a map shows only what players may see, shared by every tab (markers are the places\' own)', () => {
    const scene = sceneOfTab({ view: 'map' }, world, 'inn')
    expect(scene.mapOf).toEqual({ locationId: 'town' })
    // No place is named to players (labels are the DM's alone): the map's place, nor any on it.
    expect(scene).not.toHaveProperty('title')
    expect(scene.map).not.toHaveProperty('title')
    expect(JSON.stringify(scene)).not.toContain('Town')
    // The hidden chapel has a marker because Vela is there; the revealed inn, with no PCs, none (an image says the rest).
    expect(JSON.stringify(scene.map)).not.toMatch(/Inn|Chapel|"inn"|"chapel"/)
    expect(scene.map?.pins.map(p => p.id)).toEqual([playerPlaceKey('chapel')])
    expect(sceneOfTab({ map: 'town' }, { ...world, pcs: [] }, 'chapel').map?.pins).toEqual([])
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
  it('a tab with no PCs keeps its own state when PCs join it, and closing it drops its state', () => {
    const free: PlayTabRecord = { id: 'm', pcs: [], placeId: 'chapel', noPcs: true, player: { view: 'banner', stage: ['npc:priest'] } }
    expect(keepPlayerStates([{ id: 'm', pcs: ['y'], placeId: 'chapel' }], [free])[0].player).toEqual({ view: 'banner', stage: ['npc:priest'] })
    expect(keepPlayerStates([{ id: 'a', pcs: ['x'], placeId: 'inn' }], [stored[0], free])).toEqual([{ id: 'a', pcs: ['x'], placeId: 'inn', player: { show: 'inn' } }])
  })
  it('a tab with no PCs merged into the tab arriving at its place: that tab\'s state, the other\'s inserts after its own', () => {
    const free: PlayTabRecord = { id: 'm', pcs: [], placeId: 'chapel', noPcs: true, player: { view: 'map', stage: ['npc:priest', 'npc:spy'], sides: { 'npc:priest': 'left' }, speaking: 'npc:priest' } }
    const party: PlayTabRecord = { id: 'a', pcs: ['x'], placeId: 'inn', player: { view: 'banner', stage: ['npc:spy'] } }
    const [merged] = keepPlayerStates([{ id: 'a', pcs: ['x'], placeId: 'chapel' }], [party, free])
    expect(merged.player).toEqual({ view: 'banner', stage: ['npc:priest', 'npc:spy'], sides: { 'npc:priest': 'left' }, speaking: 'npc:priest' })
    // Its own view stays (with no state of its own, the other's).
    expect(mergePlayer(undefined, free.player)).toEqual(free.player)
    expect(mergePlayer({ stage: ['pc:x'] }, { view: 'map' })).toEqual({ stage: ['pc:x'] })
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
    expect(sceneOfTab(t.player, w, t.placeId)).toMatchObject({ locationId: 'chapel', backgroundImageId: 'blue.png' })
  })
  it('showing a map, it shows the map holding the new place: its own, else the closest up, else its banner', () => {
    const shows = (to: string) => { const t = move({ view: 'map' }, 'inn', to); return playerShows(t.player, t.placeId, places) }
    expect(shows('chapel')).toEqual({ view: 'map', map: 'town' })
    expect(shows('cellar')).toEqual({ view: 'map', map: 'cellar' })
    expect(shows('moor')).toEqual({ view: 'map', banner: 'moor' })
    const t = move({ view: 'map' }, 'chapel', 'cellar')
    expect(sceneOfTab(t.player, w, t.placeId).mapOf).toEqual({ locationId: 'cellar' })
  })
  it('it always shows its place\'s art (a new tab, an older file without a view), following the group', () => {
    expect(move(undefined, 'inn', 'chapel').player).toBeUndefined()
    expect(sceneOfTab(undefined, w, 'chapel')).toEqual({ mode: 'story', locationId: 'chapel', backgroundImageId: 'blue.png' })
    expect(playerShows(undefined, 'chapel', places)).toEqual({ view: 'banner', banner: 'chapel' })
    expect(sceneOfTab(move({ stage: ['pc:vela'] }, 'inn', 'chapel').player, w, 'chapel')).toMatchObject({ mode: 'story', backgroundImageId: 'blue.png', stage: [{ name: 'Vela' }] })
    // A new tab split off starts on its own place's banner.
    expect(sceneOfTab(keepPlayerStates([{ id: 'n', pcs: ['z'], placeId: 'moor' }], [])[0].player, w, 'moor')).toMatchObject({ locationId: 'moor', backgroundImageId: 'grey.png' })
    // A place without art shows no art; no place, nothing.
    expect(sceneOfTab(undefined, w, 'town')).toEqual({ mode: 'story', locationId: 'town' })
    expect(sceneOfTab(undefined, w)).toEqual({ mode: 'story' })
  })
  it('an event\'s banner shows instead of the place\'s, one-shot: until the group moves; the map view or another event replaces it', () => {
    const events = [
      { id: 'trial', name: 'A miscarriage of justice', notes: 'The judge is bought.', number: '1', bannerImageId: 'court.png', createdAt: at, updatedAt: at },
      { id: 'riot', name: 'The riot', notes: '', number: '2', bannerImageId: 'riot.png', createdAt: at, updatedAt: at },
      { id: 'plain', name: 'No art', notes: '', number: '3', createdAt: at, updatedAt: at },
    ]
    const we = { ...w, events }
    const shown = applyPlayerAction({ view: 'map', stage: ['pc:vela'] }, { kind: 'event', eventId: 'trial' })
    expect(shown).toEqual({ view: 'banner', event: 'trial', stage: ['pc:vela'] })
    expect(playerShows(shown, 'inn', places, events)).toEqual({ view: 'banner', event: 'trial' })
    // Player-safe: the event's image alone (no name, notes, id or place), the stage over it.
    const scene = sceneOfTab(shown, we, 'inn')
    expect(scene).toEqual({ mode: 'story', backgroundImageId: 'court.png', stage: [expect.objectContaining({ name: 'Vela' })] })
    expect(JSON.stringify(scene)).not.toMatch(/trial|justice|judge/)
    // Replaced by the map view or another event.
    expect(applyPlayerAction(shown, { kind: 'view', view: 'map' })).toEqual({ view: 'map', stage: ['pc:vela'] })
    const riot = applyPlayerAction(shown, { kind: 'event', eventId: 'riot' })
    expect(riot).toEqual({ view: 'banner', event: 'riot', stage: ['pc:vela'] })
    expect(sceneOfTab(riot, we, 'inn').backgroundImageId).toBe('riot.png')
    // The group moves: its new place's art again.
    expect(keepPlayerStates([tab('inn')], [tab('inn', shown)])[0].player).toEqual(shown)
    const t = move(shown, 'inn', 'chapel')
    expect(t.player).toEqual({ view: 'banner', stage: ['pc:vela'] })
    expect(sceneOfTab(t.player, we, t.placeId)).toMatchObject({ locationId: 'chapel', backgroundImageId: 'blue.png' })
    // An event gone, or without a banner, shows what the tab would without it.
    expect(sceneOfTab({ view: 'banner', event: 'gone' }, we, 'inn')).toMatchObject({ locationId: 'inn', backgroundImageId: 'amber.png' })
    expect(sceneOfTab({ view: 'banner', event: 'plain' }, we, 'inn')).toMatchObject({ locationId: 'inn', backgroundImageId: 'amber.png' })
  })
  it('a tab split off by a move starts on its own place, as a map when the tab it came from showed one', () => {
    const next = keepPlayerStates([tab('inn'), { id: 'b', pcs: ['y'], placeId: 'cellar' }],
      [{ id: 'a', pcs: ['x', 'y'], placeId: 'inn', player: { view: 'map' } }])
    expect(next[0].player).toEqual({ view: 'map' })
    expect(next[1].player).toEqual({ view: 'map' })
    expect(playerShows(next[1].player, 'cellar', places).map).toBe('cellar')
  })
})

describe('the stage over a map', () => {
  const arts = Array(10).fill(300 / 640)
  const frames = [['16:9', { width: 1600, height: 900, arts, map: true }], ['4:3', { width: 1200, height: 900, arts, map: true }]] as const
  const within = (p: StageSpot) => p.side === 'left'
    ? [STAGE_MARGIN, STAGE_BAND] : [1 - STAGE_BAND, 1 - STAGE_MARGIN]
  const layouts = (n: number): [string, StageSide[]][] => [
    ['all left', Array<StageSide>(n).fill('left')],
    ['all right', Array<StageSide>(n).fill('right')],
    ['split', [...Array<StageSide>(Math.floor(n / 2)).fill('left'), ...Array<StageSide>(n - Math.floor(n / 2)).fill('right')]],
  ]
  for (const [name, frame] of frames) {
    for (const n of [1, 2, 4, 6]) {
      for (const [how, sides] of layouts(n)) {
        it(`${n} (${how}), ${name}: everyone within their side's outer band, facing the middle, the middle clear`, () => {
          const lay = stageLayout(sides, undefined, frame)
          lay.forEach((p, i) => {
            expect(p.side).toBe(sides[i])
            const [a, b] = within(p)
            expect(p.x - p.width / 2).toBeGreaterThanOrEqual(a - 1e-9)
            expect(p.x + p.width / 2).toBeLessThanOrEqual(b + 1e-9)
            expect(p.facing).toBe(p.side === 'left' ? 'right' : 'left')
            expect(p.height + p.strip).toBeLessThanOrEqual(1)
          })
          expect(new Set(lay.map(p => p.scale)).size).toBe(1)
          const clear = stageClear(lay)!
          expect(clear.x0).toBe(sides.includes('left') ? STAGE_BAND : 0)
          expect(clear.x1).toBe(sides.includes('right') ? 1 - STAGE_BAND : 1)
          expect(clear.y1).toBeCloseTo(1 - lay[0].strip)
          lay.forEach(p => expect(p.x + p.width / 2 <= clear.x0 + 1e-9 || p.x - p.width / 2 >= clear.x1 - 1e-9).toBe(true))
        })
      }
    }
  }
  it('a single insert stands at its own side, never in the centre, full size', () => {
    for (const side of ['left', 'right'] as const) {
      const [p] = stageLayout([side], undefined, frames[0][1])
      expect(p.x).toBeCloseTo(side === 'left' ? (STAGE_MARGIN + STAGE_BAND) / 2 : 1 - (STAGE_MARGIN + STAGE_BAND) / 2)
      expect(p.scale).toBe(1)
    }
  })
  it('a banner lays out as before, and nobody on stage leaves everything clear', () => {
    expect(stageLayout(['right'], undefined, { width: 1600, height: 900, arts })[0].x).toBeCloseTo(0.5)
    expect(stageClear([])).toBeNull()
  })
})
