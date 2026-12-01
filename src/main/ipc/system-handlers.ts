import { ipcMain } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import dnd4e from '../../common/rules/dnd4e'
import { withConditionText } from '@common/rules/condition-text'
import { applyPlayerAction, focusedTab, npcArt, sceneOfTab, type PlayerAction, type StageArt, type StageWho, type TabPlayer } from '@common/play-player'
import { encounterRowName } from '@common/npcs'
import { adventureSources, resolveRow, rowKnownAs } from '../combat/encounter-combatants'
import { broadcastToAll, getDmWindow, getPlayerWindow, createPlayerWindow } from '../windows'
import * as store from '../data/adventure-store'
import type { Encounter, Location, Npc, PlayerCharacter, SceneState } from '@common/types'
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
/** The last scene of a tab shown (not the fight's): kept while the focused tab is not saved yet. */
let storyShown: SceneState = { mode: 'story' }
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
          const player = applyPlayerAction(t.player, action, t.placeId)
          return player ? { ...rest, player } : rest
        }),
      },
    }
  })
  await broadcastAdventureState()
  await refreshScene()
}

/**
 * The focused tab's scene, built from the adventure now. A focused tab not saved yet (a tab just opened: the DM window
 * sends its focus while its save is still being written) keeps what is shown, its save refreshing it; it never falls
 * back to the first tab meanwhile, which flashed that tab's banner on the Player window.
 */
async function storyScene(): Promise<SceneState> {
  const adventure = await store.getActiveAdventure()
  if (!adventure) return { mode: 'story' }
  const tabs = adventure.play?.tabs
  const focusedId = focusedTabId()
  if (tabs?.length && focusedId && !tabs.some(t => t.id === focusedId)) return storyShown
  const tab = tabs?.length ? focusedTab(tabs, focusedId) : undefined
  const player = tabs?.length ? tab?.player : loosePlayer
  if (!player) return { mode: 'story' }
  const [locations, pcs, npcs] = await Promise.all([
    store.listEntities<Location>('location'), store.listEntities<PlayerCharacter>('player-character'), store.listEntities<Npc>('npc'),
  ])
  return sceneOfTab(player, { locations, pcs, npcs, stageArt: await stageArt(player.stage ?? [], npcs) }, tab?.placeId)
}

/**
 * The art of what is on stage that needs the adventure's creatures: an encounter creature (its row resolved as combat
 * would: its art, its name and known-as name), and an NPC with a creature (its portrait, else its creature's art).
 */
async function stageArt(stage: readonly StageWho[], npcs: readonly Npc[]): Promise<((who: StageWho) => StageArt | undefined) | undefined> {
  const npcOf = (who: StageWho) => who.startsWith('npc:') ? npcs.find(n => `npc:${n.id}` === who) : undefined
  if (!stage.some(w => w.startsWith('creature:') || npcOf(w)?.creature)) return undefined
  const [encounters, sources] = await Promise.all([store.listEntities<Encounter>('encounter'), adventureSources()])
  const arts = new Map<StageWho, StageArt>()
  for (const who of stage) {
    const npc = npcOf(who)
    if (npc?.creature) {
      const row = resolveRow({ npcId: npc.id, count: 1 }, sources)
      arts.set(who, npcArt(npc, row ?? undefined))
    } else if (who.startsWith('creature:')) {
      const [, encounterId, index] = who.split(':')
      const ec = encounters.find(e => e.id === encounterId)?.creatures[Number(index)]
      const row = ec && resolveRow(ec, sources)
      if (ec && row) arts.set(who, { name: encounterRowName(ec, row), ...rowKnownAs(ec, row), imageId: row.imageId ?? row.tokenImageId, facing: row.imageId ? row.facing : undefined })
    }
  }
  return who => arts.get(who)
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
    if (!combatScene) storyShown = next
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
  storyShown = { mode: 'story' }
  return refreshScene()
}

export function getCurrentScene(): SceneState {
  return currentScene
}
