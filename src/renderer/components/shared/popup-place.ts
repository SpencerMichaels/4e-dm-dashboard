// Where a small popup opened at a point in the text goes (the @ list at the caret, Ctrl+K's link box, an entity link's
// hover card): under it and from its left, measured and kept inside the window: shifted left when it would run past
// the right edge, above the anchor when there's no room below.

import { useLayoutEffect, useRef, useState } from 'react'

export interface Anchor { left: number; top: number; bottom: number; right?: number }

/** The popup's top left corner: under the anchor (`gap` below it), else above it, `margin` inside the window's edges. */
export function placePopup(anchor: Anchor, size: { width: number; height: number }, view: { width: number; height: number }, gap = 4, margin = 8): { left: number; top: number } {
  const left = Math.max(margin, Math.min(anchor.left, view.width - margin - size.width))
  const below = anchor.bottom + gap
  const above = anchor.top - gap - size.height
  const top = below + size.height <= view.height - margin ? below
    : above >= margin ? above
    // Room on neither side: as low as it fits.
    : Math.max(margin, view.height - margin - size.height)
  return { left, top }
}

/**
 * The popup's top left corner beside the anchor rather than under it (a row as wide as its panel: a card under it
 * would line up with the panel's edges and read as part of it): left of it, else right of it, its top level with the
 * anchor's, `margin` inside the window's edges.
 */
export function placeBeside(anchor: Anchor, size: { width: number; height: number }, view: { width: number; height: number }, gap = 8, margin = 8): { left: number; top: number } {
  const right = anchor.right ?? anchor.left
  const before = anchor.left - gap - size.width
  const after = right + gap
  const left = before >= margin ? before
    : after + size.width <= view.width - margin ? after
    : Math.max(margin, Math.min(anchor.left, view.width - margin - size.width))
  const top = Math.max(margin, Math.min(anchor.top, view.height - margin - size.height))
  return { left, top }
}

/**
 * A fixed popup's style at `anchor`, placed by `placePopup` once its size is known (unseen until then): put `ref` on
 * the popup. Measured after every render, so a list growing or shrinking moves it as needed.
 */
export function usePopupPlace<T extends HTMLElement>(anchor: Anchor | null | undefined, beside = false) {
  const ref = useRef<T>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !anchor) return
    const win = el.ownerDocument.defaultView ?? window
    const next = (beside ? placeBeside : placePopup)(anchor, { width: el.offsetWidth, height: el.offsetHeight }, { width: win.innerWidth, height: win.innerHeight })
    setPos(p => p && p.left === next.left && p.top === next.top ? p : next)
  })
  const style: React.CSSProperties = pos
    ? { position: 'fixed', left: pos.left, top: pos.top }
    // Unseen until placed, yet focusable (an autoFocus input in it must get the focus): not `visibility: hidden`.
    : { position: 'fixed', left: anchor?.left ?? 0, top: (anchor?.bottom ?? 0) + 4, opacity: 0, pointerEvents: 'none' }
  return { ref, style }
}
