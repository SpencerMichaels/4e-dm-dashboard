import { ipcMain, dialog, BrowserWindow } from 'electron'
import { CMD, SYNC } from '@common/ipc-channels'
import type { Adventure, AdventureRecord, Connection, Encounter, EntityType, EventLink, Location, Npc, PlayerCharacter, Quest, StoryEvent, Treasure } from '@common/types'
import { linksOfEvent, unlinkFromEvent, whereOnDelete } from '@common/story-events'
import { companionsFollow, npcSaved, npcsMoved, npcsMovedOnDelete, ownCreaturesOf } from '@common/npcs'
import { parentOf, reparentOnDelete } from '@common/location-tree'
import { pcArrival } from '@common/location-map'
import { connectionsOf } from '@common/location-connections'
import { carriedOnNpcDelete } from '@common/treasure-holders'
import { applySnapshots, type ImportedFile, type ImportResult } from '@common/character/character-import'
import { generateId } from '@common/utils/id'
import { offGoneBlocks, revealedByMove, withVisit } from '@common/play'
import { keepPlayerStates } from '@common/play-player'
import { dirname } from 'path'
import { isLibrary, isRecordType, LIBRARY, RECORD_STORAGE, RECORD_TYPES, type Home, type RecordType } from '@common/adventure-records'
import { authoringAdventureDeleted, authoringAdventureOpened, authoringEntryChanged, authoringEntryDeleted, authoringEntryMoved } from './authoring-handlers'
import { moveEntry } from '../data/move-entry'
import * as store from '../data/adventure-store'
import * as library from '../data/library-store'
import { broadcastToDm } from '../windows'
import { adventureOpened, refreshScene } from './system-handlers'
import { npcChanged } from './combat-handlers'
import { invalidateCreatureIndex } from './compendium-handlers'

/**
 * A PC about to be saved, with its stored history, and the place (and block) it left when it moved (@common/play
 * `withVisit`). Moved to another place without naming a block, it is off the one it stood on.
 */
async function withHistory(pc: PlayerCharacter): Promise<PlayerCharacter> {
  const stored = await store.getEntity<PlayerCharacter>('player-character', pc.id)
  const next = { ...pc }
  if (stored && next.locationId !== stored.locationId && next.blockId === stored.blockId) delete next.blockId
  const history = withVisit(stored?.placeHistory, stored?.locationId, next.locationId, new Date().toISOString(), stored?.blockId, next.blockId)
  if (history?.length) next.placeHistory = history; else delete next.placeHistory
  return next
}

/** PCs and NPCs on a block no longer on their place's map (@common/play `offGoneBlocks`) are at that place: saved so. */
export async function dropGoneBlocks(): Promise<void> {
  const locations = await store.listEntities('location') as Location[]
  const pcs = offGoneBlocks(await store.listEntities('player-character') as PlayerCharacter[], locations)
  const npcs = offGoneBlocks(await store.listEntities('npc') as Npc[], locations)
  for (const pc of pcs) await store.saveEntity('player-character', pc)
  for (const n of npcs) await store.saveEntity('npc', n)
  if (pcs.length) broadcastEntityUpdate('player-character')
  if (npcs.length) broadcastEntityUpdate('npc')
}

/** An NPC about to be saved: its history is main's, and a companion's place follows its PC (@common/npcs `npcSaved`). */
async function npcWithHistory(npc: Npc): Promise<Npc> {
  const stored = await store.getEntity<Npc>('npc', npc.id)
  const pcs = await store.listEntities('player-character') as PlayerCharacter[]
  return npcSaved(stored, npc, pcs, new Date().toISOString())
}

/** The companions of PCs that moved go where their PCs went, with history (one broadcast); whether any moved. */
async function followPcs(moved: readonly PlayerCharacter[]): Promise<boolean> {
  if (!moved.length) return false
  const at = new Date().toISOString()
  const npcs = companionsFollow(await store.listEntities('npc') as Npc[], moved, at)
  for (const n of npcs) await store.saveEntity('npc', { ...n, updatedAt: at })
  if (npcs.length) broadcastEntityUpdate('npc')
  return npcs.length > 0
}

