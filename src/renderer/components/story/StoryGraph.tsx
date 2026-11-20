// A Part's storyline as a graph (docs/story-and-npcs-plan.md, step 7), the Story page's box in graph mode: an unbounded
// canvas (2026-11-20) with the Location map's view (use-map-view.tsx: the wheel zooms around the pointer, a drag on the
// empty canvas pans as far as the DM likes, the corner icons and + - 0 zoom and fit) and its blank sketch's grid, which
// fills the whole box at any pan and zoom (a background sized and placed by the view, no sheet and no edges). Its events
// are cards at `StoryEvent.pos`, in canvas units, any real numbers (@common/story-graph: those without one stand in a
// grid near the origin until moved). Unlike the map's pins, everything on it is part of the picture: cards are 150
// canvas units wide, and they, the lines, arrowheads, labels and stubs all scale with the zoom, so zooming out shrinks
// the whole graph evenly. It opens (and Fit frames) everything it draws, cards, arcs, stubs and their labels, at most at
// actual size (a small storyline at scale 1, a large one shrunk to fit; a Part with no events at scale 1 round the
// origin: `graphBounds`, `fitBounds`); the first press on it holds the view, so a card made or moved never makes it
// jump. A card: its number and name (double click the name to rename it), its When, its encounter's difficulty dot
// with "L5 Hard"; done ones faded with a check, those on the frontier outlined in the accent, the selected one ringed.
// Click selects, right click opens the event's menu, Shift+drag moves a card anywhere (saved on release; Ctrl+Z, the
// page's, puts it back), double click anywhere on the empty canvas makes an event there. A card shows its event's level
// mark beside its number (level-mark.tsx). Leads-to links are drawn as the map's connections
// (location-connections.tsx): a line from card edge to card edge with an arrowhead at its end, its label beside its
// middle (double click edits it, or adds one), an arc through a free point (Shift+drag on the line; relative to a→b,
// worked out in canvas units), a right click for its menu (the page's); Shift+right drag from a card to another
// connects them. A link to an event in another Part is a stub from the card's edge to a ring with the far event's Part,
// number and name ("from …" for one coming in); a click goes there.

import { useLayoutEffect, useRef, useState } from 'react'
import type { ConnectionArc, EventLink, StoryEvent } from '@common/types'
import type { PartInfo } from '@common/story'
import { CANVAS_UNIT, LINE_LABEL_GAP, STUB, STUB_LABEL_GAP, STUB_RING, eventPositions, fitBounds, graphBounds, inRect, rectExit, storylineLinks, stubText } from '@common/story-graph'
import { arcControl, arcPoint, arcThrough, curveTangent, distanceToSegment, stubDirections, trimCurveOutside } from '@common/location-connections'
import { toImage, toScreen } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { useEncounterFacts } from '../adventure/location-places'
import { Arrow, SNAP, beside, past, placedStyle } from '../adventure/location-connections'
import { lineCandidates, placeLabels, rectAt, stubCandidates } from '@common/label-placement'
import { useLabelSizes } from '../shared/label-layout'
import { MapTools, useMapView, type Pos } from '../adventure/use-map-view'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { latestEvent, saveEvent, saveEventLink } from './story-data'
import { LevelMark } from './level-mark'

type Half = { w: number; h: number }
/** A card's half size before it has been measured. */
const CARD: Half = { w: 75, h: 18 }
/** Fit: the margin (screen pixels) round what the graph draws. */
const FIT_MARGIN = 24
/** How far the graph zooms in, and out (or further, to the fitted scale of a storyline larger still). */
const ZOOM_IN = 2
const ZOOM_OUT = 0.2
/** The sketch grid's cell, in canvas units (the Location map's blank sketch's). */
const GRID_CELL = 96

