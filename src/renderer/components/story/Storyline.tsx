// A Part's page on the Story page (or the events in no Part, `info` null): its name bar (the path up, its name edited
// in place, shown with its number; its level and the party size at the right), its storyline as a table at the left
// (#, Event, When, Places its notes link, Encounter, Done; a pin on an event of the frontier; a divider after a
// milestone, "Level N+1 (milestone)", and a faint dashed one where the XP planned so far, in story order across the
// adventure, reaches a level, "≈ Level N by XP"), and the pane at the right: the selected event's (EventPane.tsx), its
// Connect to… picker, an NPC shown in place, or with nothing selected the Part's (StoryPanes.tsx). The box's top row:
// the way back up to the Parts table (also Esc with nothing selected), the event count, "+ Event" (new events only in
// a Part, numbered next; its name typed at once). Click selects an event, right click opens its menu, Delete asks to
// delete it, j/k or the arrows move the selection. Esc steps back: a menu, the picker or an NPC, the selection, up.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { StoryEvent } from '@common/types'
import { orderedArcs, partOwnName, partTitle, type PartInfo } from '@common/story'
import { eventsOfPart, frontier, linkedIds, storyOrder } from '@common/story-events'
import { xpLevelUps } from '@common/rules/rewards'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useFrames } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { EntityOpenContext } from '../entities/entity-open'
import { NpcPane } from '../npc/NpcPane'
import { Menu } from '../adventure/location-menus'
import { EncounterCell } from '../adventure/location-places'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { EventPane } from './EventPane'
import { PartPane, SizeMark, renamePart } from './StoryPanes'
import { EventConnectPicker, eventMenu } from './story-menus'
import { createEvent, saveEvent } from './story-data'
import { StoryBar, StoryPage, overlayOpen, typingIn, useNpcInPlace } from './story-page'

type Pane = { kind: 'event' } | { kind: 'connect'; from: string }

