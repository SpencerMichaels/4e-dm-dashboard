import { ipcMain } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import dnd4e from '../../common/rules/dnd4e'
import { withConditionText } from '@common/rules/condition-text'
import { placesIn, playerMap } from '@common/location-map'
import { withPlayerAreas } from '@common/location-areas'
import { broadcastToAll, getDmWindow, getPlayerWindow, createPlayerWindow } from '../windows'
import * as store from '../data/adventure-store'
import type { Location, PlayerCharacter, SceneState } from '@common/types'

let currentScene: SceneState = { mode: 'story' }

export function registerSystemHandlers(): void {
  ipcMain.handle(CMD.SYSTEM_GET_RULES, async () => {
    // Serializable subset of the 4e rules module (no compendium provider)
    return {
      id: dnd4e.id,
      name: dnd4e.name,
      version: dnd4e.version,
      conditions: dnd4e.conditions.map(withConditionText),
      hpDescriptors: dnd4e.hpDescriptors,
      creatureBuilder: dnd4e.creatureBuilder,
      settings: dnd4e.settings,
    }
  })

  ipcMain.handle(CMD.PLAYER_WINDOW_SHOW, async () => {
    if (!getPlayerWindow()) createPlayerWindow()
    else getPlayerWindow()?.focus()
  })

  // A hidden window (the UI tests') stays hidden: focus would show it.
  ipcMain.handle(CMD.DM_WINDOW_FOCUS, async () => {
    const win = getDmWindow()
    if (win?.isVisible()) { if (win.isMinimized()) win.restore(); win.focus() }
  })

  ipcMain.handle(CMD.SCENE_SET, async (_e, scene: SceneState) => {
    currentScene = scene.mapOf ? await withMap(scene) : scene.portrait ? withPortrait(scene.portrait) : scene
    // Open the player window if it isn't already
    if (!getPlayerWindow()) createPlayerWindow()
    broadcastToAll(SYNC.SCENE_STATE, currentScene)
    return currentScene
  })
}

/** An NPC's portrait over the background shown now (a map's scene has none: the plain background). */
export function withPortrait(portrait: NonNullable<SceneState['portrait']>, current: SceneState = currentScene): SceneState {
  return { mode: 'story', locationId: current.locationId, backgroundImageId: current.backgroundImageId, portrait: { name: portrait.name, imageId: portrait.imageId } }
}

/** A map scene with what players may see of its map now (location-map.ts `playerMap`). */
async function withMap(scene: SceneState): Promise<SceneState> {
  const [locations, pcs, adventure] = await Promise.all([
    store.listEntities<Location>('location'), store.listEntities<PlayerCharacter>('player-character'), store.getActiveAdventure(),
  ])
  const id = scene.mapOf?.locationId ?? undefined
  const place = id ? locations.find(l => l.id === id) : undefined
  if (id && !place) return { mode: scene.mode }
  const map = place ? { name: place.name, imageId: place.mapImageId, sketch: place.mapSketch, rotation: place.mapRotation } : { name: adventure?.name ?? '', imageId: adventure?.mapImageId, rotation: adventure?.mapRotation }
  // A map whose places or blocks have areas shows only the revealed ones' squares (@common/location-areas).
  const grid = place ? place.mapGrid : adventure?.mapGrid
  const blocks = (place ? place.mapBlocks : adventure?.mapBlocks) ?? []
  return { ...scene, title: map.name, map: withPlayerAreas(playerMap(locations, pcs, id, map), placesIn(locations, id), map.imageId ? grid : undefined, blocks) }
}

/** After a location, a PC or the adventure changed: a map shown to players follows (PCs moved, pins revealed or moved). */
export async function refreshSceneMap(): Promise<void> {
  if (!currentScene.mapOf) return
  const before = JSON.stringify(currentScene)
  const next = await withMap(currentScene)
  if (JSON.stringify(next) === before) return
  currentScene = next
  broadcastToAll(SYNC.SCENE_STATE, currentScene)
}

export function getCurrentScene(): SceneState {
  return currentScene
}

export function setCurrentScene(scene: SceneState): void {
  currentScene = scene
}