/** Active PCs that moved reveal where they went and the places holding it (@common/play `revealedByMove`), one broadcast. */
async function revealWhereMoved(moved: readonly PlayerCharacter[]): Promise<void> {
  if (!moved.length) return
  const reveal = revealedByMove(await store.listEntities('location') as Location[], moved, (await store.getActiveAdventure())?.rootLocationId)
  const at = new Date().toISOString()
  for (const l of reveal) await store.saveEntity('location', { ...l, updatedAt: at })
  if (reveal.length) broadcastEntityUpdate('location')
}

/** Main's save of a record (ENTITY_SAVE, and the agent's save_records): one record's saves one at a time, in order. */
export function saveRecord(entityType: EntityType, entity: { id: string }, home?: Home): Promise<{ id: string }> {
  return inTurn(`${home ?? ''}:${entityType}:${entity.id}`, () => saveRecordNow(entityType, entity, home))
}

async function saveRecordNow(entityType: EntityType, entity: { id: string }, home?: Home): Promise<{ id: string }> {
  if (isLibrary(home)) {
    if (!isRecordType(entityType)) throw new Error(`The Library holds no ${entityType}`)
    await library.saveLibraryRecord(entityType, entity)
    if (entityType === 'creature') invalidateCreatureIndex()
    authoringEntryChanged(LIBRARY, entity.id)
    await broadcastLibraryUpdate(entityType)
    return entity
  }
  if (entityType === 'location') entity = await store.placeInTree(entity as Location)
  // A map's blocks before (PCs on a block that goes are at its place then).
  const blocksBefore = entityType === 'location' ? JSON.stringify((await store.getEntity<Location>('location', entity.id))?.mapBlocks?.map(b => b.id) ?? []) : null
  // A PC's history is main's: the stored one, with the place it left on a move.
  const before = entityType === 'player-character' ? await store.getEntity<PlayerCharacter>('player-character', entity.id) : null
  if (entityType === 'player-character') entity = await withHistory(entity as PlayerCharacter)
  // An NPC's history is main's too, and a companion goes where its PC is.
  if (entityType === 'npc') entity = await npcWithHistory(entity as Npc)
  await store.saveEntity(entityType, entity)
  // A PC moved (to another place, or onto or off a block): its companions go with it.
  const pcNow = entity as PlayerCharacter
  if (entityType === 'player-character' && (before?.locationId !== pcNow.locationId || (before?.blockId ?? '') !== (pcNow.blockId ?? ''))) {
    if (before) await followPcs([pcNow])
    // and, active, it sees where it is now.
    await revealWhereMoved([pcNow])
  }
  if (blocksBefore !== null && blocksBefore !== JSON.stringify((entity as Location).mapBlocks?.map(b => b.id) ?? [])) await dropGoneBlocks()
  const adventureId = store.getActiveAdventureId()
  if (adventureId && isRecordType(entityType)) authoringEntryChanged(adventureId, entity.id)
  if (entityType === 'creature') invalidateCreatureIndex()
  broadcastEntityUpdate(entityType)
  if (entityType === 'location' || entityType === 'player-character' || entityType === 'event') void refreshScene()
  // Its known-as name or reveal: every combatant and the Player window's portrait follow at once.
  if (entityType === 'npc') await npcChanged(entity as Npc)
  return entity
}

