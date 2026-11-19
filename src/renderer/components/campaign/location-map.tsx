// The location page's left column: the places directly in this one, as pins on its map or as a table (one choice for
// every location, remembered in this window), in one box either way, so switching moves nothing. Click selects (the
// right pane shows it), double click (or Enter) opens its page, right click opens its menu (location-menus.tsx).
// Pins: Shift+drag moves one (a plain drag never does), as does Move pin in its menu; Ctrl+Z puts the last move back;
// double click on the map's background makes a place there, its name typed at once; places not on the map wait in the
// tray under it, to be dragged on. PC chips drag onto a pin or a row to move that PC there.

import { useEffect, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { duplicateKeys, isDuplicateKey, keyLabel, parseKey } from '@common/location-map'
import { useCampaignStore } from '../../stores/campaign-store'
import { useImage } from '../../hooks/use-image'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { InPlaceText } from '../shared/InPlaceText'
import { Icon } from '../shared/Icon'
import { WarningIcon } from './level-warnings'
import { MapPin } from './location-pin'
import { EncounterCell, PcChips, draggedPc, pinPcs, useActivePcs, useEncounterFacts, useUnfoundWorth, worthText } from './location-places'

export type Pos = { x: number; y: number }

/** The place a page shows: a location, or the campaign's top level (`id` undefined). */
export interface Here {
  id: string | undefined
  name: string
  location?: Location
  mapImageId?: string
  mapSketch?: boolean
  keyPrefix?: string
  /** Its parent's id and name (none at the top level; the campaign's for a top-level place). */
  up?: { id: string | undefined; name: string }
}

export const hasMap = (here: Pick<Here, 'mapImageId' | 'mapSketch'>) => !!here.mapImageId || !!here.mapSketch

const VIEW_KEY = 'location-places-view'

/** Map or table: one choice for every location, remembered in this window (a convenience). */
export function usePlacesView(): ['map' | 'table', () => void] {
  const [view, setView] = useState<'map' | 'table'>(() => { try { return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'map' } catch { return 'map' } })
  const toggle = () => setView(v => {
    const next = v === 'map' ? 'table' : 'map'
    try { localStorage.setItem(VIEW_KEY, next) } catch { /* not remembered */ }
    return next
  })
  return [view, toggle]
}

/** An image's width over its height (4:3 until it has loaded, or without one). */
function useAspect(url: string | null): number {
  const [aspect, setAspect] = useState(4 / 3)
  useEffect(() => {
    if (!url) { setAspect(4 / 3); return }
    const img = new Image()
    img.onload = () => { if (img.naturalWidth && img.naturalHeight) setAspect(img.naturalWidth / img.naturalHeight) }
    img.src = url
  }, [url])
  return aspect
}

export interface PlacesProps {
  here: Here
  /** The places directly in it (placesIn). */
  places: Location[]
  view: 'map' | 'table'
  selectedId: string | null
  onSelect: (id: string | null) => void
  onOpen: (id: string) => void
  onMenu: (id: string, x: number, y: number) => void
  /** Right click on the map's background: its map items. */
  onMapMenu: (x: number, y: number) => void
  /** Move pin: the place whose pin goes where the map is clicked next. */
  placing: string | null
  /** The place whose name is being typed (a new one). */
  renamingId: string | null
  onRenameEnd: () => void
  onSave: (place: Location, patch: Partial<Location>) => void
  /** A pin moved (Shift+drag, Move pin, or dropped from the tray): from where, for Ctrl+Z. */
  onMoved: (place: Location, pos: Pos | undefined) => void
  onNewAt: (pos: Pos) => void
  onNewPlace: () => void
  onSetMap: (patch: { mapImageId?: string; mapSketch?: boolean }) => void
  /** A blank sketch for its places (not at the campaign's top level, which takes a map image). */
  canSketch: boolean
  shift: boolean
  onBack?: () => void
}

/** The left column: the map or the table in one box, the back arrow in its corner, the tray under it. */
export function PlacesBox(props: PlacesProps) {
  const { here, places, view, onBack } = props
  const url = useImage(here.mapImageId)
  const aspect = useAspect(url)
  const map = hasMap(here)
  const showTable = !map || view === 'table'
  const unplaced = places.filter(p => !p.mapPos)
  const back = here.up && (
    <button className="location-map-up" onClick={onBack} onDoubleClick={e => e.stopPropagation()} aria-label={`Back to ${here.up.name}`} title={`Back to ${here.up.name}`}>
      <Icon name="arrow-left" />
    </button>
  )
  return (
    <div className={`stat-block-4e location-places-box${here.up ? ' has-up' : ''}`} style={{ position: 'relative', flexShrink: 0 }}>
      {showTable
        ? <div className={map ? 'location-table-box' : undefined} style={map ? { aspectRatio: String(aspect), position: 'relative' } : { position: 'relative' }}>
            {back}
            <PlacesTable {...props} />
          </div>
        : <PlaceMap {...props} url={url} aspect={aspect} back={back} />}
      {/* The tray keeps its room in the table too, so switching moves nothing under it. */}
      {map
        ? <div className="location-tray" style={showTable ? { visibility: unplaced.length ? 'hidden' : undefined } : undefined}>
            {unplaced.length > 0 && <span style={{ color: 'var(--muted)' }}>Unplaced:</span>}
            {unplaced.map(p => (
              <span key={p.id} className="location-tray-place" draggable={!showTable} data-id={p.id} title="Drag onto the map"
                onDragStart={e => { trayDrag.id = p.id; e.dataTransfer.setData('text/plain', p.name); e.dataTransfer.effectAllowed = 'move' }}
                onDragEnd={() => { trayDrag.id = null }}
                onClick={() => props.onSelect(p.id)} onDoubleClick={() => props.onOpen(p.id)}
                onContextMenu={e => { e.preventDefault(); props.onMenu(p.id, e.clientX, e.clientY) }}>
                {p.key && <b style={{ color: 'var(--danger)' }}>{keyLabel(p.key, here.keyPrefix)} </b>}{p.name || 'Unnamed location'}
              </span>
            ))}
            <button className="btn btn-sm location-new-place" style={{ marginLeft: 'auto' }} onClick={props.onNewPlace}
              title="A new place in this one (or double click the map where it is)">+ Place</button>
          </div>
        : <div className="location-tray">
            {props.canSketch && <button className="btn btn-sm location-map-sketch" onClick={() => props.onSetMap({ mapSketch: true })} title="Lay out its places on a blank canvas">Sketch layout</button>}
            <button className="btn btn-sm location-map-add" onClick={async () => { const id = await window.api.image.importDialog(); if (id) props.onSetMap({ mapImageId: id }) }}
              title="A map image of this place, seen from above: its places are pins on it">+ Map image</button>
            <button className="btn btn-sm location-new-place" style={{ marginLeft: 'auto' }} onClick={props.onNewPlace} title="A new place in this one">+ Place</button>
          </div>}
    </div>
  )
}

/** A place from the tray being dragged onto the map. */
const trayDrag: { id: string | null } = { id: null }

/** A pointer's place on the map, 0-1 of its width and height. */
function posAt(box: HTMLElement, x: number, y: number): Pos {
  const r = box.getBoundingClientRect()
  const clamp = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000
  return { x: clamp((x - r.left) / r.width), y: clamp((y - r.top) / r.height) }
}

function PlaceMap(props: PlacesProps & { url: string | null; aspect: number; back: React.ReactNode }) {
  const { here, places, selectedId, onSelect, onOpen, onMenu, onMapMenu, placing, onMoved, onNewAt, onSave, url, aspect, back, shift } = props
  const box = useRef<HTMLDivElement>(null)
  const [dragOver, setDragOver] = useState(false)
  // A pin being Shift+dragged: where it shows until it is dropped (then saved once).
  const [moving, setMoving] = useState<{ id: string; pos: Pos } | null>(null)
  const pcs = useActivePcs()
  const locations = useCampaignStore(s => s.locations)
  const dups = duplicateKeys(places)
  const startMove = (e: React.PointerEvent, place: Location) => {
    if (!e.shiftKey || e.button !== 0 || !place.mapPos || !box.current) return
    e.preventDefault()
    e.stopPropagation()
    const el = box.current
    const start = posAt(el, e.clientX, e.clientY)
    // Keep the grab point under the pointer: the pin's tip moves by what the pointer does.
    const offset = { x: place.mapPos.x - start.x, y: place.mapPos.y - start.y }
    let last: Pos | null = null
    const move = (ev: PointerEvent) => {
      const p = posAt(el, ev.clientX, ev.clientY)
      last = { x: Math.max(0, Math.min(1, p.x + offset.x)), y: Math.max(0, Math.min(1, p.y + offset.y)) }
      setMoving({ id: place.id, pos: last })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (last) { onMoved(place, place.mapPos); onSave(place, { mapPos: last }) }
      setMoving(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div ref={box} className={`location-map${here.mapImageId ? '' : ' sketch'}${placing ? ' placing' : ''}${dragOver ? ' dragover' : ''}${shift ? ' shift' : ''}`}
      style={{ aspectRatio: String(aspect) }}
      onClick={e => {
        if (placing) { const p = places.find(x => x.id === placing); if (p) { onMoved(p, p.mapPos); onSave(p, { mapPos: posAt(e.currentTarget, e.clientX, e.clientY) }) } props.onSelect(placing); return }
        onSelect(null)
      }}
      onDoubleClick={e => { if (!placing) onNewAt(posAt(e.currentTarget, e.clientX, e.clientY)) }}
      onContextMenu={e => { e.preventDefault(); onMapMenu(e.clientX, e.clientY) }}
      onDragOver={e => { if (trayDrag.id) { e.preventDefault(); setDragOver(true) } }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        setDragOver(false)
        const p = trayDrag.id && places.find(x => x.id === trayDrag.id)
        trayDrag.id = null
        if (!p) return
        e.preventDefault()
        onMoved(p, p.mapPos)
        onSave(p, { mapPos: posAt(e.currentTarget, e.clientX, e.clientY) })
        onSelect(p.id)
      }}>
      {url && <img className="location-map-image" src={url} alt="" draggable={false} />}
      {back}
      {places.filter(p => p.mapPos).map(p => {
        const pos = moving?.id === p.id ? moving.pos : p.mapPos!
        return <Pin key={p.id} place={p} pos={pos} prefix={here.keyPrefix} dup={isDuplicateKey(dups, p.key)} selected={selectedId === p.id}
          pcs={pinPcs(locations, pcs, p.id)} renaming={props.renamingId === p.id} onRenameEnd={props.onRenameEnd} onSave={onSave}
          onPointerDown={e => startMove(e, p)}
          onClick={e => { e.stopPropagation(); if (!placing) onSelect(p.id) }}
          onDoubleClick={e => { e.stopPropagation(); onOpen(p.id) }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); onMenu(p.id, e.clientX, e.clientY) }} />
      })}
      {placing && <span className="location-map-placing" style={{ position: 'absolute', right: 8, top: 8, zIndex: 3, background: 'var(--surface)', border: '1px solid var(--border)', padding: '2px 8px', fontSize: 12 }}>
        {places.find(p => p.id === placing)?.name}: click where it goes (Esc cancels)</span>}
    </div>
  )
}

