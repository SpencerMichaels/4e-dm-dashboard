// Theater inserts on the Player window (@common/play-player): full-body portraits standing along the bottom over the
// background or the map, in stage order, each with a name plate saying the name players know. The stage has two sides:
// with people on both, each group stands from its edge inward facing the other across an open middle; one side alone
// spreads over the whole stage facing the middle (`stageLayout`). Up to about four stand apart; more overlap like a
// fanned deck. One may be speaking: it comes forward a little and the others dim. An insert enters by the edge behind
// it, already facing the way it walks and will stand; shifting as others come and go it keeps its facing until its
// resting way changes; leaving it turns to its exit edge, then slides out (`insertFacing`). A turn is a Paper Mario
// style flip through edge-on (stage.css), at the start of the move. With reduced motion nothing slides or turns.
// Each stands up to INSERT_HEIGHT of the window tall, as wide as its art's aspect makes it; a crowd stands smaller, all
// at one scale (`stageScale`), growing and shrinking smoothly as people come and go. Its name plate floats a little
// above the bottom edge over its feet, in a layer over all the art so a fanned neighbour never hides it; on a crowded
// stage the plates alternate between two rows, each as wide as its row leaves room for (stage.css: three looks,
// `data-plate` on <html> picks one, a dev switch).

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Facing, PlayerInsert } from '@common/types'
import { entryEdge, exitEdge, INSERT_HEIGHT, insertFacing, stageLayout, type StageSpot } from '@common/play-player'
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
  // Everyone at one scale and one width limit (the layout's); those leaving keep the ones they had.
  const { scale, maxWidth } = (shown.find(s => !s.leaving) ?? shown[0]).spot
  const vars = { '--scale': scale, '--insert-h': `${INSERT_HEIGHT * 100}vh`, '--insert-max-w': `${maxWidth * 100}vw` } as CSSProperties
  const plates = platesOf(shown)
  return (
    <div className={`stage${speaker ? ' has-speaker' : ''}`} aria-label="Stage" style={vars}>
      {shown.map(s => <Insert key={s.insert.key} shown={s} />)}
      <div className="stage-plates" aria-hidden>
        {shown.map(s => <Plate key={s.insert.key} shown={s} {...plates.get(s.insert.key)!} />)}
      </div>
    </div>
  )
}

/** Closer than this (a share of the width), neighbours' plates would meet: they alternate between two rows. */
const PLATE_ROOM = 0.17

/** Each plate's row and the room it has (a share of the window's width), from where its people stand. */
function platesOf(shown: Shown[]): Map<string, { row: number; room: number }> {
  const xs = shown.filter(s => !s.leaving).map(s => s.spot.x).sort((a, b) => a - b)
  const gap = Math.min(...xs.slice(1).map((x, i) => x - xs[i]))
  const crowded = gap < PLATE_ROOM
  const room = crowded ? 2 * gap : Infinity
  return new Map(shown.map(s => {
    const i = xs.indexOf(s.spot.x)
    return [s.insert.key, { row: crowded && !s.leaving && i % 2 ? 1 : 0, room }]
  }))
}

/** Its name plate, the name players know, kept with it as it walks, turns or leaves. */
function Plate({ shown: { insert, spot, turning, entering, leaving }, row, room }: { shown: Shown; row: number; room: number }) {
  const edge = leaving ? exitEdge(spot) : entryEdge(spot)
  const cls = ['stage-nameplate', insert.speaking ? 'speaking' : '', entering ? 'entering' : '', leaving ? 'leaving' : '', turning ? 'turning' : ''].filter(Boolean).join(' ')
  return (
    <div className={cls} data-key={insert.key} data-row={row}
      style={{ left: `${spot.x * 100}%`, zIndex: spot.z, '--row': row, '--from': edge === 'left' ? '-110vw' : '110vw',
        ...(Number.isFinite(room) && { '--room': `${room * 100}vw` }) } as CSSProperties}>
      <span className="stage-plate-text">{insert.name}</span>
    </div>
  )
}

function Insert({ shown: { insert, spot, facing, turns, turning, entering, leaving } }: { shown: Shown }) {
  const url = useImage(insert.imageId)
  // Its box takes its art's aspect (width over height), so the art fills it; a full-body figure's until it loads.
  const [aspect, setAspect] = useState(0.5)
  const art = insert.facing ?? 'right'
  const flipped = facing !== art
  // It slides in by the edge behind it, out by the nearer one.
  const edge = leaving ? exitEdge(spot) : entryEdge(spot)
  const cls = ['stage-insert', insert.speaking ? 'speaking' : '', entering ? 'entering' : '', leaving ? 'leaving' : '',
    turns ? `turned-${turns % 2}` : '', turning ? 'turning' : ''].filter(Boolean).join(' ')
  return (
    <figure className={cls} data-key={insert.key} data-side={spot.side} data-facing={facing} data-flipped={flipped || undefined}
      style={{ left: `${spot.x * 100}%`, zIndex: spot.z, '--aspect': aspect, '--from': edge === 'left' ? '-110vw' : '110vw', '--turn-from': flipped ? 1 : -1, '--turn-to': flipped ? -1 : 1 } as CSSProperties}>
      {url ? <img className="stage-art" src={url} alt=""
        onLoad={e => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setAspect(i.naturalWidth / i.naturalHeight) }} />
        : <span className="stage-art stage-art-none" />}
      {/* Its caption for assistive technology; the plate players see is drawn over all the art (Plate). */}
      <figcaption className="stage-plate">{insert.name}</figcaption>
    </figure>
  )
}