/** Main's delete of a record (ENTITY_DELETE, and the agent's delete_records), with what goes or moves with it. */
export async function deleteRecord(entityType: EntityType, entityId: string, home?: Home): Promise<void> {
  if (isLibrary(home)) {
    if (!isRecordType(entityType)) throw new Error(`The Library holds no ${entityType}`)
    await library.deleteLibraryRecord(entityType, entityId)
    if (entityType === 'creature') invalidateCreatureIndex()
    authoringEntryDeleted(LIBRARY, entityId)
    await broadcastLibraryUpdate(entityType)
    return
  }
  // The adventure's root (its top level) is never deleted. The places inside a deleted location move up into its parent.
  if (entityType === 'location' && entityId === (await store.getActiveAdventure())?.rootLocationId) throw new Error('The top level can\'t be deleted')
  if (entityType === 'location') {
    const locations = await store.listEntities('location') as Location[]
    for (const l of reparentOnDelete(locations, entityId)) await store.saveEntity('location', { ...l, updatedAt: new Date().toISOString() })
    // The PCs there move out to the place holding it.
    const gone = locations.find(l => l.id === entityId)
    const up = gone ? parentOf(locations, gone) : undefined
    const pcs = (await store.listEntities('player-character') as PlayerCharacter[]).filter(pc => pc.locationId === entityId)
    for (const pc of pcs) await store.saveEntity('player-character', { ...pc, locationId: up, updatedAt: new Date().toISOString() })
    if (pcs.length) broadcastEntityUpdate('player-character')
    // So do the NPCs who are usually there.
    const npcs = npcsMovedOnDelete(await store.listEntities('npc') as Npc[], entityId, up)
    for (const n of npcs) await store.saveEntity('npc', { ...n, updatedAt: new Date().toISOString() })
    if (npcs.length) broadcastEntityUpdate('npc')
    // The events happening there happen in the place holding it (or Where loses it).
    const moved = whereOnDelete(await store.listEntities('event') as StoryEvent[], entityId, up)
    for (const e of moved) await store.saveEntity('event', { ...e, updatedAt: new Date().toISOString() })
    if (moved.length) broadcastEntityUpdate('event')
    // Its connections go with it.
    const connections = connectionsOf(await store.listEntities('connection') as Connection[], entityId)
    for (const c of connections) await store.deleteEntity('connection', c.id)
    if (connections.length) broadcastEntityUpdate('connection')
  }
  // A story event: its links go with it; its encounter, treasure and quests stay, in no event, keeping its Part.
  if (entityType === 'event') {
    const ev = await store.getEntity('event', entityId) as StoryEvent | null
    const links = linksOfEvent(await store.listEntities('event-link') as EventLink[], entityId)
    for (const l of links) await store.deleteEntity('event-link', l.id)
    if (links.length) broadcastEntityUpdate('event-link')
    for (const type of ['encounter', 'treasure', 'quest'] as const) {
      const held = (await store.listEntities(type) as (Encounter | Treasure | Quest)[]).filter(x => x.eventId === entityId)
      for (const x of held) await store.saveEntity(type, unlinkFromEvent(x, ev?.partId))
      if (held.length) broadcastEntityUpdate(type)
    }
  }
  // What an NPC carried stays where it was: at its place (or held by no one, keeping its Part).
  if (entityType === 'npc') {
    const npc = await store.getEntity('npc', entityId) as Npc | null
    const left = npc ? carriedOnNpcDelete(await store.listEntities('treasure') as Treasure[], npc) : []
    for (const t of left) await store.saveEntity('treasure', { ...t, updatedAt: new Date().toISOString() })
    if (left.length) broadcastEntityUpdate('treasure')
  }
  await store.deleteEntity(entityType, entityId)
  const adventure = store.getActiveAdventureId()
  // An NPC's own creature goes with it (the NPCs page's confirm says so).
  if (entityType === 'npc') {
    const own = ownCreaturesOf(entityId, await store.listEntities('creature') as AdventureRecord<unknown>[])
    for (const id of own) {
      await store.deleteEntity('creature', id)
      if (adventure) authoringEntryDeleted(adventure, id)
    }
    if (own.length) { invalidateCreatureIndex(); broadcastEntityUpdate('creature') }
  }
  if (adventure && isRecordType(entityType)) authoringEntryDeleted(adventure, entityId)
  if (entityType === 'creature') invalidateCreatureIndex()
  broadcastEntityUpdate(entityType)
  if (entityType === 'location' || entityType === 'event') void refreshScene()
}

/** A new adventure, opened (the dashboard shows it). */
export async function createAdventure(name: string): Promise<Adventure> {
  const adventure = await store.createAdventure(name)
  broadcastAdventureState()
  return adventure
}

/** Opens an adventure (its migrations run), and the dashboard shows it. */
export async function openAdventure(adventureId: string): Promise<Adventure | null> {
  const adventure = await store.openAdventure(adventureId)
  // PCs and NPCs on a block that is gone (deleted, or not found again) are at its place.
  await dropGoneBlocks()
  authoringAdventureOpened(adventureId)
  broadcastAdventureState()
  void adventureOpened()
  return adventure
}