export interface StoryGraphProps {
  info: PartInfo
  /** The Part's events in storyline order. */
  rows: StoryEvent[]
  selectedId: string | null
  selectedLinkId: string | null
  /** The frontier's events. */
  ahead: Set<string>
  /** The event whose name is being typed (a new one). */
  renamingId: string | null
  onRenameEnd: () => void
  /** The link whose label is being typed. */
  labellingId: string | null
  onLabelling: (id: string | null) => void
  shift: boolean
  onSelect: (id: string | null) => void
  onSelectLink: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
  onLinkMenu: (id: string, x: number, y: number) => void
  /** A card moved: from where (none: its grid cell), for Ctrl+Z. */
  onMoved: (id: string, from: Pos | undefined) => void
  onNewAt: (pos: Pos) => void
  /** A stub clicked: the far event, in its Part. */
  onGo: (id: string) => void
  onConnect: (a: string, b: string) => void
}

/** An arc's fractions to four places; a position to a tenth of a canvas unit. */
const round = (n: number) => Math.round(n * 10000) / 10000
const roundPos = (p: Pos): Pos => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })
/** A label's size at scale 1 before it has been measured, from its words. */
const estimate = (text: string) => ({ w: text.length * 6 + 12, h: 18 })

export function StoryGraph(props: StoryGraphProps) {
  const { info, rows, selectedId, selectedLinkId, ahead, shift, onSelect } = props
  const size = CANVAS_UNIT
  const box = useRef<HTMLDivElement>(null)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const story = useStory()
  const grid = eventPositions(rows)
  // The cards' sizes at scale 1, measured after each render (offsetWidth ignores the zoom's transform).
  const [sizes, setSizes] = useState<Record<string, Half>>({})
  useLayoutEffect(() => {
    const next: Record<string, Half> = {}
    box.current?.querySelectorAll<HTMLElement>('.story-node').forEach(n => { next[n.dataset.id!] = { w: n.offsetWidth / 2, h: n.offsetHeight / 2 } })
    setSizes(s => Object.keys(next).length === Object.keys(s).length && Object.entries(next).every(([k, v]) => s[k]?.w === v.w && s[k]?.h === v.h) ? s : next)
  })
  const half = (id: string) => sizes[id] ?? CARD
  const { lines, stubs } = storylineLinks(links, rows, events)
  const labelSizes = useLabelSizes(() => box.current, '.map-connection-label[data-label]')
  // Fitted: everything the graph draws (cards, arcs, stubs and labels) in the box, at most actual size; no events, the
  // origin at actual size.
  const fit = (boxSize: { w: number; h: number }) => {
    const b = graphBounds({
      cards: rows.map(ev => ({ id: ev.id, at: grid.get(ev.id)!, half: half(ev.id) })),
      lines: lines.map(({ link: l }) => ({ a: l.a, b: l.b, arc: l.arc, label: l.label ? labelSizes[l.id] ?? estimate(l.label) : null })),
      stubs: stubs.map(({ link: l, near, far, out }) => ({ near: near.id, label: labelSizes[l.id] ?? estimate(stubText(far, story.byId(far.partId), out) + (l.label ? ` · ${l.label}` : '')) })),
    }) ?? { x0: 0, y0: 0, x1: 0, y1: 0 }
    return fitBounds(boxSize, b, FIT_MARGIN)
  }
  const mapView = useMapView(box, size, 0, info.part.id, '.story-node, button, .map-connection-label',
    { fit, range: f => [Math.min(ZOOM_OUT, f.scale), ZOOM_IN] })
  const { boxSize, shown, panned } = mapView
  /** The zoom: screen pixels per canvas unit, what cards, lines and labels scale by. */
  const k = shown?.scale ?? 1
  const scaledHalf = (id: string, by = 0): Half => ({ w: half(id).w * k + by, h: half(id).h * k + by })
  // A card being Shift+dragged: where it shows until it is dropped (then saved once).
  const [moving, setMoving] = useState<{ id: string; pos: Pos } | null>(null)
  // A line being bent (Shift+drag): its arc as it goes, kept after the release until the saved one comes back.
  const [bending, setBending] = useState<{ id: string; arc: ConnectionArc | undefined; done?: boolean } | null>(null)
  const [bentFor, setBentFor] = useState(links)
  if (bentFor !== links) { setBentFor(links); if (bending?.done) setBending(null) }
  // A link being drawn (Shift+right drag): from a card to the pointer.
  const [linking, setLinking] = useState<{ from: string; to: Pos; over: string | null } | null>(null)
  const quietMenu = useRef(0)

  const posOf = (ev: StoryEvent): Pos => moving?.id === ev.id ? moving.pos : grid.get(ev.id) ?? { x: 0, y: 0 }
  const project = (p: Pos) => toScreen(p, size, 0, shown!)
  const local = (x: number, y: number) => { const r = box.current!.getBoundingClientRect(); return { x: x - r.left, y: y - r.top } }
  const canvasAt = (x: number, y: number): Pos | null => shown ? roundPos(toImage(local(x, y), size, 0, shown)) : null

  // Shift+drag on a card moves it: its centre follows the pointer.
  const startMove = (e: React.PointerEvent, ev: StoryEvent) => {
    if (!e.shiftKey || e.button !== 0 || !shown) return
    e.preventDefault()
    e.stopPropagation()
    const from = ev.pos
    let last: Pos | null = null
    const move = (m: PointerEvent) => {
      const at = toImage(local(m.clientX, m.clientY), size, 0, shown)
      last = roundPos(at)
      setMoving({ id: ev.id, pos: last })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (last) { props.onMoved(ev.id, from); void saveEvent({ ...latestEvent(ev), pos: last }) }
      setMoving(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // Shift+right drag from a card: a line follows the pointer; released over another card, the first leads to it.
  // Without a drag it opens the card's menu (on Linux the menu event comes with the press, so the release opens it);
  // either way the menu event that follows the release (on Windows) is ignored.
  const startLink = (e: React.PointerEvent, ev: StoryEvent): boolean => {
    if (e.button !== 2 || !e.shiftKey || !shown) return false
    e.preventDefault()
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    const cardAt = (x: number, y: number) => {
      const id = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('.story-graph .story-node')?.dataset.id
      return id && id !== ev.id ? id : null
    }
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < 4) return
      moved = true
      setLinking({ from: ev.id, to: local(m.clientX, m.clientY), over: cardAt(m.clientX, m.clientY) })
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key, true)
      setLinking(null)
      quietMenu.current = Date.now()
    }
    const up = (m: PointerEvent) => {
      if (m.button !== 2) return
      end()
      if (!moved) { props.onMenu(ev.id, m.clientX, m.clientY); return }
      const to = cardAt(m.clientX, m.clientY)
      if (to) props.onConnect(ev.id, to)
    }
    // Esc drops it (before the page's Esc, which would deselect).
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopImmediatePropagation(); end() } }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key, true)
    return true
  }
  // Shift+drag on a line: the arc's point goes where the pointer is; released near the straight line, it is straight.
  const startBend = (e: React.PointerEvent, l: EventLink, pa: Pos, pb: Pos) => {
    if (e.button !== 0 || !e.shiftKey || !shown) return
    e.preventDefault()
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    let at = local(e.clientX, e.clientY)
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < 3) return
      moved = true
      at = local(m.clientX, m.clientY)
      setBending({ id: l.id, arc: arcThrough(pa, pb, toImage(at, size, 0, shown), size) })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (!moved) return
      const arc = arcThrough(pa, pb, toImage(at, size, 0, shown), size)
      const final = distanceToSegment(at, project(pa), project(pb)) < SNAP ? undefined : { along: round(arc.along), across: round(arc.across) }
      setBending({ id: l.id, arc: final, done: true })
      void saveEventLink({ ...latestLink(l), arc: final })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const drawn = !shown ? [] : lines.flatMap(({ link: l, a, b }) => {
    const pa = posOf(a), pb = posOf(b)
    const arc = bending?.id === l.id ? bending.arc : l.arc
    const p = project(pa), q = project(pb)
    const ctl = arc ? project(arcControl(pa, pb, arc, size)) : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
    const cut = trimCurveOutside(p, ctl, q, inRect(p, scaledHalf(a.id, 3 * k)), inRect(q, scaledHalf(b.id, 3 * k)))
    if (!cut) return []
    return [{ l, pa, pb, p, q, ctl, bent: !!arc, mid: project(arcPoint(pa, pb, arc, size)), cut }]
  })
  // Stubs of one card fan out, each pointing away from the box's centre, clear of the card's lines.
  const stubEnds = new Map<string, { from: Pos; to: Pos; dir: Pos }>()
  if (shown && boxSize) {
    const byCard = new Map<string, typeof stubs>()
    for (const s of stubs) byCard.set(s.near.id, [...(byCard.get(s.near.id) ?? []), s])
    for (const [id, list] of byCard) {
      const c = project(posOf(list[0].near))
      const avoid = drawn.flatMap(({ l, p, q, ctl }) => l.a === id ? [Math.atan2(ctl.y - p.y, ctl.x - p.x)] : l.b === id ? [Math.atan2(ctl.y - q.y, ctl.x - q.x)] : [])
      const dirs = stubDirections(c, { x: boxSize.w / 2, y: boxSize.h / 2 }, list.length, avoid)
      list.forEach((s, i) => {
        const from = rectExit(c, scaledHalf(id, 2 * k), dirs[i])
        stubEnds.set(s.link.id, { from, dir: dirs[i], to: { x: from.x + dirs[i].x * STUB * k, y: from.y + dirs[i].y * STUB * k } })
      })
    }
  }
  const lineHandlers = (l: EventLink) => ({
    onClick: (e: React.MouseEvent) => { e.stopPropagation(); if (panned.current) { panned.current = false; return } props.onSelectLink(l.id) },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); props.onLinkMenu(l.id, e.clientX, e.clientY) },
  })
  const unit = (v: Pos) => { const d = Math.hypot(v.x, v.y) || 1; return { x: v.x / d, y: v.y / d } }
  // Link and stub labels, clear of the cards and of each other (@common/label-placement), at the zoom's scale: a link's
  // beside its middle (else its other side, else along it), a stub's past its end (else turned), kept inside the box;
  // with no room, left out (the line's tooltip has it).
  const cards = shown ? rows.map(ev => { const c = project(posOf(ev)), h = scaledHalf(ev.id); return { x: c.x - h.w, y: c.y - h.h, w: 2 * h.w, h: 2 * h.h, owner: ev.id } }) : []
  const scaledSize = (id: string) => { const s = labelSizes[id]; return s && { w: s.w * k, h: s.h * k } }
  const inBox = boxSize ? { x: 4, y: 4, w: boxSize.w - 8, h: boxSize.h - 8 } : undefined
  const ringInBox = (p: Pos) => !!inBox && p.x >= inBox.x && p.x <= inBox.x + inBox.w && p.y >= inBox.y && p.y <= inBox.y + inBox.h
  const placedLabels = placeLabels([
    ...drawn.filter(({ l }) => l.label || props.labellingId === l.id).flatMap(({ l, p, q, mid }) => { const s = scaledSize(l.id); return s ? [{ id: l.id, full: s, candidates: lineCandidates(mid, curveTangent(p, q), LINE_LABEL_GAP * k), pinned: props.labellingId === l.id }] : [] }),
    ...stubs.flatMap(({ link: l }) => {
      const e = stubEnds.get(l.id), s = scaledSize(l.id)
      if (!e || !s) return []
      const candidates = stubCandidates(e.to, e.dir, STUB_LABEL_GAP * k)
      // Last, its first place pulled inside the box (a stub near its edge). A stub whose ring is out of the box (panned
      // or zoomed away) keeps its label beside it, out of sight with it: the canvas has no edge for it to stay inside.
      const bounds = ringInBox(e.to) ? inBox : undefined
      if (bounds) { const r = rectAt(candidates[0], s); candidates.push({ x: Math.max(bounds.x, Math.min(bounds.x + bounds.w - s.w, r.x)), y: Math.max(bounds.y, Math.min(bounds.y + bounds.h - s.h, r.y)), ax: 0, ay: 0 }) }
      return [{ id: l.id, full: s, candidates, bounds }]
    }),
  ], cards)
  const labelAt = (id: string, fallback: React.CSSProperties) => { const p = placedLabels.get(id); return p ? placedStyle(p.rect, k) : fallback }
  const labelForm = (id: string) => placedLabels.get(id)?.form === 'none' ? ' none' : ''

  return (
    <div ref={box} tabIndex={0} aria-label="Storyline" className={`location-map story-graph${shift ? ' shift' : ''}${linking ? ' linking' : ''}`}
      style={{ position: 'absolute', inset: 0, '--k': k } as React.CSSProperties} data-scale={shown?.scale} data-x={shown?.x} data-y={shown?.y}
      onPointerDownCapture={e => { if (!(e.target as HTMLElement).closest('.location-map-tools')) mapView.hold() }}
      onPointerDown={mapView.startPan}
      onClick={e => {
        if (panned.current) { panned.current = false; return }
        if ((e.target as HTMLElement).closest('.location-map-tools')) return
        onSelect(null)
      }}
      onDoubleClick={e => {
        if ((e.target as HTMLElement).closest('.story-node, button, .map-connection, .map-connection-label')) return
        const at = canvasAt(e.clientX, e.clientY)
        if (at) props.onNewAt(at)
      }}
      onKeyDown={mapView.onKeyDown}
      onContextMenu={e => e.preventDefault()}>
      {shown && <div className="location-map-layer sketch story-graph-ground" aria-hidden
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundSize: `${GRID_CELL * k}px ${GRID_CELL * k}px`, backgroundPosition: `${shown.x}px ${shown.y}px` }} />}
      {shown && <>
        <svg className="location-connections story-links" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
          {drawn.map(({ l, pa, pb, p, q, ctl, bent, mid, cut }) => {
            const d = `M${cut.p.x},${cut.p.y} Q${cut.c.x},${cut.c.y} ${cut.q.x},${cut.q.y}`
            // The arrowhead's tip at the card's edge, along the curve's direction there.
            const dir = unit({ x: cut.q.x - cut.c.x, y: cut.q.y - cut.c.y })
            return (
              <g key={l.id} className={`map-connection story-link${bent ? ' bent' : ''}${selectedLinkId === l.id ? ' selected' : ''}`} data-id={l.id} data-a={l.a} data-b={l.b}
                data-x1={p.x} data-y1={p.y} data-x2={q.x} data-y2={q.y} data-mx={mid.x} data-my={mid.y} data-cx={ctl.x} data-cy={ctl.y}>
                <path className="map-connection-casing" d={d} />
                <path className="map-connection-line" d={d} />
                <Arrow at={{ x: cut.q.x - dir.x * 7 * k, y: cut.q.y - dir.y * 7 * k }} dir={dir} k={k} />
                <path className="map-connection-hit" d={d} {...lineHandlers(l)} onPointerDown={e => startBend(e, l, pa, pb)}
                  onDoubleClick={e => { e.stopPropagation(); if (!l.label) props.onLabelling(l.id) }}>{l.label && <title>{l.label}</title>}</path>
              </g>
            )
          })}
          {stubs.map(({ link: l, out }) => {
            const s = stubEnds.get(l.id)
            if (!s) return null
            const at = { x: s.from.x + s.dir.x * STUB * k * 0.55, y: s.from.y + s.dir.y * STUB * k * 0.55 }
            return (
              <g key={l.id} className={`map-connection map-connection-stub story-stub${selectedLinkId === l.id ? ' selected' : ''}`} data-id={l.id}>
                <line className="map-connection-casing" x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} />
                <line className="map-connection-line" x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} />
                <Arrow at={at} dir={out ? s.dir : { x: -s.dir.x, y: -s.dir.y }} k={k} />
                <circle className="map-connection-stub-end" cx={s.to.x} cy={s.to.y} r={Math.max(2, STUB_RING * k)} />
                <line className="map-connection-hit" x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} {...lineHandlers(l)} />
              </g>
            )
          })}
          {linking && (() => {
            const from = rows.find(r => r.id === linking.from)
            if (!from) return null
            const c = project(posOf(from))
            const start = rectExit(c, scaledHalf(from.id), unit({ x: linking.to.x - c.x, y: linking.to.y - c.y }))
            return <line className="map-connection-draft" x1={start.x} y1={start.y} x2={linking.to.x} y2={linking.to.y} />
          })()}
        </svg>
        {drawn.map(({ l, p, q, mid }) => (l.label || props.labellingId === l.id) && (
          <div key={l.id} className={`map-connection-label story-link-label${selectedLinkId === l.id ? ' selected' : ''}${labelForm(l.id)}`} data-id={l.id} data-label={l.id} style={labelAt(l.id, beside(mid, curveTangent(p, q), k))}
            {...lineHandlers(l)} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
            <InPlaceText value={l.label ?? ''} autoEdit={props.labellingId === l.id} label="Label" title="Double click to change the label"
              onCommit={label => void saveEventLink({ ...latestLink(l), label: label || undefined })} onEditEnd={() => props.onLabelling(null)} />
          </div>
        ))}
        {stubs.map(({ link: l, far, out }) => {
          const s = stubEnds.get(l.id)
          if (!s) return null
          const text = stubText(far, story.byId(far.partId), out)
          return (
            <div key={l.id} className={`map-connection-label map-connection-stub-label story-stub-label${selectedLinkId === l.id ? ' selected' : ''}${labelForm(l.id)}`} data-id={l.id} data-label={l.id} data-far={far.id}
              role="link" tabIndex={0} style={labelAt(l.id, boxSize && ringInBox(s.to) ? inside(past(s.to, s.dir, k), s.to, s.dir, text, boxSize, k) : past(s.to, s.dir, k))} title={`Go to ${text.replace(/^from /, '')}${l.label ? `: ${l.label}` : ''}`}
              onClick={e => { e.stopPropagation(); props.onGo(far.id) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); props.onGo(far.id) } }}
              onContextMenu={lineHandlers(l).onContextMenu} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
              {text}{l.label && <span className="map-connection-stub-note"> · {l.label}</span>}
            </div>
          )
        })}
        {rows.map(ev => {
          const c = project(posOf(ev))
          return (
            <Card key={ev.id} ev={ev} at={c} inEffect={story.levels.levelOf('event', ev.id).level} selected={selectedId === ev.id} frontier={ahead.has(ev.id)} target={linking?.over === ev.id}
              renaming={props.renamingId === ev.id} onRenameEnd={props.onRenameEnd}
              onPointerDown={e => { if (!startLink(e, ev)) startMove(e, ev) }}
              onClick={e => { e.stopPropagation(); onSelect(ev.id) }}
              onDoubleClick={e => e.stopPropagation()}
              onContextMenu={e => { e.preventDefault(); e.stopPropagation(); if (!e.shiftKey && !linking && Date.now() - quietMenu.current > 250) { onSelect(ev.id); props.onMenu(ev.id, e.clientX, e.clientY) } }}>
            </Card>
          )
        })}
        {rows.length === 0 && <div className="story-graph-empty">No events yet</div>}
      </>}
      <MapTools view={mapView} what="storyline" />
    </div>
  )
}

