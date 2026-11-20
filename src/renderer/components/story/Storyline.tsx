// A Part's page on the Story page (or the events in no Part, `info` null): its name bar (the path up, its name edited
// in place, shown with its number; its level and the party size at the right), its storyline at the left, as a graph
// (StoryGraph.tsx) or a table (one choice for every Part, remembered in this window: the icon after the back arrow; the
// events in no Part are always a table), and the pane at the right: the selected event's (EventPane.tsx), its Connect
// to… picker, an NPC shown in place, or with nothing selected the Part's (StoryPanes.tsx). The table: #, Event, When,
// Places its notes link, Encounter, Done; a pin on an event of the frontier; an event's level mark beside its number
// (level-mark.tsx). The box's top row: the way back up
// to the Parts table (also Esc with nothing selected), the graph/table toggle, the event count, "+ Event" (new events
// only in a Part, numbered next; its name typed at once). Click selects an event (or, on the graph, a link), right click
// opens its menu, Delete asks to delete the selected event (a link goes at once), Ctrl+Z puts the last card moved back,
// j/k or the arrows move the selection. Esc steps back: a menu, the picker or an NPC, the selection, up.
// A one-shot (one Part, isOneShot) is this page alone: the name bar is the adventure's (its name renamed in place, ⋯:
// + Part, First level…, Designed for… PCs, which edit the level and size shown at the right), no back arrow, and Esc
// stops at the selection. + Part makes it an ordinary adventure, still on this Part.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { EventLink, StoryEvent } from '@common/types'
import { isOneShot, orderedArcs, partLabel, partOwnName, partTitle, type PartInfo } from '@common/story'
import { LevelChip } from './level-chip'
import { LevelMark, type MarkWhere } from './level-mark'
import { canLinkEvents, eventsOfPart, frontier, linkedIds } from '@common/story-events'
import { reversedLink } from '@common/story-graph'
import { placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useFrames } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { Modal } from '../shared/Modal'
import { PoppedPlaceholder } from '../shared/popped-pane'
import { usePopoutStore, type StoryShown } from '../../stores/popout-store'
import { EntityOpenContext } from '../entities/entity-open'
import { NpcPane } from '../npc/NpcPane'
import { Menu, type MenuItem } from '../adventure/location-menus'
import { EncounterCell } from '../adventure/location-places'
import type { Pos } from '../adventure/use-map-view'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { EventPane } from './EventPane'
import { NoPartPane, PartPane, SizeMark, renamePart } from './StoryPanes'
import { EventConnectPicker, eventMenu } from './story-menus'
import { createEvent, latestEvent, linkEvents, saveEvent, saveEventLink } from './story-data'
import { StoryBar, StoryPage, overlayOpen, typingIn, useNpcInPlace } from './story-page'
import { StoryGraph } from './StoryGraph'

type Pane = { kind: 'event' } | { kind: 'connect'; from: string }
type MenuState = { kind: 'event' | 'link'; id: string; x: number; y: number; from?: MarkWhere } | { kind: 'one-shot'; x: number; y: number }

const VIEW_KEY = 'story-storyline-view'

/** Graph or table: one choice for every Part, remembered in this window (a convenience). */
export function useStorylineView(): ['graph' | 'table', () => void] {
  const [view, setView] = useState<'graph' | 'table'>(() => { try { return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'graph' } catch { return 'graph' } })
  const toggle = () => setView(v => {
    const next = v === 'graph' ? 'table' : 'graph'
    try { localStorage.setItem(VIEW_KEY, next) } catch { /* not remembered */ }
    return next
  })
  return [view, toggle]
}

