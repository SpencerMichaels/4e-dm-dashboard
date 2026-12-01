// What the dashboard does to the adventure, shared by its panels, its windows and the quick search (CommandPalette).

import { arrivalEvent, eventElsewhere, type PlayTabRecord } from '@common/play'
import { ancestorsOf } from '@common/location-tree'
import { movePcs } from '../adventure/location-places'
import { useAdventureStore } from '../../stores/adventure-store'
import { usePlayStore } from '../../stores/play-store'

/** Moves a tab's group to a place, together (the tab goes with it: its PCs are where it is). */
export const moveGroup = (tab: PlayTabRecord, placeId: string) => { if (tab.pcs.length && placeId !== tab.placeId) void movePcs(tab.pcs, placeId) }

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
 * Opens an event from a tab (Events, a link in Notes, Leads to and Comes after, the quick search). One set elsewhere
 * (its Where is one place, not the tab's place nor inside it, @common/play `eventElsewhere`; several places: here) and not pulled into the
 * tab opens on its place's tab: the tab already there, else a new tab with no PCs, focused; the tab it came from is left
 * as it was. Otherwise it opens in this tab's Notes. The id of the tab it opened in.
 */
export function openEvent(tabId: string, eventId: string): string {
  const p = usePlayStore.getState()
  const { events, locations, adventure } = useAdventureStore.getState()
  const tab = p.tabs.find(t => t.id === tabId)
  const ev = events.find(e => e.id === eventId)
  const at = tab && ev && !(tab.pulled ?? []).includes(eventId) ? eventElsewhere(ev, tab.placeId, locations, adventure?.rootLocationId) : undefined
  let target = tabId
  if (at) {
    const opened = p.openPlaceTab(at)
    target = opened.id
    if (opened.created) openArrival(target, at)
  }
  p.setView(target, { event: eventId })
  p.openNotes(target, { kind: 'event', id: eventId })
  return target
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
  if (placeId === tab.placeId) return
  if (tab.pcs.length) { moveGroup(tab, placeId); return }
  const p = usePlayStore.getState()
  const there = p.tabs.find(t => t.id !== tab.id && t.placeId === placeId)
  if (there) { p.focus(there.id); return }
  p.patchTab(tab.id, { placeId })
  p.arrivedNotes(tab.id, placeId)
  openArrival(tab.id, placeId)
}
