// The story's Arcs and Parts: the commands that change their order. A move or a delete touches several files (the
// Parts renumbered, content following a deleted Part), so each is one command, serialized per adventure, and written in
// an order a crash can't turn into a level gap: levels come from the sorted order (@common/story), never from the
// stored `order` values, so a half-renumbered set still covers one unbroken run of levels. Renames, notes and a Part's
// treasure plan save as ordinary entities.

import { ipcMain } from 'electron'
import { CMD } from '@common/ipc-channels'
import type { Arc, Encounter, Location, Part, Quest, StoryEvent, Treasure } from '@common/types'
import { addPart, deleteArc, deletePart, movePart, nextArcOrder, startLevelOf, storyOf } from '@common/story'
import { generateId } from '@common/utils/id'
import * as store from '../data/adventure-store'
import { withWriteLock } from '../data/write-lock'
import { broadcastAdventureState, broadcastEntityUpdate } from './adventure-handlers'

const now = () => new Date().toISOString()

/** Runs `fn` alone among the open adventure's story commands. */
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const id = store.getActiveAdventureId()
  if (!id) return Promise.reject(new Error('No active adventure'))
  return withWriteLock(`story:${id}`, fn)
}

async function storyState() {
  const [adventure, arcs, parts] = await Promise.all([store.getActiveAdventure(), store.listEntities<Arc>('arc'), store.listEntities<Part>('part')])
  return { adventure, arcs, parts }
}

export function registerStoryHandlers(): void {
  ipcMain.handle(CMD.STORY_PART_ADD, (_e, where: 'start' | 'end', arcId?: string) => serialized(async () => {
    const { adventure, arcs, parts } = await storyState()
    const startLevel = startLevelOf(adventure)
    const story = storyOf(adventure, parts)
    const level = where === 'start' ? startLevel - 1 : story.nextLevel
    const r = addPart(parts, arcs, startLevel, where, (order, arc) => ({ id: generateId(), arcId: arc, name: `Level ${level}`, order, createdAt: now(), updatedAt: now() }), arcId)
    // The new Part first: a crash before the start level drops leaves every level one higher, never a gap.
    await store.saveEntity('part', r.part)
    if (r.startLevel !== startLevel) await store.updateAdventure({ startLevel: r.startLevel })
    void broadcastEntityUpdate('part')
    if (r.startLevel !== startLevel) void broadcastAdventureState()
    return r.part
  }))

  ipcMain.handle(CMD.STORY_PART_MOVE, (_e, partId: string, index: number, arcId: string) => serialized(async () => {
    const { arcs, parts } = await storyState()
    for (const p of movePart(parts, arcs, partId, index, arcId)) await store.saveEntity('part', { ...p, updatedAt: now() })
    void broadcastEntityUpdate('part')
  }))

  ipcMain.handle(CMD.STORY_PART_DELETE, (_e, partId: string) => serialized(async () => {
    const { parts } = await storyState()
    const { heir, changed } = deletePart(parts, partId)
    // What it held goes to its heir first (the Part taking its level), so nothing is left naming a Part that is gone.
    const moved = await Promise.all((['location', 'encounter', 'quest', 'treasure'] as const).map(async type => {
      const list = (await store.listEntities<Location | Encounter | Quest | Treasure>(type)).filter(x => x.partId === partId)
      for (const x of list) await store.saveEntity(type, { ...x, partId: heir, updatedAt: now() })
      return list.length ? type : null
    }))
    // Its events go under No part (the DM files them again; their encounters and treasure follow them).
    const events = (await store.listEntities<StoryEvent>('event')).filter(e => e.partId === partId)
    for (const e of events) { const { partId: _, ...rest } = e; await store.saveEntity('event', { ...rest, updatedAt: now() }) }
    if (events.length) void broadcastEntityUpdate('event')
    await store.deleteEntity('part', partId)
    for (const p of changed) await store.saveEntity('part', { ...p, updatedAt: now() })
    for (const type of moved) if (type) void broadcastEntityUpdate(type)
    void broadcastEntityUpdate('part')
  }))

  ipcMain.handle(CMD.STORY_ARC_ADD, (_e, name?: string) => serialized(async () => {
    const { arcs } = await storyState()
    const arc: Arc = { id: generateId(), name: name?.trim() || `Arc ${arcs.length + 1}`, order: nextArcOrder(arcs), createdAt: now(), updatedAt: now() }
    await store.saveEntity('arc', arc)
    void broadcastEntityUpdate('arc')
    return arc
  }))

  ipcMain.handle(CMD.STORY_ARC_DELETE, (_e, arcId: string) => serialized(async () => {
    const { arcs, parts } = await storyState()
    const { changed } = deleteArc(arcs, parts, arcId)
    for (const p of changed) await store.saveEntity('part', { ...p, updatedAt: now() })
    await store.deleteEntity('arc', arcId)
    void broadcastEntityUpdate('part')
    void broadcastEntityUpdate('arc')
  }))
}
