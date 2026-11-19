// A location's page, one level of the campaign's places at a time (location-tree.ts, location-map.ts): the place to
// read and run at the table. The campaign's top level is the same page (its name, the campaign's map, the top-level
// places). A banner (its image, the path of places holding it, its name; icons after the name: Show to players, Show map
// to players, map or table, The party is here, ⋯), then at the left the places in it, as pins on its map or as a table
// (location-map.tsx), and at the right one location at a time (location-pane.tsx): this one, or the place or event
// selected. No edit mode: text is edited in place by double click, pins move by Shift+drag, a menu (right click, or ⋯)
// holds the rest. Esc steps back one thing at a time: a field, a menu or dialog, a picker, Move pin, the selection.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { parentOf } from '@common/location-tree'
import { eventsIn, nextKey, nextKeyPrefix, partyPlaces, placesIn, readingOrder, renumberChanges, keyLabel } from '@common/location-map'
import { useCampaignStore } from '../../stores/campaign-store'
import { useUiStore } from '../../stores/ui-store'
import { useImage } from '../../hooks/use-image'
import { generateId } from '@common/utils/id'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { Modal } from '../shared/Modal'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { useLiveRecord } from '../treasure/treasure-data'
import { LocationPath, movePcs, useActivePcs } from './location-places'
import { PlacesBox, hasMap, usePlacesView, type Here, type Pos } from './location-map'
import { LocationPane, type PaneMode } from './location-pane'
import { Menu, type MenuItem } from './location-menus'
import '../creature/statblock.css'
import './location-map.css'

/** Sends the location to the Player window: its background and name. */
export function showLocation(location: Location) {
  void window.api.scene.set({ mode: 'story', locationId: location.id, backgroundImageId: location.sceneImageId, title: location.name })
}

/** Sends a map to the Player window (the campaign's for null): main shows only what players may see, and keeps it current. */
export function showMap(locationId: string | null) {
  void window.api.scene.set({ mode: 'story', mapOf: { locationId } })
}

const now = () => new Date().toISOString()
const saveLocation = (l: Location, patch: Partial<Location>) => window.api.entity.save('location', { ...l, ...patch, updatedAt: now() })

export function LocationEditor({ locationId, selectId }: { locationId?: string; selectId?: string }) {
  const stored = useCampaignStore(s => locationId ? s.locations.find(l => l.id === locationId) : undefined)
  if (locationId && !stored) return <div style={{ color: 'var(--muted)', padding: 'var(--space-6)' }}>This location no longer exists.</div>
  return stored ? <PlacePage stored={stored} selectId={selectId} /> : <TopPage selectId={selectId} />
}

/** The campaign's top level: its name and map, the top-level places. */
function TopPage({ selectId }: { selectId?: string }) {
  const campaign = useCampaignStore(s => s.campaign)
  const here: Here = { id: undefined, name: campaign?.name ?? 'Campaign', mapImageId: campaign?.mapImageId }
  return <LocationPage here={here} bannerImageId={campaign?.bannerImageId} selectId={selectId}
    onSaveHere={() => {}} onSetMap={patch => void window.api.campaign.update({ mapImageId: patch.mapImageId })} />
}

function PlacePage({ stored, selectId }: { stored: Location; selectId?: string }) {
  // Edits go on the latest version at once (a broadcast older than the last edit is ignored), so typing never jumps back.
  const [location, save] = useLiveRecord(stored, 'location')
  const locations = useCampaignStore(s => s.locations)
  const campaignName = useCampaignStore(s => s.campaign?.name)
  const parentId = parentOf(locations, location)
  const parent = parentId ? locations.find(l => l.id === parentId) : undefined
  const here: Here = {
    id: location.id, name: location.name, location, mapImageId: location.mapImageId, mapSketch: location.mapSketch, keyPrefix: location.keyPrefix,
    up: { id: parentId, name: parent?.name ?? campaignName ?? 'Campaign' },
  }
  // A new map gets a letter for its keys.
  const setMap = (patch: { mapImageId?: string; mapSketch?: boolean }) =>
    save({ ...patch, ...(!location.keyPrefix && (patch.mapImageId || patch.mapSketch) && { keyPrefix: nextKeyPrefix(locations, location.id, location.name) }) })
  return <LocationPage here={here} bannerImageId={location.sceneImageId} selectId={selectId} onSaveHere={save} onSetMap={setMap} />
}