/** Changes adventure.json (ADVENTURE_UPDATE, and the agent's adventure_update). */
export async function updateAdventure(patch: Partial<Adventure>): Promise<Adventure | null> {
  // The dashboard's tabs come with the Player window state main keeps for them (@common/play-player); a patch of
  // `play` changes only what it names (its tabs, or its pins), keeping the rest.
  const updated = await store.updateAdventure(meta => patch.play ? {
    ...patch,
    play: { ...meta.play, ...patch.play, tabs: patch.play.tabs ? keepPlayerStates(patch.play.tabs, meta.play?.tabs) : meta.play?.tabs ?? [] },
  } : patch)
  broadcastAdventureState()
  void refreshScene()
  return updated
}

export function registerAdventureHandlers(): void {
  ipcMain.handle(CMD.ADVENTURE_CREATE, (_e, name: string) => createAdventure(name))
  ipcMain.handle(CMD.ADVENTURE_OPEN, (_e, adventureId: string) => openAdventure(adventureId))

  ipcMain.handle(CMD.ADVENTURE_DELETE, async (_e, adventureId: string) => {
    await store.deleteAdventure(adventureId)
    await authoringAdventureDeleted(adventureId)
    broadcastAdventureState()
  })

  ipcMain.handle(CMD.ADVENTURE_LIST, async () => {
    return store.listAdventures()
  })

  ipcMain.handle(CMD.ADVENTURE_UPDATE, (_e, patch: Partial<Adventure>) => updateAdventure(patch))

  // `home`: LIBRARY for a Library entry; otherwise the open adventure.
  // Saves of one record run one at a time, in the order they came: a save reads what is stored before it writes (a
  // PC's history, a map's blocks), so two in flight (Find rooms saving a map's blocks, then its openings) must never
  // finish out of order and put back the older one.
  ipcMain.handle(CMD.ENTITY_SAVE, (_e, entityType: EntityType, entity: { id: string }, home?: Home) => saveRecord(entityType, entity, home))
  ipcMain.handle(CMD.ENTITY_DELETE, (_e, entityType: EntityType, entityId: string, home?: Home) => deleteRecord(entityType, entityId, home))
  ipcMain.handle(CMD.LIBRARY_STATE, async () => {
    await library.ensureLibrary()
    return library.libraryState()
  })

  ipcMain.handle(CMD.LIBRARY_USAGE, async (_e, entityType: EntityType, id: string) => isRecordType(entityType) ? library.libraryUsage(entityType, id) : [])

  ipcMain.handle(CMD.ENTRY_SHARE, async (_e, entityType: EntityType, id: string, shared: boolean) => {
    if (!isRecordType(entityType)) throw new Error(`No ${entityType} can be shared`)
    const changed = await moveEntry(entityType, id, shared, authoringEntryMoved)
    if (entityType === 'creature') invalidateCreatureIndex()
    await broadcastLibraryUpdate(entityType)
    for (const t of [entityType, ...changed]) await broadcastEntityUpdate(t)
  })

  ipcMain.handle(CMD.PC_IMPORT, async (_e, files: ImportedFile[], targetId?: string): Promise<ImportResult> => {
    const pcs = await store.listEntities('player-character') as PlayerCharacter[]
    const { save, result } = applySnapshots(pcs, files, { targetId, newId: generateId })
    for (const pc of save) await store.saveEntity('player-character', pc)
    if (save.length) broadcastEntityUpdate('player-character')
    return result
  })

  // PCs moved together (a group on the dashboard, Move PCs, an exit on the map): saved, then broadcast once, so the
  // tabs derived from where they are (@common/play) never see half of them moved. `blockId`: onto that block of the
  // place's map (a passage); none, into the place itself.
  // Moved to a place holding a map with rooms (not onto a block of it), a PC arrives in its first room by key, and one
  // already on that map stays where it is (@common/location-map `pcArrival`).
  ipcMain.handle(CMD.PC_MOVE, async (_e, pcIds: string[], target: string, blockId?: string) => {
    const pcs = await store.listEntities('player-character') as PlayerCharacter[]
    const locations = blockId ? [] : await store.listEntities('location') as Location[]
    const at = new Date().toISOString()
    const moved = pcs.flatMap(pc => {
      if (!pcIds.includes(pc.id)) return []
      const locationId = blockId ? target : pcArrival(locations, pc.locationId, target)
      if (!locationId || (pc.locationId === locationId && (pc.blockId ?? '') === (blockId ?? ''))) return []
      return [{ pc, locationId }]
    })
    const saved = moved.map(({ pc, locationId }) => {
      const { blockId: _was, ...rest } = pc
      return { ...rest, locationId, ...(blockId && { blockId }), placeHistory: withVisit(pc.placeHistory, pc.locationId, locationId, at, pc.blockId, blockId), updatedAt: at }
    })
    for (const pc of saved) await store.saveEntity('player-character', pc)
    if (moved.length) broadcastEntityUpdate('player-character')
    // Their companions go with them.
    await followPcs(saved)
    // and they see where they are now.
    await revealWhereMoved(saved)
    if (moved.length) void refreshScene()
  })

  // NPCs moved (a chip dropped on a pin, Move NPCs, Move to…): saved together, each keeping the place it left.
  ipcMain.handle(CMD.NPC_MOVE, async (_e, npcIds: string[], locationId: string | null) => {
    const at = new Date().toISOString()
    const pcs = await store.listEntities('player-character') as PlayerCharacter[]
    const moved = npcsMoved(await store.listEntities('npc') as Npc[], npcIds, locationId ?? undefined, pcs, at)
    for (const n of moved) await store.saveEntity('npc', { ...n, updatedAt: at })
    if (moved.length) { broadcastEntityUpdate('npc'); void refreshScene() }
  })

  ipcMain.handle(CMD.ENTITY_GET, async (_e, entityType: EntityType, entityId: string) => {
    return store.getEntity(entityType, entityId)
  })

  ipcMain.handle(CMD.ENTITY_LIST, async (_e, entityType: EntityType) => {
    return store.listEntities(entityType)
  })

  // Images
  // Images go into the open adventure, or into the Library for a Library entry's art (`home`).
  const imageHome = (home?: Home) => {
    if (isLibrary(home)) return LIBRARY
    const adventureId = store.getActiveAdventureId()
    if (!adventureId) throw new Error('No active adventure')
    return adventureId
  }
  ipcMain.handle(CMD.IMAGE_IMPORT, async (_e, sourcePath: string, home?: Home) => {
    return store.importImage(imageHome(home), sourcePath)
  })

  ipcMain.handle(CMD.IMAGE_IMPORT_DIALOG, async (e, home?: Home) => {
    const target = imageHome(home)
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
    const result = await dialog.showOpenDialog({
      ...(win ? { parentWindow: win } : {}),
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }],
      properties: ['openFile'],
    } as any)
    if (result.canceled || result.filePaths.length === 0) return null
    return store.importImage(target, result.filePaths[0])
  })

  ipcMain.handle(CMD.IMAGE_SAVE_DATA, async (_e, base64Data: string, ext: string, home?: Home) => {
    const target = imageHome(home)
    const { writeFileSync, mkdirSync } = await import('fs')
    const imageId = (await import('@common/utils/id')).generateId() + '.' + ext
    const path = await store.getImagePath(target, imageId)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, Buffer.from(base64Data, 'base64'))
    return imageId
  })

  // An image id names a file in the open adventure's assets or the Library's (ids are random, so they never
  // clash): a Library entry's art shows in every adventure, in combat, and in the Player window.
  ipcMain.handle(CMD.IMAGE_GET, async (_e, imageId: string) => {
    const { readFileSync, existsSync } = await import('fs')
    const adventureId = store.getActiveAdventureId()
    const inAdventure = adventureId ? await store.getImagePath(adventureId, imageId) : null
    const path = inAdventure && existsSync(inAdventure) ? inAdventure : await store.getImagePath(LIBRARY, imageId)
    try {
      const data = readFileSync(path)
      const ext = imageId.split('.').pop()?.toLowerCase() ?? 'png'
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/png'
      return `data:${mime};base64,${data.toString('base64')}`
    } catch { return null }
  })
}

