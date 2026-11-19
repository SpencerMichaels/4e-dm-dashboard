// A place's pin on a map (location-map.tsx), and the PCs' chips on it: also drawn by the Player window, which leaves
// out what players don't see (keys, encounter badges, hidden marks).

import { forwardRef } from 'react'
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

/** The teardrop, its tip at the bottom middle of its 34x44 box. */
const DROP = <svg viewBox="0 0 34 44" aria-hidden><path d="M17 43C17 43 3 27 3 17a14 14 0 0 1 28 0c0 10-14 26-14 26z" /></svg>

export interface MapPinProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  id: string
  name: string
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
  return (
    <div ref={ref} {...rest} data-id={id} className={`map-pin${selected ? ' selected' : ''}${hidden ? ' hidden-pin' : ''}${droptarget ? ' droptarget' : ''}${className ? ' ' + className : ''}`}
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, ...style }}>
      <span className="map-pin-drop">
        {DROP}
        <span className="map-pin-face" style={url ? { backgroundImage: `url("${url}")` } : undefined}>{url ? '' : faceText}</span>
        {badge && <span className="map-pin-badge" title={badge.title} style={{ background: badge.color }} />}
        {hidden && <span className="map-pin-hidden" title="Hidden from players"><Icon name="eye-off" /></span>}
      </span>
      {pcs && <span className="map-pin-chips">{pcs}</span>}
      <span className="map-pin-label">{keyText}{label ?? <span className="map-pin-name">{name}</span>}</span>
    </div>
  )
})
