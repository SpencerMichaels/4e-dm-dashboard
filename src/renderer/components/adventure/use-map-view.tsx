// The zoom and pan of a map's box (the Location page's map, the Story page's storyline graph): it opens fitted (and is
// fitted again when `fitKey` changes), the wheel zooms around the pointer, a middle-button drag pans (anywhere on it; a
// touchpad's three-finger drag sends one under libinput), as does a left drag with Space held (the grab cursor while
// Space is down, not while typing), so a plain left drag is free for the page's own drags; + - and 0 zoom and fit
// while it has focus, and the corner icons (MapTools) do the same. The view is not saved. The map fits
// its whole image; the storyline graph passes its own fit (its cards, at most actual size) and zoom range (`MapViewOptions`).

import { useEffect, useRef, useState } from 'react'
import { fitView, zoomAt, type MapView, type Size } from '@common/location-map'
import { Icon } from '../shared/Icon'
import { useBoxSize } from './location-pin'

export type Pos = { x: number; y: number }

const ZOOM_STEP = 1.25
/** How far the map zooms out and in, from its fitted scale. */
const ZOOM_MIN = 0.5
const ZOOM_MAX = 12

export interface MapViewOptions {
  /** The fitted view for a box (default: the whole image, `fitView`). */
  fit?: (box: Size) => MapView
  /** How far it zooms out and in, given the fitted view (default: half to twelve times its scale). */
  range?: (fitted: MapView) => [number, number]
}

/**
 * `box` is the map's element; `size` the image's (or canvas's) size in its pixels, null until known; `noPan` the
 * targets a Space+drag doesn't pan from (buttons, fields; the middle button pans from anywhere).
 */
export function useMapView(box: React.RefObject<HTMLDivElement | null>, size: Size | null, rotation: number, fitKey: string, noPan: string, options: MapViewOptions = {}) {
  const boxSize = useBoxSize(box)
  const fitted = size && boxSize && boxSize.w > 0 && boxSize.h > 0 ? (options.fit ? options.fit(boxSize) : fitView(boxSize, size, rotation)) : null
  // Fitted until the DM zooms or pans, and again when the map, its turn or (while fitted) the box changes.
  const [view, setView] = useState<MapView | null>(null)
  useEffect(() => setView(null), [fitKey])
  const shown = view ?? fitted
  const panned = useRef(false)
  const zoom = (factor: number, at?: Pos) => {
    if (!shown || !fitted || !boxSize) return
    const [min, max] = options.range ? options.range(fitted) : [fitted.scale * ZOOM_MIN, fitted.scale * ZOOM_MAX]
    setView(zoomAt(shown, factor, at ?? { x: boxSize.w / 2, y: boxSize.h / 2 }, min, max))
  }
  // The wheel zooms (a listener of its own: React's wheel listener can't stop the page scrolling).
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  useEffect(() => {
    const el = box.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomRef.current(Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top }) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  // Space held (not while typing, nor on a focused button or link, which Space presses), with the pointer over the
  // box or the focus in it: a left drag pans.
  const [space, setSpace] = useState(false)
  const [panning, setPanning] = useState(false)
  const spaceRef = useRef(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    let over = false
    const enter = () => { over = true }
    const leave = () => { over = false }
    const set = (on: boolean) => { if (spaceRef.current !== on) { spaceRef.current = on; setSpace(on) } }
    const down = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement
      if (t.isContentEditable || t.closest?.('input, textarea, select, button, a, [contenteditable="true"]')) return
      if (!over && !el.contains(t)) return
      e.preventDefault()
      set(true)
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') set(false) }
    const blur = () => set(false)
    // The middle button's own doings (autoscroll, pasting the selection, opening a link) don't happen on the map.
    const quiet = (e: MouseEvent) => { if (e.button === 1) e.preventDefault() }
    const listen: [EventTarget, string, EventListener][] = [
      [el, 'pointerenter', enter], [el, 'pointermove', enter], [el, 'pointerleave', leave],
      [el, 'mousedown', quiet as EventListener], [el, 'mouseup', quiet as EventListener], [el, 'auxclick', quiet as EventListener],
      [window, 'keydown', down as EventListener], [window, 'keyup', up as EventListener], [window, 'blur', blur],
    ]
    for (const [t, type, f] of listen) t.addEventListener(type, f)
    return () => { for (const [t, type, f] of listen) t.removeEventListener(type, f) }
  }, [])
  // A middle-button drag (or Space+left drag) pans the map; a plain left drag doesn't. Meant for the capture phase, so
  // nothing on the map (a pin, a card, painting) takes the press; the click a Space+drag ends in is swallowed.
  const startPan = (e: React.PointerEvent) => {
    if (!shown) return
    if (e.button !== 1 && !(e.button === 0 && spaceRef.current && !(e.target as HTMLElement).closest(noPan))) return
    e.preventDefault()
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY, view: shown }
    panned.current = false
    setPanning(true)
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y
      if (!panned.current && Math.hypot(dx, dy) < 4) return
      panned.current = true
      setView({ ...start.view, x: start.view.x + dx, y: start.view.y + dy })
    }
    const up = (ev: PointerEvent) => {
      if (ev.button !== e.button) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setPanning(false)
      // The click a pan ends in (if any: none for the middle button, or when released off the box) comes before this.
      setTimeout(() => { panned.current = false })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  /** After a Space+drag, the click it ends in does nothing on the map (for the capture phase). */
  const onClickCapture = (e: React.MouseEvent) => { if (panned.current) { panned.current = false; e.stopPropagation(); e.preventDefault() } }
  /** The box's cursor classes: `space-pan` while Space is held, `panning` while it pans. */
  const panClass = `${space ? ' space-pan' : ''}${panning ? ' panning' : ''}`
  /** + - and 0 on the map itself (it has focus). */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(ZOOM_STEP) }
    else if (e.key === '-') { e.preventDefault(); zoom(1 / ZOOM_STEP) }
    else if (e.key === '0') { e.preventDefault(); setView(null) }
  }
  // Keeps the view where it is: a fit that follows its content (the graph's) would otherwise move under the DM's hand.
  const hold = () => { if (!view && shown) setView(shown) }
  return { boxSize, fitted, shown, panned, zoom, hold, fit: () => setView(null), startPan, onClickCapture, panClass, onKeyDown, zoomIn: () => zoom(ZOOM_STEP), zoomOut: () => zoom(1 / ZOOM_STEP) }
}

/** The map's own buttons in its bottom right corner: Rotate (when given), Zoom in, Zoom out, Fit. */
export function MapTools({ view, onRotate, what = 'map', children }: { view: Pick<ReturnType<typeof useMapView>, 'zoomIn' | 'zoomOut' | 'fit'>; onRotate?: () => void; what?: string; /** Tools of the map's own, first (the rooms view's). */ children?: React.ReactNode }) {
  return (
    <span className="location-map-tools" onDoubleClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      {children}
      {onRotate && <button className="location-map-tool" onClick={onRotate} aria-label="Rotate" title={`Turn the ${what} a quarter turn clockwise`}><Icon name="rotate-cw" /></button>}
      <button className="location-map-tool" onClick={view.zoomIn} aria-label="Zoom in" title="Zoom in (+)"><Icon name="zoom-in" /></button>
      <button className="location-map-tool" onClick={view.zoomOut} aria-label="Zoom out" title="Zoom out (-)"><Icon name="zoom-out" /></button>
      <button className="location-map-tool" onClick={view.fit} aria-label="Fit" title={`Fit the whole ${what} (0)`}><Icon name="maximize" /></button>
    </span>
  )
}
