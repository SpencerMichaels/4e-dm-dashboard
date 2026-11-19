// A place's pin on a map (location-map.tsx): a round marker centred on the place's point, its face filling it, its key
// and name under it, the PCs' chips beside it. Also drawn by the Player window, which leaves out what players don't see
// (keys, encounter badges, hidden marks).

import { forwardRef, useEffect, useLayoutEffect, useState } from 'react'
import { rotatedSize, type MapView } from '@common/location-map'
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
  /** The label in place of the name (its name being typed). */
  label?: React.ReactNode
  /** Its encounter's difficulty color, a dot on the drop (DM only). */
  badge?: { color: string; title: string }
  /** Hidden from players (DM only): faded, grey, dashed, an eye-off mark. */
  hidden?: boolean
  selected?: boolean
  droptarget?: boolean
  pcs: React.ReactNode
}

export const MapPin = forwardRef<HTMLDivElement, MapPinProps>(function MapPin(
  { id, name, x, y, faceImageId, faceText, keyText, label, badge, hidden, selected, droptarget, pcs, className, style, ...rest }, ref) {
  const url = useImage(faceImageId)
  const faceImage = useImageSize(url)
  return (
    <div ref={ref} {...rest} data-id={id} className={`map-pin${selected ? ' selected' : ''}${hidden ? ' hidden-pin' : ''}${droptarget ? ' droptarget' : ''}${className ? ' ' + className : ''}`}
      style={{ left: x, top: y, ...style }}>
      <span className="map-pin-marker">
        {/* The centre of its image, zoomed in: the whole image shrunk into the circle is hard to make out. */}
        <span className="map-pin-face" style={url ? { backgroundImage: `url("${url}")`, backgroundSize: faceSize(faceImage), backgroundPosition: 'center' } : undefined}>{url ? '' : faceText}</span>
        {badge && <span className="map-pin-badge" title={badge.title} style={{ background: badge.color }} />}
        {hidden && <span className="map-pin-hidden" title="Hidden from players"><Icon name="eye-off" /></span>}
      </span>
      {pcs && <span className="map-pin-chips">{pcs}</span>}
      <span className="map-pin-label">{keyText}{label ?? <span className="map-pin-name">{name}</span>}</span>
    </div>
  )
})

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
