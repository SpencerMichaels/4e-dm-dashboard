// Saving and making story events and their links. Deleting an event is main's (`ENTITY_DELETE` takes its links with it
// and leaves its encounter and treasure in no event, keeping its Part).

import type { EventLink, StoryEvent } from '@common/types'
import { generateId } from '@common/utils/id'
import { canLinkEvents, newEventLink, nextEventNumber } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'

const now = () => new Date().toISOString()

/** Saves an event. A file may still have `milestone` (dropped 2026-11-19: a Part's end is its level-up): it goes on this save. */
export const saveEvent = (ev: StoryEvent) => {
  const { milestone: _dropped, ...rest } = ev as StoryEvent & { milestone?: unknown }
  return window.api.entity.save('event', { ...rest, updatedAt: now() } as unknown as Record<string, unknown>)
}

/** A new event in a Part, numbered after its last (`pos`: where it is on the Part's graph). */
export async function createEvent(partId: string, name = 'New event', pos?: { x: number; y: number }): Promise<StoryEvent> {
  const events = useAdventureStore.getState().events
  const ev: StoryEvent = { id: generateId(), partId, number: nextEventNumber(events, partId), name, notes: '', ...(pos && { pos }), createdAt: now(), updatedAt: now() }
  await window.api.entity.save('event', ev as unknown as Record<string, unknown>)
  return ev
}

/** Moves an event into another Part, numbered after that Part's last. */
export function moveEvent(ev: StoryEvent, partId: string) {
  const events = useAdventureStore.getState().events
  return saveEvent({ ...ev, partId, number: nextEventNumber(events.filter(e => e.id !== ev.id), partId) })
}

/** "Leads to": a link from `a` to `b`, unless there is one already (null then). */
export async function linkEvents(a: string, b: string): Promise<EventLink | null> {
  if (!canLinkEvents(useAdventureStore.getState().eventLinks, a, b)) return null
  const link = newEventLink(generateId(), a, b, now())
  await window.api.entity.save('event-link', link as unknown as Record<string, unknown>)
  return link
}

export const saveEventLink = (l: EventLink) => window.api.entity.save('event-link', { ...l, updatedAt: now() } as unknown as Record<string, unknown>)

/** The event as last stored (a handler may outlive the render it was made in). */
export const latestEvent = (ev: StoryEvent): StoryEvent => useAdventureStore.getState().events.find(e => e.id === ev.id) ?? ev
