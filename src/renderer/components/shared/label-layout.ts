// Measuring labels for @common/label-placement: each label element carries `data-label` (its id); its parts that are
// measured on their own carry `data-part` (a pin's key and name, so its full and short forms are known whichever
// shows). Sizes are read after every render (offsetWidth ignores transforms, so a scaled label reads at scale 1) and
// kept while they don't change, so the placement worked out from them is stable; until a label has been measured it
// sits in its first place. Positions never change sizes, so measuring settles at once.

import { useLayoutEffect, useState } from 'react'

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
