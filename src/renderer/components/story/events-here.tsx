// "Events here": the story events that happen at a place (their Where holds it) or in a place inside it, as links to
// them (a click opens the event on the Story page). Those at it first, then each place inside it as the PCs line
// groups them: "Séance in Sitting Room (A8)". A line of a place's summary and of a location's own pane. Links in an
// event's notes are mentions and never count (@common/story-events).

import { useMemo } from 'react'
import { eventsWithin } from '@common/story-events'
import { placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { EntityChip } from '../entities/EntityLink'
import { entityKind } from '../entities/entity-kinds'

/** The events at `locationId` or inside it, grouped by where, those at it first. */
export function useEventsHere(locationId: string) {
  const events = useAdventureStore(s => s.events)
  const locations = useAdventureStore(s => s.locations)
  const parts = useAdventureStore(s => s.parts)
  const arcs = useAdventureStore(s => s.arcs)
  return useMemo(() => eventsWithin(events, locations, locationId, parts, arcs), [events, locations, locationId, parts, arcs])
}

/** Those events as links, grouped by where; null when none. */
export function EventsHere({ locationId }: { locationId: string }) {
  const groups = useEventsHere(locationId)
  const locations = useAdventureStore(s => s.locations)
  const kind = entityKind('event')
  if (!groups.length || !kind) return null
  return (
    <span className="event-links" style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0 4px' }}>
      {groups.map((g, gi) => {
        const at = locations.find(l => l.id === g.at)
        return (
          <span key={g.at} className="event-links-group" data-at={g.at} style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0 4px', marginRight: gi < groups.length - 1 ? 8 : 0 }}>
            {g.events.map((ev, i) => (
              <span key={ev.id} className={ev.done ? 'event-link-done' : undefined} title={ev.done ? 'Done' : undefined} style={ev.done ? { opacity: 0.6 } : undefined}>
                <EntityChip kind={kind} id={ev.id} label={ev.name} editable={() => false} />{i < g.events.length - 1 && ','}
              </span>
            ))}
            {g.at !== locationId && at && <span className="event-links-in" style={{ color: 'var(--muted)' }}>in {placeLabel(at, locations)}</span>}
          </span>
        )
      })}
    </span>
  )
}