export function Storyline({ info, selectId }: { info: PartInfo | null; selectId?: string }) {
  const adventure = useAdventureStore(s => s.adventure)
  const arcs = useAdventureStore(s => s.arcs)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const encounters = useAdventureStore(s => s.encounters)
  const locations = useAdventureStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const frames = useFrames()
  const { story, partySize } = frames
  const xp = useEncounterXp()
  const party = useParty()
  const [selectedId, setSelectedId] = useState<string | null>(selectId ?? null)
  const [pane, setPane] = useState<Pane>({ kind: 'event' })
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [deleting, setDeleting] = useState<StoryEvent | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [whenId, setWhenId] = useState<string | null>(null)
  const { npc, setNpc, open: openInPlace } = useNpcInPlace()
  // Opened again on another event of this Part (a link to it): that one is selected.
  useEffect(() => { if (selectId) { setSelectedId(selectId); setPane({ kind: 'event' }); setNpc(null) } }, [selectId])

  const partId = info?.part.id
  const known = new Set(story.parts.map(p => p.part.id))
  const rows = useMemo(() => info ? eventsOfPart(events, info.part.id) : eventsOfPart(events.filter(e => !e.partId || !known.has(e.partId)).map(e => ({ ...e, partId: undefined })), undefined),
    [events, info, story])
  const selected = selectedId ? events.find(e => e.id === selectedId) : undefined
  const ahead = useMemo(() => new Set(frontier(events, links).map(e => e.id)), [events, links])
  // Where the XP planned so far reaches a level: every event with a Part, in story order, from the first level.
  const xpMarks = useMemo(() => {
    const ordered = storyOrder(events.filter(e => e.partId && known.has(e.partId)), story.parts.map(p => p.part))
    const fightOf = new Map(encounters.filter(e => e.eventId).map(e => [e.eventId!, e.id]))
    return xpLevelUps(ordered, id => (xp[fightOf.get(id) ?? ''] ?? 0) / partySize, story.startLevel)
  }, [events, encounters, xp, story, partySize])

  const select = (id: string | null) => { setSelectedId(id); setPane({ kind: 'event' }); setNpc(null) }
  const up = () => setView(info ? { type: 'story', selectId: info.part.id } : { type: 'story' })
  // A link to another event: in this Part (or in none, here) it is selected; in another, that Part opens on it.
  const go = (id: string) => {
    const ev = events.find(e => e.id === id)
    if (!ev) return
    const here = info ? ev.partId === info.part.id : !ev.partId || !known.has(ev.partId)
    if (here) select(id)
    else setView({ type: 'story', eventId: id })
  }
  const addEvent = async () => {
    if (!info) return
    const ev = await createEvent(info.part.id)
    select(ev.id)
    setRenamingId(ev.id)
  }
  const menuActions = {
    connect: (id: string) => { setSelectedId(id); setNpc(null); setPane({ kind: 'connect', from: id }) },
    when: (id: string) => { select(id); setWhenId(id) },
    remove: (ev: StoryEvent) => setDeleting(ev),
    moved: (id: string) => setView({ type: 'story', eventId: id }),
  }

  // The page's keys: Esc steps back one thing (the picker or an NPC, the selection, up to the Parts), Delete asks to
  // delete the selected event, j/k or the arrows move the selection.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (menu || deleting || overlayOpen()) return
    const t = e.target as HTMLElement
    if (e.key === 'Escape') {
      if (typingIn(t) && !t.closest('.story-connect-picker')) return
      if (pane.kind === 'connect') setPane({ kind: 'event' })
      else if (npc) setNpc(null)
      else if (selectedId) setSelectedId(null)
      else up()
      e.preventDefault()
      return
    }
    if (typingIn(t) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Delete' && selected && !e.shiftKey) { e.preventDefault(); setDeleting(selected) }
    else if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key) && rows.length && !t.closest('.story-connect-picker')) {
      e.preventDefault()
      const i = rows.findIndex(r => r.id === selectedId)
      const down = e.key === 'j' || e.key === 'ArrowDown'
      const next = rows[i < 0 ? (down ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + (down ? 1 : -1)))]
      select(next.id)
      document.querySelector<HTMLElement>(`.story-event-row[data-id="${next.id}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => onKey.current(e)
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  const arc = info ? orderedArcs(arcs).find(a => a.id === info.part.arcId) : undefined
  const bar = (
    <StoryBar>
      <nav className="location-path story-path" aria-label="Where this Part is" style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 400, fontSize: 'var(--font-size-sm)', opacity: 0.75 }}>
        <a href="#" className="story-path-up" onClick={e => { e.preventDefault(); up() }} style={{ color: 'inherit', textDecoration: 'none' }}>{adventure?.name || 'Adventure'}</a>
        <Icon name="chevron-right" />
        {arc && <><span className="story-path-arc">{arc.name}</span><Icon name="chevron-right" /></>}
      </nav>
      {info
        ? <InPlaceText className="sb-name story-title story-part-name-edit" value={partOwnName(info.part) ?? ''} shown={partTitle(info)} label="Part name"
            title="Double click to rename (its number comes from its place in the order)" onCommit={t => renamePart(info, t)} />
        : <span className="sb-name story-title">No part</span>}
      <span className="story-bar-right">
        {info && <span className="story-bar-level" title="From its place in the order">Level {info.level}</span>}
        <SizeMark />
      </span>
    </StoryBar>
  )

  const placeNames = (ev: StoryEvent) => linkedIds(ev.notes, 'location').map(id => locations.find(l => l.id === id)?.name).filter((n): n is string => !!n)
  const box = (
    <div className="stat-block-4e story-box">
      <div className="story-box-top">
        <button className="location-map-up story-up" onClick={up} aria-label="Back to the Parts" title="Back to the Parts (Esc)"><Icon name="arrow-left" /></button>
        <span className="story-box-count">{rows.length} {rows.length === 1 ? 'event' : 'events'}</span>
        <span className="story-box-adds">
          {info && <button className="btn btn-sm story-add-event" onClick={() => void addEvent()} title="A new event in this Part, numbered next">+ Event</button>}
        </span>
      </div>
      <div className="story-box-body" onClick={e => { if (!(e.target as HTMLElement).closest('.story-row')) select(null) }}>
        <div className="story-table story-storyline" role="grid" aria-label="Storyline">
          <div className="sb-columns" role="row"><span>#</span><span>Event</span><span>When</span><span title="Places its notes link">Places</span><span>Encounter</span><span>Done</span></div>
          {rows.length === 0
            ? <div className="story-empty">{info ? 'No events yet' : 'No events in no Part'}</div>
            : <div className="striped-rows">
                {rows.flatMap(ev => {
                  const places = placeNames(ev)
                  const out = [
                    <div key={ev.id} role="row" tabIndex={0} data-id={ev.id} aria-selected={selectedId === ev.id}
                      className={`story-row story-event-row${ev.done ? ' done' : ''}`}
                      onClick={() => select(ev.id)}
                      onContextMenu={e => { e.preventDefault(); select(ev.id); setMenu({ id: ev.id, x: e.clientX, y: e.clientY }) }}>
                      <InPlaceText className="story-num story-row-number" value={ev.number} shown={ev.number || '·'} label="Number" title="Double click to change its number"
                        onCommit={number => void saveEvent({ ...latest(ev), number })} />
                      <span>
                        <InPlaceText className="story-row-name" value={ev.name} label="Name" title="Double click to rename" placeholder="Unnamed event"
                          autoEdit={renamingId === ev.id} onEditEnd={renamingId === ev.id ? () => setRenamingId(null) : undefined}
                          onCommit={name => { if (name) void saveEvent({ ...latest(ev), name }) }} />
                        {ahead.has(ev.id) && <span className="story-now story-event-now" title="Next: nothing before it is left"><Icon name="map-pin" label="Next" /></span>}
                      </span>
                      <span className="story-row-when" style={{ color: 'var(--muted)' }} title={ev.when}>{ev.when ?? ''}</span>
                      <span className="story-row-places" title={places.join(', ') || undefined}>{places.join(', ')}</span>
                      <EncounterCell eventId={ev.id} xp={xp} party={party} />
                      <span><input type="checkbox" className="story-row-done" checked={!!ev.done} aria-label="Done" title="It has happened"
                        onClick={e => e.stopPropagation()} onChange={e => void saveEvent({ ...latest(ev), done: e.target.checked || undefined })} /></span>
                    </div>,
                  ]
                  for (const level of xpMarks.get(ev.id) ?? []) out.push(
                    <div key={`${ev.id}:xp${level}`} className="story-divider xp story-xp-mark" title="Approximate: the XP planned up to here (events in story order, for the designed party size) reaches this level">
                      <span /><span>≈ Level {level} by XP</span>
                    </div>)
                  if (ev.milestone && info) out.push(
                    <div key={`${ev.id}:milestone`} className="story-divider story-milestone" title={`Milestone: the party reaches level ${info.level + 1} after this event`}>
                      <span><Icon name="chevrons-up" /></span><span>Level {info.level + 1} (milestone)</span>
                    </div>)
                  return out
                })}
              </div>}
        </div>
      </div>
    </div>
  )

  const paneBody = npc
    ? <NpcPane id={npc} onGone={() => setNpc(null)} />
    : pane.kind === 'connect' && selected
      ? <EventConnectPicker from={selected} onDone={() => setPane({ kind: 'event' })} />
      : selected
        ? <EventPane key={selected.id} event={selected} onGo={go} onMenu={(x, y) => setMenu({ id: selected.id, x, y })}
            editWhen={whenId === selected.id} onWhenEnd={() => setWhenId(null)} />
        : info
          ? <PartPane key={info.part.id} info={info} />
          : <div className="stat-block-4e"><div className="sb-header"><span className="sb-name">No part</span></div>
              <div style={{ padding: 'var(--space-6) var(--space-4)', textAlign: 'center', color: 'var(--muted)', fontStyle: 'italic' }}>Select an event; its menu moves it into a Part</div></div>
  const menuEvent = menu ? events.find(e => e.id === menu.id) : undefined
  return <>
    <StoryPage bar={bar} box={box} pane={<EntityOpenContext.Provider value={openInPlace}>{paneBody}</EntityOpenContext.Provider>} className="story-part-page" />
    {menu && menuEvent && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Event" items={eventMenu(menuEvent, story, menuActions)} />}
    {deleting && <ConfirmDialog message={`Delete "${deleting.name || 'Unnamed event'}"? Its links go too; its encounter and treasure stay, in no event.`}
      onCancel={() => setDeleting(null)}
      onConfirm={() => { const id = deleting.id; setDeleting(null); void window.api.entity.delete('event', id).then(() => { if (selectedId === id) select(null) }) }} />}
  </>
}

const latest = (ev: StoryEvent): StoryEvent => useAdventureStore.getState().events.find(e => e.id === ev.id) ?? ev
