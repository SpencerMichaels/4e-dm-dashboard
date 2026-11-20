// "Events here": the story events whose notes link a place (where they may happen, @common/story-events), as links to
// them (a click opens the event: the Story page for now). A line of a place's summary and of a location's own pane.

import { useMemo } from 'react'
import { eventsAt } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { EntityChip } from '../entities/EntityLink'
import { entityKind } from '../entities/entity-kinds'

/** The events whose notes link `locationId`, in story order. */
export function useEventsHere(locationId: string) {
  const events = useAdventureStore(s => s.events)
  const parts = useAdventureStore(s => s.parts)
  const arcs = useAdventureStore(s => s.arcs)
  return useMemo(() => eventsAt(events, locationId, parts, arcs), [events, locationId, parts, arcs])
}

/** Those events as links, in story order; null when none. */
export function EventsHere({ locationId }: { locationId: string }) {
  const here = useEventsHere(locationId)
  const kind = entityKind('event')
  if (!here.length || !kind) return null
  return (
    <span className="event-links" style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0 4px' }}>
      {here.map((ev, i) => (
        <span key={ev.id} className={ev.done ? 'event-link-done' : undefined} title={ev.done ? 'Done' : undefined} style={ev.done ? { opacity: 0.6 } : undefined}>
          <EntityChip kind={kind} id={ev.id} label={ev.name} editable={() => false} />{i < here.length - 1 && ','}
        </span>
      ))}
    </span>
  )
}
