import { useState, useEffect, useRef, useCallback } from 'react'
import type { MapData, MapPin, Location } from '@common/types'
import { Icon } from '../shared/Icon'
import { withAlpha } from '../../utils/color'
import { useCampaignStore } from '../../stores/campaign-store'
import { useCampaignActions } from '../../hooks/use-campaign'
import { useUiStore } from '../../stores/ui-store'
import { useImage } from '../../hooks/use-image'
import { generateId } from '@common/utils/id'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { BackgroundImagePicker } from '../shared/BackgroundImagePicker'
import { LocationPreview, showLocation } from './LocationEditor'
import { LocationRows, type LocationSelection } from './location-rows'

interface Props {
  mapId?: string
}

export function MapEditor({ mapId }: Props) {
  const [map, setMap] = useState<MapData | null>(null)
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null)
  const [selectedLocation, setSelectedLocation] = useState<Location | null>(null)
  const [pendingDeletePinId, setPendingDeletePinId] = useState<string | null>(null)
  const mapImageRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const locationNameRef = useRef<HTMLInputElement>(null)
  // Pan/zoom state
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  // Interaction state: 'idle' | 'panning' | 'dragging-pin'
  const interaction = useRef<'idle' | 'panning' | 'dragging-pin'>('idle')
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 })
  const dragPinId = useRef<string | null>(null)
  const dragMoved = useRef(false)
  const DRAG_THRESHOLD = 4
  const { saveEntity, createLocation } = useCampaignActions()
  const { setView } = useUiStore()
  const locations = useCampaignStore(s => s.locations)

  const mapImageUrl = useImage(map?.imageId)

  // Load map data
  useEffect(() => {
    if (!mapId) return
    window.api.entity.get('map', mapId).then((m: MapData | null) => {
      if (m) setMap(m)
    })
  }, [mapId])

  // Load selected pin's location
  useEffect(() => {
    if (!selectedPinId || !map) { setSelectedLocation(null); return }
    const pin = map.pins.find(p => p.id === selectedPinId)
    if (!pin?.linkedEntityId) { setSelectedLocation(null); return }
    window.api.entity.get('location', pin.linkedEntityId).then((loc: Location | null) => {
      setSelectedLocation(loc)
      // Focus name field when opening sidebar for a new pin
      setTimeout(() => locationNameRef.current?.focus(), 50)
    })
  }, [selectedPinId, map])

  const saveMap = useCallback(async (updated: MapData) => {
    const toSave = { ...updated, updatedAt: new Date().toISOString() }
    setMap(toSave)
    await saveEntity('map', toSave)
  }, [saveEntity])

  const saveLocation = useCallback(async (updated: Location) => {
    const toSave = { ...updated, updatedAt: new Date().toISOString() }
    setSelectedLocation(toSave)
    await saveEntity('location', toSave)
  }, [saveEntity])

  // ── Pan/zoom/drag handlers ─────────────────────────────────────────────────

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault()
    const delta = e.deltaY > 0 ? 0.9 : 1.1
    setZoom(z => Math.min(10, Math.max(0.2, z * delta)))
  }, [])

  /** Convert screen coordinates to normalized map coordinates (0–1). */
  const screenToMap = useCallback((clientX: number, clientY: number): { x: number; y: number } | null => {
    if (!mapImageRef.current) return null
    const rect = mapImageRef.current.getBoundingClientRect()
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height }
  }, [])

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    dragMoved.current = false
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }

    // Check if the pointer is on a pin — if so, start dragging the pin
    const pinEl = (e.target as HTMLElement).closest('[data-pin-id]')
    if (pinEl && e.button === 0) {
      interaction.current = 'dragging-pin'
      dragPinId.current = (pinEl as HTMLElement).dataset.pinId!
    } else {
      interaction.current = 'panning'
    }
    viewportRef.current?.setPointerCapture(e.pointerId)
  }, [pan])

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (interaction.current === 'idle') return
    const dx = e.clientX - dragStart.current.x
    const dy = e.clientY - dragStart.current.y
    if (!dragMoved.current && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return
    dragMoved.current = true

    if (interaction.current === 'panning') {
      setPan({ x: dragStart.current.panX + dx, y: dragStart.current.panY + dy })
    } else if (interaction.current === 'dragging-pin' && map && dragPinId.current) {
      const pos = screenToMap(e.clientX, e.clientY)
      if (!pos) return
      const clamped = { x: Math.max(0, Math.min(1, pos.x)), y: Math.max(0, Math.min(1, pos.y)) }
      setMap(prev => prev ? {
        ...prev,
        pins: prev.pins.map(p => p.id === dragPinId.current ? { ...p, x: clamped.x, y: clamped.y } : p),
      } : prev)
    }
  }, [map, screenToMap])

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    const wasInteraction = interaction.current
    const wasDragPin = dragPinId.current
    interaction.current = 'idle'
    dragPinId.current = null
    viewportRef.current?.releasePointerCapture(e.pointerId)

    if (wasInteraction === 'dragging-pin' && dragMoved.current && map && wasDragPin) {
      // Save the pin's new position
      saveMap(map)
    }
    if (wasInteraction === 'dragging-pin' && !dragMoved.current && wasDragPin) {
      // Click (no drag) on a pin = select/deselect
      setSelectedPinId(prev => prev === wasDragPin ? null : wasDragPin)
    }
  }, [map, saveMap])

  // Double-click on empty map area to create a new pin
  const handleDoubleClick = useCallback(async (e: React.MouseEvent) => {
    if (!map) return
    if ((e.target as HTMLElement).closest('[data-pin-id]')) return
    const pos = screenToMap(e.clientX, e.clientY)
    if (!pos) return

    const loc = await createLocation('New Location')
    const pin: MapPin = {
      id: generateId(),
      x: pos.x, y: pos.y,
      label: loc.name,
      linkedEntityType: 'location',
      linkedEntityId: loc.id,
    }
    const updated = { ...map, pins: [...map.pins, pin] }
    await saveMap(updated)
    setSelectedPinId(pin.id)
  }, [map, createLocation, saveMap, screenToMap])

  // Delete a pin (and optionally its linked location)
  const handleDeletePin = useCallback(async (pinId: string) => {
    if (!map) return
    const pin = map.pins.find(p => p.id === pinId)
    const updated = { ...map, pins: map.pins.filter(p => p.id !== pinId) }
    await saveMap(updated)
    if (pin?.linkedEntityId) {
      await window.api.entity.delete('location', pin.linkedEntityId)
    }
    if (selectedPinId === pinId) {
      setSelectedPinId(null)
      setSelectedLocation(null)
    }
  }, [map, selectedPinId, saveMap])

  // Update pin label when location name changes
  const handleLocationNameChange = useCallback(async (name: string) => {
    if (!selectedLocation || !map || !selectedPinId) return
    await saveLocation({ ...selectedLocation, name })
    // Sync pin label
    const updated = {
      ...map,
      pins: map.pins.map(p => p.id === selectedPinId ? { ...p, label: name } : p),
    }
    await saveMap(updated)
  }, [selectedLocation, map, selectedPinId, saveLocation, saveMap])

  // Delete key removes selected pin
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        // Don't delete if focus is in an input/textarea
        const tag = (e.target as HTMLElement).tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
        if (selectedPinId) {
          setPendingDeletePinId(selectedPinId)
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [selectedPinId])

  if (!map) {
    return <div style={{ padding: 'var(--space-4)', color: 'var(--muted)' }}>Loading map...</div>
  }

  const selectedPin = map.pins.find(p => p.id === selectedPinId)
  const sidebarOpen = !!selectedPinId

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'hidden' }}>
      {/* Map header: name — floats at top */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20,
        display: 'flex', alignItems: 'center', gap: 'var(--space-3)',
        padding: 'var(--space-2) var(--space-4)',
        background: 'var(--background)',
        borderBottom: '1px solid var(--border)',
      }}>
        <input
          ref={nameInputRef}
          value={map.name}
          onChange={e => saveMap({ ...map, name: e.target.value })}
          placeholder="Map name"
          style={{
            flex: 1, fontSize: 'var(--font-size-xl)', fontWeight: 700,
            background: 'transparent', border: 'none', color: 'var(--text)',
            padding: 'var(--space-1) 0',
          }}
        />
        <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--muted)' }}>
          {map.pins.length} pin{map.pins.length !== 1 ? 's' : ''}
          {zoom !== 1 && ` · ${Math.round(zoom * 100)}%`}
        </span>
      </div>

      {/* Map viewport — fills entire area, handles pan/zoom */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={e => e.preventDefault()}
        style={{
          position: 'absolute', inset: 0,
          paddingTop: 44,  // header height
          overflow: 'hidden',
          background: 'var(--background)',
          cursor: interaction.current === 'panning' ? 'grabbing'
            : interaction.current === 'dragging-pin' ? 'grabbing'
            : 'grab',
        }}
      >
        <div style={{
          width: '100%', height: '100%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div
            ref={mapImageRef}
            style={{
              position: 'relative',
              lineHeight: 0,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            {mapImageUrl ? (
              <img
                src={mapImageUrl}
                alt={map.name}
                draggable={false}
                style={{ maxWidth: '80vw', maxHeight: '80vh', objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <div style={{
                width: 600, height: 400,
                background: 'var(--surface-raised)',
                border: '2px dashed var(--border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--muted)',
              }}>
                Loading map image...
              </div>
            )}

            {/* Pin markers — scale inversely so they stay a constant screen size */}
            {map.pins.map(pin => {
              const isSelected = pin.id === selectedPinId
              return (
                <div
                  key={pin.id}
                  data-pin-id={pin.id}
                  title={pin.label}
                  style={{
                    position: 'absolute',
                    left: `${pin.x * 100}%`,
                    top: `${pin.y * 100}%`,
                    transform: `translate(-50%, -100%) scale(${1 / zoom})`,
                    transformOrigin: 'bottom center',
                    cursor: 'pointer',
                    fontSize: 24,
                    filter: isSelected ? `drop-shadow(0 0 6px ${withAlpha('var(--accent)', 0.8)})` : 'drop-shadow(0 1px 2px var(--overlay))',
                    transition: 'filter 0.15s',
                    zIndex: isSelected ? 10 : 1,
                  }}
                >
                  <Icon name="map-pin" size={24} fill="var(--danger)" color="var(--on-dark)" strokeWidth={1.5} style={{ display: 'block' }} />
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    whiteSpace: 'nowrap',
                    fontSize: 10,
                    fontWeight: 600,
                    color: 'var(--on-dark)',
                    textShadow: '0 1px 3px var(--overlay), 0 0 6px var(--overlay)',
                    pointerEvents: 'none',
                    marginTop: 2,
                  }}>
                    {pin.label}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Right sidebar: floats over the map */}
      {sidebarOpen && selectedLocation && (
        <div style={{
          position: 'absolute', top: 44, right: 0, bottom: 0, zIndex: 30,
          boxShadow: 'var(--shadow-md)',
        }}>
          <LocationSidebar
            location={selectedLocation}
            locationNameRef={locationNameRef}
            onNameChange={handleLocationNameChange}
            onSave={saveLocation}
            onFullscreen={() => setView({ type: 'location', locationId: selectedLocation.id })}
            onDelete={() => setPendingDeletePinId(selectedPinId!)}
            onClose={() => setSelectedPinId(null)}
          />
        </div>
      )}

      {pendingDeletePinId && (() => {
        const pin = map?.pins.find(p => p.id === pendingDeletePinId)
        return (
          <ConfirmDialog
            message={`Delete Location "${pin?.label || 'this location'}"? This cannot be undone.`}
            onConfirm={() => {
              handleDeletePin(pendingDeletePinId)
              setPendingDeletePinId(null)
            }}
            onCancel={() => setPendingDeletePinId(null)}
          />
        )
      })()}
    </div>
  )
}

// ─── Location Sidebar ───────────────────────────────────────────────────────

/**
 * The selected pin's location, as the location page's card: the name with Show to players and Open the page in its
 * header, its list on the same rows (click previews below the list), and its background. Adding happens on the
 * location page (its selector tabs need the room), so the empty list points there.
 */
function LocationSidebar({ location, locationNameRef, onNameChange, onSave, onFullscreen, onDelete, onClose }: {
  location: Location
  locationNameRef: React.RefObject<HTMLInputElement | null>
  onNameChange: (name: string) => void
  onSave: (loc: Location) => void
  onFullscreen: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const [selection, setSelection] = useState<LocationSelection>(null)
  const latest = useRef(location)
  latest.current = location
  const onLocation = (patch: Partial<Location>) => onSave({ ...latest.current, ...patch })

  return (
    <div className="stat-block-4e location-sidebar" style={{
      width: 520, height: '100%',
      display: 'flex', flexDirection: 'column',
      borderLeft: '1px solid var(--border)', background: 'var(--surface)',
      overflow: 'hidden', fontSize: 12, lineHeight: 1.5,
    }}>
      <div className="sb-header" style={{ gap: 6, flexShrink: 0 }}>
        <input ref={locationNameRef} className="ghost sb-name" value={location.name} onChange={e => onNameChange(e.target.value)}
          placeholder="Location Name" aria-label="Location name"
          style={{ color: 'inherit', width: 'auto', fieldSizing: 'content' } as React.CSSProperties} />
        <span className="sb-header-actions">
          <button className="sb-icon-btn" onClick={() => showLocation(location)} aria-label="Show to players"
            title="Show this location on the Player window (its background and name)"><Icon name="eye" /></button>
          <button className="sb-icon-btn" onClick={onFullscreen} aria-label="Open the location page"
            title="Open the location page (to add encounters, traps, skill challenges and treasure)"><Icon name="square-arrow-up-right-exit" /></button>
        </span>
        <button onClick={onClose} aria-label="Close" title="Close"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 2, display: 'inline-flex' }}><Icon name="x" /></button>
      </div>
      <div style={{ flex: '0 1 auto', maxHeight: '45%', overflowX: 'hidden', overflowY: 'auto' }}>
        <LocationRows location={location} onLocation={onLocation} selection={selection} onSelect={setSelection}
          empty="Nothing here yet: open the location page to add encounters, traps, and skill challenges" />
      </div>
      <div className="location-preview" style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--sb-separator)' }}>
        <LocationPreview location={location} onLocation={onLocation} selection={selection} />
      </div>
      <div style={{
        padding: '4px var(--space-2)', borderTop: '1px solid var(--sb-separator)',
        display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexShrink: 0, fontSize: 'var(--font-size-xs)',
      }}>
        <BackgroundImagePicker imageId={location.sceneImageId} onChange={id => onLocation({ sceneImageId: id })} />
        <span style={{ flex: 1 }} />
        <button className="btn btn-sm btn-danger" onClick={onDelete}>Delete Pin & Location</button>
      </div>
    </div>
  )
}
