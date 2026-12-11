// A diagnostic for pointer input on the canvases (2026-12-11: the DM's middle drag didn't pan on real hardware while
// the UI suites' synthesized events did). Off by default. On with FOUR_E_DEBUG_POINTER=1 in the environment
// (`FOUR_E_DEBUG_POINTER=1 ./launch.sh`), or `localStorage.setItem('debug-pointer', '1')` in the DM window's devtools
// console (then reload, Ctrl+R; `removeItem` to turn it off). Each canvas then logs to the console what it gets:
// pointerdown, pointerup, pointercancel, got/lostpointercapture, mousedown, mouseup, auxclick, contextmenu, and
// pointermove, mousemove and wheel at most every 100 ms each, with button, buttons, pointerType, pointerId and target. Run
// with --enable-logging (launch.sh does), the console lands in the dev log ($TMPDIR/4e-dm-dashboard-dev.log) as
// "CONSOLE" lines starting "[pointer]".

let on: boolean | null = null

/** Whether the pointer diagnostic is on. */
export function pointerDebugOn(): boolean {
  if (on !== null) return on
  let stored = false
  try { stored = localStorage.getItem('debug-pointer') === '1' } catch { /* no storage: off */ }
  on = stored || !!(window as { api?: { debugPointer?: boolean } }).api?.debugPointer
  return on
}

const describe = (t: EventTarget | null): string => {
  const el = t as Element | null
  if (!el || !('tagName' in el)) return String(t)
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
  return el.tagName.toLowerCase() + (cls ? '.' + cls : '')
}

/** Logs the pointer events `el` gets (capture phase, never changing them), when the diagnostic is on; returns its cleanup. */
export function debugPointer(el: HTMLElement, label: string, extra?: () => string): () => void {
  if (!pointerDebugOn()) return () => {}
  const win = el.ownerDocument.defaultView ?? window
  const where = win === window ? 'dm' : 'popout'
  const last: Record<string, number> = {}
  const log = (e: Event) => {
    if (e.type === 'pointermove' || e.type === 'mousemove' || e.type === 'wheel') {
      const now = performance.now()
      if (now - (last[e.type] ?? 0) < 100) return
      last[e.type] = now
    }
    const m = e as PointerEvent
    const parts = [`[pointer] ${label}@${where} ${e.type}`, `button=${m.button}`, `buttons=${m.buttons}`]
    if ('pointerType' in m) parts.push(`type=${m.pointerType}`, `id=${m.pointerId}`)
    if (e.type === 'wheel') parts.push(`dy=${(e as WheelEvent).deltaY.toFixed(1)}`, `ctrl=${(e as WheelEvent).ctrlKey}`)
    parts.push(`at=${Math.round(m.clientX)},${Math.round(m.clientY)}`, `target=${describe(e.target)}`, `prevented=${e.defaultPrevented}`)
    if (extra) parts.push(extra())
    console.log(parts.join(' '))
  }
  const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture',
    'mousedown', 'mousemove', 'mouseup', 'auxclick', 'contextmenu', 'wheel']
  for (const t of types) el.addEventListener(t, log, { capture: true, passive: true })
  // The window too, for what goes on after the pointer leaves the canvas (a drag's moves and release).
  const winTypes = ['pointerup', 'pointercancel', 'mouseup', 'blur']
  const winLog = (e: Event) => { if (e.type === 'blur' || !el.contains(e.target as Node)) log(e) }
  for (const t of winTypes) win.addEventListener(t, winLog, { capture: true, passive: true })
  console.log(`[pointer] ${label}@${where} listening`)
  return () => {
    for (const t of types) el.removeEventListener(t, log, { capture: true })
    for (const t of winTypes) win.removeEventListener(t, winLog, { capture: true })
  }
}
