// What players see for each dashboard tab (the "Play Dashboard and Theater Inserts" proposal, build steps 5 and 6): a
// tab owns its Player window state, saved with it in adventure.json (`PlayTabRecord.player`), and the Player window shows
// the focused tab's. Main is the source of truth: it keeps which tab has focus (session state, sent by the DM window),
// applies the DM's actions to that tab's state (Show on Player window, Show map, the stage) and builds the `SceneState`
// players get from it (`sceneOfTab`). Revealed pins and rooms are the places' own, so they are shared by every tab.
// The stage (theater inserts): full-body portraits along the bottom of the Player window, any number (past about four
// they overlap like a fanned deck), one maybe speaking, each turned toward the middle (`stageLayout`). Pure, shared by
// main and both renderers.

import type { Facing, Location, Npc, PlayerCharacter, PlayerInsert, SceneState } from './types'
import { mapHolder, type PlayTabRecord } from './play'
import { placesIn, playerMap } from './location-map'
import { withPlayerAreas } from './location-areas'
import { playerName, type KnownAs } from './known-as'

/**
 * Who stands on the stage: "npc:<id>", "pc:<id>", or an encounter's creature row, "creature:<encounterId>:<row index>"
 * (the dashboard's Cast rows' keys).
 */
export type StageWho = string

/**
 * A tab's Player window state. Everything is optional: an empty state shows players nothing. What it shows follows the
 * tab's group: `view` says how (its place's banner, or the map holding its place), and the place is the group's own
 * (`PlayTabRecord.placeId`) unless the DM showed another (`at`), which lasts until the group moves (`moved`). So a move
 * anywhere brings players to where the party is, in the same view (`playerShows`).
 */
export interface TabPlayer {
  /** How the place shows: its banner ("banner", Show on Player window) or the map holding it ("map", Show map); none: nothing. */
  view?: PlayerView
  /** Another place shown instead of the group's own (Show on Player window there), until the group moves. */
  at?: string
  /** Older files (before the Player window followed the group): the place shown, read as `view` "banner" with `at`. */
  show?: string
  /** Older files: the place whose map was shown, read as `view` "map" with `at`. */
  map?: string
  /** Who is on stage, in order (left to right). */
  stage?: StageWho[]
  /** Who of them is speaking. */
  speaking?: StageWho
}

export type PlayerView = 'banner' | 'map'

/** A state in the current shape (an older file's `show` and `map` read as `view` and `at`). */
function current(state: TabPlayer | undefined): TabPlayer {
  if (!state) return {}
  const { show, map, ...rest } = state
  if (rest.view || (!show && !map)) return rest
  return { ...rest, view: map ? 'map' : 'banner', at: map ?? show }
}

/** The state after its group moved: the same view of the group's new place (another place shown is forgotten). */
export function moved(state: TabPlayer | undefined): TabPlayer | undefined {
  if (!state) return undefined
  const { at: _at, ...rest } = current(state)
  return tidy({ ...rest })
}

type MapPlace = Pick<Location, 'id' | 'parentId' | 'name' | 'key' | 'mapPos' | 'mapImageId' | 'mapSketch'>

/** What a tab shows: the place whose banner, or whose map; `following`: of the group's own place (none shown by the DM). */
export interface PlayerShows { view?: PlayerView; banner?: string; map?: string; following: boolean }

/**
 * What a tab shows players, its group at `placeId`: in the "map" view the map holding the place (its own, else the
 * closest up, as `mapHolder` picks; its banner when no map shows it), in the "banner" view its banner. The place is the
 * one the DM showed (`at`), else the group's.
 */
export function playerShows(state: TabPlayer | undefined, placeId: string | undefined, locations: readonly MapPlace[]): PlayerShows {
  const { view, at } = current(state)
  const place = at ?? placeId
  const following = !at
  if (!view || !place || !locations.some(l => l.id === place)) return { view, following }
  if (view === 'map') {
    const h = mapHolder(locations, place)
    const holder = h && locations.find(l => l.id === h.holderId)
    if (holder && (holder.mapImageId || holder.mapSketch)) return { view, map: holder.id, following }
  }
  return { view, banner: place, following }
}

/** What the DM does to a tab's Player window state. */
export type PlayerAction =
  /** Its banner: the group's own place follows the group; another stays until the group moves. */
  | { kind: 'show'; locationId: string }
  /** The map that shows this place (its own, else the closest up): the group's own place follows the group. */
  | { kind: 'map'; locationId: string }
  /** On stage (at the end), or off it when there. */
  | { kind: 'stage'; who: StageWho }
  | { kind: 'unstage'; who: StageWho }
  /** That one speaks; again (or null): nobody speaks. */
  | { kind: 'speak'; who: StageWho | null }
  | { kind: 'clear-stage' }
  /** Moves an insert to index `to` (in the stage without it). */
  | { kind: 'move-insert'; who: StageWho; to: number }
  /** The stage as it was (Ctrl+Z on Home). */
  | { kind: 'set-stage'; stage: StageWho[]; speaking?: StageWho }

