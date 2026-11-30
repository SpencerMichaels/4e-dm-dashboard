import { useAdventureStore } from '../stores/adventure-store'
import { useCallback } from 'react'
import type { EntityType, CreatureRecord, Encounter, Location, ItemRecord, PlayerCharacter } from '@common/types'
import type { Item as KitItem, Monster } from '@kit'
import { newRecord } from '@common/adventure-records'
import { scaffold } from '@common/authoring/core'
import { generateId } from '@common/utils/id'
import { currentPartId } from './use-story'

// Convenience wrappers around window.api for use in components

export function useAdventureActions() {
  const saveEntity = useCallback(async (entityType: EntityType, entity: any) => {
    return window.api.entity.save(entityType, entity)
  }, [])

  const deleteEntity = useCallback(async (entityType: EntityType, entityId: string) => {
    return window.api.entity.delete(entityType, entityId)
  }, [])

  const createCreature = useCallback(async (name: string): Promise<CreatureRecord> => {
    const creature = newRecord(generateId(), scaffold('monster', name, 1) as Monster, new Date().toISOString())
    await window.api.entity.save('creature', creature as unknown as Record<string, unknown>)
    return creature
  }, [])

  /** An encounter in no place, in Part `partId` (default the current Part: the one at the party's level now). */
  const createEncounter = useCallback(async (name: string, partId?: string): Promise<Encounter> => {
    const now = new Date().toISOString()
    const part = partId ?? currentPartId()
    const encounter: Encounter = {
      id: generateId(),
      name,
      creatures: [],
      ...(part && { partId: part }),
      tags: [],
      createdAt: now,
      updatedAt: now,
    }
    await window.api.entity.save('encounter', encounter)
    return encounter
  }, [])

  // Without `parentId`, in the adventure's root (its top level).
  const createLocation = useCallback(async (name: string, parentId?: string): Promise<Location> => {
    const into = parentId ?? useAdventureStore.getState().adventure?.rootLocationId
    const now = new Date().toISOString()
    const location: Location = {
      id: generateId(),
      name,
      description: '',
      tags: [],
      createdAt: now,
      updatedAt: now,
      ...(into && { parentId: into }),
    }
    await window.api.entity.save('location', location)
    return location
  }, [])

  // Items are kit records like traps (2026-11-13); a new one starts from the item scaffold.
  const createItem = useCallback(async (name: string): Promise<ItemRecord> => {
    const item = newRecord(generateId(), scaffold('item', name, 1) as KitItem, new Date().toISOString())
    await window.api.entity.save('item', item as unknown as Record<string, unknown>)
    return item
  }, [])

  const createPC = useCallback(async (name: string, playerName: string): Promise<PlayerCharacter> => {
    const now = new Date().toISOString()
    const pc: PlayerCharacter = {
      id: generateId(),
      name,
      playerName,
      createdAt: now,
      updatedAt: now,
    }
    await window.api.entity.save('player-character', pc)
    return pc
  }, [])

  return {
    saveEntity,
    deleteEntity,
    createCreature,
    createEncounter,
    createLocation,
    createItem,
    createPC,
  }
}
