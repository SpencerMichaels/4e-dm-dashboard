// A place's pin on a map (location-map.tsx): a round marker centred on the place's point, its face filling it, its key and
// name under it, the PCs' chips beside it. The Player window draws only its blank marker and chips (PlayerMap.tsx:
// no label, face, key, badge or hidden mark: place text is the DM's alone).

import { forwardRef, useEffect, useLayoutEffect, useState } from 'react'
import { rotatedSize, type MapView } from '@common/location-map'
import { compareKeys, markerCandidates, type LabelRequest, type Obstacle, type Placement } from '@common/label-placement'
import { useLabelPlacement, useLabelSizes } from '../shared/label-layout'
import { useImage } from '../../hooks/use-image'
import { Icon } from '../shared/Icon'
import './location-map.css'

/** Whose chips a pin shows: a PC there, or (`inside`) in a place inside it. */
export interface PinPc { id: string; name: string; color?: string; imageId?: string; inside: boolean; /** Where it is, by name (DM only). */ at?: string }

/** A PC's chip: its token, else its initial on its color. Draggable onto a pin (`onDragStart`). */
export function PcChip({ pc, title, onDragStart }: { pc: PinPc; title?: string; onDragStart?: (e: React.DragEvent) => void }) {
  const url = useImage(pc.imageId)
  return (
    <span className={`party-chip${pc.inside ? ' inside' : ''}`} draggable={!!onDragStart} onDragStart={onDragStart} data-pc={pc.id}
      title={title ?? pc.name} style={{ backgroundColor: pc.color ?? 'var(--muted)', ...(url && { backgroundImage: `url("${url}")` }) }}>
      {url ? '' : (pc.name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

/**
 * Whose NPC chips a pin shows: an NPC there now, or (`inside`) in a place inside it. `hidden`: unnoticed by players (an
 * ambush, DM side only); `dead`: greyed.
 */
export interface PinNpc { id: string; name: string; imageId?: string; inside: boolean; dead?: boolean; hidden?: boolean; /** Where it is, by name (DM only). */ at?: string }

/**
 * An NPC's chip: a rounded square (a PC's is round), its token, else its initial; after the PC chips. Dashed when in a
 * place inside the pin, greyed when dead, faded with an eye-off mark when hidden from players. Draggable onto a pin.
 */
export function NpcChip({ npc, title, onDragStart }: { npc: PinNpc; title?: string; onDragStart?: (e: React.DragEvent) => void }) {
  const url = useImage(npc.imageId)
  return (
    <span className={`party-chip npc-chip${npc.inside ? ' inside' : ''}${npc.dead ? ' dead' : ''}${npc.hidden ? ' hidden' : ''}`} draggable={!!onDragStart} onDragStart={onDragStart}
      data-npc={npc.id} title={title ?? npc.name} style={url ? { backgroundImage: `url("${url}")` } : undefined}>
      {url ? '' : (npc.name.trim()[0] ?? '?').toUpperCase()}
      {npc.hidden && <span className="npc-chip-hidden"><Icon name="eye-off" /></span>}
    </span>
  )
}

/** How far a pin's face zooms into the centre of its image, beyond just covering the circle. */
const FACE_ZOOM = 1.5

/** A face's background size: the image covering the circle (its shorter side across it), then zoomed in by FACE_ZOOM. */
function faceSize(size: { w: number; h: number } | null): string {
  const pct = FACE_ZOOM * 100
  if (!size) return `${pct}%`
  return size.w >= size.h ? `auto ${pct}%` : `${pct}% auto`
}

/** The marker's radius on screen (location-map.css: 36px across): connections start and end at its rim. */
export const MARKER_RADIUS = 18

export interface MapPinProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  id: string
  name: string
  /** Its centre (the place's point), in pixels of the map's box. */
  x: number
  y: number
  /** Its face: the place's banner, else its own map; without one, `faceText`. */
  faceImageId?: string
  faceText: string
  /** Its key, before its name (DM only). */
  keyText?: React.ReactNode
  /** Its key and name as text, the tooltip when its label is short or left out. */
  fullText?: string
  /** The label in place of the name (its name being typed). */
  label?: React.ReactNode
  /** Where its label goes (usePinLabels): its form and its box in the map's box; before it is placed, under the marker. */
  labelAt?: Placement
  /** Its encounter's difficulty color, a dot on the drop (DM only). */
  badge?: { color: string; title: string }
  /** Hidden from players (DM only): faded, grey, dashed, an eye-off mark. */
  hidden?: boolean
  selected?: boolean
  droptarget?: boolean
  pcs: React.ReactNode
}

export const MapPin = forwardRef<HTMLDivElement, MapPinProps>(function MapPin(
  { id, name, x, y, faceImageId, faceText, keyText, fullText, label, labelAt, badge, hidden, selected, droptarget, pcs, className, style, title, ...rest }, ref) {
  const url = useImage(faceImageId)
  const faceImage = useImageSize(url)
  const form = labelAt?.form ?? 'full'
  // Short or left out, the tooltip carries the whole label (and it shows in full on hover or focus).
  const tip = form === 'full' ? title : [fullText ?? name, title].filter(Boolean).join(' · ')
  // The label's box is in the map's; the pin's own box is its marker, its top left at (x - R, y - R).
  const at = labelAt && { left: labelAt.rect.x - (x - MARKER_RADIUS), top: labelAt.rect.y - (y - MARKER_RADIUS), transform: 'none' }
  return (
    <div ref={ref} {...rest} data-id={id} title={tip} className={`map-pin${selected ? ' selected' : ''}${hidden ? ' hidden-pin' : ''}${droptarget ? ' droptarget' : ''}${className ? ' ' + className : ''}`}
      style={{ left: x, top: y, ...style }}>
      <span className="map-pin-marker">
        {/* The centre of its image, zoomed in: the whole image shrunk into the circle is hard to make out. */}
        <span className="map-pin-face" style={url ? { backgroundImage: `url("${url}")`, backgroundSize: faceSize(faceImage), backgroundPosition: 'center' } : undefined}>{url ? '' : faceText}</span>
        {badge && <span className="map-pin-badge" title={badge.title} style={{ background: badge.color }} />}
        {hidden && <span className="map-pin-hidden" title="Hidden from players"><Icon name="eye-off" /></span>}
      </span>
      {pcs && <span className="map-pin-chips">{pcs}</span>}
      <span className={`map-pin-label ${form}`} data-label={id} data-form={form} style={at}>
        {keyText && <span className="map-pin-key" data-part="key">{keyText}</span>}
        <span className="map-pin-name" data-part="name">{label ?? name}</span>
      </span>
    </div>
  )
})

/** A pin to place a label for: its id, its marker's centre on the screen, how many PC chips it shows, its key (the order). */
export interface PinLabel { id: string; at: { x: number; y: number }; chips: number; key?: string; name: string; pinned?: boolean }

/** A label's padding (each side) and the gap between key and name (location-map.css `.map-pin-label`). */
const LABEL_PAD = 4, LABEL_GAP = 3

/** What a pin keeps labels off: its marker (with its badge and hidden mark), and its PCs' chips beside it. */
export function pinObstacles(p: PinLabel): Obstacle[] {
  const r = MARKER_RADIUS
  const out: Obstacle[] = [{ x: p.at.x - r - 1, y: p.at.y - r - 1, w: 2 * r + 2, h: 2 * r + 2, owner: p.id }]
  // The chips: 21px, overlapping by 5, from 11px right of the centre, 2px below the marker's top (`.map-pin-chips`).
  if (p.chips) out.push({ x: p.at.x + 11, y: p.at.y - r + 2, w: 21 + 16 * (p.chips - 1), h: 21 })
  return out
}

/**
 * Where each pin's label goes on a map (@common/label-placement): under its marker if that's free, else above, right,
 * left or off centre; crowded, the key alone; with no room even for that, none (the tooltip and a hover show it). Pins
 * claim places in key order (then name), so labels don't jump between renders. Recomputed on every render, from the
 * pins' screen positions at screen size, each label keeping its last place while that is still free (useLabelPlacement):
 * a pan moves none, and a zoom, a resize or a turn moves only those that must. `root` holds the labels.
 */
export function usePinLabels(root: () => HTMLElement | null | undefined, pins: readonly PinLabel[]): { placed: Map<string, Placement>; taken: Obstacle[] } {
  const sizes = useLabelSizes(root, '.map-pin-label[data-label]')
  const order = [...pins].sort((a, b) => compareKeys(a.key, b.key) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const obstacles = pins.flatMap(pinObstacles)
  const requests: LabelRequest[] = order.flatMap(p => {
    const s = sizes[p.id]
    if (!s) return []
    const key = s.parts.key ?? 0, name = s.parts.name ?? 0
    const full = { w: 2 * LABEL_PAD + key + (key && name ? LABEL_GAP : 0) + name, h: s.h }
    return [{ id: p.id, full, short: key ? { w: 2 * LABEL_PAD + key, h: s.h } : null, candidates: markerCandidates(p.at, MARKER_RADIUS), pinned: p.pinned }]
  })
  const placed = useLabelPlacement(requests, obstacles)
  const taken: Obstacle[] = [...obstacles.map(({ owner: _, ...o }) => o), ...[...placed.values()].filter(p => p.form !== 'none').map(p => p.rect)]
  return { placed, taken }
}

/** A sketch's size: a blank 4:3 canvas. */
export const SKETCH_SIZE = { w: 1200, h: 900 }

/** An image's natural size, once it has loaded (null before, or without one). */
export function useImageSize(url: string | null): { w: number; h: number } | null {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    setSize(null)
    if (!url) return
    let cancelled = false
    const img = new Image()
    img.onload = () => { if (!cancelled && img.naturalWidth && img.naturalHeight) setSize({ w: img.naturalWidth, h: img.naturalHeight }) }
    img.src = url
    return () => { cancelled = true }
  }, [url])
  return size
}

/** A map's box size in pixels, followed as it changes. */
export function useBoxSize(ref: React.RefObject<HTMLElement | null>): { w: number; h: number } | null {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize(s => s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/**
 * The map's image (or a blank sketch) as `view` shows it, turned by `rotation`: its turned box at the view's place and
 * scale, the image centred in it and turned (the arithmetic is in @common/location-map).
 */
export function MapImage({ url, size, rotation, view }: { url: string | null; size: { w: number; h: number }; rotation: number; view: MapView }) {
  const r = rotatedSize(size, rotation)
  return (
    <div className={`location-map-layer${url ? '' : ' sketch'}`} aria-hidden
      style={{ position: 'absolute', left: view.x, top: view.y, width: r.w * view.scale, height: r.h * view.scale, pointerEvents: 'none', ...(!url && { backgroundSize: `${32 * view.scale * 3}px ${32 * view.scale * 3}px` }) }}>
      {url && <img className="location-map-image" src={url} alt="" draggable={false}
        style={{ position: 'absolute', left: '50%', top: '50%', width: size.w * view.scale, height: size.h * view.scale, maxWidth: 'none', transform: `translate(-50%, -50%) rotate(${rotation}deg)` }} />}
    </div>
  )
}
