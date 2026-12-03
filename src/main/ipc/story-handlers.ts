// The story's Arcs and Parts: the commands that touch several files (a Part inserted or moved renumbers its Arc's
// Parts; a Part or Arc deleted leaves what named it in none). None refuses anything (docs/story-and-npcs-plan.md,
// Revision 2): a Part goes anywhere, in any Arc or none, and the last Part or Arc may be deleted. Each is serialized per
// adventure. Renames, notes, level marks and a new Arc save as ordinary entities (an Arc add is one file).

import { ipcMain } from 'electron'
import { CMD } from '@common/ipc-channels'
import type { Arc, Encounter, Location, Part, Quest, StoryEvent, Treasure } from '@common/types'
import { insertPart, movePart, nextArcOrder, partsLeftByArc } from '@common/story'
import { generateId } from '@common/utils/id'
import * as store from '../data/adventure-store'
import { withWriteLock } from '../data/write-lock'
import { broadcastEntityUpdate } from './adventure-handlers'

const now = () => new Date().toISOString()

/** Runs `fn` alone among the open adventure's story commands. */
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const id = store.getActiveAdventureId()
  if (!id) return Promise.reject(new Error('No active adventure'))
  return withWriteLock(`story:${id}`, fn)
}

const listStory = () => Promise.all([store.listEntities<Arc>('arc'), store.listEntities<Part>('part')])

/** A new Part in `arcId` (none: the last Arc, or no Arc when there is none) at `index` among its Parts (none: last). */
export const partAdd = (arcId?: string | null, index?: number | null): Promise<Part> => serialized(async () => {
  const [arcs, parts] = await listStory()
  const lastArc = [...arcs].sort((a, b) => a.order - b.order).at(-1)?.id
  const r = insertPart(parts, arcs, (order, arc) => ({ id: generateId(), ...(arc && { arcId: arc }), name: '', order, createdAt: now(), updatedAt: now() }),
    arcId === null ? undefined : arcId ?? lastArc, index ?? undefined)
  await store.saveEntity('part', r.part)
  for (const p of r.changed) await store.saveEntity('part', { ...p, updatedAt: now() })
  void broadcastEntityUpdate('part')
  return r.part
})

/** Moves a Part into `arcId` (null: no Arc) at `index` among that Arc's Parts. */
export const partMove = (partId: string, index: number, arcId: string | null): Promise<void> => serialized(async () => {
  const [arcs, parts] = await listStory()
  for (const p of movePart(parts, arcs, partId, index, arcId ?? undefined)) await store.saveEntity('part', { ...p, updatedAt: now() })
  void broadcastEntityUpdate('part')
})

/** Deletes a Part: its events, and the places, encounters, quests and treasure that named it, are left in no Part. */
export const partDelete = (partId: string): Promise<void> => serialized(async () => {
  const types = ['event', 'location', 'encounter', 'quest', 'treasure'] as const
  const touched = await Promise.all(types.map(async type => {
    const list = (await store.listEntities<StoryEvent | Location | Encounter | Quest | Treasure>(type)).filter(x => x.partId === partId)
    for (const x of list) { const { partId: _, ...rest } = x; await store.saveEntity(type, { ...rest, updatedAt: now() }) }
    return list.length ? type : null
  }))
  await store.deleteEntity('part', partId)
  for (const type of touched) if (type) void broadcastEntityUpdate(type)
  void broadcastEntityUpdate('part')
})

/** Deletes an Arc: its Parts stay, in no Arc. */
export const arcDelete = (arcId: string): Promise<void> => serialized(async () => {
  const parts = await store.listEntities<Part>('part')
  const left = partsLeftByArc(parts, arcId)
  for (const p of left) await store.saveEntity('part', { ...p, updatedAt: now() })
  await store.deleteEntity('arc', arcId)
  if (left.length) void broadcastEntityUpdate('part')
  void broadcastEntityUpdate('arc')
})

export function registerStoryHandlers(): void {
  ipcMain.handle(CMD.STORY_PART_ADD, (_e, arcId?: string | null, index?: number | null) => partAdd(arcId, index))
  ipcMain.handle(CMD.STORY_PART_MOVE, (_e, partId: string, index: number, arcId: string | null) => partMove(partId, index, arcId))
  ipcMain.handle(CMD.STORY_PART_DELETE, (_e, partId: string) => partDelete(partId))
  ipcMain.handle(CMD.STORY_ARC_DELETE, (_e, arcId: string) => arcDelete(arcId))

  ipcMain.handle(CMD.STORY_ARC_ADD, async (_e, name?: string) => {
    const arcs = await store.listEntities<Arc>('arc')
    const arc: Arc = { id: generateId(), name: name?.trim() || `Arc ${arcs.length + 1}`, order: nextArcOrder(arcs), createdAt: now(), updatedAt: now() }
    await store.saveEntity('arc', arc)
    void broadcastEntityUpdate('arc')
    return arc
  })
}