type MenuState = { kind: 'place'; id: string; x: number; y: number } | { kind: 'page'; x: number; y: number; mapOnly?: boolean }

function LocationPage({ here, bannerImageId, selectId, onSaveHere, onSetMap }: {
  here: Here
  bannerImageId?: string
  selectId?: string
  onSaveHere: (patch: Partial<Location>) => void
  onSetMap: (patch: { mapImageId?: string; mapSketch?: boolean }) => void
}) {
  const locations = useCampaignStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const pcs = useActivePcs()
  const [view, toggleView] = usePlacesView()
  const places = useMemo(() => placesIn(locations, here.id), [locations, here.id])
  const events = useMemo(() => eventsIn(locations, here.id), [locations, here.id])
  const [selectedId, setSelectedId] = useState<string | null>(selectId ?? null)
  const selected = (selectedId && (places.find(l => l.id === selectedId) ?? events.find(l => l.id === selectedId))) || null
  const [mode, setMode] = useState<PaneMode>({ kind: 'here' })
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [placing, setPlacing] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renumbering, setRenumbering] = useState(false)
  const [deleting, setDeleting] = useState<Location | null>(null)
  const [shift, setShift] = useState(false)
  // Pin moves to undo (Ctrl+Z): the place and where it was.
  const undo = useRef<{ id: string; pos: Pos | undefined }[]>([])
  const content = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLDivElement>(null)
  const isEvent = !!here.location?.event
  const map = hasMap(here)
  const table = !map || view === 'table'

  const select = (id: string | null) => { setSelectedId(id); if (id) setMode({ kind: 'here' }) }
  const open = (id: string) => setView({ type: 'location', locationId: id })
  const back = () => here.up && setView({ type: 'location', locationId: here.up.id, selectId: here.id })
  const latest = (id: string) => useCampaignStore.getState().locations.find(l => l.id === id)
  const create = async (patch: Partial<Location>) => {
    const l: Location = { id: generateId(), name: patch.event ? 'New Event' : 'New Location', description: '', tags: [], createdAt: now(), updatedAt: now(), ...(here.id && { parentId: here.id }), ...patch }
    await window.api.entity.save('location', l as unknown as Record<string, unknown>)
    setSelectedId(l.id)
    setMode({ kind: 'here' })
    setRenamingId(l.id)
  }
  const newAt = (pos: Pos) => void create({ key: nextKey(places), mapPos: pos })
  const newPlace = () => void create({ key: nextKey(places) })
  const newEvent = () => void create({ event: true })
  const moved = (place: Location, pos: Pos | undefined) => { undo.current.push({ id: place.id, pos }); setPlacing(null) }
  const partyHere = () => here.id && void movePcs(pcs.map(pc => pc.id), here.id)
  const pickImage = async (field: 'sceneImageId') => { const id = await window.api.image.importDialog(); if (id) onSaveHere({ [field]: id }) }
  const pickMap = async () => { const id = await window.api.image.importDialog(); if (id) onSetMap({ mapImageId: id, mapSketch: undefined }) }

  // Where a new place's name is typed: its row in the table, its pin on the map, else its summary.
  const renamingAt = (() => {
    const l = renamingId ? latest(renamingId) : undefined
    if (!l) return null
    if (l.event) return 'summary'
    return table ? 'row' : l.mapPos ? 'pin' : 'summary'
  })()

  // The page's keys: Esc steps back (Move pin, a picker or stat block, the selection), Enter opens the selected place,
  // Ctrl+Z puts the last pin move back, the context menu key (or Shift+F10) opens a focused place's menu.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (e.key === 'Shift') setShift(true)
    if (menu || renumbering || deleting) return
    const t = e.target as HTMLElement
    const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable
    if (e.key === 'Escape') {
      if (typing && !t.closest('.location-picker')) return
      if (placing) setPlacing(null)
      else if (mode.kind !== 'here') setMode({ kind: 'here' })
      else if (selectedId) setSelectedId(null)
      else return
      e.preventDefault()
      return
    }
    if (typing) return
    const focused = t.closest?.('.location-page [data-id]') as HTMLElement | null
    if (e.key === 'Enter' && !t.closest('button, a')) {
      const id = focused?.dataset.id ?? selectedId
      if (id) { e.preventDefault(); open(id) }
    } else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const last = undo.current.pop()
      const l = last && latest(last.id)
      if (l) { e.preventDefault(); void saveLocation(l, { mapPos: last!.pos }) }
    } else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && focused?.dataset.id) {
      e.preventDefault()
      const r = focused.getBoundingClientRect()
      setMenu({ kind: 'place', id: focused.dataset.id, x: r.left + r.width / 2, y: r.bottom })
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

  const placeMenu = (id: string): MenuItem[] => {
    const l = latest(id)
    if (!l) return []
    const away = pcs.filter(pc => pc.locationId !== id)
    const where = (pc: typeof pcs[number]) => locations.find(x => x.id === pc.locationId)?.name
    return [
      { label: `Open ${l.name || 'it'}`, icon: 'square-arrow-up-right-exit', hint: 'Enter', onSelect: () => open(id) },
      ...(!l.event && away.length ? [{
        label: 'Move PCs', icon: 'users', title: 'Double click: all PCs', onDoubleClick: () => void movePcs(pcs.map(pc => pc.id), id),
        submenu: [
          { label: 'All PCs', icon: 'users', onSelect: () => void movePcs(pcs.map(pc => pc.id), id) },
          ...away.map((pc, i): MenuItem => ({ label: pc.name || '?', dot: pc.color ?? 'var(--muted)', hint: where(pc) ? `in ${where(pc)}` : undefined, separated: i === 0, onSelect: () => void movePcs([pc.id], id) })),
        ],
      } as MenuItem] : []),
      ...(!l.event ? [{ label: l.revealed ? 'Hide from players' : 'Show to players', icon: l.revealed ? 'eye-off' : 'eye', separated: true, onSelect: () => void saveLocation(l, { revealed: l.revealed ? undefined : true }) } as MenuItem] : []),
      ...(!l.event && l.mapPos && map && !table ? [{ label: 'Move pin', icon: 'move', hint: 'Shift+drag', onSelect: () => { select(id); setPlacing(id) } } as MenuItem] : []),
      ...(!l.event && l.mapPos ? [{ label: 'Remove from map', icon: 'map-pin-off', onSelect: () => { undo.current.push({ id, pos: l.mapPos }); void saveLocation(l, { mapPos: undefined }) } } as MenuItem] : []),
      { label: 'Delete', icon: 'trash', danger: true, separated: true, onSelect: () => setDeleting(l) },
    ]
  }
  const pageMenu = (mapOnly?: boolean): MenuItem[] => [
    ...(!mapOnly && here.location ? [
      { label: bannerImageId ? 'Replace banner' : 'Add banner', icon: 'image', title: 'Its banner, also the Player window\'s background', onSelect: () => void pickImage('sceneImageId') },
      ...(bannerImageId ? [{ label: 'Remove banner', icon: 'image-off', onSelect: () => onSaveHere({ sceneImageId: undefined }) }] : []),
    ] : []),
    ...(!isEvent ? [
      { label: here.mapImageId ? 'Replace map' : 'Add map', icon: 'map', title: 'A map of this place, seen from above: its places are pins on it', separated: !mapOnly && !!here.location, onSelect: () => void pickMap() },
      ...(map ? [{ label: 'Remove map', icon: 'image-off', onSelect: () => onSetMap({ mapImageId: undefined, mapSketch: undefined }) }] : []),
      ...(map ? [{ label: 'Renumber', icon: 'hash', title: 'Number the places on the map in reading order', onSelect: () => setRenumbering(true) }] : []),
    ] : []),
  ]

  const deletingInside = deleting ? locations.filter(l => l.parentId === deleting.id).length : 0
  const paneProps = {
    here, selected, mode, onMode: setMode, onSelect: select, onOpen: open, onSave: saveLocation, onSaveHere, onNewEvent: newEvent,
    renamingId: renamingAt === 'summary' ? renamingId : null, onRenameEnd: () => setRenamingId(null),
  }
  return (
    // The banner stays put, reaching the window's edges (the main area neither pads nor scrolls this page,
    // AppShell.module.css); the columns under it scroll, and an image banner shrinks as it does.
    <div className="location-page" style={{ height: '100%', padding: 'var(--space-6) var(--space-6) 0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <LocationBanner here={here} imageId={bannerImageId} scrollers={[content, side]} onRename={name => onSaveHere({ name })} table={table} onToggleView={toggleView}
        onPartyHere={partyHere} onMenu={(x, y) => setMenu({ kind: 'page', x, y })} />
      <div className="location-body" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 'var(--space-3)', paddingTop: 'var(--space-3)', paddingBottom: 'var(--space-6)' }}>
        {isEvent
          ? <div ref={content} className="location-main location-side" style={{ flex: '0 1 640px', minWidth: 0, overflowY: 'auto', scrollbarGutter: 'stable', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <LocationPane {...paneProps} />
            </div>
          : <>
              {/* Room for its scrollbar always, so a growing list doesn't shift it. */}
              <div ref={content} className="location-main" style={{ flex: '1 1 420px', minWidth: 0, overflowY: 'auto', scrollbarGutter: 'stable' }}>
                <PlacesBox here={here} places={places} view={view} selectedId={selectedId} onSelect={select} onOpen={open}
                  onMenu={(id, x, y) => { select(id); setMenu({ kind: 'place', id, x, y }) }} onMapMenu={(x, y) => setMenu({ kind: 'page', x, y, mapOnly: true })}
                  placing={placing} renamingId={renamingAt === 'row' || renamingAt === 'pin' ? renamingId : null} onRenameEnd={() => setRenamingId(null)}
                  onSave={(l, patch) => void saveLocation(latest(l.id) ?? l, patch)} onMoved={moved} onNewAt={newAt} onNewPlace={newPlace}
                  onSetMap={onSetMap} canSketch={!!here.location} shift={shift} onBack={here.up ? back : undefined} />
              </div>
              <div ref={side} className="location-side" style={{ flex: '0 1 520px', minWidth: 360, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <LocationPane {...paneProps} />
              </div>
            </>}
      </div>
      {menu && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label={menu.kind === 'place' ? 'Place' : 'Location'}
        items={menu.kind === 'place' ? placeMenu(menu.id) : pageMenu(menu.mapOnly)} />}
      {renumbering && <RenumberDialog places={places} prefix={here.keyPrefix} onClose={() => setRenumbering(false)} />}
      {deleting && (
        <ConfirmDialog
          message={`Delete "${deleting.name}"? This cannot be undone.${deletingInside ? ` The ${deletingInside === 1 ? 'place' : `${deletingInside} places`} inside it move to ${here.name}.` : ''}`}
          onConfirm={async () => { await window.api.entity.delete('location', deleting.id); if (selectedId === deleting.id) setSelectedId(null); setDeleting(null) }}
          onCancel={() => setDeleting(null)} />
      )}
    </div>
  )
}

/** Renumber: what would change (the map's places in reading order), then Renumber. */
function RenumberDialog({ places, prefix, onClose }: { places: Location[]; prefix: string | undefined; onClose: () => void }) {
  const changes = renumberChanges(places)
  const placed = new Set(readingOrder(places.filter(p => p.mapPos)).map(p => p.id))
  const apply = async () => {
    for (const c of changes) await saveLocation(c.place, { key: c.to })
    onClose()
  }
  return (
    <Modal title={`Renumber${prefix ? ` ${prefix}` : ''} keys`} onClose={onClose} maxWidth={440} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      {changes.length > 0 && <button className="btn btn-primary location-renumber-apply" autoFocus onClick={() => void apply()}>Renumber</button>}
    </>}>
      {changes.length
        ? <div className="location-renumber">
            <p style={{ margin: 0 }}>In reading order, top to bottom, left to right:</p>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {changes.map(c => <li key={c.place.id}>{keyLabel(c.from, prefix) || '–'} → <b>{keyLabel(c.to, prefix)}</b> {c.place.name}{placed.has(c.place.id) ? '' : <span style={{ color: 'var(--muted)' }}> (not on the map)</span>}</li>)}
            </ul>
          </div>
        : <p style={{ margin: 0 }}>The keys already run in reading order.</p>}
    </Modal>
  )
}

// An image banner scrolled down to this height or less is a bar: a dark overlay with the name and its icons on one line.
const BANNER_BAR = 64
// The least an image banner shrinks to as the page scrolls.
const BANNER_MIN = 32
const BANNER_HEIGHT = 180

/**
 * How much an image banner of `height` has shrunk as the more scrolled of `scrollers` (the columns under it) scrolled: as much as it scrolled,
 * down to BANNER_MIN, and back as it scrolls up. The scroller grows by what the banner gives up, which takes as much off
 * how far it can scroll; so the banner gives up at most half the overflow it had at full height, and the bottom of the
 * column is still reached at a scroll position that keeps the banner where it is (no shrinking and growing back there).
 * With no overflow nothing changes. The overflow is measured against the banner's height as laid out, so it holds while
 * a render is pending; content that changes size is caught up on the next scroll (the browser clamps one gone too far).
 */
function useScrollShrink(banner: React.RefObject<HTMLDivElement | null>, scrollers: React.RefObject<HTMLDivElement | null>[], height: number, active: boolean): number {
  const [shrink, setShrink] = useState(0)
  useEffect(() => {
    const els = scrollers.map(s => s.current).filter((el): el is HTMLDivElement => !!el)
    if (!els.length || !active) { setShrink(0); return }
    // Either column (the places, the pane) shrinks it, the more scrolled one.
    const update = () => {
      const given = banner.current ? height - banner.current.getBoundingClientRect().height : 0
      setShrink(Math.max(0, ...els.map(el => Math.min(Math.round(el.scrollTop), height - BANNER_MIN, Math.floor((el.scrollHeight - el.clientHeight + given) / 2)))))
    }
    update()
    for (const el of els) el.addEventListener('scroll', update, { passive: true })
    return () => { for (const el of els) el.removeEventListener('scroll', update) }
  }, [height, active])
  return shrink
}

/** Where the party is: here, in one place, or split (and where), with each PC's place in the tooltip. */
function PartyMark({ here }: { here: Here }) {
  const locations = useCampaignStore(s => s.locations)
  const pcs = useActivePcs()
  const at = partyPlaces(locations, pcs)
  if (!at.length) return null
  const name = (id: string) => locations.find(l => l.id === id)?.name ?? '?'
  const text = at.length === 1 ? (at[0] === here.id ? 'The party is here' : `Party: ${name(at[0])}`) : `Party split: ${at.map(name).join(', ')}`
  const title = pcs.map(pc => `${pc.name || '?'}: ${pc.locationId && locations.some(l => l.id === pc.locationId) ? name(pc.locationId) : 'nowhere'}`).join('\n')
  return <span className="location-party-mark" title={title}><Icon name="users" />{text}</span>
}

/**
 * The banner: its image (also the Player window's background) about 180px tall with the path and the name over a dark
 * gradient at its foot, or a plain name bar without one. Double click the name to rename. Icons, same size, right after
 * the name: Show to players, Show map to players and map or table (with a map), The party is here, ⋯ (images, the map,
 * Renumber; also on a right click). Where the party is, at the right. An image banner shrinks as the column under it
 * scrolls (useScrollShrink), a bar from BANNER_BAR down; its width never changes.
 */
function LocationBanner({ here, imageId, scrollers, onRename, table, onToggleView, onPartyHere, onMenu }: {
  here: Here
  imageId?: string
  scrollers: React.RefObject<HTMLDivElement | null>[]
  onRename: (name: string) => void
  table: boolean
  onToggleView: () => void
  onPartyHere: () => void
  onMenu: (x: number, y: number) => void
}) {
  const url = useImage(imageId)
  const ref = useRef<HTMLDivElement>(null)
  const shrink = useScrollShrink(ref, scrollers, BANNER_HEIGHT, !!url)
  const location = here.location
  const map = hasMap(here) && !location?.event
  const name = location
    ? <InPlaceText className="sb-name location-name" value={location.name} label="Location name" title="Double click to rename" placeholder="Unnamed location"
        onCommit={n => { if (n) onRename(n) }} style={url ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } : undefined} />
    : <span className="sb-name location-name">{here.name}</span>
  // An event says so before its name.
  const eventMark = location?.event && <span className="location-event-mark" title="An event: something that happens in the place holding it" style={{ display: 'inline-flex', flexShrink: 0 }}><Icon name="zap" label="Event" /></span>
  const icons = (
    <span className="sb-header-actions location-banner-icons" style={url ? { margin: 0, flexShrink: 0, fontFamily: 'var(--font-ui)', textShadow: 'none', filter: 'drop-shadow(0 1px 2px var(--overlay))' } : undefined}>
      {location && <button className="sb-icon-btn location-show" onClick={() => showLocation(location)} aria-label="Show to players"
        title="Show this location on the Player window (its banner and name)"><Icon name="eye" /></button>}
      {map && <button className="sb-icon-btn location-show-map" onClick={() => showMap(here.id ?? null)} aria-label="Show map to players"
        title="Show the map on the Player window (revealed places and the PCs only)"><Icon name="monitor" /></button>}
      {map && <button className="sb-icon-btn location-view-toggle" onClick={onToggleView} aria-label={table ? 'Show the map' : 'Show as a table'}
        title={table ? 'Show the map' : 'Show the places as a table'}><Icon name={table ? 'map' : 'table'} /></button>}
      {location && !location.event && <button className="sb-icon-btn location-party-here" onClick={onPartyHere} aria-label="The party is here"
        title={`The party is here: move every active PC to ${location.name}`}><Icon name="users" /></button>}
      <button className="sb-icon-btn location-more" aria-label="More" aria-haspopup="menu" title="Images, the map, keys"
        onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4) }}><Icon name="ellipsis" /></button>
    </span>
  )
  const contextMenu = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a, button, [contenteditable]')) return; e.preventDefault(); onMenu(e.clientX, e.clientY) }
  if (!url) return (
    <div className="stat-block-4e location-banner" style={{ flexShrink: 0 }} onContextMenu={contextMenu}>
      <div className="sb-header" style={{ gap: 6 }}>{location && <LocationPath location={location} style={{ opacity: 0.75 }} />}{eventMark}{name}{icons}<PartyMark here={here} /></div>
    </div>
  )
  const shown = BANNER_HEIGHT - shrink
  const bar = shown <= BANNER_BAR
  const bleed = 'var(--space-6)'
  return (
    <div ref={ref} className="stat-block-4e location-banner" onContextMenu={contextMenu} style={{ position: 'relative', flexShrink: 0, height: shown, overflow: 'hidden', margin: `calc(-1 * ${bleed}) calc(-1 * ${bleed}) 0`, border: 'none', borderRadius: 0, background: `center / cover no-repeat url("${url}")` }}>
      <div style={{ position: 'absolute', inset: 0, background: bar ? 'var(--overlay)' : 'linear-gradient(to bottom, transparent 40%, var(--overlay))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: bar ? 0 : 8, top: bar ? 0 : undefined, display: 'flex', alignItems: bar ? 'center' : 'flex-start', color: 'var(--on-dark)', fontFamily: 'var(--font-display)', fontSize: bar ? 'var(--font-size-lg)' : 'var(--font-size-2xl)', fontWeight: 600, textShadow: '0 1px 3px var(--overlay)', whiteSpace: 'nowrap', overflow: 'hidden', flexDirection: bar ? 'row' : 'column', gap: bar ? 6 : 0, justifyContent: bar ? undefined : 'flex-end' }}>
        {location && <LocationPath location={location} style={{ flexWrap: 'nowrap' }} />}
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, width: '100%' }}>{eventMark}{name}{icons}<PartyMark here={here} /></span>
      </div>
    </div>
  )
}
