import { ipcMain } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import type { AppliedCondition, AppliedEffect, AdventureRecord, DiseaseRef, Encounter, EncounterCreature, Location, Npc, PlayerCharacter, StoryEvent } from '@common/types'
import type { Disease } from '@kit'
import { carriedConditions, diseaseKey, pcDiseases } from '@common/rules/pc-conditions'
import { getLibraryRecord } from '../data/library-store'
import { getKitEntry } from '../compendium/kit'
import * as engine from '../combat/combat-engine'
import { getActiveAdventureId, getEntity, listEntities, saveEntity } from '../data/adventure-store'
import { broadcastToAll, broadcastToDm, getPlayerWindow, createPlayerWindow, playerWindowSize } from '../windows'
import { enterCombatScene, getCurrentScene, leaveCombatScene, refreshScene } from './system-handlers'
import { fightBackground } from '@common/location-map'
import { broadcastEntityUpdate } from './adventure-handlers'
import { companionsOf } from '@common/npcs'
import { isActivePc } from '@common/rules/party'
import { adventureSources, companionCombatants, encounterCombatants, encounterContents, encounterXp, resolveRow, type RowTheme } from '../combat/encounter-combatants'

function handlePostResolve(): void {
  const state = engine.getCombatState()
  if (state?.turnPhase === 'end-of-turn-done') {
    broadcastCombatState()
    engine.commitAndAdvance()
    broadcastCombatState()
  } else if (state?.turnPhase === 'start-of-turn' && state.stepperIndex === -1) {
    broadcastCombatState()
    engine.finishStartOfTurn()
    broadcastCombatState()
  } else {
    broadcastCombatState()
  }
}

function broadcastCombatState(): void {
  const state = engine.getCombatState()
  if (!state) {
    broadcastToDm(SYNC.COMBAT_STATE, null)
    broadcastToAll(SYNC.PLAYER_STATE, null)
    return
  }

  // The full state (real names, hit points, stat blocks) is the DM window's alone.
  broadcastToDm(SYNC.COMBAT_STATE, state)

  // Player gets stripped version (and the DM window, for its miniature of the Player window: what players see)
  const playerState = engine.toPlayerCombatState(state)
  broadcastToAll(SYNC.PLAYER_STATE, playerState)
}

/** An NPC was saved: its known-as name and reveal reach its combatants and the portrait players see, at once. */
export async function npcChanged(npc: Npc): Promise<void> {
  if (engine.syncNpcName(npc)) broadcastCombatState()
  await refreshScene()
}

/** Register an IPC handler that calls an engine function, broadcasts combat state, and returns the result. */
function withBroadcast<Args extends any[], R>(
  channel: string,
  handler: (...args: Args) => R,
): void {
  ipcMain.handle(channel, async (_e, ...args: any[]) => {
    const result = handler(...(args as unknown as Args))
    broadcastCombatState()
    return result
  })
}

