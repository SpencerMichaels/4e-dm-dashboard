// A story event's pane (the Story page's right pane with an event selected). Its header: number and name (edited in
// place by double click), ⋯ (its menu: story-menus.tsx; a right click on the header too), Done, its Part at the right.
// Then its banner; its When line (edited in place; When… in its menu adds it); its notes (edited in place); one icon-led
// line per fact it has (the places and NPCs its notes link, the events it comes after and leads to with their labels,
// its traps); its level mark beside its number (level-mark.tsx); its encounter as the Location page shows a place's (edit in the builder, Start combat); its quests (story awards, with + in their header);
// its treasure. A link to another event selects it (in its own Part); a right click on one offers Label… and Remove.

import { useState } from 'react'
import type { EventLink, StoryEvent } from '@common/types'
import { eventLabel, linkedIds } from '@common/story-events'
import { isOneShot, partLabel, partTitle } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useImage } from '../../hooks/use-image'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { PopoutButton } from '../shared/popped-pane'
import { EntityChip } from '../entities/EntityLink'
import { entityKind } from '../entities/entity-kinds'
import { useTraps } from '../trap/trap-refs'
import { useLiveRecord } from '../treasure/treasure-data'
import { TreasureSection } from '../treasure/TreasureSection'
import { Description } from '../adventure/location-pane'
import { EncounterSection } from '../adventure/location-encounters'
import { Menu } from '../adventure/location-menus'
import { saveEventLink } from './story-data'
import { LevelChip } from './level-chip'
import { LevelMark } from './level-mark'
import { QuestSection } from '../rewards/Quests'
import { SectionHeader } from '../adventure/location-rows'

export function Fact({ kind, icon, label, children }: { kind: string; icon: string; label: string; children: React.ReactNode }) {
  return (
    <div className={`location-fact story-fact-${kind}`}>
      <span className="location-fact-icon" title={label}><Icon name={icon} label={label} /></span>
      <span className="location-fact-text">{children}</span>
    </div>
  )
}

/** Entity links (places, NPCs) as chips, comma separated: a click opens them (an NPC in place, in the Story page's pane). */
export function Chips({ kind: k, ids, name }: { kind: string; ids: string[]; name: (id: string) => string }) {
  const kind = entityKind(k)
  if (!kind) return null
  return <>{ids.map((id, i) => <span key={id}><EntityChip kind={kind} id={id} label={name(id)} editable={() => false} />{i < ids.length - 1 && ',\u00a0'}</span>)}</>
}

