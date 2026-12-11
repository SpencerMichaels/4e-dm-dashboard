// The pointer grammar's drags (2026-12-02, the DM's: "Modifiers VERY sparingly"): on the canvases (the Location map,
// the storyline graph) the wheel zooms and a middle drag (a touchpad's three-finger tap then drag) pans, so a plain left drag on
// an object is free to move it, and a right drag from one object onto another connects them. A press becomes a drag
// only past a few pixels of slack, so a click stays a click; the click a drag ends in is swallowed (the drop says what
// is selected). Everything runs on the pressed element's own window (a popped-out map's, or the DM window's).

/** How far (screen pixels) a left press moves before it is a drag. */
export const DRAG_SLACK = 4
/** How far a right press moves before it is a connecting drag rather than a right click (its menu, on release). */
export const MENU_SLACK = 5

export interface PressOptions {
  /** Pixels before it is a drag (DRAG_SLACK). */
  slack?: number
  /** Each move once it is a drag (the first one past the slack included). */
  onMove: (ev: PointerEvent) => void
  /** Released after a drag. */
  onDrop?: (ev: PointerEvent) => void
  /** Released without a drag. */
  onTap?: (ev: PointerEvent) => void
  /** Esc during a drag: it ends with nothing done (before the page's Esc). */
  onCancel?: () => void
}

/** The window an element (or an event's target) lives in. */
export const windowOf = (el: EventTarget | null): Window => (el as Node | null)?.ownerDocument?.defaultView ?? window

/**
 * Follows a press of `e.button` until its release: a drag past the slack calls `onMove` for each move and `onDrop` on
 * release (the click that follows is swallowed), a press without one `onTap`. Esc cancels a drag in progress.
 */
export function followPress(e: React.PointerEvent | PointerEvent, o: PressOptions): void {
  const win = windowOf(e.currentTarget ?? e.target)
  const button = e.button
  const start = { x: e.clientX, y: e.clientY }
  const slack = o.slack ?? DRAG_SLACK
  let moved = false
  const end = () => {
    win.removeEventListener('pointermove', move)
    win.removeEventListener('pointerup', up)
    win.removeEventListener('pointercancel', cancel)
    win.removeEventListener('keydown', key, true)
  }
  const move = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < slack) return
    moved = true
    o.onMove(ev)
  }
  const up = (ev: PointerEvent) => {
    if (ev.button !== button) return
    end()
    if (!moved) { o.onTap?.(ev); return }
    swallowClick(win)
    o.onDrop?.(ev)
  }
  const cancel = () => { end(); if (moved) o.onCancel?.() }
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !moved) return
    ev.preventDefault()
    ev.stopImmediatePropagation()
    end()
    o.onCancel?.()
  }
  win.addEventListener('pointermove', move)
  win.addEventListener('pointerup', up)
  win.addEventListener('pointercancel', cancel)
  win.addEventListener('keydown', key, true)
}

/** The click a drag's release makes (if any: it comes in the same task) does nothing. */
export function swallowClick(win: Window) {
  const stop = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault() }
  win.addEventListener('click', stop, true)
  setTimeout(() => win.removeEventListener('click', stop, true))
}

/**
 * A press an object's own drag leaves alone: on its text being edited, a field or button inside it, or a chip that
 * drags itself (a PC's or NPC's, HTML drag and drop).
 */
export function pressIgnored(e: React.PointerEvent): boolean {
  return !!(e.target as HTMLElement).closest('input, textarea, select, button, [contenteditable="true"], [draggable="true"], .link-handle')
}
