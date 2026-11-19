// The Story page, for now a minimal one (docs/story-and-npcs-plan.md, step 6: the Parts table, the Part's view and the
// storyline graph come next): the adventure's events listed by Part in story order (the "No part" ones last, events
// migrated from places that had no Part), beside the selected event's pane. Opening an event's link (`event:<id>`) or
// a Rewards encounter's event comes here with it selected.

import { useEffect, useMemo, useRef, useState } from 'react'
import { eventsOfPart } from '@common/story-events'
import { partTitle } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { EventPane } from './EventPane'
import '../creature/statblock.css'
import '../adventure/location-map.css'

const typingIn = (t: HTMLElement) => t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable

export function StoryView({ eventId }: { eventId?: string }) {
  const events = useAdventureStore(s => s.events)
  const story = useStory()
  const [selectedId, setSelectedId] = useState<string | null>(eventId ?? null)
  // Opened again from another event's link: that one is selected.
  useEffect(() => { if (eventId) setSelectedId(eventId) }, [eventId])

  // Each Part with its events, in story order, then the events in no Part (only while migrated ones remain).
  const groups = useMemo(() => {
    const parts = story.parts.map(p => ({ key: p.part.id, title: `${partTitle(p)} · Level ${p.level}`, events: eventsOfPart(events, p.part.id) }))
    const known = new Set(story.parts.map(p => p.part.id))
    const loose = events.filter(e => !e.partId || !known.has(e.partId)).sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }) || a.name.localeCompare(b.name))
    return [...parts, ...(loose.length ? [{ key: ':none', title: 'No part', events: loose }] : [])]
  }, [events, story])
  const rows = groups.flatMap(g => g.events)
  const selected = events.find(e => e.id === selectedId) ?? rows[0]

  // j/k or the arrows move the selection (nothing typed in, no dialog or menu open).
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (typingIn(e.target as HTMLElement) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"], [role="menu"]')) return
    if (!['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key) || !rows.length) return
    e.preventDefault()
    const i = rows.findIndex(r => r.id === selected?.id)
    const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'j' || e.key === 'ArrowDown' ? 1 : -1)))]
    setSelectedId(next.id)
    document.querySelector<HTMLElement>(`.story-event-row[data-id="${next.id}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => onKey.current(e)
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  return (
    <div className="stat-block-4e compendium-split story-page">
      <div className="compendium-list" style={{ flex: '0 1 auto', minWidth: 300 }}>
        <div className="sb-header" style={{ flexShrink: 0 }}><span className="sb-name" style={{ flex: 1 }}>Story</span></div>
        <div className="sb-subheader" style={{ flexShrink: 0, minHeight: 18 }} aria-hidden />
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {events.length === 0
            ? <div className="record-empty" style={{ padding: 'var(--space-3)', color: 'var(--muted)' }}>No events yet</div>
            : groups.map(g => (
                <div key={g.key} className="story-part-group">
                  <div className="sb-columns story-part-heading" style={{ display: 'block' }}>{g.title}</div>
                  <div className="striped-rows" role="list">
                    {g.events.length === 0 && <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>No events</div>}
                    {g.events.map(ev => {
                      const on = ev.id === selected?.id
                      return (
                        <div key={ev.id} role="listitem" data-id={ev.id} className="sb-list-row story-event-row" aria-selected={on} onClick={() => setSelectedId(ev.id)}
                          style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', padding: '2px var(--space-2)', minHeight: 22, cursor: 'pointer', opacity: ev.done ? 0.6 : 1, ...(on ? { background: 'var(--active)', fontWeight: 600 } : {}) }}>
                          <span style={{ minWidth: 24, color: 'var(--muted)' }}>{ev.number}</span>
                          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.name || <span style={{ color: 'var(--muted)' }}>Unnamed event</span>}</span>
                          {ev.done && <Icon name="check" label="Done" />}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
        </div>
        <div style={{ color: 'var(--muted)', padding: 'var(--space-2)', flexShrink: 0, fontSize: 'var(--font-size-xs)' }}>
          {events.length} {events.length === 1 ? 'event' : 'events'}, {events.filter(e => e.done).length} done
        </div>
      </div>

      <div className="compendium-preview" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', overflowY: 'auto' }}>
        {selected
          ? <EventPane key={selected.id} event={selected} />
          : <div className="record-empty" style={{ color: 'var(--muted)' }}>No event selected</div>}
      </div>
    </div>
  )
}
