// A story event's pane (the Story page's right pane with an event selected). Its header: number and name (edited in
// place by double click), ⋯ (its menu: story-menus.tsx; a right click on the header too), Done, its Part at the right
// (on Play, then the host's `places`: a button per Where place, moving the group there).
// Then its banner; its When line (edited in place; When… in its menu adds it); its notes (edited in place); one icon-led
// line per fact it has (Where it happens: its places, set by the DM with a place picker in the pane, never inferred
// from its notes; the NPCs its notes link; the events it comes after and leads to with their labels; its traps); its level mark beside its number (level-mark.tsx); its encounter as the Location page shows a place's (edit in the builder, Start combat); its quests (story awards, with + in their header);
// its treasure. A link to another event selects it (in its own Part); a right click on one offers Label… and Remove.

import { useEffect, useRef, useState } from 'react'
import type { EventLink, StoryEvent } from '@common/types'
import { eventLabel, linkedIds, whereOf } from '@common/story-events'
import { placeLabel } from '@common/location-map'
import { isOneShot, partLabel, partTitle } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useImage } from '../../hooks/use-image'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { PopoutButton } from '../shared/popped-pane'
import { NoRecordHeader, useRecordHeader, useRecordHeaderSlots } from '../shared/record-header'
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
import { PlacePicker } from '../adventure/place-picker'
import { typingIn } from './story-page'
import { OpenPageButton, useViewOnly } from '../shared/view-only'
import { useFocusedTab, useTabPlayer } from '../../stores/play-store'
import { playerShows } from '@common/play-player'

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

