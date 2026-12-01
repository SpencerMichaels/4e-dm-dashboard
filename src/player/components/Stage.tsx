// Theater inserts on the Player window (@common/play-player): full-body portraits standing along the bottom over the
// background or the map, in stage order, each with a name plate saying the name players know. Up to about four stand
// apart; more overlap like a fanned deck (later ones over earlier ones). One may be speaking: it comes forward a little
// and the others dim. Each is turned toward the middle (`flippedAt`: left of centre faces right, right of centre left,
// one in the middle as drawn), recomputed as people come and go. An insert slides in from the nearer edge and out when
// taken off (not with reduced motion).

import { useEffect, useRef, useState } from 'react'
import type { PlayerInsert } from '@common/types'
import { flippedAt, stageLayout } from '@common/play-player'
import { useImage } from '@renderer/hooks/use-image'
import './stage.css'

type Shown = { insert: PlayerInsert; x: number; z: number; entering: boolean; leaving: boolean }

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
/** How long an insert takes to slide out (stage.css). */
const LEAVE_MS = 450

export function Stage({ inserts }: { inserts: PlayerInsert[] }) {
  const [shown, setShown] = useState<Shown[]>([])
  const before = useRef<Shown[]>([])
  const key = JSON.stringify(inserts)
  useEffect(() => {
    const speaking = inserts.findIndex(i => i.speaking)
    const lay = stageLayout(inserts.length, speaking >= 0 ? speaking : undefined)
    const was = new Map(before.current.filter(s => !s.leaving).map(s => [s.insert.key, s]))
    const next: Shown[] = inserts.map((insert, i) => ({ insert, x: lay[i].x, z: lay[i].z, entering: !was.has(insert.key), leaving: false }))
    const gone = [...was.values()].filter(s => !inserts.some(i => i.key === s.insert.key)).map(s => ({ ...s, entering: false, leaving: true }))
    const all = [...next, ...gone]
    before.current = all
    setShown(all)
    if (!gone.length) return
    const t = window.setTimeout(() => {
      before.current = before.current.filter(s => !s.leaving)
      setShown(before.current)
    }, reducedMotion() ? 0 : LEAVE_MS)
    return () => window.clearTimeout(t)
  }, [key])
  if (!shown.length) return null
  const speaker = inserts.some(i => i.speaking)
  return (
    <div className={`stage${speaker ? ' has-speaker' : ''}`} aria-label="Stage">
      {shown.map(s => <Insert key={s.insert.key} shown={s} />)}
    </div>
  )
}

function Insert({ shown: { insert, x, z, entering, leaving } }: { shown: Shown }) {
  const url = useImage(insert.imageId)
  const flipped = flippedAt(x, insert.facing ?? 'right')
  const facing = flipped ? (insert.facing === 'left' ? 'right' : 'left') : insert.facing ?? 'right'
  const cls = ['stage-insert', insert.speaking ? 'speaking' : '', entering ? 'entering' : '', leaving ? 'leaving' : ''].filter(Boolean).join(' ')
  return (
    <figure className={cls} data-key={insert.key} data-facing={facing} data-flipped={flipped || undefined}
      style={{ left: `${x * 100}%`, zIndex: z, '--from': x <= 0.5 ? '-110vw' : '110vw' } as React.CSSProperties}>
      {url ? <img className="stage-art" src={url} alt="" style={flipped ? { transform: 'scaleX(-1)' } : undefined} /> : <span className="stage-art stage-art-none" />}
      <figcaption className="stage-plate">{insert.name}</figcaption>
    </figure>
  )
}
