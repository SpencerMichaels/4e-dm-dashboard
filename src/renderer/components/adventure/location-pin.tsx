// A place's pin on a map (location-map.tsx). On a sketch: a round marker centred on the place's point, its face filling
// it, its label (key and name) under it. On a map image (2026-12-11, the DM: "get rid of the rings/circles around
// detected text labels ... put the full-name labels under each key label"): nothing drawn over the key printed there
// (an invisible hit box over it), its name label just under the key, the label being the handle and carrying its
// states (selected, hidden, the difficulty dot). The PCs' and NPCs' chips go under the label, all sized with the map
// but the label (@common/pin-size). The Player window draws only its blank marker and chips (PlayerMap.tsx: no label,
// face, key, badge or hidden mark: place text is the DM's alone).

import { forwardRef, useEffect, useLayoutEffect, useState } from 'react'
import { rotatedSize, type MapView } from '@common/location-map'
import { compareKeys, markerCandidates, type LabelRequest, type Obstacle, type Placement } from '@common/label-placement'
import { useLabelPlacement, useLabelSizes } from '../shared/label-layout'
import { chipBlock } from '@common/pin-size'
import { useImage } from '../../hooks/use-image'
import { Icon } from '../shared/Icon'
import './location-map.css'

/** Whose chips a pin shows: a PC there, or (`inside`) in a place inside it. */
export interface PinPc { id: string; name: string; color?: string; imageId?: string; inside: boolean; /** Where it is, by name (DM only). */ at?: string }