export function EventPane({ event: stored, onMenu, editWhen, onWhenEnd, onGo, onPopout, places }: {
  event: StoryEvent
  /** At the right end of its title bar, after its level (Play: a button per Where place, moving the group there). */
  places?: React.ReactNode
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
  // A host showing it as itself (the dashboard's Notes): its controls first among the title bar's icons.
  const host = useRecordHeader()
  const slots = useRecordHeaderSlots()
  // On Play (shared/view-only.tsx): no editing controls, its page by the arrow; its Part in the tooltips.
  const viewOnly = useViewOnly()
  const story = useStory()
  const locations = useAdventureStore(s => s.locations)
  const npcs = useAdventureStore(s => s.npcs)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const art = useImage(ev.bannerImageId)
  // Showing it to players is play, not editing (Play too): the focused dashboard tab's Player window shows its banner.
  const tab = useFocusedTab()
  const shown = playerShows(useTabPlayer(tab?.id), tab?.placeId, locations, events).event === ev.id
  const traps = useTraps(ev.traps ?? [])
  const part = story.byId(ev.partId)
  const where = whereOf(ev, locations)
  const [pickingWhere, setPickingWhere] = useState(false)
  const picker = useRef<HTMLDivElement>(null)
  const removeWhere = (id: string) => { const rest = (ev.where ?? []).filter(x => x !== id); save({ where: rest.length ? rest : undefined }) }
  const addWhere = (id: string) => { if (!(ev.where ?? []).includes(id)) save({ where: [...(ev.where ?? []), id] }); setPickingWhere(false) }
  // Esc closes the picker wherever the focus is in the pane's window (not a menu's or a dialog's, not a note being typed).
  useEffect(() => {
    if (!pickingWhere) return
    const win = picker.current?.ownerDocument.defaultView ?? window
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const t = e.target as HTMLElement
      if (win.document.querySelector('[role="dialog"], [role="menu"]') || (typingIn(t) && !t.closest('.story-where-picker'))) return
      e.preventDefault(); e.stopImmediatePropagation(); setPickingWhere(false)
    }
    win.addEventListener('keydown', key, true)
    return () => win.removeEventListener('keydown', key, true)
  }, [pickingWhere])
  const people = linkedIds(ev.notes, 'npc').filter(id => npcs.some(n => n.id === id))
  const live = (l: EventLink, other: string) => events.some(e => e.id === other) && l.a !== l.b
  const after = links.filter(l => l.b === ev.id && live(l, l.a))
  const leads = links.filter(l => l.a === ev.id && live(l, l.b))
  const showWhen = !!ev.when?.trim() || !!editWhen
  // Its Part, said in the tooltips on Play (the title bar keeps one line there).
  const partText = part && !isOneShot(story) ? partTitle(part) : !part ? 'In no Part' : undefined
  const contextMenu = (e: React.MouseEvent) => { if (viewOnly) return; if ((e.target as HTMLElement).closest('a, button, [contenteditable]')) return; e.preventDefault(); onMenu(e.clientX, e.clientY) }
  return <NoRecordHeader>
    <div className="stat-block-4e location-summary story-event-pane" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }} onContextMenu={contextMenu}>
        {slots.lead}
        <InPlaceText className="sb-name story-event-number" value={ev.number} shown={ev.number || '·'} ghost="·" label="Number" title="Double click to change its number"
          style={{ flex: 'none', minWidth: 0 }} onCommit={number => save({ number })} />
        {!viewOnly && <LevelMark on="event" id={ev.id} mark={ev.levelMark} inEffect={story.levels.levelOf('event', ev.id).level} where="pane" className="story-event-mark" />}
        <InPlaceText className="sb-name story-event-name" value={ev.name} label="Name" placeholder="Unnamed event"
          title={viewOnly ? `${ev.name || 'Unnamed event'}${partText ? ` · ${partText}` : ''} (double click to rename)` : 'Double click to rename'}
          style={{ flex: places ? '0 1000 auto' : '0 1 auto', minWidth: 0 }} onCommit={name => { if (name) save({ name }) }} />
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          {host}
          {onPopout && <PopoutButton onClick={onPopout} />}
          {viewOnly && <OpenPageButton view={{ type: 'story', eventId: ev.id }} title="Story page" className="story-event-page" />}
          {slots.after}
          {/* A toggle in a fixed slot: its banner on the focused tab's Player window (until the group moves), again the
              place's art; disabled without a banner. */}
          <button className="sb-icon-btn story-event-show" aria-label="Banner on Player window" aria-pressed={shown} disabled={!ev.bannerImageId}
            title={!ev.bannerImageId ? 'No banner' : shown ? 'Banner on Player window (click: place art)' : 'Banner on Player window'}
            onClick={() => void window.api.play.player(shown ? { kind: 'view', view: 'banner' } : { kind: 'event', eventId: ev.id }, tab?.id)}><Icon name="monitor" /></button>
          {!viewOnly && <button className="sb-icon-btn story-event-more" aria-label="More" aria-haspopup="menu" title="Connect, When, level mark, banner, move, delete"
            onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4) }}><Icon name="ellipsis" /></button>}
          {/* A checkbox, as the Events list's: its icon the state, no pressed tint. */}
          <button className="sb-icon-btn story-event-done" role="checkbox" aria-checked={!!ev.done} aria-label={ev.done ? 'Done' : 'Not done'}
            title={ev.done ? 'Done' : 'Not done'} onClick={() => save({ done: ev.done ? undefined : true })}>
            <Icon name={ev.done ? 'square-check' : 'square'} /></button>
        </span>
        <span className="story-event-part" style={{ marginLeft: 'auto', whiteSpace: 'nowrap', ...(places ? { flex: 'none' } : {}), fontWeight: 'normal', fontSize: 'var(--font-size-xs)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {!viewOnly && part && !isOneShot(story) && <span title={partTitle(part)}>{partLabel(part)} · </span>}
          {!viewOnly && !part && <span title="In no Part">No part · </span>}
          <LevelChip level={story.levels.levelOf('event', ev.id)} inPart={part?.part.id} short={viewOnly} about={viewOnly ? partText : undefined} />
        </span>
        {places}
      </div>
      {/* No banner on Play: the Player window preview shows the art, and space is for the notes (2026-12-01). */}
      {art && !viewOnly && <div className="location-summary-art" style={{ backgroundImage: `url("${art}")` }} title="Its banner: the Player window's background in its fight" />}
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
        <Fact kind="where" icon="map-pin" label="Where it happens">
          {where.length
            ? <WherePlaces ids={where} onRemove={viewOnly ? undefined : removeWhere} />
            : <span className="story-where-none" style={{ color: 'var(--muted)' }}>Not set</span>}
          {!viewOnly && <button className="fact-icon-btn story-where-add" aria-pressed={pickingWhere} aria-label="Add a place" title="Add a place where it happens"
            onClick={() => setPickingWhere(p => !p)} style={{ marginLeft: 4 }}><Icon name="plus" /></button>}
        </Fact>
        {people.length > 0 && <Fact kind="npcs" icon="user" label="NPCs its notes link">
          <Chips kind="npc" ids={people} name={id => npcs.find(n => n.id === id)?.name ?? ''} /></Fact>}
        {after.length > 0 && <Fact kind="after" icon="arrow-left" label="Comes after"><EventLinks links={after} end="a" here={ev} onGo={onGo} viewOnly={viewOnly} /></Fact>}
        {leads.length > 0 && <Fact kind="leads" icon="arrow-right" label="Leads to"><EventLinks links={leads} end="b" here={ev} onGo={onGo} viewOnly={viewOnly} /></Fact>}
        {traps.length > 0 && <Fact kind="traps" icon="bomb" label="Traps (they join its encounter's combat, hidden)">{traps.map(t => t.name).join(', ')}</Fact>}
      </div>
    </div>
    {pickingWhere && <div ref={picker} style={{ flexShrink: 0 }}>
      <PlacePicker cls="story-where" chosen={where} chosenLabel="Here already" placeholder="Where it happens…" onPick={addWhere} onClose={() => setPickingWhere(false)} />
    </div>}
    {!pickingWhere && <>
    <EncounterSection location={ev} event editing={false} />
    <div className="stat-block-4e story-event-quests" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <QuestSection eventId={ev.id} header={add => (
        <SectionHeader title="Quests">
          {!viewOnly && <button className="sb-icon-btn location-section-add story-add-quest" style={{ marginLeft: 'auto' }} aria-label="New quest"
            title="A story award: a quest on this event, at its level (DMG p. 122)" onClick={add}><Icon name="plus" /></button>}
        </SectionHeader>
      )} />
    </div>
    <div className="stat-block-4e story-event-treasure" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5, padding: 'var(--space-2) var(--space-3)' }}>
      <TreasureSection place={{ eventId: ev.id }} label={<b className="sb-label">Treasure</b>} />
    </div>
    </>}
  </NoRecordHeader>
}

