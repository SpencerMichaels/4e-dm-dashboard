// Theater inserts on the Player window (@common/play-player): full-body portraits standing along the bottom over the
// background or the map, in stage order, each with a name plate saying the name players know. The stage has two sides:
// with people on both, each group stands from its edge inward facing the other across an open middle; one side alone
// spreads over the whole stage facing the middle (`stageLayout`). Up to about four stand apart; more overlap like a
// fanned deck. One may be speaking: it comes forward a little and the others dim. An insert enters by the edge behind
// it, already facing the way it walks and will stand; shifting as others come and go it keeps its facing until its
// resting way changes; leaving it turns to its exit edge, then slides out (`insertFacing`). A turn is a Paper Mario
// style flip through edge-on (stage.css), at the start of the move. With reduced motion nothing slides or turns.

import { useEffect, useRef, useState } from 'react'
import type { Facing, PlayerInsert } from '@common/types'
import { entryEdge, exitEdge, insertFacing, stageLayout, type StageSpot } from '@common/play-player'
import { useImage } from '@renderer/hooks/use-image'
import './stage.css'

type Shown = {
  insert: PlayerInsert
  spot: StageSpot
  facing: Facing
  /** Turns so far (each flips its art through edge-on: its parity picks the animation, so a second one replays). */
  turns: number
  /** It turned in this change, from the other way. */
  turning: boolean
  entering: boolean
  leaving: boolean
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
/** How long a turn takes, then the slide out (stage.css). */
const TURN_MS = 200
const SLIDE_MS = 450

export function Stage({ inserts }: { inserts: PlayerInsert[] }) {
  const [shown, setShown] = useState<Shown[]>([])
  const before = useRef<Shown[]>([])
  const key = JSON.stringify(inserts)
  useEffect(() => {
    const speaking = inserts.findIndex(i => i.speaking)
    const lay = stageLayout(inserts.map(i => i.side ?? 'right'), speaking >= 0 ? speaking : undefined)
    const was = new Map(before.current.filter(s => !s.leaving).map(s => [s.insert.key, s]))
    const reduced = reducedMotion()
    const turned = (prev: Shown, facing: Facing) => facing !== prev.facing && !reduced
    const next: Shown[] = inserts.map((insert, i) => {
      const prev = was.get(insert.key)
      const facing = insertFacing(prev ? 'stay' : 'enter', lay[i], prev?.facing, reduced)
      const turning = !!prev && turned(prev, facing)
      return { insert, spot: lay[i], facing, turns: (prev?.turns ?? 0) + (turning ? 1 : 0), turning, entering: !prev, leaving: false }
    })
    const gone = [...was.values()].filter(s => !inserts.some(i => i.key === s.insert.key)).map(s => {
      const facing = insertFacing('leave', s.spot, s.facing, reduced)
      const turning = turned(s, facing)
      return { ...s, facing, turns: s.turns + (turning ? 1 : 0), turning, entering: false, leaving: true }
    })
    const all = [...next, ...gone]
    before.current = all
    setShown(all)
    if (!gone.length) return
    const t = window.setTimeout(() => {
      before.current = before.current.filter(s => !s.leaving)
      setShown(before.current)
    }, reduced ? 0 : TURN_MS + SLIDE_MS)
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

function Insert({ shown: { insert, spot, facing, turns, turning, entering, leaving } }: { shown: Shown }) {
  const url = useImage(insert.imageId)
  const art = insert.facing ?? 'right'
  const flipped = facing !== art
  // It slides in by the edge behind it, out by the nearer one.
  const edge = leaving ? exitEdge(spot) : entryEdge(spot)
  const cls = ['stage-insert', insert.speaking ? 'speaking' : '', entering ? 'entering' : '', leaving ? 'leaving' : '',
    turns ? `turned-${turns % 2}` : '', turning ? 'turning' : ''].filter(Boolean).join(' ')
  return (
    <figure className={cls} data-key={insert.key} data-side={spot.side} data-facing={facing} data-flipped={flipped || undefined}
      style={{ left: `${spot.x * 100}%`, zIndex: spot.z, '--from': edge === 'left' ? '-110vw' : '110vw', '--turn-from': flipped ? 1 : -1, '--turn-to': flipped ? -1 : 1 } as React.CSSProperties}>
      {url ? <img className="stage-art" src={url} alt="" /> : <span className="stage-art stage-art-none" />}
      <figcaption className="stage-plate">{insert.name}</figcaption>
    </figure>
  )
}
