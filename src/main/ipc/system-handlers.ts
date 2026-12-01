import { ipcMain } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import dnd4e from '../../common/rules/dnd4e'
import { withConditionText } from '@common/rules/condition-text'
import { placesIn, playerMap } from '@common/location-map'
import { withPlayerAreas } from '@common/location-areas'
import { broadcastToAll, getDmWindow, getPlayerWindow, createPlayerWindow } from '../windows'
import * as store from '../data/adventure-store'
import type { Location, Npc, PlayerCharacter, SceneState } from '@common/types'
import { playerName } from '@common/known-as'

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

  // The dashboard's Player window panel: what it shows now, small. An offscreen window (the UI tests') may give nothing.
  ipcMain.handle(CMD.PLAYER_WINDOW_THUMBNAIL, async () => {
    const win = getPlayerWindow()
    if (!win || win.isDestroyed()) return null
    const image = await win.webContents.capturePage().catch(() => null)
    if (!image || image.isEmpty()) return ''
    return image.resize({ width: 480 }).toDataURL()
  })

  // A hidden window (the UI tests') stays hidden: focus would show it.
  ipcMain.handle(CMD.DM_WINDOW_FOCUS, async () => {
    const win = getDmWindow()
    if (win?.isVisible()) { if (win.isMinimized()) win.restore(); win.focus() }
  })

  ipcMain.handle(CMD.SCENE_SET, async (_e, scene: SceneState) => {
    currentScene = scene.mapOf ? await withMap(scene) : scene.portrait ? withPortrait(await playerPortrait(scene.portrait)) : scene
    // Open the player window if it isn't already
    if (!getPlayerWindow()) createPlayerWindow()
    broadcastToAll(SYNC.SCENE_STATE, currentScene)
    return currentScene
  })
}

/** An NPC's portrait over the background shown now (a map's scene has none: the plain background). */
export function withPortrait(portrait: NonNullable<SceneState['portrait']>, current: SceneState = currentScene): SceneState {
  return { mode: 'story', locationId: current.locationId, backgroundImageId: current.backgroundImageId, portrait: { name: portrait.name, imageId: portrait.imageId, ...(portrait.npcId ? { npcId: portrait.npcId } : {}) } }
}

/** A portrait named as players know its NPC (its known-as name until the reveal), never the real name before it. */
export function portraitFor(portrait: NonNullable<SceneState['portrait']>, npc: Npc | null | undefined): NonNullable<SceneState['portrait']> {
  if (!portrait.npcId) return portrait
  return { ...portrait, name: npc ? playerName(npc) : '' }
}

async function playerPortrait(portrait: NonNullable<SceneState['portrait']>): Promise<NonNullable<SceneState['portrait']>> {
  return portraitFor(portrait, portrait.npcId ? await store.getEntity<Npc>('npc', portrait.npcId) : null)
}

/** An NPC changed: a portrait of it on the Player window follows (its name revealed or hidden, its known-as name edited). */
export function refreshScenePortrait(npc: Npc): void {
  const p = currentScene.portrait
  if (!p || p.npcId !== npc.id) return
  const next = portraitFor(p, npc)
  if (next.name === p.name) return
  currentScene = { ...currentScene, portrait: next }
  broadcastToAll(SYNC.SCENE_STATE, currentScene)
}

/** A map scene with what players may see of its map now (location-map.ts `playerMap`). */
async function withMap(scene: SceneState): Promise<SceneState> {
  const [locations, pcs] = await Promise.all([store.listEntities<Location>('location'), store.listEntities<PlayerCharacter>('player-character')])
  const place = locations.find(l => l.id === scene.mapOf?.locationId)
  if (!place) return { mode: scene.mode }
  // A map whose places or blocks have areas shows only the revealed ones' squares (@common/location-areas).
  return { ...scene, title: place.name, map: withPlayerAreas(playerMap(locations, pcs, place), placesIn(locations, place.id), place.mapImageId ? place.mapGrid : undefined, place.mapBlocks ?? []) }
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