/**
 * Where it happens: its places as references ("Sitting Room (A8)", links opening them), each with × to remove it (the
 * × parts them, no commas);
 * Delete with a place focused removes it too.
 */
function WherePlaces({ ids, onRemove }: { ids: string[]; onRemove?: (id: string) => void }) {
  const locations = useAdventureStore(s => s.locations)
  const kind = entityKind('location')
  if (!kind) return null
  return <>{ids.map((id, i) => {
    const l = locations.find(x => x.id === id)
    const label = l ? placeLabel(l, locations) : 'it'
    return (
      <span key={id} className="story-where-place" data-id={id} style={{ display: 'inline-flex', alignItems: 'center', marginRight: i < ids.length - 1 ? 6 : 0 }}
        onKeyDown={e => { if (onRemove && (e.key === 'Delete' || e.key === 'Backspace') && (e.target as HTMLElement).tagName === 'A') { e.preventDefault(); e.stopPropagation(); onRemove(id) } }}>
        <EntityChip kind={kind} id={id} label={l?.name ?? ''} editable={() => false} />
        {onRemove && <button className="fact-icon-btn story-where-remove" aria-label={`Remove ${label}`} title={`Remove ${label} (Del)`} onClick={() => onRemove(id)}><Icon name="x" /></button>}
      </span>
    )
  })}</>
}

/**
 * The events a link list reaches (`end`: the link's other end), each a link selecting it, "Part 3 · " before one in
 * another Part, its label after it (double click to change). A right click: Label…, Remove.
 */
function EventLinks({ links, end, here, onGo, viewOnly }: { links: EventLink[]; end: 'a' | 'b'; here: StoryEvent; onGo: (id: string) => void; viewOnly?: boolean }) {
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
          onContextMenu={e => { if (viewOnly) return; e.preventDefault(); setMenu({ id: l.id, x: e.clientX, y: e.clientY }) }}>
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
