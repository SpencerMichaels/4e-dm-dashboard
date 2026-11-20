// The Story page (docs/story-and-npcs-plan.md, step 6), laid out as the Location page is: a name bar, then a box at the
// left (the page never scrolls; the box's table does) and the pane at the right. Two levels:
// - the adventure's (`{ type: 'story' }`): its Parts as a table grouped by Arc (Level, Part, Events done / all,
//   Encounters, Places its events link, a pin on the Part where the story is), "+ Arc" and "+ Part" over it, and a
//   "No part" row while events in no Part remain (Parts in no Arc, after an Arc was deleted, under "No Arc"). Click
//   selects a Part (the pane shows it; with none, the adventure's pane), double click or Enter opens its storyline,
//   right click its menu (Open, New Part before / after, Delete), Delete asks to delete it, Shift+drag moves it (into
//   any Arc, anywhere: nothing is refused; an accent line shows where; Esc cancels). Parts carry no level: the Level
//   column shows each one's derived entry level, or the levels it spans. An Arc's name is edited in place by double
//   click; a right click on it deletes it (its Parts stay, in no Arc).
// - a Part's, or the events in no Part (Storyline.tsx).
// The sidebar's Story opens on the Part where the story is (storyPart), else on the Parts table. A one-shot (one Part,
// isOneShot) has no Parts table: every way to the Story page opens its Part.
// A Part's box shows its storyline as a graph (StoryGraph.tsx) or a table, by a toggle in its top row. j/k or the
// arrows move the selection; Esc steps back one thing at a time.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { isOneShot, orderedArcs, partDropTarget, partTitle, type PartDropOver, type PartInfo } from '@common/story'
import { eventsOfPart, linkedByEvents, storyParts } from '@common/story-events'
import { placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useFrames, useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { Modal } from '../shared/Modal'
import { PoppedPlaceholder } from '../shared/popped-pane'
import { usePopoutStore, type StoryShown } from '../../stores/popout-store'
import { EntityOpenContext } from '../entities/entity-open'
import { NpcPane } from '../npc/NpcPane'
import { Menu, type MenuItem } from '../adventure/location-menus'
import { AdventurePane, PartPane, SizeMark, levelsText } from './StoryPanes'
import { levelChipText, useLevelNames } from './level-chip'
import { LevelMark, markMenuItems } from './level-mark'
import { Storyline } from './Storyline'
import { StoryBar, StoryPage, overlayOpen, typingIn, useNpcInPlace } from './story-page'
import '../creature/statblock.css'
import '../adventure/location-map.css'
import './story.css'

export function StoryView({ partId, eventId, selectId, noPart }: { partId?: string; eventId?: string; selectId?: string; noPart?: boolean }) {
  const story = useStory()
  const event = useAdventureStore(s => eventId ? s.events.find(e => e.id === eventId) : undefined)
  // An event opens in its Part (in none: with the events in no Part).
  const target = partId ?? event?.partId
  const info = target ? story.byId(target) : undefined
  if (info) return <Storyline key={info.part.id} info={info} selectId={eventId} />
  if (noPart || event) return <Storyline key=":none" info={null} selectId={eventId} />
  if (partId) return <div style={{ color: 'var(--muted)', padding: 'var(--space-6)' }}>This Part no longer exists.</div>
  // A one-shot has no Parts table: the Story page is its one Part.
  if (isOneShot(story)) return <Storyline key={story.parts[0].part.id} info={story.parts[0]} />
  return <PartsPage selectId={selectId} />
}

type MenuState = { kind: 'part'; id: string; x: number; y: number } | { kind: 'arc'; id: string; x: number; y: number }

function PartsPage({ selectId }: { selectId?: string }) {
  const adventure = useAdventureStore(s => s.adventure)
  const arcs = useAdventureStore(s => s.arcs)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const encounters = useAdventureStore(s => s.encounters)
  const locations = useAdventureStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const frames = useFrames()
  const story = useStory()
  const names = useLevelNames()
  const [selectedId, setSelectedId] = useState<string | null>(selectId ?? null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [deleting, setDeleting] = useState<PartInfo | null>(null)
  const [renamingArc, setRenamingArc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shift, setShift] = useState(false)
  const [drag, setDrag] = useState<{ id: string; over: PartDropOver | null } | null>(null)
  const popped = usePopoutStore(s => s.storyPopped)
  const { npc, setNpc, open: openInPlace } = useNpcInPlace()
  const selected = selectedId ? story.byId(selectedId) : undefined
  // Where the story is: every Part holding a frontier event (Parts may run side by side).
  const now = storyParts(story, events, links)
  const arcList = orderedArcs(arcs)
  const known = new Set(story.parts.map(p => p.part.id))
  const loose = events.filter(e => !e.partId || !known.has(e.partId))

  const select = (id: string | null) => { setSelectedId(id); setNpc(null) }
  const openPart = (id: string) => setView({ type: 'story', partId: id })
  const fail = (e: unknown) => setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
  const addPart = async () => {
    try { const p = await window.api.story.addPart() as { id: string }; select(p.id) } catch (e) { fail(e) }
  }
  const addArc = async () => { try { const a = await window.api.story.addArc() as { id: string }; setRenamingArc(a.id) } catch (e) { fail(e) } }

  // Each Part's row: its events (done / all), the encounters planned in it, the places its events link.
  const rows = useMemo(() => new Map(story.parts.map(info => {
    const evs = eventsOfPart(events, info.part.id)
    const places = linkedByEvents(evs, 'location').map(id => { const l = locations.find(x => x.id === id); return l && placeLabel(l, locations) }).filter((n): n is string => !!n)
    const fights = encounters.filter(e => frames.encounterPart(e)?.part.id === info.part.id).length
    return [info.part.id, { evs, done: evs.filter(e => e.done).length, places, fights }]
  })), [story, events, locations, encounters, frames])

  // Shift+drag: the row under the pointer says where it lands; released there, main moves it (refused: an error dialog).
  const dragRef = useRef(drag)
  dragRef.current = drag
  useEffect(() => {
    if (!drag) return
    const target = () => { const d = dragRef.current; return d?.over ? partDropTarget(story.parts.map(p => p.part), arcs, d.id, d.over) : undefined }
    const move = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const row = el?.closest<HTMLElement>('.story-part-row'), arc = el?.closest<HTMLElement>('.story-arc-row')
      let over: PartDropOver | null = null
      if (row?.dataset.id) { const r = row.getBoundingClientRect(); over = { partId: row.dataset.id, after: e.clientY > r.top + r.height / 2 } }
      else if (arc?.dataset.id) over = { arcId: arc.dataset.id }
      setDrag(d => d && { ...d, over })
    }
    const up = () => {
      const d = dragRef.current, t = target()
      setDrag(null)
      if (d && t) window.api.story.movePart(d.id, t.index, t.arcId ?? null).then(() => select(d.id), fail)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDrag(null) } }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key, true) }
  }, [!!drag])
  const dropAt = drag?.over ? partDropTarget(story.parts.map(p => p.part), arcs, drag.id, drag.over) : undefined
  const mark = (over: PartDropOver) => !dropAt || !drag?.over ? '' : 'partId' in over && 'partId' in drag.over
    ? (drag.over.partId === over.partId ? (drag.over.after ? ' drop-after' : ' drop-before') : '')
    : 'arcId' in over && 'arcId' in drag.over && drag.over.arcId === over.arcId ? ' drop-after' : ''

  // The page's keys: Esc steps back (an NPC shown in place, the selection), Enter opens the selected Part, Delete asks
  // to delete it, j/k or the arrows move the selection.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (e.key === 'Shift') setShift(true)
    if (menu || deleting || error || drag || overlayOpen()) return
    const t = e.target as HTMLElement
    if (typingIn(t) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') {
      if (npc) setNpc(null)
      else if (selectedId) setSelectedId(null)
      else return
      e.preventDefault()
    } else if (e.key === 'Enter' && selected && !t.closest('button, a')) { e.preventDefault(); openPart(selected.part.id) }
    else if (e.key === 'Delete' && selected) { e.preventDefault(); setDeleting(selected) }
    else if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key) && story.parts.length) {
      e.preventDefault()
      const i = story.parts.findIndex(p => p.part.id === selectedId)
      const down = e.key === 'j' || e.key === 'ArrowDown'
      const next = story.parts[i < 0 ? (down ? 0 : story.parts.length - 1) : Math.max(0, Math.min(story.parts.length - 1, i + (down ? 1 : -1)))]
      select(next.part.id)
      document.querySelector<HTMLElement>(`.story-part-row[data-id="${next.part.id}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => onKey.current(e)
    const up = (e: KeyboardEvent) => { if (e.key === 'Shift') setShift(false) }
    const blur = () => setShift(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [])

  const partMenu = (id: string): MenuItem[] => {
    const info = story.byId(id)
    if (!info) return []
    // Its place among its Arc's Parts (or those in no Arc), for a new Part beside it.
    const siblings = story.parts.filter(p => (p.part.arcId ?? null) === (info.part.arcId ?? null))
    const at = siblings.findIndex(p => p.part.id === id)
    const insert = (index: number) => void window.api.story.addPart(info.part.arcId ?? null, index).then(p => select((p as { id: string }).id), fail)
    return [
      { label: 'Open', icon: 'arrow-right', hint: 'Enter', onSelect: () => openPart(id) },
      { label: 'New Part before', icon: 'plus', className: 'story-menu-before', onSelect: () => insert(at) },
      { label: 'New Part after', icon: 'plus', className: 'story-menu-after', onSelect: () => insert(at + 1) },
      ...markMenuItems('part', id, info.part.levelMark, 'row', () => select(id)).map((m, i) => i === 0 ? { ...m, separated: true } : m),
      { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, separated: true, onSelect: () => setDeleting(info) },
    ]
  }
  const arcMenu = (id: string): MenuItem[] => {
    return [
      { label: 'Rename', icon: 'pencil', hint: 'Double click', onSelect: () => setRenamingArc(id) },
      { label: 'Delete', icon: 'trash', danger: true, separated: true, title: 'Its Parts stay, in no Arc', onSelect: () => void window.api.story.deleteArc(id).catch(fail) },
    ]
  }

  const bar = (
    <StoryBar>
      <span className="sb-name story-title">{adventure?.name ?? 'Adventure'}</span>
      <span className="story-bar-right">
        <span className="story-bar-level" title="The levels its story spans">{levelsText(story.levels.minLevel, story.levels.maxLevel)}</span>
        <SizeMark />
      </span>
    </StoryBar>
  )

  const arcIds = new Set(arcList.map(a => a.id))
  const noArc = story.parts.filter(p => !p.part.arcId || !arcIds.has(p.part.arcId))
  // Arcs show while there are two groups or more (two Arcs, or an Arc and Parts in none): one Arc is not shown.
  const showArcs = arcList.length > 1 || (arcList.length === 1 && noArc.length > 0)
  const spanText = (list: PartInfo[]) => levelsText(Math.min(...list.map(p => p.minLevel)), Math.max(...list.map(p => p.maxLevel)))
  const partRows = (list: PartInfo[]) => (
    <div className="striped-rows">
      {list.map(info => {
        const r = rows.get(info.part.id)!
        const id = info.part.id
        return (
          <div key={id} role="row" tabIndex={0} data-id={id} aria-selected={selectedId === id}
            className={`story-row story-part-row${drag?.id === id ? ' dragging' : ''}${mark({ partId: id, after: false })}`}
            title={partTitle(info)}
            onClick={() => select(id)} onDoubleClick={() => openPart(id)}
            onPointerDown={e => { if (e.shiftKey && e.button === 0) { e.preventDefault(); select(id); setDrag({ id, over: null }) } }}
            onContextMenu={e => { e.preventDefault(); select(id); setMenu({ kind: 'part', id, x: e.clientX, y: e.clientY }) }}>
            <span className="story-part-level-cell-wrap">
              <span className="story-part-level-cell" title={levelChipText(story.levels.levelOf('part', id), names, frames.partyLevel, info.maxLevel, id).title}>{info.minLevel === info.maxLevel ? info.level : `${info.minLevel}-${info.maxLevel}`}</span>
              <LevelMark on="part" id={id} mark={info.part.levelMark} inEffect={info.level} where="row" style={{ marginLeft: 4 }} />
            </span>
            <span className="story-part-name">{partTitle(info)}</span>
            <span className="story-part-events">{r.evs.length ? `${r.done} / ${r.evs.length}` : <span style={{ color: 'var(--muted)' }}>–</span>}</span>
            <span className="story-part-fights">{r.fights || <span style={{ color: 'var(--muted)' }}>–</span>}</span>
            <span className="story-part-places" title={r.places.join(', ') || undefined} style={{ color: 'var(--muted)' }}>
              {r.places.length ? `${r.places.slice(0, 2).join(', ')}${r.places.length > 2 ? ` +${r.places.length - 2}` : ''}` : '–'}
            </span>
            <span>{now.some(p => p.part.id === id) && <span className="story-now story-part-now" title="Where the story is: its next event is in this Part"><Icon name="map-pin" label="Where the story is" /></span>}</span>
          </div>
        )
      })}
    </div>
  )

  const box = (
    <div className="stat-block-4e story-box">
      <div className="story-box-top">
        <span className="story-box-count">{story.parts.length} {story.parts.length === 1 ? 'Part' : 'Parts'}</span>
        <span className="story-box-adds">
          <button className="btn btn-sm story-add-arc" onClick={() => void addArc()} title="A new Arc after the last (Shift+drag Parts into it)">+ Arc</button>
          <button className="btn btn-sm story-add-part" onClick={() => void addPart()} title="A new Part after the last">+ Part</button>
        </span>
      </div>
      <div className="story-box-body" onClick={e => { if (!(e.target as HTMLElement).closest('.story-row, .story-arc-row')) select(null) }}>
        <div className={`story-table story-parts${shift ? ' shift' : ''}`} role="grid" aria-label="Parts">
          <div className="sb-columns" role="row"><span>Level</span><span>Part</span><span title="Done / all">Events</span><span>Encounters</span><span title="Places its events link">Places</span><span /></div>
          {!showArcs && story.parts.length > 0 && partRows(story.parts)}
          {showArcs && arcList.map(arc => {
            const inArc = story.parts.filter(p => p.part.arcId === arc.id)
            return (
              <Fragment key={arc.id}>
                <div className={`story-arc-row${mark({ arcId: arc.id })}`} data-id={arc.id} role="row"
                  onContextMenu={e => { e.preventDefault(); setMenu({ kind: 'arc', id: arc.id, x: e.clientX, y: e.clientY }) }}>
                  <span />
                  <InPlaceText className="story-arc-name" value={arc.name} label="Arc name" title="Double click to rename" autoEdit={renamingArc === arc.id}
                    onEditEnd={() => setRenamingArc(null)} style={{ gridColumn: 'span 3' }}
                    onCommit={name => { if (name) void window.api.entity.save('arc', { ...arc, name, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>) }} />
                  <span className="story-arc-levels" style={{ gridColumn: 'span 2' }}>{inArc.length ? spanText(inArc) : 'No Parts'}</span>
                </div>
                {inArc.length > 0 && partRows(inArc)}
              </Fragment>
            )
          })}
          {showArcs && noArc.length > 0 && <>
            <div className="story-arc-row story-no-arc" role="row">
              <span />
              <span className="story-arc-name" style={{ gridColumn: 'span 3', color: 'var(--muted)' }} title="Parts whose Arc was deleted: Shift+drag one into an Arc">No Arc</span>
              <span className="story-arc-levels" style={{ gridColumn: 'span 2' }}>{spanText(noArc)}</span>
            </div>
            {partRows(noArc)}
          </>}
          {loose.length > 0 && (
            <div className="story-row story-no-part" role="row" tabIndex={0} title="Events in no Part (from places that had none): double click to see them"
              onDoubleClick={() => setView({ type: 'story', noPart: true })} onKeyDown={e => { if (e.key === 'Enter') setView({ type: 'story', noPart: true }) }}>
              <span /><span>No part</span><span>{loose.length}</span><span /><span /><span />
            </div>
          )}
        </div>
      </div>
    </div>
  )

  // What the pane shows, for its own window (which follows the selection while it is open).
  const shown: StoryShown = selected ? { kind: 'part', partId: selected.part.id, fromTable: true } : { kind: 'adventure' }
  useEffect(() => usePopoutStore.getState().showStory(shown), [JSON.stringify(shown)])
  const pane = (
    <EntityOpenContext.Provider value={openInPlace}>
      {popped
        ? <PoppedPlaceholder onBack={() => usePopoutStore.getState().closeStory()} />
        : npc
        ? <NpcPane id={npc} onGone={() => setNpc(null)} onPopout={() => { usePopoutStore.getState().popNpc(npc); setNpc(null) }} />
        : selected ? <PartPane key={selected.part.id} info={selected} onOpen={() => openPart(selected.part.id)} onPopout={() => usePopoutStore.getState().popStory(shown)} /> : <AdventurePane />}
    </EntityOpenContext.Provider>
  )

  return <>
    <StoryPage bar={bar} box={box} pane={pane} className="story-parts-page" />
    {menu && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label={menu.kind === 'part' ? 'Part' : 'Arc'}
      items={menu.kind === 'part' ? partMenu(menu.id) : arcMenu(menu.id)} />}
    {deleting && <DeletePartDialog info={deleting} onClose={() => setDeleting(null)}
      onDelete={() => { const id = deleting.part.id; setDeleting(null); window.api.story.deletePart(id).then(() => { if (selectedId === id) select(null) }, fail) }} />}
    {error && <Modal title="Can't do that" onClose={() => setError(null)} maxWidth={420}
      footer={<button className="btn btn-primary" autoFocus onClick={() => setError(null)}>OK</button>}><p style={{ margin: 0 }}>{error}</p></Modal>}
  </>
}

/** Delete a Part: its events, and the places, encounters, quests and treasure that named it, are left in no Part. */
function DeletePartDialog({ info, onClose, onDelete }: { info: PartInfo; onClose: () => void; onDelete: () => void }) {
  const events = useAdventureStore(s => s.events)
  const locations = useAdventureStore(s => s.locations)
  const evs = eventsOfPart(events, info.part.id).length
  const places = locations.filter(l => l.partId === info.part.id).length
  return (
    <Modal title={`Delete ${partTitle(info)}?`} onClose={onClose} maxWidth={460} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn btn-danger story-delete-part" autoFocus onClick={onDelete}>Delete</button>
    </>}>
      <div className="story-delete-part-body" style={{ lineHeight: 1.5 }}>
        <p style={{ margin: 0 }}>
          {evs > 0 ? `Its ${evs === 1 ? 'event goes' : `${evs} events go`} under No part` : 'It has no events'}{places > 0 ? `, and ${places === 1 ? 'the place' : `the ${places} places`} in it keep no Part` : ''}.
          {info.part.levelMark != null && ` Its mark (level ${info.part.levelMark} from here) goes with it.`}
        </p>
      </div>
    </Modal>
  )
}
