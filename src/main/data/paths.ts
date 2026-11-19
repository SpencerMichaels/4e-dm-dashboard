import { app } from 'electron'
import { join } from 'path'
import { ENTITY_DIRS } from '@common/adventure-records'
import type { EntityType } from '@common/types'

/** App-wide preferences (theme), outside any adventure */
export function getAppSettingsPath(): string {
  return join(app.getPath('userData'), 'app-settings.json')
}

export function getAdventuresRoot(): string {
  return join(app.getPath('userData'), 'adventures')
}

export function getAdventureDir(adventureId: string): string {
  return join(getAdventuresRoot(), adventureId)
}

export function getEntityDir(adventureId: string, entityType: string): string {
  return join(getAdventureDir(adventureId), ENTITY_DIRS[entityType as EntityType] || entityType)
}

export function getEntityPath(adventureId: string, entityType: string, entityId: string): string {
  return join(getEntityDir(adventureId, entityType), `${entityId}.json`)
}

export function getAdventureMetaPath(adventureId: string): string {
  return join(getAdventureDir(adventureId), 'adventure.json')
}

export function getAnnotationsPath(adventureId: string): string {
  return join(getAdventureDir(adventureId), 'annotations.json')
}

export function getAssetsDir(adventureId: string): string {
  return join(getAdventureDir(adventureId), 'assets', 'images')
}

/** The Library: custom entries shared by every adventure, outside any of them (`library/<kind dir>/<id>.json`). */
export function getLibraryDir(): string {
  return join(app.getPath('userData'), 'library')
}

export function getLibraryAssetsDir(): string {
  return join(getLibraryDir(), 'assets', 'images')
}