export function Storyline({ info, selectId }: { info: PartInfo | null; selectId?: string }) {
  const adventure = useAdventureStore(s => s.adventure)
  const arcs = useAdventureStore(s => s.arcs)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const locations = useAdventureStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const frames = useFrames()
  const { story } = frames
  const xp = useEncounterXp()
  const party = useParty()
  const [mode, toggleMode] = useStorylineView()
  const graph = !!info && mode === 'graph'
  const [selectedId, setSelectedId] = useState<string | null>(selectId ?? null)
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null)
  const [pane, setPane] = useState<Pane>({ kind: 'event' })
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [deleting, setDeleting] = useState<StoryEvent | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [labellingId, setLabellingId] = useState<string | null>(null)
  const [whenId, setWhenId] = useState<string | null>(null)
  const [shift, setShift] = useState(false)
  // A one-shot's first level or designed size being edited in its name bar (from its ⋯ menu).
  const [editing, setEditing] = useState<'level' | 'size' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The cards moved on the graph, for Ctrl+Z: each one's position before (none: its grid cell).
  const undo = useRef<{ id: string; pos: Pos | undefined }[]>([])
  const { npc, setNpc, open: openInPlace } = useNpcInPlace()
  // Opened again on another event of this Part (a link to it, here or in the pane's own window): that one is selected,
  // also when it was the event opened last (each opening is a new view).
  const view = useUiStore(s => s.view)
  useEffect(() => { if (selectId) { setSelectedId(selectId); setSelectedLinkId(null); setPane({ kind: 'event' }); setNpc(null) } }, [selectId, view])
  const popped = usePopoutStore(s => s.storyPopped)

  const known = new Set(story.parts.map(p => p.part.id))
  // A one-shot's one Part is the whole Story page: named by the adventure, with no Parts table to go up to.
  const oneShot = !!info && isOneShot(story)
  const loose = events.filter(e => !e.partId || !known.has(e.partId)).length
  const rows = useMemo(() => info ? eventsOfPart(events, info.part.id) : eventsOfPart(events.filter(e => !e.partId || !known.has(e.partId)).map(e => ({ ...e, partId: undefined })), undefined),
    [events, info, story])
  const selected = selectedId ? events.find(e => e.id === selectedId) : undefined
  // What the pane shows, for its own window (which follows the selection while it is open).
  const shown: StoryShown = selected ? { kind: 'event', eventId: selected.id } : info ? { kind: 'part', partId: info.part.id } : { kind: 'no-part' }
  useEffect(() => usePopoutStore.getState().showStory(shown), [JSON.stringify(shown)])
  const ahead = useMemo(() => new Set(frontier(events, links).map(e => e.id)), [events, links])
  /** The level in effect at an event (a new mark starts one above it). */
  const inEffect = (id: string) => frames.levels.levelOf('event', id).level

  const select = (id: string | null) => { setSelectedId(id); setSelectedLinkId(null); setPane({ kind: 'event' }); setNpc(null) }
  const selectLink = (id: string) => { setSelectedId(null); setSelectedLinkId(id); setPane({ kind: 'event' }); setNpc(null) }
  const up = () => setView(info ? { type: 'story', selectId: info.part.id } : { type: 'story' })
  const fail = (e: unknown) => setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
  // A one-shot's + Part: a second Part after it, in its Arc; the page becomes the ordinary one, still on this Part.
  const addPart = async () => {
    if (!info) return
    try { await window.api.story.addPart(info.part.arcId ?? null); setView({ type: 'story', partId: info.part.id }) } catch (e) { fail(e) }
  }
  const oneShotMenu = (): MenuItem[] => !info ? [] : [
    { label: 'Part', icon: 'plus', className: 'story-one-shot-add-part', title: 'A second Part: the Story page then lists its Parts', onSelect: () => void addPart() },
    { label: 'First level…', icon: 'flag', className: 'story-one-shot-level', hint: 'Double click', title: 'The adventure\'s first level, where it starts until a level mark says otherwise (a Part\'s mark: its pane\'s ⋯)', onSelect: () => setEditing('level') },
    { label: 'Designed for… PCs', icon: 'users', className: 'story-one-shot-size', hint: 'Double click', title: 'The party size it is designed for: budgets and difficulty use it', onSelect: () => setEditing('size') },
    ...(loose ? [{ label: 'Events in no Part', icon: 'arrow-right', separated: true, className: 'story-one-shot-no-part', hint: String(loose),
      onSelect: () => setView({ type: 'story', noPart: true }) } as MenuItem] : []),
  ]
  // A link to another event: in this Part (or in none, here) it is selected; in another, that Part opens on it.
  const go = (id: string) => {
    const ev = events.find(e => e.id === id)
    if (!ev) return
    const here = info ? ev.partId === info.part.id : !ev.partId || !known.has(ev.partId)
    if (here) select(id)
    else setView({ type: 'story', eventId: id })
  }
  const addEvent = async (pos?: Pos) => {
    if (!info) return
    const ev = await createEvent(info.part.id, 'New event', pos)
    select(ev.id)
    setRenamingId(ev.id)
  }
  const connect = async (a: string, b: string) => { const l = await linkEvents(a, b); if (l) selectLink(l.id) }
  const removeLink = (id: string) => { if (selectedLinkId === id) setSelectedLinkId(null); void window.api.entity.delete('event-link', id) }
  const menuActions = {
    connect: (id: string) => { setSelectedId(id); setSelectedLinkId(null); setNpc(null); setPane({ kind: 'connect', from: id }) },
    // In the pane's own window, when it is popped out.
    when: (id: string) => { select(id); if (popped) usePopoutStore.getState().setStoryWhen(id); else setWhenId(id) },
    remove: (ev: StoryEvent) => setDeleting(ev),
    moved: (id: string) => setView({ type: 'story', eventId: id }),
  }
  const linkMenu = (l: EventLink): MenuItem[] => [
    { label: 'Label…', icon: 'pencil', hint: 'Double click', onSelect: () => { selectLink(l.id); setLabellingId(l.id) } },
    ...(l.arc ? [{ label: 'Straighten', icon: 'minus', title: 'A straight line again', onSelect: () => void saveEventLink({ ...latestLink(l), arc: undefined }) } as MenuItem] : []),
    ...(canLinkEvents(links, l.b, l.a) ? [{ label: 'Reverse direction', icon: 'arrow-left-right', onSelect: () => void saveEventLink(reversedLink(latestLink(l))) } as MenuItem] : []),
    { label: 'Remove', icon: 'x', hint: 'Del', danger: true, separated: true, onSelect: () => removeLink(l.id) },
  ]

  // The page's keys: Esc steps back one thing (the picker or an NPC, the selection, up to the Parts), Delete asks to
  // delete the selected event (a selected link goes at once), Ctrl+Z puts the last card moved back, j/k or the arrows
  // move the selection.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (e.key === 'Shift') setShift(true)
    if (menu || deleting || error || overlayOpen()) return
    const t = e.target as HTMLElement
    if (e.key === 'Escape') {
      if (typingIn(t) && !t.closest('.story-connect-picker')) return
      if (pane.kind === 'connect') setPane({ kind: 'event' })
      else if (npc) setNpc(null)
      else if (selectedId) setSelectedId(null)
      else if (selectedLinkId) setSelectedLinkId(null)
      else if (oneShot) return
      else up()
      e.preventDefault()
      return
    }
    if (typingIn(t)) return
    if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const last = undo.current.pop()
      const ev = last && events.find(x => x.id === last.id)
      if (ev && last) { e.preventDefault(); void saveEvent({ ...latestEvent(ev), pos: last.pos }) }
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Delete' && !e.shiftKey && selected) { e.preventDefault(); setDeleting(selected) }
    else if (e.key === 'Delete' && !e.shiftKey && selectedLinkId) { e.preventDefault(); removeLink(selectedLinkId) }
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
    const keyUp = (e: KeyboardEvent) => { if (e.key === 'Shift') setShift(false) }
    const blur = () => setShift(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', blur) }
  }, [])

  // Its Arc, in the path while there are several (one Arc is not shown: the one-shot display rule).
  const arc = info && arcs.length > 1 ? orderedArcs(arcs).find(a => a.id === info.part.arcId) : undefined
  const num = (t: string) => Math.round(Number(t))
  // A one-shot's bar: its first level (what First level… edits), and the highest when marks take it further ("Levels 1-3").
  const spans = story.levels.maxLevel > story.startLevel
  const bar = oneShot && info ? (
    <StoryBar onContextMenu={e => { if ((e.target as HTMLElement).closest('a, button, [contenteditable]')) return; e.preventDefault(); setMenu({ kind: 'one-shot', x: e.clientX, y: e.clientY }) }}>
      <InPlaceText className="sb-name story-title story-adventure-name" value={adventure?.name ?? ''} shown={adventure?.name || 'Adventure'} label="Adventure name"
        title="Double click to rename" style={{ flex: '0 1 auto', minWidth: 0 }} onCommit={n => { if (n) void window.api.adventure.update({ name: n }) }} />
      <span className="sb-header-actions" style={{ marginLeft: 2 }}>
        <button className="sb-icon-btn story-one-shot-more" aria-label="More" aria-haspopup="menu" title="Add a Part, first level, party size"
          onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ kind: 'one-shot', x: r.left, y: r.bottom + 4 }) }}><Icon name="ellipsis" /></button>
      </span>
      <span className="story-bar-right">
        <span className="story-bar-level" title="Where the adventure starts, until a level mark says otherwise">{spans ? 'Levels' : 'Level'}&nbsp;<InPlaceText key={editing === 'level' ? 'edit' : 'shown'} className="story-start-level" value={String(story.startLevel)} label="First level"
          title="The adventure's first level (double click to change)" autoEdit={editing === 'level'} onEditEnd={() => setEditing(null)}
          onCommit={t => { const n = num(t); if (n >= 1 && n <= 30) void window.api.adventure.update({ startLevel: n }) }} />{spans && `-${story.levels.maxLevel}`}</span>
        <SizeMark editing={editing === 'size'} onEditEnd={() => setEditing(null)} />
      </span>
    </StoryBar>
  ) : (
    <StoryBar>
      <nav className="location-path story-path" aria-label="Where this Part is" style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 400, fontSize: 'var(--font-size-sm)', opacity: 0.75 }}>
        <a href="#" className="story-path-up" onClick={e => { e.preventDefault(); up() }} style={{ color: 'inherit', textDecoration: 'none' }}>{adventure?.name || 'Adventure'}</a>
        <Icon name="chevron-right" />
        {arc && <><span className="story-path-arc">{arc.name}</span><Icon name="chevron-right" /></>}
      </nav>
      {info
        ? <InPlaceText className="sb-name story-title story-part-name-edit" value={partOwnName(info.part) ?? ''} shown={partOwnName(info.part) ?? ''} label="Part name"
            prefix={editing => partOwnName(info.part) || editing ? `${partLabel(info)}: ` : partLabel(info)}
            title="Double click to rename (its number comes from its place in the order)" onCommit={t => renamePart(info, t)} />
        : <span className="sb-name story-title">No part</span>}
      <span className="story-bar-right">
        {info && <LevelChip className="story-bar-level" level={frames.levels.levelOf('part', info.part.id)} max={info.maxLevel} inPart={info.part.id} />}
        <SizeMark />
      </span>
    </StoryBar>
  )

  const placeNames = (ev: StoryEvent) => linkedIds(ev.notes, 'location').map(id => { const l = locations.find(x => x.id === id); return l && placeLabel(l, locations) }).filter((n): n is string => !!n)
  const table = (
    <div className="story-box-body" onClick={e => { if (!(e.target as HTMLElement).closest('.story-row')) select(null) }}>
      <div className="story-table story-storyline" role="grid" aria-label="Storyline">
        <div className="sb-columns" role="row"><span>#</span><span>Event</span><span>When</span><span title="Places its notes link">Places</span><span>Encounter</span><span>Done</span></div>
        {rows.length === 0
          ? <div className="story-empty">{info ? 'No events yet' : 'No events in no Part'}</div>
          : <div className="striped-rows">
              {rows.map(ev => {
                const places = placeNames(ev)
                return (
                  <div key={ev.id} role="row" tabIndex={0} data-id={ev.id} aria-selected={selectedId === ev.id}
                    className={`story-row story-event-row${ev.done ? ' done' : ''}`}
                    onClick={() => select(ev.id)}
                    onContextMenu={e => { e.preventDefault(); select(ev.id); setMenu({ kind: 'event', id: ev.id, x: e.clientX, y: e.clientY }) }}>
                    <span className="story-row-num-cell">
                      <InPlaceText className="story-num story-row-number" value={ev.number} shown={ev.number || '·'} ghost="·" label="Number" title="Double click to change its number"
                        onCommit={number => void saveEvent({ ...latestEvent(ev), number })} />
                      <LevelMark on="event" id={ev.id} mark={ev.levelMark} inEffect={inEffect(ev.id)} where="row" style={{ marginLeft: 4 }} />
                    </span>
                    <span>
                      <InPlaceText className="story-row-name" value={ev.name} label="Name" title="Double click to rename" placeholder="Unnamed event"
                        autoEdit={renamingId === ev.id} onEditEnd={renamingId === ev.id ? () => setRenamingId(null) : undefined}
                        onCommit={name => { if (name) void saveEvent({ ...latestEvent(ev), name }) }} />
                      {ahead.has(ev.id) && <span className="story-now story-event-now" title="Next: nothing before it is left"><Icon name="map-pin" label="Next" /></span>}
                    </span>
                    <span className="story-row-when" style={{ color: 'var(--muted)' }} title={ev.when}>{ev.when ?? ''}</span>
                    <span className="story-row-places" title={places.join(', ') || undefined}>{places.join(', ')}</span>
                    <EncounterCell eventId={ev.id} xp={xp} party={party} />
                    <span><input type="checkbox" className="story-row-done" checked={!!ev.done} aria-label="Done" title="It has happened"
                      onClick={e => e.stopPropagation()} onChange={e => void saveEvent({ ...latestEvent(ev), done: e.target.checked || undefined })} /></span>
                  </div>
                )
              })}
            </div>}
      </div>
    </div>
  )
  const box = (
    <div className="stat-block-4e story-box">
      <div className="story-box-top">
        {!oneShot && <button className="location-map-up story-up" onClick={up} aria-label="Back to the Parts" title="Back to the Parts (Esc)"><Icon name="arrow-left" /></button>}
        {info && <button className="location-map-up story-view-toggle" onClick={toggleMode} aria-label={graph ? 'Show as a table' : 'Show as a graph'}
          title={graph ? 'Show as a table' : 'Show as a graph'}><Icon name={graph ? 'table' : 'workflow'} /></button>}
        <span className="story-box-count">{rows.length} {rows.length === 1 ? 'event' : 'events'}</span>
        <span className="story-box-adds">
          {info && <button className="btn btn-sm story-add-event" onClick={() => void addEvent()} title={graph ? 'A new event in this Part, numbered next (or double click the canvas where it goes)' : 'A new event in this Part, numbered next'}>+ Event</button>}
        </span>
      </div>
      {graph && info
        ? <div className="story-graph-body">
            <StoryGraph info={info} rows={rows} selectedId={selectedId} selectedLinkId={selectedLinkId} ahead={ahead}
              renamingId={renamingId} onRenameEnd={() => setRenamingId(null)} labellingId={labellingId} onLabelling={setLabellingId} shift={shift}
              onSelect={select} onSelectLink={selectLink} onMenu={(id, x, y) => setMenu({ kind: 'event', id, x, y })} onLinkMenu={(id, x, y) => { selectLink(id); setMenu({ kind: 'link', id, x, y }) }}
              onMoved={(id, pos) => undo.current.push({ id, pos })} onNewAt={pos => void addEvent(pos)} onGo={go} onConnect={(a, b) => void connect(a, b)} />
          </div>
        : table}
    </div>
  )

  const pop = () => usePopoutStore.getState().popStory(shown)
  // Connect to… from the page's menu shows its picker here even while the pane is in its own window.
  const paneBody = pane.kind === 'connect' && selected
    ? <EventConnectPicker from={selected} onDone={() => setPane({ kind: 'event' })} />
    : popped
    ? <PoppedPlaceholder onBack={() => usePopoutStore.getState().closeStory()} />
    : npc
    ? <NpcPane id={npc} onGone={() => setNpc(null)} onPopout={() => { usePopoutStore.getState().popNpc(npc); setNpc(null) }} />
    : selected
      ? <EventPane key={selected.id} event={selected} onGo={go} onMenu={(x, y) => setMenu({ kind: 'event', id: selected.id, x, y, from: 'pane' })}
          editWhen={whenId === selected.id} onWhenEnd={() => setWhenId(null)} onPopout={pop} />
      : info
        ? <PartPane key={info.part.id} info={info} onPopout={pop} oneShot={oneShot} />
        : <NoPartPane />
  const menuEvent = menu?.kind === 'event' ? events.find(e => e.id === menu.id) : undefined
  const menuLink = menu?.kind === 'link' ? links.find(l => l.id === menu.id) : undefined
  return <>
    <StoryPage bar={bar} box={box} pane={<EntityOpenContext.Provider value={openInPlace}>{paneBody}</EntityOpenContext.Provider>} className="story-part-page" />
    {menu && menuEvent && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Event" items={eventMenu(menuEvent, story, menuActions, (menu.kind === 'event' && menu.from) || 'row')} />}
    {menu && menuLink && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Link" items={linkMenu(menuLink)} />}
    {menu?.kind === 'one-shot' && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Adventure" items={oneShotMenu()} />}
    {deleting && <ConfirmDialog message={`Delete "${deleting.name || 'Unnamed event'}"? Its links go too; its encounter and treasure stay, in no event.`}
      onCancel={() => setDeleting(null)}
      onConfirm={() => { const id = deleting.id; setDeleting(null); void window.api.entity.delete('event', id).then(() => { if (selectedId === id) select(null) }) }} />}
    {error && <Modal title="Can't do that" onClose={() => setError(null)} maxWidth={420}
      footer={<button className="btn btn-primary" autoFocus onClick={() => setError(null)}>OK</button>}><p style={{ margin: 0 }}>{error}</p></Modal>}
  </>
}

const latestLink = (l: EventLink): EventLink => useAdventureStore.getState().eventLinks.find(x => x.id === l.id) ?? l
