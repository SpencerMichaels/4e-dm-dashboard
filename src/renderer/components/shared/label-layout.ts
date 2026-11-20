// Measuring labels for @common/label-placement: each label element carries `data-label` (its id); its parts that are
// measured on their own carry `data-part` (a pin's key and name, so its full and short forms are known whichever
// shows). Sizes are read after every render (offsetWidth ignores transforms, so a scaled label reads at scale 1) and
// kept while they don't change, so the placement worked out from them is stable; until a label has been measured it
// sits in its first place. Positions never change sizes, so measuring settles at once.

import { useLayoutEffect, useRef, useState } from 'react'
import { placeLabels, type LabelRequest, type Obstacle, type Placement } from '@common/label-placement'

export interface LabelSize { w: number; h: number; parts: Record<string, number> }
export type LabelSizes = Record<string, LabelSize>

const same = (a: LabelSizes, b: LabelSizes) => {
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every(k => {
    const x = a[k], y = b[k]
    if (!y || x.w !== y.w || x.h !== y.h) return false
    const pa = Object.keys(x.parts)
    return pa.length === Object.keys(y.parts).length && pa.every(p => x.parts[p] === y.parts[p])
  })
}

/** The sizes of the labels (`[data-label]`) inside the element `root` returns, read after each render. */
export function useLabelSizes(root: () => HTMLElement | null | undefined, selector = '[data-label]'): LabelSizes {
  const [sizes, setSizes] = useState<LabelSizes>({})
  useLayoutEffect(() => {
    const el = root()
    if (!el) return
    const next: LabelSizes = {}
    el.querySelectorAll<HTMLElement>(selector).forEach(n => {
      const parts: Record<string, number> = {}
      n.querySelectorAll<HTMLElement>('[data-part]').forEach(p => { parts[p.dataset.part!] = p.offsetWidth })
      next[n.dataset.label!] = { w: n.offsetWidth, h: n.offsetHeight, parts }
    })
    setSizes(s => same(s, next) ? s : next)
  })
  return sizes
}

/**
 * placeLabels with hysteresis: each label keeps the place it had at the last render while that place is still free,
 * so labels don't flicker between their candidates as the view zooms (a pan moves everything alike and changes nothing).
 */
export function useLabelPlacement(labels: readonly LabelRequest[], obstacles: readonly Obstacle[] = []): Map<string, Placement> {
  const last = useRef<Map<string, Placement>>(new Map())
  // Twice: a label whose full form finds room only once the others have their places takes it now, not a frame later.
  const placed = placeLabels(labels, obstacles, placeLabels(labels, obstacles, last.current))
  useLayoutEffect(() => { last.current = placed })
  return placed
}
