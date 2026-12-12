// Connections on the location page (@common/location-connections): the lines between pins and the stubs to places off
// the map (drawn by location-map.tsx under its pins, in their paper and ink), the "Connected to" fact (a place's summary,
// this location's pane, the table's column), a connection's pane (its ends, label, Secret, One-way, note), its menu
// (right click a line, a stub or an entry), and the Connect to… picker. The page provides what a click does
// (ConnectionActions): an end on this map is selected, any other is shown on the map holding it.

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { Connection, ConnectionArc, Location } from '@common/types'
import { ancestorsOf, byName } from '@common/location-tree'
import { MARKER_RADIUS } from './location-pin'
import { lineCandidates, stubCandidates, type Obstacle } from '@common/label-placement'
import { useLabelPlacement, useLabelSizes } from '../shared/label-layout'
import { arcControl, arcOf, arcPoint, arcThrough, blockGone, distanceToSegment, endKey, trimCurve, connectionBetween, connectionsAt, curveTangent, directionFrom, liveConnections, mapConnections, mapStubDirections, newConnection, otherEnd, parseEnd, reversed, screenDirection, type MapEnd } from '@common/location-connections'
import { blockCells, middlePoint } from '@common/map-blocks'
import { BLOCK_NAME } from '@common/play'
import type { MapGrid } from '@common/map-grid'
import { WarningIcon } from './level-warnings'
import { useAdventureStore } from '../../stores/adventure-store'
import { placeKey, placeLabel } from '@common/location-map'
import { PlaceName, RefName } from '../entities/place-ref'
import { generateId } from '@common/utils/id'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { RecordCount } from '../compendium/RecordList'
import { useLiveRecord } from '../treasure/treasure-data'
import { Description } from './location-pane'
import type { MenuItem } from './location-menus'
import { useViewOnly } from '../shared/view-only'
import { followPress } from '../shared/pointer-drag'

const now = () => new Date().toISOString()

/** A change as written: an older `bend` goes, carried over into `arc` unless the change sets one. */
const written = (c: Connection, patch: Partial<Connection>): Partial<Connection> => ({ ...patch, ...(!('arc' in patch) && { arc: arcOf(c) }), bend: undefined } as Partial<Connection>)

export function saveConnection(c: Connection, patch: Partial<Connection>) {
  const latest = useAdventureStore.getState().connections.find(x => x.id === c.id) ?? c
  return window.api.entity.save('connection', { ...latest, ...written(latest, patch), updatedAt: now() })
}

/**
 * Connects two ends (places, or blocks: `blockEnd`); nothing when they are connected already (or one is gone, or an
 * event). The new one, if made.
 */
export async function connectPlaces(a: string, b: string): Promise<Connection | null> {
  const { connections, locations } = useAdventureStore.getState()
  const c = newConnection(connections, locations, a, b, generateId(), now())
  if (c) await window.api.entity.save('connection', c as unknown as Record<string, unknown>)
  return c
}

/** The connections whose ends both exist (a stable array while neither list changes). */
export function useConnections(): Connection[] {
  const connections = useAdventureStore(s => s.connections)
  const locations = useAdventureStore(s => s.locations)
  return useMemo(() => liveConnections(connections, locations), [connections, locations])
}

/** What a map draws: lines between its pins, stubs to places off it. */
export function useMapConnections(parentId: string) {
  const connections = useAdventureStore(s => s.connections)
  const locations = useAdventureStore(s => s.locations)
  return useMemo(() => mapConnections(connections, locations, parentId), [connections, locations, parentId])
}

/**
 * How an end reads (a place's id or a block's key, @common/location-connections): a place by its name and key; a block
 * as "Passage", on the map of its holder (`on`).
 */
export function endName(key: string, locations: readonly Location[]): { name: string; refKey?: string; on?: string; label: string } {
  const s = parseEnd(key)
  const l = locations.find(x => x.id === s.placeId)
  if (s.blockId) { const on = l?.name || 'Unnamed location'; return { name: BLOCK_NAME, on, label: `${BLOCK_NAME} (on ${on})` } }
  const name = l?.name || 'Unnamed location', refKey = (l && placeKey(l, locations)) || undefined
  return { name, refKey, label: l ? placeLabel(l, locations) : name }
}