/** A key as shown ("C3"), with a warning when another place on the map has it too. */
function KeyText({ place, prefix, dup }: { place: Location; prefix: string | undefined; dup: boolean }) {
  const label = keyLabel(place.key, prefix)
  return <>{dup && <WarningIcon icon="triangle-exclamation-point" text={`Two places have ${label}`} />}{label}</>
}

function Pin({ place, pos, prefix, dup, selected, pcs, renaming, onRenameEnd, onSave, ...handlers }: {
  place: Location
  pos: Pos
  prefix: string | undefined
  dup: boolean
  selected: boolean
  pcs: ReturnType<typeof pinPcs>
  renaming: boolean
  onRenameEnd: () => void
  onSave: (place: Location, patch: Partial<Location>) => void
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onPointerDown' | 'onClick' | 'onDoubleClick' | 'onContextMenu'>) {
  const xp = useEncounterXp()
  const party = useParty()
  const enc = useEncounterFacts(place.id, xp, party)
  const [dropping, setDropping] = useState(false)
  const label = keyLabel(place.key, prefix)
  return (
    <MapPin id={place.id} name={place.name || 'Unnamed location'} x={pos.x} y={pos.y} faceImageId={place.sceneImageId ?? place.mapImageId}
      faceText={label || (place.name.trim()[0] ?? '?').toUpperCase()} hidden={!place.revealed} selected={selected} droptarget={dropping}
      tabIndex={0} role="button" aria-label={`${label ? label + ' ' : ''}${place.name}`} title={!place.revealed ? 'Hidden from players' : undefined}
      keyText={label ? <span className="map-pin-key"><KeyText place={place} prefix={prefix} dup={dup} /></span> : undefined}
      label={renaming ? <InPlaceText value={place.name} autoEdit label="Name" onCommit={name => { if (name) onSave(place, { name }) }} onEditEnd={onRenameEnd} /> : undefined}
      badge={enc?.difficulty ? { color: enc.difficulty.color, title: `Encounter: level ${enc.level}, ${enc.difficulty.label}` } : enc ? { color: 'var(--muted)', title: enc.alone ? 'Skill challenge' : 'Encounter' } : undefined}
      pcs={pcs.length ? <PcChips pcs={pcs} draggable /> : null}
      onDragOver={e => { if (draggedPc.id) { e.preventDefault(); setDropping(true) } }}
      onDragLeave={() => setDropping(false)}
      onDrop={e => { setDropping(false); if (draggedPc.id) { e.preventDefault(); e.stopPropagation(); dropPc(place.id) } }}
      {...handlers} />
  )
}

/** The PC being dragged lands in a place. */
function dropPc(locationId: string) {
  const id = draggedPc.id
  draggedPc.id = null
  const pc = id && useCampaignStore.getState().playerCharacters.find(p => p.id === id)
  if (pc && pc.locationId !== locationId) void window.api.entity.save('player-character', { ...pc, locationId, updatedAt: new Date().toISOString() })
}

/** The places as a table: key, name, encounter (level and difficulty), treasure not yet found, the PCs there. */
function PlacesTable({ here, places, selectedId, onSelect, onOpen, onMenu, renamingId, onRenameEnd, onSave }: PlacesProps) {
  const xp = useEncounterXp()
  const party = useParty()
  const worth = useUnfoundWorth()
  const pcs = useActivePcs()
  const locations = useCampaignStore(s => s.locations)
  const dups = duplicateKeys(places)
  const [dropOn, setDropOn] = useState<string | null>(null)
  return (
    <div className="location-table" role="grid" aria-label="Places">
      <div className="sb-columns" role="row"><span>Key</span><span>Name</span><span>Encounter</span><span title="Not yet found">Treasure</span><span>PCs</span></div>
      {places.length === 0
        ? <div className="location-empty">No places</div>
        : <div className="striped-rows">
            {places.map(p => {
              const inside = locations.filter(l => l.parentId === p.id && !l.event).length
              const here_ = pinPcs(locations, pcs, p.id)
              return (
                <div key={p.id} role="row" tabIndex={0} data-id={p.id} aria-selected={selectedId === p.id}
                  className={`sb-list-row location-row${dropOn === p.id ? ' droptarget' : ''}`}
                  onClick={() => onSelect(p.id)} onDoubleClick={() => onOpen(p.id)}
                  onContextMenu={e => { e.preventDefault(); onMenu(p.id, e.clientX, e.clientY) }}
                  onDragOver={e => { if (draggedPc.id) { e.preventDefault(); setDropOn(p.id) } }}
                  onDragLeave={() => setDropOn(d => d === p.id ? null : d)}
                  onDrop={e => { setDropOn(null); if (draggedPc.id) { e.preventDefault(); dropPc(p.id) } }}>
                  <InPlaceText className="location-key" value={keyLabel(p.key, here.keyPrefix)} label="Key" title="Double click to change the key"
                    shown={<KeyText place={p} prefix={here.keyPrefix} dup={isDuplicateKey(dups, p.key)} />}
                    onCommit={text => onSave(p, { key: parseKey(text, here.keyPrefix) })} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {renamingId === p.id
                      ? <InPlaceText value={p.name} autoEdit label="Name" onCommit={name => { if (name) onSave(p, { name }) }} onEditEnd={onRenameEnd} />
                      : <span className="location-row-name">{p.name || 'Unnamed location'}</span>}
                    {inside > 0 && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · {inside} inside</span>}
                  </span>
                  <EncounterCell locationId={p.id} xp={xp} party={party} />
                  <span className="location-row-treasure" style={{ whiteSpace: 'nowrap', color: worth.get(p.id) ? undefined : 'var(--muted)' }}>{worthText(worth.get(p.id)) || '–'}</span>
                  <span className="party-chips-inline">{here_.length ? <PcChips pcs={here_} draggable /> : null}</span>
                </div>
              )
            })}
          </div>}
    </div>
  )
}
