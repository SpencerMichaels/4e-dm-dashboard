// Saving and making story events. Deleting one is main's (`ENTITY_DELETE` takes its links with it and leaves its
// encounter and treasure in no event, keeping its Part).

import type { StoryEvent } from '@common/types'
import { generateId } from '@common/utils/id'
import { nextEventNumber } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'

const now = () => new Date().toISOString()

export const saveEvent = (ev: StoryEvent) => window.api.entity.save('event', { ...ev, updatedAt: now() } as unknown as Record<string, unknown>)

/** A new event in a Part, numbered after its last. */
export async function createEvent(partId: string, name = 'New event'): Promise<StoryEvent> {
  const events = useAdventureStore.getState().events
  const ev: StoryEvent = { id: generateId(), partId, number: nextEventNumber(events, partId), name, notes: '', createdAt: now(), updatedAt: now() }
  await window.api.entity.save('event', ev as unknown as Record<string, unknown>)
  return ev
}