/** An end's name as a reference: a place's "Name (Key)", a block's "Passage (on Holder)". */
export function EndName({ end }: { end: ReturnType<typeof endName> }) {
  return end.on ? <>{end.name} <span className="location-connection-on">(on {end.on})</span></> : <RefName name={end.name} refKey={end.refKey} />
}

/** What the page does when a connection or one of its ends is clicked. */
export interface ConnectionActions {
  /** Go to an end (a place's id or a block's key): selected if on this map, else shown selected on the map holding it. */
  follow: (id: string) => void
  /** Show a connection in the pane (`note`: its note editable at once). */
  select: (id: string, note?: boolean) => void
  /** A connection's menu at a point. */
  menu: (id: string, x: number, y: number) => void
}

export const ConnectionActionsContext = createContext<ConnectionActions>({ follow: () => {}, select: () => {}, menu: () => {} })

/** A connection's menu: Secret, One-way (and Reverse direction), Straighten, Note…, Delete. */
export function connectionMenu(c: Connection, actions: ConnectionActions): MenuItem[] {
  return [
    { label: 'Secret', checked: !!c.secret, title: 'The players don\'t know of it (drawn dashed)', onSelect: () => void saveConnection(c, { secret: c.secret ? undefined : true }) },
    { label: 'One-way', checked: !!c.oneWay, title: 'It goes one way only (an arrow)', onSelect: () => void saveConnection(c, { oneWay: c.oneWay ? undefined : true }) },
    ...(arcOf(c) ? [{ label: 'Straighten', icon: 'minus', title: 'A straight line again', onSelect: () => void saveConnection(c, { arc: undefined }) } as MenuItem] : []),
    ...(c.oneWay ? [{ label: 'Reverse direction', icon: 'arrow-left-right', onSelect: () => { const r = reversed(c); void saveConnection(c, { a: r.a, b: r.b, aBlock: r.aBlock, bBlock: r.bBlock, arc: r.arc }) } } as MenuItem] : []),
    { label: 'Note…', icon: 'notebook-pen', separated: true, onSelect: () => actions.select(c.id, true) },
    { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, separated: true, onSelect: () => void window.api.entity.delete('connection', c.id) },
  ]
}

/** How an end shows from `id`'s side: an arrow for a one-way connection (→ out, ← in), a lock for a secret one. */
function Marks({ c, from }: { c: Connection; from: string }) {
  const locations = useAdventureStore(s => s.locations)
  const dir = directionFrom(c, from, locations)
  return <>
    {c.secret && <Icon name="lock" label="Secret" className="location-connection-secret" />}
    {dir !== 'both' && <span className="location-connection-dir" aria-label={dir === 'out' ? 'One-way, to it' : 'One-way, from it'}>{dir === 'out' ? '→' : '←'}</span>}
  </>
}

/** Its tooltip from `id`'s side: the label, then what it is. */
function describe(c: Connection, from: string, far: string, locations: readonly Location[]): string {
  const dir = directionFrom(c, from, locations)
  return [c.label, c.secret && 'secret', dir === 'out' ? `one-way to ${far}` : dir === 'in' ? `one-way from ${far}` : '', c.note && 'has a note'].filter(Boolean).join(' · ')
}

/**
 * The places connected to `id`, each a link (click: follow it; right click: the connection's menu), with its marks and
 * label. `terse`: names only (the table's column), everything in the tooltip. `none` when it has none.
 */