/**
 * A tab's state after an action (undefined when nothing is left in it). `placeId` is where the tab's group is: showing
 * that place (its banner or its map) follows the group; another place is shown until the group moves.
 */
export function applyPlayerAction(state: TabPlayer | undefined, action: PlayerAction, placeId?: string): TabPlayer | undefined {
  const s: TabPlayer = { ...current(state), stage: [...state?.stage ?? []] }
  const stage = s.stage!
  switch (action.kind) {
    // The stage stays: it stands over either.
    case 'show': case 'map':
      s.view = action.kind === 'show' ? 'banner' : 'map'
      s.at = action.locationId === placeId ? undefined : action.locationId
      break
    case 'stage': {
      const i = stage.indexOf(action.who)
      if (i >= 0) stage.splice(i, 1); else stage.push(action.who)
      break
    }
    case 'unstage': { const i = stage.indexOf(action.who); if (i >= 0) stage.splice(i, 1); break }
    case 'speak': s.speaking = action.who && action.who !== s.speaking && stage.includes(action.who) ? action.who : undefined; break
    case 'clear-stage': stage.length = 0; break
    case 'move-insert': {
      const i = stage.indexOf(action.who)
      if (i < 0) break
      stage.splice(i, 1)
      stage.splice(Math.max(0, Math.min(stage.length, action.to)), 0, action.who)
      break
    }
    case 'set-stage': stage.splice(0, stage.length, ...action.stage); s.speaking = action.speaking; break
  }
  if (s.speaking && !stage.includes(s.speaking)) delete s.speaking
  return tidy(s)
}

const tidy = (s: TabPlayer): TabPlayer | undefined => {
  if (!s.stage?.length) delete s.stage
  for (const k of Object.keys(s) as (keyof TabPlayer)[]) if (s[k] === undefined) delete s[k]
  return Object.keys(s).length ? s : undefined
}

/** The tab that drives the Player window: the focused one, else the first. */
export function focusedTab<T extends { id: string }>(tabs: readonly T[] | undefined, focused: string | null | undefined): T | undefined {
  return tabs?.find(t => t.id === focused) ?? tabs?.[0]
}

/**
 * The tabs the DM window saves (it derives them from where the PCs are), each with the Player window state main keeps
 * for its id: the DM window never writes it, so a save can't undo an action main applied meanwhile. A tab whose group
 * moved (its place changed) follows it: the same view of its new place, another place the DM showed forgotten
 * (`moved`); the stage stays. A tab that closed takes its state with it. A new tab (some PCs split off) starts with the
 * view and stage of the tab most of its PCs came from, on its own place.
 */