export function EventPane({ event: stored, onMenu, editWhen, onWhenEnd, onGo, onPopout }: {
  event: StoryEvent
  /** Opens it in its own window (not in that window). */
  onPopout?: () => void
  /** Its menu, at a point (⋯, or a right click on its header). */
  onMenu: (x: number, y: number) => void
  /** When… was picked: its When line, editable at once. */
  editWhen?: boolean
  onWhenEnd?: () => void
  /** Shows another event (a link in Comes after or Leads to). */
  onGo: (id: string) => void
}) {
  // Edits go on the latest version at once, so typing never jumps back.
  const [ev, save] = useLiveRecord(stored, 'event')
  const story = useStory()
  const locations = useAdventureStore(s => s.locations)
  const npcs = useAdventureStore(s => s.npcs)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const art = useImage(ev.bannerImageId)
  const traps = useTraps(ev.traps ?? [])
  const part = story.byId(ev.partId)
  const places = linkedIds(ev.notes, 'location').filter(id => locations.some(l => l.id === id))
  const people = linkedIds(ev.notes, 'npc').filter(id => npcs.some(n => n.id === id))
  const live = (l: EventLink, other: string) => events.some(e => e.id === other) && l.a !== l.b
  const after = links.filter(l => l.b === ev.id && live(l, l.a))
  const leads = links.filter(l => l.a === ev.id && live(l, l.b))
  const showWhen = !!ev.when?.trim() || !!editWhen
  const contextMenu = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a, button, [contenteditable]')) return; e.preventDefault(); onMenu(e.clientX, e.clientY) }
  return <>
    <div className="stat-block-4e location-summary story-event-pane" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }} onContextMenu={contextMenu}>
        <InPlaceText className="sb-name story-event-number" value={ev.number} shown={ev.number || '·'} ghost="·" label="Number" title="Double click to change its number"
          style={{ flex: 'none', minWidth: 0 }} onCommit={number => save({ number })} />
        <LevelMark on="event" id={ev.id} mark={ev.levelMark} inEffect={story.levels.levelOf('event', ev.id).level} where="pane" className="story-event-mark" />
        <InPlaceText className="sb-name story-event-name" value={ev.name} label="Name" title="Double click to rename" placeholder="Unnamed event"
          style={{ flex: '0 1 auto', minWidth: 0 }} onCommit={name => { if (name) save({ name }) }} />
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          {onPopout && <PopoutButton onClick={onPopout} />}
          <button className="sb-icon-btn story-event-more" aria-label="More" aria-haspopup="menu" title="Connect, When, level mark, banner, move, delete"
            onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4) }}><Icon name="ellipsis" /></button>
          <button className="sb-icon-btn story-event-done" aria-pressed={!!ev.done} aria-label={ev.done ? 'Done' : 'Not done'}
            title={ev.done ? 'Done (click to undo)' : 'Not done yet (click when it has happened)'} onClick={() => save({ done: ev.done ? undefined : true })}>
            <Icon name={ev.done ? 'circle-check' : 'circle'} /></button>
        </span>
        <span className="story-event-part" style={{ marginLeft: 'auto', whiteSpace: 'nowrap', fontWeight: 'normal', fontSize: 'var(--font-size-xs)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {part && !isOneShot(story) && <span title={partTitle(part)}>{partLabel(part)} · </span>}
          {!part && <span title="In no Part">No part · </span>}
          <LevelChip level={story.levels.levelOf('event', ev.id)} inPart={part?.part.id} />
        </span>
      </div>
      {art && <div className="location-summary-art" style={{ backgroundImage: `url("${art}")` }} title="Its banner: the Player window's background in its fight" />}
      {showWhen && (
        <div className="story-when">
          <span className="story-when-label">When</span>
          <InPlaceText className="story-event-when" value={ev.when ?? ''} label="When" title="Double click to change (empty: none)" autoEdit={editWhen}
            onEditEnd={onWhenEnd} onCommit={when => save({ when: when || undefined })} />
        </div>
      )}
      <Description className="location-summary-prose story-event-notes" value={ev.notes} onChange={notes => save({ notes })} empty="No notes"
        label="Notes" placeholder="What happens. @ links where it happens, who is there…" />
      <div className="location-facts-lines">
        {places.length > 0 && <Fact kind="places" icon="map-pin" label="Places its notes link">
          <Chips kind="location" ids={places} name={id => locations.find(l => l.id === id)?.name ?? ''} /></Fact>}
        {people.length > 0 && <Fact kind="npcs" icon="user" label="NPCs its notes link">
          <Chips kind="npc" ids={people} name={id => npcs.find(n => n.id === id)?.name ?? ''} /></Fact>}
        {after.length > 0 && <Fact kind="after" icon="arrow-left" label="Comes after"><EventLinks links={after} end="a" here={ev} onGo={onGo} /></Fact>}
        {leads.length > 0 && <Fact kind="leads" icon="arrow-right" label="Leads to"><EventLinks links={leads} end="b" here={ev} onGo={onGo} /></Fact>}
        {traps.length > 0 && <Fact kind="traps" icon="triangle-exclamation-point" label="Traps (they join its encounter's combat, hidden)">{traps.map(t => t.name).join(', ')}</Fact>}
      </div>
    </div>
    <EncounterSection location={ev} event editing={false} />
    <div className="stat-block-4e story-event-quests" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <QuestSection eventId={ev.id} header={add => (
        <SectionHeader title="Quests">
          <button className="sb-icon-btn location-section-add story-add-quest" style={{ marginLeft: 'auto' }} aria-label="New quest"
            title="A story award: a quest on this event, at its level (DMG p. 122)" onClick={add}><Icon name="plus" /></button>
        </SectionHeader>
      )} />
    </div>
    <div className="stat-block-4e story-event-treasure" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5, padding: 'var(--space-2) var(--space-3)' }}>
      <TreasureSection place={{ eventId: ev.id }} label={<b className="sb-label">Treasure</b>} />
    </div>
  </>
}

/**
 * The events a link list reaches (`end`: the link's other end), each a link selecting it, "Part 3 · " before one in
 * another Part, its label after it (double click to change). A right click: Label…, Remove.
 */
function EventLinks({ links, end, here, onGo }: { links: EventLink[]; end: 'a' | 'b'; here: StoryEvent; onGo: (id: string) => void }) {
  const events = useAdventureStore(s => s.events)
  const story = useStory()
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [labeling, setLabeling] = useState<string | null>(null)
  const menuLink = menu && links.find(l => l.id === menu.id)
  return <>
    {links.map(l => {
      const other = events.find(e => e.id === l[end])!
      const p = other.partId !== here.partId ? story.byId(other.partId) : undefined
      return (
        <span key={l.id} className="story-event-link" data-id={other.id}
          onContextMenu={e => { e.preventDefault(); setMenu({ id: l.id, x: e.clientX, y: e.clientY }) }}>
          <a href="#" className="story-event-go" title={`Show ${eventLabel(other)}`} onClick={e => { e.preventDefault(); onGo(other.id) }}>
            {p ? `${partLabel(p)} · ` : ''}{eventLabel(other)}
          </a>
          {(l.label || labeling === l.id) && <span className="story-event-link-label">(<InPlaceText value={l.label ?? ''} label="Label" title="Double click to change the label"
            autoEdit={labeling === l.id} onEditEnd={() => setLabeling(null)} onCommit={label => void saveEventLink({ ...l, label: label || undefined })} />)</span>}
        </span>
      )
    })}
    {menu && menuLink && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Link" items={[
      { label: menuLink.label ? 'Label…' : 'Add label…', icon: 'tag', title: 'Why it leads there ("if they search")', onSelect: () => setLabeling(menuLink.id) },
      { label: 'Remove', icon: 'x', danger: true, separated: true, onSelect: () => void window.api.entity.delete('event-link', menuLink.id) },
    ]} />}
  </>
}
