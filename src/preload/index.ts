import { contextBridge, ipcRenderer } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import type {
  AppliedCondition,
  AppliedEffect,
  CombatantState,
  CombatState,
  CompendiumAnnotation,
  EncounterCreature,
  EntityType,
  PlayerCombatState,
  SceneState,
} from '@common/types'
import type { EncounterContents } from '@common/encounter-name'
import type { PlayerAction } from '@common/play-player'
import type { AppSettings } from '@common/app-settings'
import type { ThemePreference } from '@kit/theme'

// DM preload — full API: commands + sync

const api = {
  /** FOUR_E_DEBUG_POINTER=1 in the environment: canvases log the pointer events they get (shared/pointer-debug.ts). */
  debugPointer: process.env.FOUR_E_DEBUG_POINTER === '1',
  authoring: {
    call: (method: string, args: Record<string, unknown> = {}): Promise<any> => ipcRenderer.invoke(CMD.AUTHORING_CALL, method, args),
    onChange: (callback: (event: { draft?: import('../common/authoring/types').Draft; open?: string }) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, value: { draft?: import('../common/authoring/types').Draft; open?: string }) => callback(value)
      ipcRenderer.on(SYNC.AUTHORING, handler)
      return () => { ipcRenderer.removeListener(SYNC.AUTHORING, handler) }
    },
  },
  // Adventure commands
  adventure: {
    create: (name: string) => ipcRenderer.invoke(CMD.ADVENTURE_CREATE, name),
    open: (adventureId: string) => ipcRenderer.invoke(CMD.ADVENTURE_OPEN, adventureId),
    list: () => ipcRenderer.invoke(CMD.ADVENTURE_LIST),
    update: (patch: Record<string, unknown>) => ipcRenderer.invoke(CMD.ADVENTURE_UPDATE, patch),
    delete: (adventureId: string) => ipcRenderer.invoke(CMD.ADVENTURE_DELETE, adventureId),
  },

  // Entity CRUD
  entity: {
    // `home`: "library" for a Library entry; otherwise the open adventure.
    save: (entityType: EntityType, entity: Record<string, unknown>, home?: string) => ipcRenderer.invoke(CMD.ENTITY_SAVE, entityType, entity, home),
    delete: (entityType: EntityType, entityId: string, home?: string) => ipcRenderer.invoke(CMD.ENTITY_DELETE, entityType, entityId, home),
    get: (entityType: EntityType, entityId: string) => ipcRenderer.invoke(CMD.ENTITY_GET, entityType, entityId),
    list: (entityType: EntityType) => ipcRenderer.invoke(CMD.ENTITY_LIST, entityType),
  },

  // The Library: custom entries shared by every adventure (saved and deleted through entity with home "library").
  library: {
    state: () => ipcRenderer.invoke(CMD.LIBRARY_STATE) as Promise<Record<string, unknown[]>>,
    usage: (entityType: EntityType, id: string) => ipcRenderer.invoke(CMD.LIBRARY_USAGE, entityType, id) as Promise<{ adventureId: string; name: string; uses: number }[]>,
    /** Moves an entry into the Library (`shared`) or out of it into the open adventure; references follow it. */
    share: (entityType: EntityType, id: string, shared: boolean) => ipcRenderer.invoke(CMD.ENTRY_SHARE, entityType, id, shared) as Promise<void>,
  },

  // The story's Arcs and Parts: changes touching several files (renames, notes and marks save as entities)
  story: {
    /** A new Part in `arcId` (undefined: the last Arc; null: no Arc) at `index` among its Parts (undefined: last). */
    addPart: (arcId?: string | null, index?: number) => ipcRenderer.invoke(CMD.STORY_PART_ADD, arcId, index) as Promise<Record<string, unknown>>,
    /** Moves a Part into `arcId` (null: no Arc) at `index` among that Arc's Parts. */
    movePart: (partId: string, index: number, arcId: string | null) => ipcRenderer.invoke(CMD.STORY_PART_MOVE, partId, index, arcId) as Promise<void>,
    deletePart: (partId: string) => ipcRenderer.invoke(CMD.STORY_PART_DELETE, partId) as Promise<void>,
    addArc: (name?: string) => ipcRenderer.invoke(CMD.STORY_ARC_ADD, name) as Promise<Record<string, unknown>>,
    deleteArc: (arcId: string) => ipcRenderer.invoke(CMD.STORY_ARC_DELETE, arcId) as Promise<void>,
  },

  // Player characters
  pc: {
    /** Imports .dnd4e / .4ecb files: new PCs, or updates (`targetId`: that PC). */
    import: (files: { name: string; text: string }[], targetId?: string): Promise<{ created: string[]; updated: string[]; errors: string[] }> =>
      ipcRenderer.invoke(CMD.PC_IMPORT, files, targetId),
    /** Moves PCs to a place together (one broadcast); each keeps the place it left in its history. */
    /** Moves PCs to a place together; `blockId`: onto that block of its map (a passage). */
    move: (pcIds: string[], locationId: string, blockId?: string) => ipcRenderer.invoke(CMD.PC_MOVE, pcIds, locationId, blockId) as Promise<void>,
  },

  // NPCs
  npc: {
    /** Moves NPCs to a place (null: none), together; each keeps the place it left in its history. */
    move: (npcIds: string[], locationId: string | null) => ipcRenderer.invoke(CMD.NPC_MOVE, npcIds, locationId) as Promise<void>,
  },

  // Combat commands
  combat: {
    /** `from`: a dashboard tab, whose group alone joins and whose place's banner is the fight's background. */
    init: (encounterId?: string, from?: { pcIds?: string[]; placeId: string }) => ipcRenderer.invoke(CMD.COMBAT_INIT, encounterId, from),
    start: () => ipcRenderer.invoke(CMD.COMBAT_START),
    setInitiative: (combatantId: string, initiative: number) =>
      ipcRenderer.invoke(CMD.COMBAT_SET_INITIATIVE, combatantId, initiative),
    setInitiativeFocus: (combatantId: string | null) =>
      ipcRenderer.invoke(CMD.COMBAT_SET_INITIATIVE_FOCUS, combatantId),
    setPlayerExpandConditions: (value: boolean) =>
      ipcRenderer.invoke(CMD.COMBAT_SET_PLAYER_EXPAND_CONDITIONS, value),
    setAutoHideDeadCreatures: (value: boolean) =>
      ipcRenderer.invoke(CMD.COMBAT_SET_AUTO_HIDE_DEAD, value),
    endTurn: () => ipcRenderer.invoke(CMD.COMBAT_END_TURN),
    resolveItem: (index: number, success: boolean) => ipcRenderer.invoke(CMD.COMBAT_RESOLVE_ITEM, index, success),
    resolveDeathSave: (index: number, outcome: 'fail' | 'none' | 'success') => ipcRenderer.invoke(CMD.COMBAT_RESOLVE_DEATH_SAVE, index, outcome),
    reorder: (combatantId: string, newIndex: number) =>
      ipcRenderer.invoke(CMD.COMBAT_REORDER, combatantId, newIndex),
    delay: (combatantId: string) => ipcRenderer.invoke(CMD.COMBAT_DELAY, combatantId),
    undelay: (combatantId: string, afterCombatantId?: string) =>
      ipcRenderer.invoke(CMD.COMBAT_UNDELAY, combatantId, afterCombatantId),
    ready: (combatantId: string, actionText: string) =>
      ipcRenderer.invoke(CMD.COMBAT_READY, combatantId, actionText),
    resolveReady: (combatantId: string) =>
      ipcRenderer.invoke(CMD.COMBAT_RESOLVE_READY, combatantId),
    cancelReady: (combatantId: string) =>
      ipcRenderer.invoke(CMD.COMBAT_CANCEL_READY, combatantId),
    damage: (combatantId: string, amount: number, wasHit: boolean = true, sourceId?: string) => ipcRenderer.invoke(CMD.COMBAT_DAMAGE, combatantId, amount, wasHit, sourceId),
    heal: (combatantId: string, amount: number, sourceId?: string) => ipcRenderer.invoke(CMD.COMBAT_HEAL, combatantId, amount, sourceId),
    addCondition: (combatantId: string, condition: AppliedCondition) =>
      ipcRenderer.invoke(CMD.COMBAT_ADD_CONDITION, combatantId, condition),
    removeCondition: (combatantId: string, conditionId: string) =>
      ipcRenderer.invoke(CMD.COMBAT_REMOVE_CONDITION, combatantId, conditionId),
    addEffect: (combatantId: string, effect: Omit<AppliedEffect, 'id'>) =>
      ipcRenderer.invoke(CMD.COMBAT_ADD_EFFECT, combatantId, effect),
    removeEffect: (combatantId: string, effectId: string) =>
      ipcRenderer.invoke(CMD.COMBAT_REMOVE_EFFECT, combatantId, effectId),
    addCombatant: (combatant: CombatantState) => ipcRenderer.invoke(CMD.COMBAT_ADD_COMBATANT, combatant),
    /** The encounter editor's preview of a row (null theme: none; omitted: the row's own). */
    previewRow: (row: EncounterCreature, theme?: { name: string; attackPower: string; utilityPower: string; skillChoice?: number } | null) =>
      ipcRenderer.invoke(CMD.COMBAT_PREVIEW_ROW, row, theme),
    encounterXp: () => ipcRenderer.invoke(CMD.COMBAT_ENCOUNTER_XP) as Promise<Record<string, number>>,
    encounterContents: (encounterId: string) => ipcRenderer.invoke(CMD.COMBAT_ENCOUNTER_CONTENTS, encounterId) as Promise<EncounterContents | null>,
    removeCombatant: (combatantId: string) => ipcRenderer.invoke(CMD.COMBAT_REMOVE_COMBATANT, combatantId),
    updateCombatant: (combatantId: string, updates: Partial<CombatantState>) =>
      ipcRenderer.invoke(CMD.COMBAT_UPDATE_COMBATANT, combatantId, updates),
    /** Reveals a known-as name to players, or hides it again: its kind's combatants, or (for an NPC's) its NPC everywhere. */
    setNameRevealed: (combatantId: string, revealed: boolean) => ipcRenderer.invoke(CMD.COMBAT_SET_NAME_REVEALED, combatantId, revealed),
    usePower: (combatantId: string, powerIndex: number) =>
      ipcRenderer.invoke(CMD.COMBAT_USE_POWER, combatantId, powerIndex),
    unusePower: (combatantId: string, powerIndex: number) =>
      ipcRenderer.invoke(CMD.COMBAT_UNUSE_POWER, combatantId, powerIndex),
    end: () => ipcRenderer.invoke(CMD.COMBAT_END),
    setSurprise: (enabled: boolean, actorIds?: string[]) =>
      ipcRenderer.invoke(CMD.COMBAT_SET_SURPRISE, enabled, actorIds),
  },

  // System
  system: {
    getRules: () => ipcRenderer.invoke(CMD.SYSTEM_GET_RULES),
  },

  // App settings (stored by main in <userData>/app-settings.json)
  settings: {
    get: () => ipcRenderer.invoke(CMD.SETTINGS_GET) as Promise<AppSettings>,
    setTheme: (theme: ThemePreference) => ipcRenderer.invoke(CMD.SETTINGS_SET_THEME, theme) as Promise<AppSettings>,
    setAgentConnection: (on: boolean) => ipcRenderer.invoke(CMD.SETTINGS_SET_AGENT_CONNECTION, on) as Promise<AppSettings>,
  },

  // Images
  image: {
    // `home`: "library" stores the image with the Library (a Library entry's art); otherwise the open adventure.
    import: (sourcePath: string, home?: string) => ipcRenderer.invoke(CMD.IMAGE_IMPORT, sourcePath, home),
    importDialog: (home?: string) => ipcRenderer.invoke(CMD.IMAGE_IMPORT_DIALOG, home) as Promise<string | null>,
    saveData: (base64Data: string, ext: string, home?: string) => ipcRenderer.invoke(CMD.IMAGE_SAVE_DATA, base64Data, ext, home) as Promise<string>,
    get: (imageId: string) => ipcRenderer.invoke(CMD.IMAGE_GET, imageId) as Promise<string | null>,
  },

  // Annotations (images on compendium entries)
  annotation: {
    getAll: () => ipcRenderer.invoke(CMD.ANNOTATION_GET_ALL),
    save: (compendiumId: string, annotation: CompendiumAnnotation) => ipcRenderer.invoke(CMD.ANNOTATION_SAVE, compendiumId, annotation),
  },

  // Compendium
  compendium: {
    index: () => ipcRenderer.invoke(CMD.COMPENDIUM_INDEX),
    itemIndex: () => ipcRenderer.invoke(CMD.COMPENDIUM_ITEM_INDEX),
    glossary: () => ipcRenderer.invoke(CMD.COMPENDIUM_GLOSSARY),
    trapIndex: () => ipcRenderer.invoke(CMD.COMPENDIUM_TRAP_INDEX),
    diseaseIndex: () => ipcRenderer.invoke(CMD.COMPENDIUM_DISEASE_INDEX),
    kitGet: (kind: 'monster' | 'item' | 'trap' | 'disease' | 'template' | 'theme' | 'challenge', id: string) => ipcRenderer.invoke(CMD.COMPENDIUM_KIT_GET, kind, id),
    kitIndex: (kind: 'template' | 'theme' | 'challenge') => ipcRenderer.invoke(CMD.COMPENDIUM_KIT_INDEX, kind),
    kitList: (kind: 'template' | 'theme') => ipcRenderer.invoke(CMD.COMPENDIUM_KIT_LIST, kind),
  },

  // Content pack
  content: {
    state: () => ipcRenderer.invoke(CMD.CONTENT_STATE) as Promise<{ version: string | null }>,
    /** Pick and install a pack (or the file at `path`, for tests): the new version, an error message, or null when cancelled. */
    import: (path?: string) => ipcRenderer.invoke(CMD.CONTENT_IMPORT, path) as Promise<{ version: string } | { error: string } | null>,
  },

  // What players see for each dashboard tab (@common/play-player)
  play: {
    /** The tab the DM is on: the Player window shows its state. */
    focus: (tabId: string | null) => ipcRenderer.invoke(CMD.PLAY_FOCUS, tabId) as Promise<void>,
    /** Show map, an event's banner, the stage: into the focused tab's state (or `tabId`'s); returns the scene shown. */
    player: (action: PlayerAction, tabId?: string) => ipcRenderer.invoke(CMD.PLAY_PLAYER, action, tabId) as Promise<SceneState>,
  },

  // Player window
  playerWindow: {
    show: () => ipcRenderer.invoke(CMD.PLAYER_WINDOW_SHOW),
    /** What it shows now, as sent to it (player-safe), and its size (null while closed): the dashboard's miniature. */
    view: () => ipcRenderer.invoke(CMD.PLAYER_WINDOW_VIEW) as Promise<{ scene: SceneState; combat: PlayerCombatState | null; size: { width: number; height: number } | null }>,
  },

  // The DM window (a link in a popped-out pane opens its page there)
  dmWindow: {
    focus: () => ipcRenderer.invoke(CMD.DM_WINDOW_FOCUS),
  },

  // Sync listeners
  on: {
    adventureState: (callback: (state: Record<string, unknown> | null) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: Record<string, unknown> | null) => callback(state)
      ipcRenderer.on(SYNC.ADVENTURE_STATE, handler)
      return () => ipcRenderer.removeListener(SYNC.ADVENTURE_STATE, handler)
    },
    adventureEntityUpdate: (callback: (update: { entityType: EntityType; key: string; data: Record<string, unknown> | null }) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, update: { entityType: EntityType; key: string; data: Record<string, unknown> | null }) => callback(update)
      ipcRenderer.on(SYNC.ADVENTURE_ENTITY_UPDATE, handler)
      return () => ipcRenderer.removeListener(SYNC.ADVENTURE_ENTITY_UPDATE, handler)
    },
    libraryUpdate: (callback: (update: { entityType: EntityType; key: string; data: unknown[] }) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, update: { entityType: EntityType; key: string; data: unknown[] }) => callback(update)
      ipcRenderer.on(SYNC.LIBRARY_UPDATE, handler)
      return () => ipcRenderer.removeListener(SYNC.LIBRARY_UPDATE, handler)
    },
    combatState: (callback: (state: CombatState | null) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: CombatState | null) => callback(state)
      ipcRenderer.on(SYNC.COMBAT_STATE, handler)
      return () => ipcRenderer.removeListener(SYNC.COMBAT_STATE, handler)
    },
    sceneState: (callback: (state: SceneState | null) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: SceneState | null) => callback(state)
      ipcRenderer.on(SYNC.SCENE_STATE, handler)
      return () => ipcRenderer.removeListener(SYNC.SCENE_STATE, handler)
    },
    /** The fight as players see it (the miniature of the Player window). */
    playerCombatState: (callback: (state: PlayerCombatState | null) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: PlayerCombatState | null) => callback(state)
      ipcRenderer.on(SYNC.PLAYER_STATE, handler)
      return () => ipcRenderer.removeListener(SYNC.PLAYER_STATE, handler)
    },
    playerWindowSize: (callback: (size: { width: number; height: number } | null) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, size: { width: number; height: number } | null) => callback(size)
      ipcRenderer.on(SYNC.PLAYER_WINDOW_SIZE, handler)
      return () => ipcRenderer.removeListener(SYNC.PLAYER_WINDOW_SIZE, handler)
    },
    appSettings: (callback: (settings: AppSettings) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, settings: AppSettings) => callback(settings)
      ipcRenderer.on(SYNC.APP_SETTINGS, handler)
      return () => ipcRenderer.removeListener(SYNC.APP_SETTINGS, handler)
    },
    contentState: (callback: (state: { version: string | null }) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: { version: string | null }) => callback(state)
      ipcRenderer.on(SYNC.CONTENT_STATE, handler)
      return () => ipcRenderer.removeListener(SYNC.CONTENT_STATE, handler)
    },
    annotations: (callback: (annotations: Record<string, CompendiumAnnotation>) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, annotations: Record<string, CompendiumAnnotation>) => callback(annotations)
      ipcRenderer.on(SYNC.ANNOTATIONS, handler)
      return () => ipcRenderer.removeListener(SYNC.ANNOTATIONS, handler)
    },
  },
}

contextBridge.exposeInMainWorld('api', api)

export type DmApi = typeof api
