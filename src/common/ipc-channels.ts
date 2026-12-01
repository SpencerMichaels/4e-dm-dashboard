// IPC channel name constants — single source of truth for main ↔ renderer communication

// Commands (DM renderer → main process via invoke)
export const CMD = {
  AUTHORING_CALL: 'authoring:call',
  // Adventure
  ADVENTURE_CREATE: 'adventure:create',
  ADVENTURE_OPEN: 'adventure:open',
  ADVENTURE_LIST: 'adventure:list',
  ADVENTURE_UPDATE: 'adventure:update',
  ADVENTURE_DELETE: 'adventure:delete',

  // Entities
  ENTITY_SAVE: 'entity:save',
  /** Every Library record list, keyed like the adventure store. */
  LIBRARY_STATE: 'library:state',
  /** The adventures that use a Library entry: [{ adventureId, name, uses }]. */
  LIBRARY_USAGE: 'library:usage',
  /** Shares an adventure entry with every adventure (moves it into the Library), or takes it back into the open adventure. */
  ENTRY_SHARE: 'entry:share',
  ENTITY_DELETE: 'entity:delete',
  ENTITY_GET: 'entity:get',
  ENTITY_LIST: 'entity:list',

  // The story's Arcs and Parts: changes to the order, one command each so they land together (@common/story)
  STORY_PART_ADD: 'story:part-add',
  STORY_PART_MOVE: 'story:part-move',
  STORY_PART_DELETE: 'story:part-delete',
  STORY_ARC_ADD: 'story:arc-add',
  STORY_ARC_DELETE: 'story:arc-delete',

  // Player characters: import .dnd4e / .4ecb sheets
  PC_IMPORT: 'pc:import',
  /** Moves PCs to a place together (one broadcast), each leaving its place in its history (@common/play). */
  PC_MOVE: 'pc:move',
  /** Moves NPCs to a place (or none), each leaving its place in its history; a companion moved away from its PC leaves the party (@common/npcs). */
  NPC_MOVE: 'npc:move',

  // Combat
  COMBAT_INIT: 'combat:init',
  COMBAT_START: 'combat:start',
  COMBAT_SET_INITIATIVE: 'combat:set-initiative',
  COMBAT_SET_INITIATIVE_FOCUS: 'combat:set-initiative-focus',
  COMBAT_SET_PLAYER_EXPAND_CONDITIONS: 'combat:set-player-expand-conditions',
  COMBAT_SET_AUTO_HIDE_DEAD: 'combat:set-auto-hide-dead',
  COMBAT_END_TURN: 'combat:end-turn',
  COMBAT_RESOLVE_ITEM: 'combat:resolve-item',
  COMBAT_RESOLVE_DEATH_SAVE: 'combat:resolve-death-save',
  COMBAT_DELAY: 'combat:delay',
  COMBAT_UNDELAY: 'combat:undelay',
  COMBAT_READY: 'combat:ready',
  COMBAT_RESOLVE_READY: 'combat:resolve-ready',
  COMBAT_CANCEL_READY: 'combat:cancel-ready',
  COMBAT_DAMAGE: 'combat:damage',
  COMBAT_HEAL: 'combat:heal',
  COMBAT_ADD_CONDITION: 'combat:add-condition',
  COMBAT_REMOVE_CONDITION: 'combat:remove-condition',
  COMBAT_ADD_EFFECT: 'combat:add-effect',
  COMBAT_REMOVE_EFFECT: 'combat:remove-effect',
  COMBAT_ADD_COMBATANT: 'combat:add-combatant',
  COMBAT_REMOVE_COMBATANT: 'combat:remove-combatant',
  COMBAT_END: 'combat:end',
  COMBAT_UPDATE_COMBATANT: 'combat:update-combatant',
  COMBAT_SET_NAME_REVEALED: 'combat:set-name-revealed',
  COMBAT_USE_POWER: 'combat:use-power',
  COMBAT_UNUSE_POWER: 'combat:unuse-power',
  COMBAT_SET_SURPRISE: 'combat:set-surprise',
  COMBAT_REORDER: 'combat:reorder',
  COMBAT_PREVIEW_ROW: 'combat:preview-row',
  COMBAT_ENCOUNTER_XP: 'combat:encounter-xp',
  COMBAT_ENCOUNTER_CONTENTS: 'combat:encounter-contents',

  // System
  SYSTEM_GET_RULES: 'system:get-rules',

  // App settings (<userData>/app-settings.json)
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET_THEME: 'settings:set-theme',
  SETTINGS_SET_AGENT_CONNECTION: 'settings:set-agent-connection',

  // Links

  // Images
  IMAGE_IMPORT: 'image:import',
  IMAGE_IMPORT_DIALOG: 'image:import-dialog',
  IMAGE_SAVE_DATA: 'image:save-data',
  IMAGE_GET: 'image:get',

  // Annotations (images/tokens on compendium entries)
  ANNOTATION_GET_ALL: 'annotation:get-all',
  ANNOTATION_SAVE: 'annotation:save',

  // Compendium
  COMPENDIUM_INDEX: 'compendium:index',
  COMPENDIUM_ITEM_INDEX: 'compendium:item-index',
  COMPENDIUM_GLOSSARY: 'compendium:glossary',
  COMPENDIUM_TRAP_INDEX: 'compendium:trap-index',
  COMPENDIUM_DISEASE_INDEX: 'compendium:disease-index',
  /** A published entry from the content pack (kit schema). */
  COMPENDIUM_KIT_GET: 'compendium:kit-get',
  /** Index rows for kinds without an index type of their own (templates, themes). */
  COMPENDIUM_KIT_INDEX: 'compendium:kit-index',
  /** Every published template or theme, whole (the encounter editor's catalog). */
  COMPENDIUM_KIT_LIST: 'compendium:kit-list',
  /** The installed content pack's version, or null (docs/content-pack-plan.md). */
  CONTENT_STATE: 'content:state',
  /** Pick a content pack file, verify it, and install it; returns the new state, or null when cancelled. */
  CONTENT_IMPORT: 'content:import',

  // Player
  PLAYER_READY: 'player:ready',

  // What players see (@common/play-player): the dashboard's focused tab, and actions on a tab's Player window state.
  PLAY_FOCUS: 'play:focus',
  PLAY_PLAYER: 'play:player',
  PLAYER_WINDOW_SHOW: 'player-window:show',
  /** What the Player window shows now, as it is sent to it (the scene, the fight's player-safe state), and its size (null
   * while closed): the dashboard's miniature of it. */
  PLAYER_WINDOW_VIEW: 'player-window:view',
  /** Raises the DM window (a link in a popped-out pane opens its page there). */
  DM_WINDOW_FOCUS: 'dm-window:focus',
} as const

// Broadcasts (main process → all renderers via send)
export const SYNC = {
  AUTHORING: 'sync:authoring',
  ADVENTURE_STATE: 'sync:adventure-state',
  ADVENTURE_ENTITY_UPDATE: 'sync:adventure-entity-update',
  /** One Library record type's entries changed: { entityType, key, data }. */
  LIBRARY_UPDATE: 'sync:library-update',
  COMBAT_STATE: 'sync:combat-state',
  /** The fight as players see it (`toPlayerCombatState`): the Player window's, and the DM window's for its miniature. */
  PLAYER_STATE: 'sync:player-state',
  /** The Player window's size in CSS pixels, null once closed (the DM window's miniature of it). */
  PLAYER_WINDOW_SIZE: 'sync:player-window-size',
  SCENE_STATE: 'sync:scene-state',
  ANNOTATIONS: 'sync:annotations',
  APP_SETTINGS: 'sync:app-settings',
  /** A content pack was installed: { version }. Published indexes and entries changed. */
  CONTENT_STATE: 'sync:content-state',
} as const
