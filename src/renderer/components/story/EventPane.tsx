// A story event's pane, minimal until the Story page lands (docs/story-and-npcs-plan.md, step 6): its number and name
// (edited in place by double click), Done, its Part; its banner; one icon-led line per fact it has (When, the places its
// notes link, its traps); its notes (edited in place); its encounter as the Location page shows a place's (edit in the
// builder, Start combat); its treasure.

import type { StoryEvent } from '@common/types'
import { linkedIds } from '@common/story-events'
import { partTitle } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useImage } from '../../hooks/use-image'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { EntityChip } from '../entities/EntityLink'
import { entityKind } from '../entities/entity-kinds'
import { useTraps } from '../trap/trap-refs'
import { useLiveRecord } from '../treasure/treasure-data'
import { TreasureSection } from '../treasure/TreasureSection'
import { Description } from '../adventure/location-pane'
import { EncounterSection } from '../adventure/location-encounters'

function Fact({ kind, icon, label, children }: { kind: string; icon: string; label: string; children: React.ReactNode }) {
  return (
    <div className={`location-fact story-event-fact-${kind}`}>
      <span className="location-fact-icon" title={label}><Icon name={icon} label={label} /></span>
      <span className="location-fact-text">{children}</span>
    </div>
  )
}

export function EventPane({ event: stored }: { event: StoryEvent }) {
  // Edits go on the latest version at once, so typing never jumps back.
  const [ev, save] = useLiveRecord(stored, 'event')
  const story = useStory()
  const locations = useAdventureStore(s => s.locations)
  const art = useImage(ev.bannerImageId)
  const traps = useTraps(ev.traps ?? [])
  const part = story.byId(ev.partId)
  const places = linkedIds(ev.notes, 'location').filter(id => locations.some(l => l.id === id))
  const locationKind = entityKind('location')
  return <>
    <div className="stat-block-4e location-summary story-event-pane" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }}>
        <InPlaceText className="sb-name story-event-number" value={ev.number} shown={ev.number || '·'} label="Number" title="Double click to change its number"
          style={{ flex: 'none', minWidth: 0 }} onCommit={number => save({ number })} />
        <InPlaceText className="sb-name story-event-name" value={ev.name} label="Name" title="Double click to rename" placeholder="Unnamed event"
          style={{ flex: '0 1 auto', minWidth: 0 }} onCommit={name => { if (name) save({ name }) }} />
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          <button className="sb-icon-btn story-event-done" aria-pressed={!!ev.done} aria-label={ev.done ? 'Done' : 'Not done'}
            title={ev.done ? 'Done (click to undo)' : 'Not done yet (click when it has happened)'} onClick={() => save({ done: ev.done ? undefined : true })}>
            <Icon name={ev.done ? 'circle-check' : 'circle'} /></button>
        </span>
        <span className="story-event-part" style={{ marginLeft: 'auto', whiteSpace: 'nowrap', fontWeight: 'normal', fontSize: 'var(--font-size-xs)' }}
          title={part ? `${partTitle(part)}, level ${part.level}` : 'In no Part (moved here from a place without one)'}>
          {part ? `${partTitle(part)} · L${part.level}` : 'No part'}
        </span>
      </div>
      {art && <div className="location-summary-art" style={{ backgroundImage: `url("${art}")` }} />}
      <div className="location-facts-lines">
        {ev.when && <Fact kind="when" icon="clock" label="When">{ev.when}</Fact>}
        {places.length > 0 && locationKind && <Fact kind="places" icon="map-pin" label="Places">
          {places.map((id, i) => <span key={id}><EntityChip kind={locationKind} id={id} label={locations.find(l => l.id === id)?.name ?? ''} editable={() => false} />{i < places.length - 1 && ','}&nbsp;</span>)}
        </Fact>}
        {traps.length > 0 && <Fact kind="traps" icon="triangle-exclamation-point" label="Traps (they join its encounter's combat, hidden)">{traps.map(t => t.name).join(', ')}</Fact>}
      </div>
      <Description className="location-summary-prose story-event-notes" value={ev.notes} onChange={notes => save({ notes })} empty="No notes"
        label="Notes" placeholder="What happens. @ links where it happens, who is there…" />
    </div>
    <EncounterSection location={ev} event editing={false} />
    <div className="stat-block-4e story-event-treasure" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5, padding: 'var(--space-2) var(--space-3)' }}>
      <TreasureSection place={{ eventId: ev.id }} label={<b className="sb-label">Treasure</b>} />
    </div>
  </>
}