export function ConnectedTo({ id, terse, none = null }: { id: string; terse?: boolean; none?: React.ReactNode }) {
  const connections = useConnections()
  const locations = useAdventureStore(s => s.locations)
  const actions = useContext(ConnectionActionsContext)
  // On Play: links only, no connection menu.
  const viewOnly = useViewOnly()
  const mine = useMemo(() => connectionsAt(connections, id, locations).map(c => {
    const far = otherEnd(c, id, locations), end = endName(far, locations)
    return { c, far, end, name: end.on ? end.label : end.name }
  }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })), [connections, locations, id])
  if (!mine.length) return <>{none}</>
  if (terse) return (
    <span className="location-connected" title={mine.map(m => m.name + (describe(m.c, id, m.name, locations) ? `: ${describe(m.c, id, m.name, locations)}` : '')).join('\n')}>
      {mine.map(m => m.end.refKey ? `${m.name} (${m.end.refKey})` : m.name).join(', ')}
    </span>
  )
  return (
    <span className="location-connected">
      {mine.map((m, i) => (
        <span key={m.c.id} className="location-connection-entry" data-connection={m.c.id}>
          {i > 0 && ', '}
          <a href="#" className="location-connection-link" data-id={m.far} title={describe(m.c, id, m.name, locations) || undefined}
            onClick={e => { e.preventDefault(); e.stopPropagation(); actions.follow(m.far) }}
            onContextMenu={e => { if (viewOnly) return; e.preventDefault(); e.stopPropagation(); actions.menu(m.c.id, e.clientX, e.clientY) }}>
            <Marks c={m.c} from={id} /><EndName end={m.end} />
          </a>
          {m.c.label && <span className="location-connection-via" style={{ color: 'var(--muted)' }}> via {m.c.label}</span>}
        </span>
      ))}
    </span>
  )
}

/** A connection selected: its ends (links), label (double click), Secret, One-way (and Reverse), its note; remove in its header. */
export function ConnectionPane({ connection: stored, editNote }: { connection: Connection; editNote?: number }) {
  const [c, liveSave] = useLiveRecord(stored, 'connection')
  const save = (patch: Partial<Connection>) => liveSave(written(c, patch))
  const locations = useAdventureStore(s => s.locations)
  const actions = useContext(ConnectionActionsContext)
  const refLabel = (side: 'a' | 'b') => endName(endKey(c, side, locations), locations).label
  // An end on a block: a link selecting it on its map; a block gone since reads as its holder, with a warning.
  const end = (side: 'a' | 'b') => {
    const key = endKey(c, side, locations), shown = endName(key, locations)
    return <>
      <a href="#" className="location-connection-link" data-id={key} title={`Go to ${shown.label}`} style={{ color: 'inherit' }}
        onClick={e => { e.preventDefault(); actions.follow(key) }}><EndName end={shown} /></a>
      {blockGone(c, side, locations) && <span className="location-connection-gone"><WarningIcon icon="triangle-exclamation-point" text={`Its block is gone: Find rooms changed this map, so it ends on ${shown.label} itself. Reconnect it.`} /></span>}
    </>
  }
  const check = (cls: string, on: boolean, title: string, onChange: (on: boolean) => void, label: string) => (
    <label className={cls} title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} aria-label={label} />{on ? 'yes' : 'no'}
    </label>
  )
  return (
    <div className="stat-block-4e location-connection-pane" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }}>
        <span className="sb-name location-connection-ends" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {end('a')} {c.oneWay ? '→' : '↔'} {end('b')}
        </span>
        <span className="sb-header-actions">
          <button className="sb-icon-btn location-connection-remove" onClick={() => void window.api.entity.delete('connection', c.id)}
            aria-label="Remove connection" title="Remove this connection (Del)"><Icon name="x" /></button>
        </span>
      </div>
      <dl className="location-facts">
        <dt>Label</dt>
        <dd><InPlaceText className="location-connection-label" value={c.label ?? ''} placeholder="None" label="Label" title="Double click to change the label"
          onCommit={label => save({ label: label || undefined })} /></dd>
        <dt>Secret</dt>
        <dd>{check('location-connection-secret-toggle', !!c.secret, 'The players don\'t know of it (drawn dashed)', on => save({ secret: on || undefined }), 'Secret')}</dd>
        <dt>One-way</dt>
        <dd style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {check('location-connection-oneway-toggle', !!c.oneWay, `It goes one way only, from ${refLabel('a')} to ${refLabel('b')}`, on => save({ oneWay: on || undefined }), 'One-way')}
          {/* Kept in place while two-way, so the toggle moves nothing. */}
          <button className="sb-icon-btn location-connection-reverse" style={{ visibility: c.oneWay ? 'visible' : 'hidden' }} tabIndex={c.oneWay ? 0 : -1}
            onClick={() => save(reversed(c))} aria-label="Reverse direction" title="Reverse direction"><Icon name="arrow-left-right" /></button>
        </dd>
      </dl>
      <Description key={editNote ?? 0} className="location-connection-note" value={c.note ?? ''} onChange={note => save({ note: note.trim() ? note : undefined })}
        autoEdit={!!editNote} empty="No note" label="Note" placeholder="What the way is like, who uses it, how to find it…"
        style={{ borderTop: '1px solid var(--sb-separator)', borderBottom: 'none' }} />
    </div>
  )
}