// Maps EntityType to the key used in the renderer adventure store
const entityTypeToStoreKey: Record<EntityType, string> = {
  encounter: 'encounters',
  location: 'locations',
  'player-character': 'playerCharacters',
  treasure: 'treasures',
  quest: 'quests',
  arc: 'arcs',
  part: 'parts',
  connection: 'connections',
  npc: 'npcs',
  event: 'events',
  'event-link': 'eventLinks',
  level: 'levelPlans',
  ...Object.fromEntries(Object.entries(RECORD_STORAGE).map(([type, s]) => [type, s.storeKey])) as Record<RecordType, string>,
}

// The DM window's adventure broadcasts, one at a time (each lists, then sends): a whole adventure's state that started
// listing before a record was saved must not arrive after that record's own update and hide it.
let dmQueue: Promise<unknown> = Promise.resolve()
function inOrder(run: () => Promise<void>): Promise<void> {
  const next = dmQueue.then(run, run)
  dmQueue = next.catch(() => {})
  return next
}

// One entity type's update at a time: saves don't wait for their broadcast, so two listings could overlap
// and a slow one that started earlier arrive last, hiding newer records. A request while one runs runs
// once more after it, so the last update sent always comes from a listing started after the last change.
const broadcasting = new Map<EntityType, { running: Promise<void>; again: boolean }>()

