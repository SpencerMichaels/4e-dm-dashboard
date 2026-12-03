// What the dashboard does to the adventure, shared by its panels, its windows and the quick search (CommandPalette).

import { arrivalEvent, type PlayTabRecord } from '@common/play'
import { ancestorsOf } from '@common/location-tree'
import { sameSpot } from '@common/map-exits'
import { movePcs } from '../adventure/location-places'
import { useAdventureStore } from '../../stores/adventure-store'
import { usePlayStore } from '../../stores/play-store'

/**
 * Moves a tab's group to a place, together (the tab goes with it: its PCs are where it is); with `blockId`, onto that
 * block of the place's map (a passage: an exit on the map, Nearby's Exits). Main reveals where they go.
 */
export const moveGroup = (tab: PlayTabRecord, placeId: string, blockId?: string) => {
  if (tab.pcs.length && !sameSpot(tab, { placeId, blockId })) void movePcs(tab.pcs, placeId, blockId)
}

/**
 * A tab arrived at a place (its group moved there, or a tab with no PCs opened on it): the one event happening there
 * that is not done, when there is exactly one, opens in its Notes (@common/play `arrivalEvent`); else Notes keeps what
 * it had.
 */
export function openArrival(tabId: string, placeId: string) {
  const { events, locations } = useAdventureStore.getState()
  const ev = arrivalEvent(events, placeId, locations)
  if (!ev) return
  const p = usePlayStore.getState()
  p.setView(tabId, { event: ev.id })
  p.openNotes(tabId, { kind: 'event', id: ev.id })
}

/**
 * Opens an event from a tab (Events, a link in Notes, Leads to and Comes after, the quick search): always in this tab's
 * Notes, wherever it happens (2026-12-01: taking the DM to its place's tab was too surprising; the event's title bar has
 * a button per Where place instead, `EventPlaces` in panels.tsx, which moves the group there). `preview`: from the
 * Events list (a click, Enter, j/k), replacing a preview on top of Notes (the play store's `openNotes`).
 */
export function openEvent(tabId: string, eventId: string, preview = false) {
  const p = usePlayStore.getState()
  p.setView(tabId, { event: eventId })
  p.openNotes(tabId, { kind: 'event', id: eventId }, preview)
}

/**
 * A place from the quick search: this tab's place or one inside it opens in Notes for reference; any other opens on its
 * tab (the one there, else a new tab with no PCs, focused; arriving there opens its one open event).
 */
export function openPlace(tabId: string, placeId: string) {
  const p = usePlayStore.getState()
  const { locations, adventure } = useAdventureStore.getState()
  const tab = p.tabs.find(t => t.id === tabId)
  const inside = !tab || tab.placeId === placeId || tab.placeId === adventure?.rootLocationId || ancestorsOf(locations, placeId).some(l => l.id === tab.placeId)
  if (inside) { p.openNotes(tabId, { kind: 'place', id: placeId }); return }
  const opened = p.openPlaceTab(placeId)
  if (opened.created) openArrival(opened.id, placeId)
}

/**
 * The previous / next place by key (the Place panel's chevrons, `,` and `.`; @common/location-map `keyNeighbours`): a
 * tab's group moves there as Nearby's pin moves it. A tab with no PCs follows nothing, so the tab itself goes there (its
 * Notes keeping what they had, the place's one open event opening), or to the tab already there.
 */
export function stepPlace(tab: PlayTabRecord, placeId: string) {
  if (placeId === tab.placeId && !tab.blockId) return
  if (tab.pcs.length) { moveGroup(tab, placeId); return }
  const p = usePlayStore.getState()
  const there = p.tabs.find(t => t.id !== tab.id && t.placeId === placeId)
  if (there) { p.focus(there.id); return }
  p.patchTab(tab.id, { placeId })
  p.arrivedNotes(tab.id, placeId)
  openArrival(tab.id, placeId)
}