/**
 * Connect to…: every place (not events, not itself), searched by name, each with the path of places holding it; click
 * picks, double click (or Enter) connects and closes. A place connected already is shown so, and does nothing. `from`
 * is an end: a place's id or a block's key (its menu's Connect to…).
 */
export function ConnectPicker({ from, onDone }: { from: string; onDone: (made: Connection | null) => void }) {
  const locations = useAdventureStore(s => s.locations)
  const connections = useConnections()
  const [search, setSearch] = useState('')
  const [pick, setPick] = useState<string | null>(null)
  const fromName = endName(from, locations).name
  const all = useMemo(() => locations.filter(l => l.id !== from)
    .map(l => ({ l, path: ancestorsOf(locations, l.id).map(a => a.name).join(' › ') }))
    .sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }) || byName(a.l, b.l)), [locations, from])
  const q = search.trim().toLowerCase()
  const rows = q ? all.filter(r => placeLabel(r.l, locations, r.l.name).toLowerCase().includes(q)) : all
  const connect = async (id: string) => { if (connectionBetween(connections, from, id, locations)) return; onDone(await connectPlaces(from, id)) }
  const cols = '1fr 1fr'
  return (
    <div className="location-picker location-picker-connect" aria-label={`Connect ${fromName} to`} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
      <div className="stat-block-4e record-compendium" style={{ flex: '0 1 auto', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12 }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <input className="ghost sb-name" value={search} autoFocus placeholder={`Connect ${fromName || 'it'} to…`} aria-label="Search places"
            onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }}
            onKeyDown={e => { if (e.key === 'Enter' && (pick ?? rows[0]?.l.id)) { e.preventDefault(); void connect(pick ?? rows[0].l.id) } }} />
        </div>
        <div className="record-columns" style={{ gridTemplateColumns: cols }}><span>Name</span><span>In</span></div>
        <div style={{ overflowY: 'auto', minHeight: 0 }}>
          {rows.length === 0
            ? <div className="record-empty">No matching places</div>
            : rows.map(({ l, path }) => {
                const done = !!connectionBetween(connections, from, l.id, locations)
                return (
                  <div key={l.id} data-id={l.id} tabIndex={0} className={`record-row location-connect-row${pick === l.id ? ' active' : ''}`}
                    style={{ gridTemplateColumns: cols, ...(done && { color: 'var(--muted)' }) }} title={done ? 'Connected already' : 'Double click to connect'}
                    onClick={() => setPick(l.id)} onDoubleClick={() => void connect(l.id)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); void connect(l.id) } }}>
                    <span className="record-name">{done && <Icon name="link" label="Connected already" />} <PlaceName place={l} /></span>
                    <span className="record-cell" style={{ color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{path || '–'}</span>
                  </div>
                )
              })}
        </div>
        <RecordCount>{`${rows.length.toLocaleString()} of ${all.length.toLocaleString()}`}</RecordCount>
      </div>
    </div>
  )
}

// ── On the map ──

type Pt = { x: number; y: number }

/** A stub's length on screen, from its marker's rim. */
export const STUB = 46
/** An arc released within this many pixels of the straight segment is straight. */
export const SNAP = 6