const latestLink = (l: EventLink): EventLink => useAdventureStore.getState().eventLinks.find(x => x.id === l.id) ?? l

/** An event's card: its number and name, its When, its encounter; done, frontier and selected marked. */
function Card({ ev, at, inEffect, selected, frontier, target, renaming, onRenameEnd, children, ...handlers }: {
  ev: StoryEvent
  at: Pos
  /** The level in effect at it (a new mark starts one above). */
  inEffect: number
  selected: boolean
  frontier: boolean
  /** The card a link being drawn would end at. */
  target: boolean
  renaming: boolean
  onRenameEnd: () => void
  children?: React.ReactNode
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onPointerDown' | 'onClick' | 'onDoubleClick' | 'onContextMenu'>) {
  const cls = ['story-node', ev.done && 'done', frontier && 'frontier', selected && 'selected', target && 'droptarget'].filter(Boolean).join(' ')
  return (
    <div className={cls} data-id={ev.id} role="button" tabIndex={0} aria-label={[ev.number, ev.name].filter(Boolean).join(' ')} aria-pressed={selected}
      title={frontier ? 'Next: nothing before it is left' : ev.done ? 'Done' : undefined} style={{ left: at.x, top: at.y }} {...handlers}>
      <div className="story-node-name">
        <span className="story-node-num">{ev.number}</span>
        <LevelMark on="event" id={ev.id} mark={ev.levelMark} inEffect={inEffect} where="row" className="story-node-mark" />
        <InPlaceText className="story-node-title" value={ev.name} label="Name" title="Double click to rename" placeholder="Unnamed event"
          autoEdit={renaming} onEditEnd={renaming ? onRenameEnd : undefined}
          onCommit={name => { if (name) void saveEvent({ ...latestEvent(ev), name }) }} />
        {ev.done && <Icon name="check" label="Done" className="story-node-done" />}
      </div>
      {ev.when && <div className="story-node-meta story-node-when">When: {ev.when}</div>}
      <CardEncounter eventId={ev.id} />
      {children}
    </div>
  )
}

/** Its encounter: a dot in its difficulty's color and "L5 Hard" (a skill challenge as such). */
function CardEncounter({ eventId }: { eventId: string }) {
  const xp = useEncounterXp()
  const party = useParty()
  const f = useEncounterFacts({ eventId }, xp, party)
  if (!f) return null
  const text = f.alone ? 'Skill challenge' : [f.level != null && `L${f.level}`, f.difficulty?.label].filter(Boolean).join(' ') || 'Empty encounter'
  return (
    <div className="story-node-meta story-node-encounter" title={f.encounter.done ? 'Its encounter is done' : 'Its encounter'}>
      <span className="story-node-dot" style={{ background: f.difficulty?.color ?? 'var(--pin-face)' }} />{text}
    </div>
  )
}

/**
 * A stub's label kept inside the box: placed past its ring as the map's are (`past`), but moved in when it would reach
 * past an edge (a card near the box's side, its stub pointing out). Its size is estimated from its words, scaled by `k`.
 */
function inside(style: React.CSSProperties, end: Pos, dir: Pos, text: string, box: { w: number; h: number }, k: number): React.CSSProperties {
  const w = (text.length * 6 + 12) * k, h = 18 * k, margin = 4
  const side = (d: number) => d > 0.35 ? 0 : d < -0.35 ? 1 : 0.5
  const left = end.x + dir.x * 5 * k - w * side(dir.x), top = end.y + dir.y * 5 * k - h * side(dir.y)
  const x = Math.max(margin, Math.min(box.w - w - margin, left)), y = Math.max(margin, Math.min(box.h - h - margin, top))
  return x === left && y === top ? style : { left: x, top: y, transform: `scale(${k})`, transformOrigin: '0 0' }
}
