// The zoom and pan of a map's box (the Location page's map, the Story page's storyline graph): it opens fitted (and is
// fitted again when `fitKey` changes), the wheel (or a pinch, Ctrl+wheel) zooms around the pointer, a middle-button
// drag pans (anywhere on it, inside its tools too; a touchpad's three-finger drag sends one under libinput), so a plain
// left drag is free for moving things (shared/pointer-drag.ts) and one on empty space does nothing; right clicks open
// menus on release, so a right drag from an object can connect it; + - and 0 zoom and fit
// while it has focus, and the corner icons (MapTools) do the same. The view is not saved. The map fits
// its whole image; the storyline graph passes its own fit (its cards, at most actual size) and zoom range (`MapViewOptions`).

import { useEffect, useRef, useState } from 'react'
import { fitView, zoomAt, type MapView, type Size } from '@common/location-map'
import { Icon } from '../shared/Icon'
import { useBoxSize } from './location-pin'
import { DRAG_SLACK, MENU_SLACK } from '../shared/pointer-drag'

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

/** `box` is the map's element; `size` the image's (or canvas's) size in its pixels, null until known. */
export function useMapView(box: React.RefObject<HTMLDivElement | null>, size: Size | null, rotation: number, fitKey: string, options: MapViewOptions = {}) {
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
  // The middle button's own doings (autoscroll, pasting the selection, opening a link) don't happen on the map. Right
  // clicks open the map's menus on release (our menus are our own): a right press that moves less than MENU_SLACK sends
  // the menu event to what was pressed when it is released, so a right drag from a pin or card can connect instead; the
  // native menu events (with the press on Linux, after the release on Windows) are dropped. One with no press (the
  // context menu key, Shift+F10) opens as ever.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const win = el.ownerDocument.defaultView ?? window
    const quiet = (e: MouseEvent) => { if (e.button === 1) e.preventDefault() }
    let press: { x: number; y: number; target: Element } | null = null
    let released = 0
    let ours = false
    const up = (ev: PointerEvent) => {
      if (ev.button !== 2) return
      win.removeEventListener('pointerup', up, true)
      const p = press
      press = null
      released = Date.now()
      if (!p || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) >= MENU_SLACK || !p.target.isConnected) return
      ours = true
      try { p.target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ev.clientX, clientY: ev.clientY, button: 2, view: win })) }
      finally { ours = false }
    }
    const down = (e: PointerEvent) => {
      if (e.button !== 2) return
      press = { x: e.clientX, y: e.clientY, target: e.target as Element }
      win.addEventListener('pointerup', up, true)
    }
    const menu = (e: MouseEvent) => {
      if (ours) return
      if (press || Date.now() - released < 300) { e.preventDefault(); e.stopPropagation() }
    }
    const listen: [EventTarget, string, EventListener, boolean][] = [
      [el, 'mousedown', quiet as EventListener, false], [el, 'mouseup', quiet as EventListener, false], [el, 'auxclick', quiet as EventListener, false],
      [el, 'pointerdown', down as EventListener, true], [el, 'contextmenu', menu as EventListener, true],
    ]
    for (const [t, type, f, capture] of listen) t.addEventListener(type, f, capture)
    return () => { win.removeEventListener('pointerup', up, true); for (const [t, type, f, capture] of listen) t.removeEventListener(type, f, capture) }
  }, [])
  const [panning, setPanning] = useState(false)
  // A middle-button drag (a touchpad's three-finger drag) pans the map, from anywhere on it, inside its tools too; a
  // left drag never does. Meant for the capture phase, so nothing on the map (a pin, a card, painting) takes the press.
  const startPan = (e: React.PointerEvent) => {
    if (!shown || e.button !== 1) return
    e.preventDefault()
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY, view: shown }
    // The map's own window (a popped-out map's, or the DM window's).
    const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView ?? window
    panned.current = false
    setPanning(true)
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y
      if (!panned.current && Math.hypot(dx, dy) < DRAG_SLACK) return
      panned.current = true
      setView({ ...start.view, x: start.view.x + dx, y: start.view.y + dy })
    }
    const up = (ev: PointerEvent) => {
      if (ev.button !== e.button) return
      win.removeEventListener('pointermove', move)
      win.removeEventListener('pointerup', up)
      setPanning(false)
      // A click it ends in (if any) comes before this.
      setTimeout(() => { panned.current = false })
    }
    win.addEventListener('pointermove', move)
    win.addEventListener('pointerup', up)
  }
  /** After a pan, a click it ends in (if any) does nothing on the map (for the capture phase). */
  const onClickCapture = (e: React.MouseEvent) => { if (panned.current) { panned.current = false; e.stopPropagation(); e.preventDefault() } }
  /** The box's cursor class: `panning` while it pans. */
  const panClass = panning ? ' panning' : ''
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