/**
 * The lines between pins and the stubs off the map, an SVG layer under the pins, and their labels (HTML, upright,
 * screen-sized). A line may bend into an arc (`Connection.arc`, @common/location-connections): a left drag on it moves
 * the arc's point to the pointer (the curve passes through it), and released nearly straight it is straight again. An
 * end on a block of this map (2026-12-11) is the block's middle square (`middlePoint`), a dot, with no marker round it.
 */
export function ConnectionLayer({ parentId, posOf, project, unproject, img, grid, selectedId, draft, panned, onSelect, onMenu, onFollow, taken = [], radiusOf }: {
  /** Each pin's marker radius on the screen (markers are sized with the map, @common/pin-size); MARKER_RADIUS when not given. */
  radiusOf?: (id: string) => number | undefined
  parentId: string
  /** What its labels keep clear of: the pins' markers and their labels, placed first (usePinLabels). */
  taken?: Obstacle[]
  /** A pin's place on the image (0-1; where a moving pin shows), or null for none. */
  posOf: (place: Location) => Pt | null
  /** An image point (0-1) in the map's box, and back. */
  project: (pos: Pt) => Pt
  unproject: (at: Pt) => Pt
  /** The image's size in pixels (arcs are worked out in them). */
  img: { w: number; h: number }
  /** The map's grid (its blocks' squares are on it); none: no block end is drawn. */
  grid?: MapGrid
  selectedId: string | null
  /** A connection being drawn (a right drag, or the link handle's): from an end (a pin's place id or a block's key) to the pointer. */
  draft: { from: string; to: Pt } | null
  /** A pan just ended (its click selects nothing). */
  panned: { current: boolean }
  onSelect: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
  /** Go to an end (a place's id or a block's key). */
  onFollow: (id: string) => void
}) {
  const { lines, stubs } = useMapConnections(parentId)
  const locations = useAdventureStore(s => s.locations)
  // A block's end has no marker: lines run to its middle square's centre.
  const rad = (e: MapEnd<Location>) => e.block ? 0 : radiusOf?.(e.place.id) ?? MARKER_RADIUS
  const endAt = (e: MapEnd<Location>): Pt | null => e.block ? (grid ? middlePoint(grid, blockCells(e.block), img.w, img.h) : null) : posOf(e.place)
  // On Play (the Map window) lines are for viewing: no arc bent (shared/view-only.tsx).
  const viewOnly = useViewOnly()
  // The connection whose new label is being typed (double click on a line without one).
  const [labelling, setLabelling] = useState<string | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  // A line being bent (a left drag): its arc as it goes, kept after the release until the saved one comes back.
  const [bending, setBending] = useState<{ id: string; arc: ConnectionArc | undefined; done?: boolean } | null>(null)
  const connections = useAdventureStore(s => s.connections)
  useEffect(() => setBending(b => b?.done ? null : b), [connections])
  // Stubs of one end fan out, each pointing away from the map image's centre.
  const stubEnds = new Map<string, { from: Pt; to: Pt; dir: Pt }>()
  const byEnd = new Map<string, typeof stubs>()
  for (const s of stubs) byEnd.set(s.near.key, [...(byEnd.get(s.near.key) ?? []), s])
  // Each line: its ends' image points and where they show, its control point when bent, its midpoint.
  const drawn = lines.flatMap(({ connection: c, a, b }) => {
    const pa = endAt(a), pb = endAt(b)
    if (!pa || !pb) return []
    const arc = bending?.id === c.id ? bending.arc : arcOf(c)
    const p = project(pa), q = project(pb)
    const ctl = arc ? project(arcControl(pa, pb, arc, img)) : null
    return [{ c, a, b, pa, pb, arc, p, q, ctl, mid: project(arcPoint(pa, pb, arc, img)), shown: trimCurve(p, ctl ?? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, q, rad(a), rad(b)) }]
  })
  // A left drag on a line bends it: the arc's point follows the pointer (past a few pixels of slack, so a click selects
  // it); dropped within a few pixels of the straight segment, it is straight.
  const startBend = (e: React.PointerEvent, c: Connection, pa: Pt, pb: Pt) => {
    if (viewOnly || e.button !== 0) return
    e.stopPropagation()
    const r = svg.current!.getBoundingClientRect()
    let at = { x: e.clientX - r.left, y: e.clientY - r.top }
    followPress(e, {
      onMove: ev => { at = { x: ev.clientX - r.left, y: ev.clientY - r.top }; setBending({ id: c.id, arc: arcThrough(pa, pb, unproject(at), img) }) },
      onDrop: () => {
        const round = (n: number) => Math.round(n * 10000) / 10000
        const arc = arcThrough(pa, pb, unproject(at), img)
        const final = distanceToSegment(at, project(pa), project(pb)) < SNAP ? undefined : { along: round(arc.along), across: round(arc.across) }
        setBending({ id: c.id, arc: final, done: true })
        void saveConnection(c, { arc: final })
        onSelect(c.id)
      },
      onCancel: () => setBending(null),
    })
  }
  for (const [key, list] of byEnd) {
    const pos = endAt(list[0].near)
    if (!pos) continue
    const from = project(pos), r = rad(list[0].near)
    // Worked out on the image (away from its centre, clear of the lines leaving this end, an arc toward its control
    // point), so a stub turns with the map and never swings as it pans or zooms; only its length is the screen's.
    const toward = drawn.flatMap(({ a, b, pa, pb, arc }) => a.key === key ? [arc ? arcControl(pa, pb, arc, img) : pb] : b.key === key ? [arc ? arcControl(pa, pb, arc, img) : pa] : [])
    const dirs = mapStubDirections(pos, img, list.length, toward).map(d => screenDirection(pos, d, img, project))
    const at = (d: Pt, k: number) => ({ x: from.x + d.x * k, y: from.y + d.y * k })
    list.forEach((s, i) => stubEnds.set(s.connection.id, { from: at(dirs[i], r), dir: dirs[i], to: at(dirs[i], r + STUB) }))
  }
  const handlers = (c: Connection) => ({
    onClick: (e: React.MouseEvent) => { e.stopPropagation(); if (panned.current) { panned.current = false; return } onSelect(c.id) },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); onMenu(c.id, e.clientX, e.clientY) },
  })
  const where = (id: string) => { const path = ancestorsOf(locations, id); return path.length ? ` in ${path[path.length - 1].name}` : '' }
  // A stub's far end: a place by its name; a block as "<the place holding its map> · Passage".
  const farName = (far: MapEnd<Location>) => far.block ? `${far.place.name || 'Unnamed location'} · ${BLOCK_NAME}` : far.place.name || 'Unnamed location'
  // Labels, clear of the pins' and of each other (@common/label-placement): a line's beside its middle (else its other side,
  // else along it), a stub's past its end (else turned); with no room, left out (the line's tooltip has it).
  const sizes = useLabelSizes(() => svg.current?.parentElement, '.map-connection-label[data-label]')
  const placed = useLabelPlacement([
    ...drawn.filter(({ c }) => c.label || labelling === c.id).flatMap(({ c, p, q, mid }) => sizes[c.id] ? [{ id: c.id, full: sizes[c.id], candidates: lineCandidates(mid, curveTangent(p, q), 7), pinned: labelling === c.id }] : []),
    ...stubs.flatMap(({ connection: c }) => { const s = stubEnds.get(c.id); return s && sizes[c.id] ? [{ id: c.id, full: sizes[c.id], candidates: stubCandidates(s.to, s.dir, 5) }] : [] }),
  ], taken)
  const labelStyle = (id: string, fallback: React.CSSProperties) => { const p = placed.get(id); return p ? placedStyle(p.rect) : fallback }
  const labelForm = (id: string) => placed.get(id)?.form === 'none' ? ' none' : ''
  // The draft's start: its end's point on the screen, and its marker's radius (none for a block).
  const draftFrom = (() => {
    if (!draft) return null
    const s = parseEnd(draft.from)
    const place = locations.find(l => l.id === s.placeId)
    if (!place) return null
    const block = s.blockId ? place.mapBlocks?.find(b => b.id === s.blockId) : undefined
    if (s.blockId && !block) return null
    const end: MapEnd<Location> = { key: draft.from, place, ...(block && { block }) }
    const pos = endAt(end)
    return pos && { p: project(pos), r: rad(end) }
  })()
  return <>
    <svg ref={svg} className="location-connections" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
      {drawn.map(({ c, a, b, pa, pb, p, q, ctl, mid, shown }) => {
        if (!shown) return null
        const d = `M${shown.p.x},${shown.p.y} Q${shown.c.x},${shown.c.y} ${shown.q.x},${shown.q.y}`
        return (
          <g key={c.id} className={`map-connection${c.secret ? ' secret' : ''}${c.oneWay ? ' one-way' : ''}${ctl ? ' bent' : ''}${selectedId === c.id ? ' selected' : ''}`} data-id={c.id} data-a={a.key} data-b={b.key}
            data-x1={p.x} data-y1={p.y} data-x2={q.x} data-y2={q.y} data-mx={mid.x} data-my={mid.y}>
            <path className="map-connection-casing" d={d} />
            <path className="map-connection-line" d={d} />
            {a.block && <circle className="map-connection-block-end" cx={p.x} cy={p.y} r={3.5} />}
            {b.block && <circle className="map-connection-block-end" cx={q.x} cy={q.y} r={3.5} />}
            {c.oneWay && <Arrow at={mid} dir={curveTangent(p, q)} />}
            <path className="map-connection-hit" d={d} {...handlers(c)} onPointerDown={e => startBend(e, c, pa, pb)}
              onDoubleClick={e => { e.stopPropagation(); if (!c.label) setLabelling(c.id) }}>{c.label && <title>{c.label}</title>}</path>
          </g>
        )
      })}
      {stubs.map(({ connection: c, near, far }) => {
        const s = stubEnds.get(c.id)
        if (!s) return null
        const out = directionFrom(c, near.key, locations)
        return (
          <g key={c.id} className={`map-connection map-connection-stub${c.secret ? ' secret' : ''}${selectedId === c.id ? ' selected' : ''}`} data-id={c.id} data-near={near.key}>
            <Segment p={s.from} q={s.to} />
            {near.block && <circle className="map-connection-block-end" cx={s.from.x} cy={s.from.y} r={3.5} />}
            {out !== 'both' && <Arrow at={{ x: s.from.x + s.dir.x * STUB * 0.62, y: s.from.y + s.dir.y * STUB * 0.62 }} dir={out === 'out' ? s.dir : { x: -s.dir.x, y: -s.dir.y }} />}
            <circle className="map-connection-stub-end" cx={s.to.x} cy={s.to.y} r={3.5} />
            <line className="map-connection-hit" x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} {...handlers(c)}><title>{`${farName(far)}${c.label ? ` · ${c.label}` : ''}`}</title></line>
          </g>
        )
      })}
      {draft && draftFrom && (() => {
        const { p, r: rr } = draftFrom
        const d = Math.hypot(draft.to.x - p.x, draft.to.y - p.y)
        if (!d || d <= rr) return null
        const from = { x: p.x + (draft.to.x - p.x) / d * rr, y: p.y + (draft.to.y - p.y) / d * rr }
        return <line className="map-connection-draft" x1={from.x} y1={from.y} x2={draft.to.x} y2={draft.to.y} />
      })()}
    </svg>
    {drawn.map(({ c, p, q, mid }) => (c.label || labelling === c.id) && (
      <div key={c.id} className={`map-connection-label${selectedId === c.id ? ' selected' : ''}${labelForm(c.id)}`} data-id={c.id} data-label={c.id} style={labelStyle(c.id, beside(mid, curveTangent(p, q)))}
        onClick={handlers(c).onClick} onContextMenu={handlers(c).onContextMenu} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
        <InPlaceText value={c.label ?? ''} autoEdit={labelling === c.id} label="Label" title="Double click to change the label"
          onCommit={label => void saveConnection(c, { label: label || undefined })} onEditEnd={() => setLabelling(null)} />
      </div>
    ))}
    {stubs.map(({ connection: c, far }) => {
      const s = stubEnds.get(c.id)
      if (!s) return null
      return (
        <div key={c.id} className={`map-connection-label map-connection-stub-label${selectedId === c.id ? ' selected' : ''}${labelForm(c.id)}`} data-id={c.id} data-label={c.id} data-far={far.key} role="link" tabIndex={0}
          style={labelStyle(c.id, past(s.to, s.dir))} title={`Go to ${farName(far)}${far.block ? '' : where(far.place.id)}${c.label ? ` via ${c.label}` : ''}`}
          onClick={e => { e.stopPropagation(); onFollow(far.key) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onFollow(far.key) } }}
          onContextMenu={handlers(c).onContextMenu} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
          {farName(far)}{c.label && <span className="map-connection-stub-note"> via {c.label}</span>}
        </div>
      )
    })}
  </>
}