export function keepPlayerStates(incoming: readonly PlayTabRecord[], stored: readonly PlayTabRecord[] | undefined): PlayTabRecord[] {
  const before = stored ?? []
  return incoming.map(t => {
    const { player: _ignored, ...rest } = t
    const own = before.find(s => s.id === t.id)
    const from = own ?? [...before].map(s => ({ s, n: s.pcs.filter(id => t.pcs.includes(id)).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)[0]?.s
    const player = from && (from === own && own.placeId === t.placeId ? from.player : moved(from.player))
    return player ? { ...rest, player: structuredClone(player) } : rest
  })
}

// ── The stage ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** An insert's box, as a fraction of the window's width (its height is `INSERT_HEIGHT` of the window's). */
export const INSERT_WIDTH = 0.22
export const INSERT_HEIGHT = 0.8
/** Up to this many stand apart; more overlap, the span staying the same. */
export const STAGE_APART = 4
/** Centres one gap apart while they stand apart; the outermost centres of a crowded stage. */
const GAP = 0.24
const SPAN = GAP * (STAGE_APART - 1)

/**
 * Where each of `n` inserts stands: its centre (`x`, 0-1 across the window) and its stacking order (`z`: later ones over
 * earlier ones, the speaker over all). Up to `STAGE_APART` stand apart, centred; past that they overlap progressively
 * over the same span, like a fanned deck of cards, each still recognisable.
 */
export function stageLayout(n: number, speaking?: number): { x: number; z: number }[] {
  const gap = n <= STAGE_APART ? GAP : SPAN / (n - 1)
  return Array.from({ length: n }, (_, i) => ({ x: 0.5 + (i - (n - 1) / 2) * gap, z: i === speaking ? n + 1 : i + 1 }))
}

/** Which way an insert at `x` faces: toward the middle (left of centre right, right of centre left), in the middle as drawn. */
export function facingAt(x: number, art: Facing = 'right'): Facing {
  if (Math.abs(x - 0.5) < 1e-6) return art
  return x < 0.5 ? 'right' : 'left'
}

/** Whether an insert at `x` is drawn mirrored (its art faces away from the middle). */
export const flippedAt = (x: number, art: Facing = 'right') => facingAt(x, art) !== art

/** What an insert shows, before its name is made player-safe. */
export interface StageArt extends KnownAs {
  name: string
  imageId?: string
  facing?: Facing
}

/** A stage key players may see: no name or record id in it, stable for the same `who`. */
export function insertKey(who: StageWho): string {
  let h = 0x811c9dc5
  for (let i = 0; i < who.length; i++) h = Math.imul(h ^ who.charCodeAt(i), 0x01000193)
  return 'i' + (h >>> 0).toString(36)
}

/** The stage as players see it: each insert named as they know it (the known-as name until the reveal); unknown ones left out. */
export function playerInserts(stage: readonly StageWho[], speaking: StageWho | undefined, artOf: (who: StageWho) => StageArt | undefined): PlayerInsert[] {
  return stage.flatMap(who => {
    const art = artOf(who)
    if (!art) return []
    return [{
      key: insertKey(who), name: playerName(art),
      ...(art.imageId ? { imageId: art.imageId } : {}),
      ...(art.facing === 'left' ? { facing: 'left' as const } : {}),
      ...(who === speaking ? { speaking: true } : {}),
    }]
  })
}

/** An NPC's art on stage: its portrait (else its creature's art, `creature`, else either token) and its facing. */
export function npcArt(npc: Npc, creature?: { imageId?: string; tokenImageId?: string; facing?: Facing }): StageArt {
  const imageId = npc.imageId ?? creature?.imageId ?? npc.tokenImageId ?? creature?.tokenImageId
  const facing = npc.imageId ? npc.facing : creature?.imageId ? creature.facing : npc.facing
  return { name: npc.name, knownAs: npc.knownAs, nameRevealed: npc.nameRevealed, imageId, facing }
}

/** A PC's art on stage: its portrait (else its token). */
export const pcArt = (pc: PlayerCharacter): StageArt => ({ name: pc.name, imageId: pc.imageId ?? pc.tokenImageId, facing: pc.facing })

// ── The scene ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a scene is built from: the adventure's places, PCs and NPCs, and the art of encounter creatures on stage. */
export interface SceneWorld {
  locations: readonly Location[]
  pcs: readonly PlayerCharacter[]
  npcs: readonly Npc[]
  /** An insert's art main resolved (an encounter creature's; an NPC's with its creature's art). */
  stageArt?: (who: StageWho) => StageArt | undefined
}

/** An insert's art from the world: main's resolution first, else the NPC's or PC's own. */
function artIn(world: SceneWorld) {
  return (who: StageWho): StageArt | undefined => {
    const resolved = world.stageArt?.(who)
    if (resolved) return resolved
    const [kind, id] = who.split(':')
    if (kind === 'npc') { const n = world.npcs.find(x => x.id === id); return n && npcArt(n) }
    if (kind === 'pc') { const p = world.pcs.find(x => x.id === id); return p && pcArt(p) }
    return undefined
  }
}

/**
 * What players see for a tab's state, its group at `placeId` (`playerShows`): a place's banner and name, or a map (only
 * what players may see: `playerMap`, `withPlayerAreas`), else nothing; the stage over either, each insert named as
 * players know it (never the real name before the reveal).
 */
export function sceneOfTab(player: TabPlayer | undefined, world: SceneWorld, placeId?: string): SceneState {
  const scene: SceneState = { mode: 'story' }
  const shows = playerShows(player, placeId, world.locations)
  const shown = shows.banner ? world.locations.find(l => l.id === shows.banner) : undefined
  if (shown) Object.assign(scene, { locationId: shown.id, backgroundImageId: shown.sceneImageId, title: shown.name })
  const mapOf = shows.map ? world.locations.find(l => l.id === shows.map) : undefined
  if (mapOf) {
    scene.mapOf = { locationId: mapOf.id }
    scene.title = mapOf.name
    // A map whose places or blocks have areas shows only the revealed ones' squares (@common/location-areas).
    scene.map = withPlayerAreas(playerMap(world.locations, world.pcs, mapOf), placesIn(world.locations, mapOf.id), mapOf.mapImageId ? mapOf.mapGrid : undefined, mapOf.mapBlocks ?? [])
  }
  const stage = player?.stage?.length ? playerInserts(player.stage, player.speaking, artIn(world)) : []
  if (stage.length) scene.stage = stage
  return scene
}
