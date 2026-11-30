// Opening a place, the one rule (2026-11-29, `pageFor` in @common/location-tree): a container (the root, a place with
// a map or with places inside it) opens its own page; any other place (a room) is shown selected on the page of the
// place holding it. Every way to a place goes through here: entity links, menus, double click and Enter, the palette,
// the panes' place links, breadcrumbs, the sidebar's Locations. And the three ways a room becomes a container (Add
// map image…, Sketch layout, New place inside), each then opening its page.

import type { Location } from '@common/types'
import { pageFor } from '@common/location-tree'
import { nextKey, nextKeyPrefix } from '@common/location-map'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore, type ViewMode } from '../../stores/ui-store'

/**
 * The view that opens `id`: its page, or the page holding it with it selected. `rename` starts typing the selected
 * place's name. Each view is new (`n`), so opening the place already selected on the page shown selects it again.
 */
export function placeView(id: string, options?: { rename?: boolean }): ViewMode {
  const page = pageFor(useAdventureStore.getState().locations, id)
  if (!page) return { type: 'location', locationId: id }
  return { type: 'location', locationId: page.pageId, ...(page.selectId && { selectId: page.selectId, ...(options?.rename && { rename: true }) }), n: Date.now() }
}

/** Opens `id` by the rule: its page, or selected on the page holding it. */
export function openPlace(id: string, options?: { rename?: boolean }) {
  useUiStore.getState().setView(placeView(id, options))
}

const now = () => new Date().toISOString()
const latest = (place: Location) => useAdventureStore.getState().locations.find(l => l.id === place.id) ?? place
// A map where there was none gets a letter for its keys (as a page's own Add map does).
const withMap = (place: Location, patch: Partial<Location>): Location => {
  const l = latest(place)
  const keyPrefix = l.keyPrefix || nextKeyPrefix(useAdventureStore.getState().locations, l.id, l.name)
  return { ...l, ...patch, keyPrefix, updatedAt: now() }
}

/** Add map image…: a map image chosen for the place, which then opens its page. */
export async function addMapImage(place: Location) {
  const imageId = await window.api.image.importDialog()
  if (!imageId) return
  await window.api.entity.save('location', withMap(place, { mapImageId: imageId, mapSketch: undefined }) as unknown as Record<string, unknown>)
  useUiStore.getState().setView({ type: 'location', locationId: place.id })
}

/** Sketch layout: a blank canvas for the places inside it; its page opens. */
export async function sketchLayout(place: Location) {
  await window.api.entity.save('location', withMap(place, { mapSketch: true }) as unknown as Record<string, unknown>)
  useUiStore.getState().setView({ type: 'location', locationId: place.id })
}

/** New place inside: a place in it, numbered next, its name typed on the page it now has. */
export async function newPlaceInside(place: Location) {
  const inside = useAdventureStore.getState().locations.filter(l => l.parentId === place.id)
  const l: Location = { id: generateId(), name: 'New Location', description: '', tags: [], createdAt: now(), updatedAt: now(), parentId: place.id, key: nextKey(inside) }
  await window.api.entity.save('location', l as unknown as Record<string, unknown>)
  useUiStore.getState().setView({ type: 'location', locationId: place.id, selectId: l.id, rename: true, n: Date.now() })
}