/** A connection's stroke: a paper casing under an ink line (dashed when secret, by CSS). */
function Segment({ p, q }: { p: Pt; q: Pt }) {
  return <>
    <line className="map-connection-casing" x1={p.x} y1={p.y} x2={q.x} y2={q.y} />
    <line className="map-connection-line" x1={p.x} y1={p.y} x2={q.x} y2={q.y} />
  </>
}

/** A one-way connection's arrowhead, pointing along `dir` (`k`: its scale, the storyline graph's zoom). */
export function Arrow({ at, dir, k = 1 }: { at: Pt; dir: Pt; k?: number }) {
  const n = { x: -dir.y, y: dir.x }
  const pts = [
    { x: at.x + dir.x * 7 * k, y: at.y + dir.y * 7 * k },
    { x: at.x + (-dir.x * 5 + n.x * 6) * k, y: at.y + (-dir.y * 5 + n.y * 6) * k },
    { x: at.x + (-dir.x * 5 - n.x * 6) * k, y: at.y + (-dir.y * 5 - n.y * 6) * k },
  ]
  return <polygon className="map-connection-arrow" points={pts.map(p => `${p.x},${p.y}`).join(' ')} />
}

/**
 * A label's placement scaled by `k` (the storyline graph's zoom; 1 on the map, labels screen-sized): its anchor (the
 * point `translate(a, b)` puts at left/top) stays put and the label grows or shrinks round it.
 */
