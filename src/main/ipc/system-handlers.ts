import { ipcMain } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import dnd4e from '../../common/rules/dnd4e'
import { withConditionText } from '@common/rules/condition-text'
import { applyPlayerAction, focusedTab, sceneOfTab, type PlayerAction, type TabPlayer } from '@common/play-player'
import { broadcastToAll, getDmWindow, getPlayerWindow, createPlayerWindow } from '../windows'
import * as store from '../data/adventure-store'
import type { Location, Npc, PlayerCharacter, SceneState } from '@common/types'
import { broadcastAdventureState } from './adventure-handlers'

// What the Player window shows (@common/play-player): the focused dashboard tab's state, or the fight while a combat
// runs. Main keeps which tab has focus (session state: the DM window says, `CMD.PLAY_FOCUS`), applies the DM's actions
// to that tab's state (`CMD.PLAY_PLAYER`, saved with the tab in adventure.json), and rebuilds the scene whenever what it
// shows may have changed.

let currentScene: SceneState = { mode: 'story' }
/** The dashboard tab the DM is on (in the adventure open then); none: the first. */
let focus: { adventureId: string; tabId: string | null } | null = null
const focusedTabId = () => focus && focus.adventureId === store.getActiveAdventureId() ? focus.tabId : null
/** The fight's scene while a combat runs (the initiative display over its background); the tab's comes back after. */
let combatScene: SceneState | null = null
/** What was shown before the adventure had any tab saved (the dashboard saves them as soon as it derives them). */
let loosePlayer: TabPlayer | undefined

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

  // The dashboard's focused tab: the Player window switches to its state.
  ipcMain.handle(CMD.PLAY_FOCUS, async (_e, tabId: string | null) => {
    const adventureId = store.getActiveAdventureId()
    focus = adventureId ? { adventureId, tabId } : null
    await refreshScene()
  })

  // Show on Player window, Show map, ...: into a tab's state (the focused one's unless `tabId` says), saved with it.
  ipcMain.handle(CMD.PLAY_PLAYER, async (_e, action: PlayerAction, tabId?: string) => {
    await playerAction(action, tabId)
    if (!getPlayerWindow()) createPlayerWindow()
    return currentScene
  })
}

/** Applies an action to a tab's Player window state and saves it; the Player window follows. */
export async function playerAction(action: PlayerAction, tabId?: string): Promise<void> {
  if (!store.getActiveAdventureId()) return
  await store.updateAdventure(meta => {
    const tabs = meta.play?.tabs ?? []
    const target = tabId ? tabs.find(t => t.id === tabId) : focusedTab(tabs, focusedTabId())
    if (!target) { if (!tabId) loosePlayer = applyPlayerAction(loosePlayer, action); return {} }
    return {
      play: {
        ...meta.play, tabs: tabs.map(t => {
          if (t.id !== target.id) return t
          const { player: _old, ...rest } = t
          const player = applyPlayerAction(t.player, action)
          return player ? { ...rest, player } : rest
        }),
      },
    }
  })
  await broadcastAdventureState()
  await refreshScene()
}

/** The focused tab's scene, built from the adventure now. */
async function storyScene(): Promise<SceneState> {
  const adventure = await store.getActiveAdventure()
  if (!adventure) return { mode: 'story' }
  const tabs = adventure.play?.tabs
  const player = tabs?.length ? focusedTab(tabs, focusedTabId())?.player : loosePlayer
  if (!player) return { mode: 'story' }
  const [locations, pcs, npcs] = await Promise.all([
    store.listEntities<Location>('location'), store.listEntities<PlayerCharacter>('player-character'), store.listEntities<Npc>('npc'),
  ])
  return sceneOfTab(player, { locations, pcs, npcs })
}

let refreshing: Promise<void> = Promise.resolve()

/**
 * Rebuilds what the Player window shows (the fight's scene while a combat runs, else the focused tab's) and sends it
 * when it changed: after a tab's state or focus changed, and after a place, a PC, an NPC or the adventure changed (a
 * map's pins, a banner, a name revealed). One at a time, so the last change is the one shown.
 */
export function refreshScene(): Promise<void> {
  refreshing = refreshing.then(async () => {
    const next = combatScene ?? await storyScene()
    if (JSON.stringify(next) === JSON.stringify(currentScene)) return
    currentScene = next
    broadcastToAll(SYNC.SCENE_STATE, currentScene)
  }).catch(e => console.error('Player window scene:', e))
  return refreshing
}

/** A combat started: the Player window shows the fight (its background) until it ends. */
export function enterCombatScene(scene: SceneState): void {
  combatScene = scene
  currentScene = scene
  broadcastToAll(SYNC.SCENE_STATE, scene)
}

/** The combat ended: the focused tab's state comes back. */
export function leaveCombatScene(): Promise<void> {
  combatScene = null
  return refreshScene()
}

/** Another adventure opened: its tabs (the DM window says which is focused). */
export function adventureOpened(): Promise<void> {
  loosePlayer = undefined
  return refreshScene()
}

export function getCurrentScene(): SceneState {
  return currentScene
}
