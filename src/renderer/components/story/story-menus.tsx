// The Story page's menus (in the Location page's style, location-menus.tsx) and its Connect to… picker: a Part's (right
// click on its row: Open, New Part before, Delete), an Arc's (right click on its header: Delete), and an event's (right
// click on its row, or ⋯ in its pane: Connect to…, Done, When…, Set Where from its links (while its notes link places
// not in it), Level from here… (and Remove level mark), its banner, Move to Part, Delete).

import { useMemo, useState } from 'react'
import type { StoryEvent } from '@common/types'
import { eventLabel, storyOrder, whereFromLinks } from '@common/story-events'
import { partLabel, partOwnName, partTitle, type PartInfo, type Story } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { RecordCount } from '../compendium/RecordList'
import type { MenuItem } from '../adventure/location-menus'
import { linkEvents, moveEvent, saveEvent } from './story-data'
import { markMenuItems, type MarkWhere } from './level-mark'
import { RecordHeaderActions } from '../shared/record-header'

/** "Part 2 · L4: The Old Chapel" (a menu's or a picker's line for a Part). */
export const partChoiceLabel = (p: PartInfo) => `${partLabel(p)} · L${p.level}${partOwnName(p.part) ? `: ${partOwnName(p.part)}` : ''}`

export interface EventMenuActions {
  connect: (id: string) => void
  when: (id: string) => void
  remove: (ev: StoryEvent) => void
  /** After a move to another Part: show it there. */
  moved: (id: string) => void
}

/** An event's menu (`where`: the chip its "Level from here…" edits, in its row or card, or in its pane). */
export function eventMenu(ev: StoryEvent, story: Story, actions: EventMenuActions, where: MarkWhere = 'row'): MenuItem[] {
  const pickBanner = async () => { const id = await window.api.image.importDialog(); if (id) void saveEvent({ ...latest(ev), bannerImageId: id }) }
  const others = story.parts.filter(p => p.part.id !== ev.partId)
  // Where from the notes' links, on request only (a converted book links every place it mentions; the DM trims).
  const fromLinks = whereFromLinks(ev, useAdventureStore.getState().locations)
  return [
    { label: 'Connect to…', icon: 'link', title: 'An event it leads to', onSelect: () => actions.connect(ev.id) },
    { label: 'Done', icon: 'circle-check', checked: !!ev.done, onSelect: () => void saveEvent({ ...latest(ev), done: ev.done ? undefined : true }) },
    { label: 'When…', icon: 'clock', title: 'What sets it off ("first return to town"): it needs no event before it', onSelect: () => actions.when(ev.id) },
    ...(fromLinks ? [{ label: 'Set Where from its links', icon: 'map-pin', className: 'story-menu-where-links', title: 'Adds the places its notes link to Where (remove those it only mentions)',
      onSelect: () => { const now = latest(ev); const where = whereFromLinks(now, useAdventureStore.getState().locations); if (where) void saveEvent({ ...now, where }) } } as MenuItem] : []),
    ...markMenuItems('event', ev.id, ev.levelMark, where),
    { label: ev.bannerImageId ? 'Replace banner' : 'Add banner', icon: 'image', title: 'Its banner: the Player window\'s background in its fight', separated: true, onSelect: () => void pickBanner() },
    ...(ev.bannerImageId ? [{ label: 'Remove banner', icon: 'image-off', onSelect: () => void saveEvent({ ...latest(ev), bannerImageId: undefined }) }] : []),
    ...(others.length ? [{
      label: 'Move to Part', icon: 'move', separated: true, className: 'story-menu-move',
      submenu: others.map((p): MenuItem => ({ label: partChoiceLabel(p), className: 'story-move-choice',
        onSelect: () => void moveEvent(latest(ev), p.part.id).then(() => actions.moved(ev.id)) })),
    } as MenuItem] : []),
    { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, separated: true, onSelect: () => actions.remove(ev) },
  ]
}

/** The event as last stored (a menu may outlive the render it was made in). */
const latest = (ev: StoryEvent): StoryEvent => useAdventureStore.getState().events.find(e => e.id === ev.id) ?? ev

/**
 * Connect to…: every other event, in story order, searched by name or number; double click or Enter makes the link
 * (from `from` to it) and closes. Esc closes it (the page's).
 */
export function EventConnectPicker({ from, onDone }: { from: StoryEvent; onDone: () => void }) {
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const story = useStory()
  const [search, setSearch] = useState('')
  const [pick, setPick] = useState<string | null>(null)
  const all = useMemo(() => storyOrder(events.filter(e => e.id !== from.id), story.parts.map((p, i) => ({ id: p.part.id, order: i }))), [events, from.id, story])
  const q = search.trim().toLowerCase()
  const rows = q ? all.filter(e => eventLabel(e).toLowerCase().includes(q)) : all
  const linked = (id: string) => links.some(l => l.a === from.id && l.b === id)
  const connect = async (id: string) => { if (linked(id)) return; await linkEvents(from.id, id); onDone() }
  const cols = '1fr max-content'
  return (
    <div className="location-picker story-connect-picker" aria-label={`Connect ${from.name} to`} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
      <div className="stat-block-4e record-compendium" style={{ flex: '0 1 auto', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12 }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <input className="ghost sb-name" value={search} autoFocus placeholder={`${from.name || 'It'} leads to…`} aria-label="Search events"
            onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }}
            onKeyDown={e => { if (e.key === 'Enter' && (pick ?? rows[0]?.id)) { e.preventDefault(); void connect(pick ?? rows[0].id) } }} />
          <RecordHeaderActions />
        </div>
        <div className="record-columns" style={{ gridTemplateColumns: cols }}><span>Event</span><span>Part</span></div>
        <div style={{ overflowY: 'auto', minHeight: 0 }}>
          {rows.length === 0
            ? <div className="record-empty">No matching events</div>
            : rows.map(e => {
                const done = linked(e.id)
                const p = story.byId(e.partId)
                return (
                  <div key={e.id} data-id={e.id} tabIndex={0} className={`record-row story-connect-row${pick === e.id ? ' active' : ''}`}
                    style={{ gridTemplateColumns: cols, height: 24, ...(done && { color: 'var(--muted)' }) }} title={done ? 'It leads there already' : 'Double click to connect'}
                    onClick={() => setPick(e.id)} onDoubleClick={() => void connect(e.id)}
                    onKeyDown={k => { if (k.key === 'Enter') { k.preventDefault(); k.stopPropagation(); void connect(e.id) } }}>
                    <span className="record-name">{done && <Icon name="link" label="Linked already" />} {eventLabel(e)}</span>
                    <span className="record-cell" style={{ color: 'var(--muted)' }} title={p ? partTitle(p) : undefined}>{p ? partLabel(p) : 'No part'}</span>
                  </div>
                )
              })}
        </div>
        <RecordCount>{`${rows.length.toLocaleString()} of ${all.length.toLocaleString()}`}</RecordCount>
      </div>
    </div>
  )
}