function scaled(left: number, top: number, a: string, b: string, k: number): React.CSSProperties {
  const style: React.CSSProperties = { left, top, transform: `translate(${a}, ${b})` }
  if (k === 1) return style
  const origin = (t: string) => t === '0' ? '0' : t.replace('-', '')
  return { ...style, transform: `translate(${a}, ${b}) scale(${k})`, transformOrigin: `${origin(a)} ${origin(b)}` }
}

/** A line's label beside its middle (`dir`: its direction there): above a line that runs across, right of one that runs up and down. */
export function beside(mid: Pt, dir: Pt, k = 1): React.CSSProperties {
  const across = Math.abs(dir.x) >= Math.abs(dir.y)
  return across ? scaled(mid.x, mid.y - 6 * k, '-50%', '-100%', k) : scaled(mid.x + 8 * k, mid.y, '0', '-50%', k)
}

/** A stub's label just past its end, reaching away from its pin (a stub up and right: the label above and to the right of its end). */
export function past(end: Pt, dir: Pt, k = 1): React.CSSProperties {
  const side = (d: number) => d > 0.35 ? '0' : d < -0.35 ? '-100%' : '-50%'
  return scaled(end.x + dir.x * 5 * k, end.y + dir.y * 5 * k, side(dir.x), side(dir.y), k)
}

/** A label at its placed box (@common/label-placement), scaled by `k` round its top left (the storyline graph's zoom). */
export function placedStyle(rect: { x: number; y: number }, k = 1): React.CSSProperties {
  return k === 1 ? { left: rect.x, top: rect.y, transform: 'none' } : { left: rect.x, top: rect.y, transform: `scale(${k})`, transformOrigin: '0 0' }
}
