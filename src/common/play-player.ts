// What players see for each dashboard tab (the "Play Dashboard and Theater Inserts" proposal, build step 5): a tab owns
// its Player window state, saved with it in adventure.json (`PlayTabRecord.player`), and the Player window shows the
// focused tab's. Main is the source of truth: it keeps which tab has focus (session state, sent by the DM window), applies
// the DM's actions to that tab's state (Show on Player window, Show map, ...) and builds the `SceneState` players get
// from it (`sceneOfTab`). Revealed pins and rooms are the places' own, so they are shared by every tab. Pure, shared by
// main and the renderer.

import type { Location, Npc, PlayerCharacter, SceneState } from './types'
import type { PlayTabRecord } from './play'
import { placesIn, playerMap } from './location-map'
import { withPlayerAreas } from './location-areas'
import { playerName } from './known-as'

/** A tab's Player window state. Everything is optional: an empty state shows players nothing. */
export interface TabPlayer {
  /** The place shown (Show on Player window): its banner as the background, its name as the title. */
  show?: string
  /** The place whose map is shown instead (Show map on Player window). */
  map?: string
  /** An NPC's portrait shown alone (the NPC pane's Show on Player window), over the background. */
  portrait?: string
}

/** What the DM does to a tab's Player window state. */
export type PlayerAction =
  | { kind: 'show'; locationId: string }
  | { kind: 'map'; locationId: string }
  | { kind: 'portrait'; npcId: string }

/** A tab's state after an action (undefined when nothing is left in it). */
export function applyPlayerAction(state: TabPlayer | undefined, action: PlayerAction): TabPlayer | undefined {
  const s: TabPlayer = { ...state }
  switch (action.kind) {
    // A place shown replaces its map and a portrait; a map replaces a portrait (the background stays for when it goes).
    case 'show': s.show = action.locationId; delete s.map; delete s.portrait; break
    case 'map': s.map = action.locationId; delete s.portrait; break
    case 'portrait': s.portrait = action.npcId; delete s.map; break
  }
  return tidy(s)
}

const tidy = (s: TabPlayer): TabPlayer | undefined => {
  for (const k of Object.keys(s) as (keyof TabPlayer)[]) if (s[k] === undefined) delete s[k]
  return Object.keys(s).length ? s : undefined
}

/** The tab that drives the Player window: the focused one, else the first. */
export function focusedTab<T extends { id: string }>(tabs: readonly T[] | undefined, focused: string | null | undefined): T | undefined {
  return tabs?.find(t => t.id === focused) ?? tabs?.[0]
}

/**
 * The tabs the DM window saves (it derives them from where the PCs are), each with the Player window state main keeps
 * for its id: the DM window never writes it, so a save can't undo an action main applied meanwhile. A tab that closed
 * takes its state with it. A new tab (some PCs split off) starts with a copy of the state of the tab most of its PCs
 * came from, so players keep seeing what they saw until the DM shows them something else.
 */
export function keepPlayerStates(incoming: readonly PlayTabRecord[], stored: readonly PlayTabRecord[] | undefined): PlayTabRecord[] {
  const before = stored ?? []
  return incoming.map(t => {
    const { player: _ignored, ...rest } = t
    const own = before.find(s => s.id === t.id)
    const from = own ?? [...before].map(s => ({ s, n: s.pcs.filter(id => t.pcs.includes(id)).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)[0]?.s
    const player = from?.player
    return player ? { ...rest, player: structuredClone(player) } : rest
  })
}

/** What a scene is built from: the adventure's places, PCs and NPCs. */
export interface SceneWorld {
  locations: readonly Location[]
  pcs: readonly PlayerCharacter[]
  npcs: readonly Npc[]
}

/**
 * What players see for a tab's state: the place shown (its banner and name), else nothing; its map instead when one is
 * shown (only what players may see: `playerMap`, `withPlayerAreas`); an NPC's portrait over the background, named as
 * players know it (never the real name before the reveal).
 */
export function sceneOfTab(player: TabPlayer | undefined, world: SceneWorld): SceneState {
  const scene: SceneState = { mode: 'story' }
  const shown = player?.show ? world.locations.find(l => l.id === player.show) : undefined
  if (shown) Object.assign(scene, { locationId: shown.id, backgroundImageId: shown.sceneImageId, title: shown.name })
  const mapOf = player?.map ? world.locations.find(l => l.id === player.map) : undefined
  if (mapOf) {
    scene.mapOf = { locationId: mapOf.id }
    scene.title = mapOf.name
    // A map whose places or blocks have areas shows only the revealed ones' squares (@common/location-areas).
    scene.map = withPlayerAreas(playerMap(world.locations, world.pcs, mapOf), placesIn(world.locations, mapOf.id), mapOf.mapImageId ? mapOf.mapGrid : undefined, mapOf.mapBlocks ?? [])
  }
  const npc = player?.portrait ? world.npcs.find(n => n.id === player.portrait) : undefined
  if (npc) scene.portrait = { name: playerName(npc), imageId: npc.imageId ?? npc.tokenImageId, npcId: npc.id }
  return scene
}