export function registerCombatHandlers(): void {
  // --- Special handlers (custom logic beyond call-broadcast-return) ---

  // From a dashboard tab (@common/play, `from`): only its group's PCs join (every active PC from a tab with none), and the fight is at its place.
  ipcMain.handle(CMD.COMBAT_INIT, async (_e, encounterId?: string, from?: { pcIds?: string[]; placeId: string }) => {
    const encounter = encounterId ? await getEntity<Encounter>('encounter', encounterId) : null
    const state = engine.initCombat(encounterId, from?.pcIds)

    // The encounter's creatures join as kit monsters with the encounter's adjustments applied (and its place's or
    // event's traps, hidden).
    const sources = await adventureSources(encounter ?? undefined)
    if (encounter) for (const c of encounterCombatants(encounter, sources)) engine.addCombatant(c)
    // The companions going with the PCs who fight (the group's from a tab, else the active PCs') join on their side
    // (`ally`, DMG2 p. 33), as NPC rows would fight.
    const fighting = from?.pcIds ?? (await listEntities<PlayerCharacter>('player-character')).filter(isActivePc).map(pc => pc.id)
    for (const c of companionCombatants(companionsOf(sources.npcs ?? [], fighting), sources)) engine.addCombatant(c)
    // Background image: the encounter's own; from a tab, its place's banner; else its event's banner, else its place's (or
    // its event's one Where place), else the banner of where the party is (fightBackground: links in notes never decide
    // where a fight is).
    const [events, locations, pcs] = await Promise.all([listEntities<StoryEvent>('event'), listEntities<Location>('location'), listEntities<PlayerCharacter>('player-character')])
    const backgroundImageId = fightBackground(encounter, events, locations, pcs, from?.placeId)

    // Set scene to combat mode with background
    const scene = { mode: 'combat' as const, backgroundImageId }
    enterCombatScene(scene)

    // Broadcast combat state
    broadcastCombatState()

    // Open player window if not already open — PLAYER_READY handles re-broadcast on mount
    if (!getPlayerWindow()) {
      createPlayerWindow()
    }
    return state
  })

  ipcMain.handle(CMD.COMBAT_END_TURN, async () => {
    const result = engine.endTurn()
    broadcastCombatState()
    return result
  })

  ipcMain.handle(CMD.COMBAT_RESOLVE_ITEM, async (_e, index: number, success: boolean) => {
    const result = engine.resolveItem(index, success)
    handlePostResolve()
    return result
  })

  ipcMain.handle(CMD.COMBAT_RESOLVE_DEATH_SAVE, async (_e, index: number, outcome: 'fail' | 'none' | 'success') => {
    const result = engine.resolveDeathSave(index, outcome)
    handlePostResolve()
    return result
  })

  ipcMain.handle(CMD.COMBAT_DAMAGE, async (_e, combatantId: string, amount: number, wasHit: boolean = true, sourceId?: string) => {
    const { state, notifications } = engine.damageCombatant(combatantId, amount, wasHit, { sourceId })
    broadcastCombatState()
    return { state, notifications }
  })

  ipcMain.handle(CMD.COMBAT_ADD_CONDITION, async (_e, combatantId: string, condition: AppliedCondition) => {
    const state = engine.addCondition(combatantId, condition)
    engine.refreshEndOfTurnPreview()
    broadcastCombatState()
    return state
  })

  ipcMain.handle(CMD.COMBAT_REMOVE_CONDITION, async (_e, combatantId: string, conditionId: string) => {
    const state = engine.removeCondition(combatantId, conditionId)
    engine.refreshEndOfTurnPreview()
    broadcastCombatState()
    return state
  })

  // The dashboard's miniature of the Player window: what it shows now, as sent to it, and its size (none: closed).
  ipcMain.handle(CMD.PLAYER_WINDOW_VIEW, async () => {
    const state = engine.getCombatState()
    return { scene: getCurrentScene(), combat: state ? engine.toPlayerCombatState(state) : null, size: playerWindowSize() }
  })

  // Player window signals it's ready — re-broadcast all state
  ipcMain.handle(CMD.PLAYER_READY, async () => {
    broadcastToAll(SYNC.SCENE_STATE, getCurrentScene())
    broadcastCombatState()
  })

  // Ending a combat started from an encounter marks that encounter done (its XP earned on the Rewards page);
  // the DM can clear it in the encounter editor or on the Rewards page.
  ipcMain.handle(CMD.COMBAT_END, async () => {
    const encounterId = engine.getCombatState()?.encounterId
    engine.endCombat()
    broadcastCombatState()
    // The focused tab's Player window state comes back.
    await leaveCombatScene()
    const encounter = encounterId ? await getEntity<Encounter>('encounter', encounterId) : null
    if (encounter && !encounter.done) {
      await saveEntity('encounter', { ...encounter, done: true, updatedAt: new Date().toISOString() })
      await broadcastEntityUpdate('encounter')
    }
  })

  // A known-as name revealed to players, or hidden again (@common/known-as): an NPC's everywhere at once (its record,
  // then every combatant and the Player window's portrait follow, `npcChanged`); a creature's for its kind in this combat.
  ipcMain.handle(CMD.COMBAT_SET_NAME_REVEALED, async (_e, combatantId: string, revealed: boolean) => {
    const c = engine.getCombatState()?.combatants[combatantId]
    if (!c) return
    const npc = c.npcId ? await getEntity<Npc>('npc', c.npcId) : null
    if (npc) {
      const next: Npc = { ...npc, updatedAt: new Date().toISOString() }
      if (revealed) next.nameRevealed = true; else delete next.nameRevealed
      await saveEntity('npc', next)
      broadcastEntityUpdate('npc')
      await npcChanged(next)
      return
    }
    engine.setNameRevealed(combatantId, revealed)
    broadcastCombatState()
  })

  ipcMain.handle(CMD.COMBAT_SET_SURPRISE, async (_e, enabled: boolean, actorIds?: string[]) => {
    engine.setSurprise(enabled, actorIds)
    broadcastCombatState()
  })

  // --- Standard handlers (engine call → broadcast → return) ---

  withBroadcast(CMD.COMBAT_START, () => engine.startCombat())
  withBroadcast(CMD.COMBAT_SET_INITIATIVE, (id: string, init: number) => engine.setInitiative(id, init))
  withBroadcast(CMD.COMBAT_SET_INITIATIVE_FOCUS, (id: string | null) => engine.setInitiativeFocus(id))
  withBroadcast(CMD.COMBAT_SET_PLAYER_EXPAND_CONDITIONS, (v: boolean) => engine.setPlayerExpandConditions(v))
  withBroadcast(CMD.COMBAT_SET_AUTO_HIDE_DEAD, (v: boolean) => engine.setAutoHideDeadCreatures(v))
  withBroadcast(CMD.COMBAT_REORDER, (id: string, newIndex: number) => engine.reorderCombatant(id, newIndex))
  withBroadcast(CMD.COMBAT_DELAY, (id: string) => engine.delayCombatant(id))
  withBroadcast(CMD.COMBAT_UNDELAY, (id: string, afterId?: string) => engine.undelayCombatant(id, afterId))
  withBroadcast(CMD.COMBAT_READY, (id: string, text: string) => engine.readyCombatant(id, text))
  withBroadcast(CMD.COMBAT_RESOLVE_READY, (id: string) => engine.resolveReadiedAction(id))
  withBroadcast(CMD.COMBAT_CANCEL_READY, (id: string) => engine.cancelReady(id))
  withBroadcast(CMD.COMBAT_HEAL, (id: string, amount: number, sourceId?: string) => engine.healCombatant(id, amount, { sourceId }))
  withBroadcast(CMD.COMBAT_ADD_EFFECT, (id: string, effect: Omit<AppliedEffect, 'id'>) => engine.addEffect(id, effect))
  withBroadcast(CMD.COMBAT_REMOVE_EFFECT, (id: string, effectId: string) => engine.removeEffect(id, effectId))
  // A PC joins with its lasting conditions (diseases, conditions, the DM's effects); the encounter's go on top.
  ipcMain.handle(CMD.COMBAT_ADD_COMBATANT, async (_e, combatant: any) => {
    const pc = combatant.isPC && combatant.entityId ? await getEntity<PlayerCharacter>('player-character', combatant.entityId) : null
    const result = engine.addCombatant(pc ? { ...combatant, conditions: carriedConditions(pc, await pcDiseaseLookup(pc)) } : combatant)
    broadcastCombatState()
    return result
  })
  withBroadcast(CMD.COMBAT_REMOVE_COMBATANT, (id: string) => engine.removeCombatant(id))
  withBroadcast(CMD.COMBAT_UPDATE_COMBATANT, (id: string, updates: any) => engine.updateCombatant(id, updates))
  withBroadcast(CMD.COMBAT_USE_POWER, (id: string, idx: number) => engine.usePower(id, idx))
  withBroadcast(CMD.COMBAT_UNUSE_POWER, (id: string, idx: number) => engine.unusePower(id, idx))

  // The encounter editor's preview of a row: the adjusted kit monster and what each adjustment changed.
  ipcMain.handle(CMD.COMBAT_PREVIEW_ROW, async (_e, row: EncounterCreature, theme?: RowTheme) =>
    resolveRow(row, await adventureSources(), theme === undefined ? row.monsterTheme : theme))

  // What one encounter holds, resolved as combat would (sources read once): a selected place's summary line.
  ipcMain.handle(CMD.COMBAT_ENCOUNTER_CONTENTS, async (_e, encounterId: string) => {
    const encounter = await getEntity<Encounter>('encounter', encounterId)
    return encounter ? encounterContents(encounter, await adventureSources(encounter)) : null
  })

  // Every encounter's XP, by id, for the Rewards page (sources read once; each encounter gets its event's or its location's traps).
  ipcMain.handle(CMD.COMBAT_ENCOUNTER_XP, async () => {
    const [sources, encounters, locations, events] = await Promise.all([adventureSources(), listEntities<Encounter>('encounter'), listEntities<Location>('location'), listEntities<StoryEvent>('event')])
    const trapsOf = (e: Encounter) => (e.eventId ? events.find(x => x.id === e.eventId) : locations.find(l => l.id === e.locationId))?.traps ?? []
    return Object.fromEntries(encounters.map(e => [e.id, encounterXp(e, { ...sources, locationTraps: trapsOf(e) })]))
  })
}

/** The kit diseases a PC's conditions name, looked up for carriedConditions (null: the entry is gone). */
async function pcDiseaseLookup(pc: PlayerCharacter): Promise<(ref: DiseaseRef) => Disease | null> {
  const found = new Map<string, Disease | null>()
  for (const ref of pcDiseases(pc)) {
    const disease = ref.diseaseId ? (await getEntity<AdventureRecord<Disease>>('disease', ref.diseaseId))?.content
      : ref.libraryId ? (await getLibraryRecord<Disease>('disease', ref.libraryId))?.content
      : ref.compendiumId ? getKitEntry('disease', ref.compendiumId) as Disease | null
      : null
    found.set(diseaseKey(ref), disease ?? null)
  }
  return ref => found.get(diseaseKey(ref)) ?? null
}