export function broadcastEntityUpdate(entityType: EntityType): Promise<void> {
  const current = broadcasting.get(entityType)
  if (current) { current.again = true; return current.running }
  const state = { running: Promise.resolve(), again: false }
  state.running = (async () => {
    try {
      do { state.again = false; await inOrder(() => sendEntityUpdate(entityType)) } while (state.again)
    } finally { broadcasting.delete(entityType) }
  })()
  broadcasting.set(entityType, state)
  return state.running
}

async function sendEntityUpdate(entityType: EntityType): Promise<void> {
  const adventureId = store.getActiveAdventureId()
  if (!adventureId) return

  const data = await store.listEntities(entityType)
  const key = entityTypeToStoreKey[entityType]

  broadcastToDm(SYNC.ADVENTURE_ENTITY_UPDATE, {
    entityType,
    key,
    data,
  })
}

export function broadcastAdventureState(): Promise<void> {
  return inOrder(sendAdventureState)
}

async function sendAdventureState(): Promise<void> {
  const adventureId = store.getActiveAdventureId()
  if (!adventureId) return

  // Broadcast a summary of current state to DM renderer
  const [adventure, creatures, encounters, locations, pcs, treasures, levelPlans, arcs, parts, quests, connections, npcs, events, eventLinks, annotations, ...records] = await Promise.all([
    store.getActiveAdventure(),
    store.listEntities('creature'),
    store.listEntities('encounter'),
    store.listEntities('location'),
    store.listEntities('player-character'),
    store.listEntities('treasure'),
    store.listEntities('level'),
    store.listEntities('arc'),
    store.listEntities('part'),
    store.listEntities('quest'),
    store.listEntities('connection'),
    store.listEntities('npc'),
    store.listEntities('event'),
    store.listEntities('event-link'),
    store.loadAnnotations(adventureId),
    ...RECORD_TYPES.map(type => store.listEntities(type)),
  ])

  broadcastToDm(SYNC.ADVENTURE_STATE, {
    adventureId,
    adventure,
    creatures,
    encounters,
    locations,
    playerCharacters: pcs,
    treasures,
    levelPlans,
    arcs,
    parts,
    quests,
    connections,
    npcs,
    events,
    eventLinks,
    annotations,
    ...Object.fromEntries(RECORD_TYPES.map((type, i) => [RECORD_STORAGE[type].storeKey, records[i]])),
  })
}

/** A Library record type changed: the DM window's Library store gets that type's entries. */
export async function broadcastLibraryUpdate(entityType: RecordType): Promise<void> {
  broadcastToDm(SYNC.LIBRARY_UPDATE, { entityType, key: RECORD_STORAGE[entityType].storeKey, data: await library.listLibrary(entityType) })
}

/** Runs `work` after every earlier one under `key` has finished (failed or not), so they finish in the order they came. */
const turns = new Map<string, Promise<unknown>>()
function inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
  const run = (turns.get(key) ?? Promise.resolve()).then(work, work)
  const settled = run.catch(() => undefined)
  turns.set(key, settled)
  void settled.then(() => { if (turns.get(key) === settled) turns.delete(key) })
  return run
}