/** A PC's chip: its token, else its initial on its color. Draggable onto a pin (`onDragStart`). */
export function PcChip({ pc, title, onDragStart, style }: { pc: PinPc; title?: string; onDragStart?: (e: React.DragEvent) => void; style?: React.CSSProperties }) {
  const url = useImage(pc.imageId)
  return (
    <span className={`party-chip${pc.inside ? ' inside' : ''}`} draggable={!!onDragStart} onDragStart={onDragStart} data-pc={pc.id}
      title={title ?? pc.name} style={{ backgroundColor: pc.color ?? 'var(--muted)', ...(url && { backgroundImage: `url("${url}")` }), ...style }}>
      {url ? '' : (pc.name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

/** Whose NPC chips a pin shows (DM side: never on the Player window): an NPC there now, or (`inside`) in a place inside it; `dead`: greyed. */
export interface PinNpc { id: string; name: string; imageId?: string; inside: boolean; dead?: boolean; /** Where it is, by name (DM only). */ at?: string }

/**
 * An NPC's chip: a round token like a PC's with a thin neutral ring, its token, else its initial; after the PC chips. Dashed when in a
 * place inside the pin, greyed when dead. Draggable onto a pin.
 */
export function NpcChip({ npc, title, onDragStart, style }: { npc: PinNpc; title?: string; onDragStart?: (e: React.DragEvent) => void; style?: React.CSSProperties }) {
  const url = useImage(npc.imageId)
  return (
    <span className={`party-chip npc-chip${npc.inside ? ' inside' : ''}${npc.dead ? ' dead' : ''}`} draggable={!!onDragStart} onDragStart={onDragStart}
      data-npc={npc.id} title={title ?? npc.name} style={{ ...(url && { backgroundImage: `url("${url}")` }), ...style }}>
      {url ? '' : (npc.name.trim()[0] ?? '?').toUpperCase()}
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

/** The marker's radius on screen when no size is given (a sketch's at its old size): connections start and end at its rim. */
export const MARKER_RADIUS = 18

/** A pin's chips laid out (@common/pin-size `chipBlock`): each chip's centre in the block and its size; or, too small to tell apart, one count. */
export type ChipLayout = { at: { x: number; y: number }[]; w: number; h: number; chip: number } | { count: number; w: number; h: number }

/** The count a pin's chips collapse into when too small (2026-12-02): its size on the screen. */
export const CHIP_COUNT = { w: 20, h: 14 }

export interface MapPinProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  id: string
  name: string
  /** Its centre (the place's point), in pixels of the map's box. */
  x: number
  y: number
  /** Its marker's radius on the screen (it scales with the map, @common/pin-size); a printed pin's: half its printed key. */
  r?: number
  /**
   * On a map image (2026-12-11): nothing drawn over the key printed there, only an invisible hit box (`hit`); the label
   * (its name) is the pin, carrying its states (selected, hidden, the difficulty dot before the name).
   */
  printed?: boolean
  /** A printed pin's invisible hit box over its key (none in the tray). */
  hit?: boolean
  /** No label (a printed pin named nothing: its key is printed on the map): the hit box alone, its tooltip saying what it is. */
  noLabel?: boolean
  /** Its face: the place's banner, else its own map; without one, `faceText` (a sketch's pins only). */
  faceImageId?: string
  faceText: string
  /** Its key, before its name (DM only; a sketch's pins). */
  keyText?: React.ReactNode
  /** Its key and name as text, the tooltip when its label is short or left out. */
  fullText?: string
  /** The label in place of the name (its name being typed). */
  label?: React.ReactNode
  /** Where its label goes (usePinLabels): its form and its box in the map's box (and its chips'); before it is placed, under the marker. */
  labelAt?: Placement
  /** Its encounter's difficulty color, a dot at the marker's rim or before a printed pin's name (DM only); `hollow` for a target alone, as the pills. */
  badge?: { color: string; title: string; hollow?: boolean }
  /** Hidden from players (DM only): faded, grey, dashed, an eye-off mark. */
  hidden?: boolean
  selected?: boolean
  droptarget?: boolean
  /** Its chips, PCs' then NPCs', each placed by `chipLayout`. */
  chips?: React.ReactNode[]
  chipLayout?: ChipLayout | null
  /** Its chips' names, the count's tooltip. */
  chipNames?: string
  /** More inside the pin (a selected pin's link handle), placed from its centre. */
  extra?: React.ReactNode
}

export const MapPin = forwardRef<HTMLDivElement, MapPinProps>(function MapPin(
  { id, name, x, y, r = MARKER_RADIUS, printed, hit = true, noLabel, faceImageId, faceText, keyText, fullText, label, labelAt, badge, hidden, selected, droptarget, chips, chipLayout, chipNames, extra, className, style, title, ...rest }, ref) {
  const url = useImage(printed ? undefined : faceImageId)
  const faceImage = useImageSize(url)
  const form = labelAt?.form ?? 'full'
  // Short or left out, the tooltip carries the whole label (and it shows in full on hover or focus).
  const tip = form === 'full' && !printed ? title : [fullText ?? name, title].filter(Boolean).join(' · ')
  // The pin is an anchor at the place's point; its parts are placed from it: the marker centred, the label and the chips where usePinLabels put them.
  const at = labelAt ? { left: labelAt.rect.x - x, top: labelAt.rect.y - y, transform: 'none' } : { left: 0, top: r + 2, transform: 'translateX(-50%)' }
  const block = chipLayout && (labelAt?.attached ?? { x: x - chipLayout.w / 2, y: y + r + 2, w: chipLayout.w, h: chipLayout.h })
  const dot = badge && <span className={`map-pin-badge${badge.hollow ? ' hollow' : ''}`} title={badge.title} style={badge.hollow ? { borderColor: badge.color } : { background: badge.color }} />
  const eye = hidden && <span className="map-pin-hidden" title="Hidden from players"><Icon name="eye-off" /></span>
  return (
    <div ref={ref} {...rest} data-id={id} title={tip} className={`map-pin${printed ? ' printed' : ''}${selected ? ' selected' : ''}${hidden ? ' hidden-pin' : ''}${droptarget ? ' droptarget' : ''}${className ? ' ' + className : ''}`}
      style={{ left: x, top: y, ...style }}>
      {printed
        ? hit && <span className="map-pin-hit" style={{ width: 2 * r, height: 2 * r, left: -r, top: -r }} />
        : <span className="map-pin-marker" style={{ width: 2 * r, height: 2 * r, left: -r, top: -r }}>
            <span className="map-pin-face" style={{ fontSize: Math.max(7, Math.min(13, r * 0.6)), ...(url && { backgroundImage: `url("${url}")`, backgroundSize: faceSize(faceImage), backgroundPosition: 'center' }) }}>{url ? '' : faceText}</span>
            {dot}
            {eye}
          </span>}
      {block && chipLayout && (
        <span className="map-pin-chips" style={{ left: block.x - x, top: block.y - y, width: block.w, height: block.h }}>
          {'count' in chipLayout
            ? <span className="map-pin-chip-count" title={chipNames}>{chipLayout.count}</span>
            : (chips ?? []).map((c, i) => chipLayout.at[i] && <span key={i} className="map-pin-chip-at" style={{ left: chipLayout.at[i].x, top: chipLayout.at[i].y }}>{c}</span>)}
        </span>
      )}
      {!noLabel && (
        <span className={`map-pin-label ${form}`} data-label={id} data-form={form} style={at}>
          {printed && (dot || eye) && <span className="map-pin-marks">{dot}{eye}</span>}
          {keyText && <span className="map-pin-key" data-part="key">{keyText}</span>}
          <span className="map-pin-name" data-part="name">{label ?? name}</span>
        </span>
      )}
      {extra}
    </div>
  )
})

/** A pin to place a label for: its id, its marker's centre on the screen and radius, its chips (counts and size: null, a count), its key (the order). */
export interface PinLabel { id: string; at: { x: number; y: number }; r?: number; chips: { pcs: number; npcs: number; chip: number | null }; key?: string; name: string; pinned?: boolean; /** A printed pin (on a map image): its label measured whole (its marks before the name), no short form. */ printed?: boolean }

/** A label's padding (each side) and the gap between key and name (location-map.css `.map-pin-label`). */
const LABEL_PAD = 4, LABEL_GAP = 3
/** The gap between the marker (a printed key) and its label, and between the label and its chips. */
const STACK_GAP = 2

/** A pin's chips laid out for a label `labelW` wide (rows as wide as the label), or none. */
export function pinChipLayout(p: PinLabel, labelW: number): ChipLayout | null {
  const n = p.chips.pcs + p.chips.npcs
  if (!n) return null
  if (p.chips.chip == null) return { count: n, ...CHIP_COUNT }
  return { ...chipBlock(p.chips.pcs, p.chips.npcs, p.chips.chip, labelW), chip: p.chips.chip }
}

/** What a pin keeps other labels off: its marker (with its badge and hidden mark), and its chips' place under it. */
export function pinObstacles(p: PinLabel, chips?: ChipLayout | null): Obstacle[] {
  const r = p.r ?? MARKER_RADIUS
  const out: Obstacle[] = [{ x: p.at.x - r - 1, y: p.at.y - r - 1, w: 2 * r + 2, h: 2 * r + 2, owner: p.id }]
  if (chips) out.push({ x: p.at.x - chips.w / 2, y: p.at.y + r + STACK_GAP, w: chips.w, h: chips.h, owner: p.id })
  return out
}

/**
 * Where each pin's label goes on a map (@common/label-placement): under its marker if that's free, its chips under it
 * (2026-12-02: the stack, marker, label, chips; on a map image the printed key, label, chips), else above, right, left or off centre, the chips then under the marker;
 * crowded, the key alone; with no room even for that, none (the tooltip and a hover show it). Pins claim places in key
 * order (then name), so labels don't jump between renders. Recomputed on every render, from the pins' screen positions
 * at screen size, each label keeping its last place while that is still free (useLabelPlacement): a pan moves none, and
 * a zoom, a resize or a turn moves only those that must. `root` holds the labels. Also each pin's chips laid out.
 */
export function usePinLabels(root: () => HTMLElement | null | undefined, pins: readonly PinLabel[]): { placed: Map<string, Placement>; taken: Obstacle[]; chips: Map<string, ChipLayout | null> } {
  const sizes = useLabelSizes(root, '.map-pin-label[data-label]')
  const order = [...pins].sort((a, b) => compareKeys(a.key, b.key) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const chips = new Map<string, ChipLayout | null>()
  const full = new Map<string, { w: number; h: number }>()
  for (const p of pins) {
    const s = sizes[p.id]
    const key = s?.parts.key ?? 0, name = s?.parts.name ?? 0
    const f = p.printed ? { w: s?.w ?? 0, h: s?.h ?? 0 } : { w: 2 * LABEL_PAD + key + (key && name ? LABEL_GAP : 0) + name, h: s?.h ?? 0 }
    full.set(p.id, f)
    chips.set(p.id, pinChipLayout(p, f.w))
  }
  const obstacles = pins.flatMap(p => pinObstacles(p, chips.get(p.id)))
  const requests: LabelRequest[] = order.flatMap(p => {
    const s = sizes[p.id]
    if (!s) return []
    const key = s.parts.key ?? 0, r = p.r ?? MARKER_RADIUS
    const c = chips.get(p.id)
    return [{
      id: p.id, full: full.get(p.id)!, short: key ? { w: 2 * LABEL_PAD + key, h: s.h } : null, candidates: markerCandidates(p.at, r, STACK_GAP), pinned: p.pinned,
      ...(c && { attached: { size: { w: c.w, h: c.h }, under: { x: p.at.x - c.w / 2, y: p.at.y + r + STACK_GAP, w: c.w, h: c.h }, gap: STACK_GAP } }),
    }]
  })
  const placed = useLabelPlacement(requests, obstacles)
  const taken: Obstacle[] = [...obstacles.map(({ owner: _, ...o }) => o), ...[...placed.values()].flatMap(p => [...(p.form !== 'none' ? [p.rect] : []), ...(p.attached ? [p.attached] : [])])]
  return { placed, taken, chips }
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
