// Theater inserts on the Player window (@common/play-player): full-body portraits standing over the background or the
// map, in stage order, each with a name plate saying the name players know. The stage has two sides: with people on
// both, each group stands in its half facing the other across an open middle; one side alone spreads over the whole
// stage facing the middle (`stageLayout`). Everyone stands at full size side by side while they fit; then they zoom out
// together, then fan out, overlapping. One may be speaking: it comes forward a little and the others dim. An insert
// enters by the edge behind it, already facing the way it walks and will stand; shifting as others come and go it keeps
// its facing until its resting way changes; leaving it turns to its exit edge, then slides out (`insertFacing`). A turn
// is a Paper Mario style flip through edge-on (stage.css), at the start of the move. With reduced motion nothing slides
// or turns. The name plates stand in a strip along the bottom, each under its figure's feet, never over the art; on a
// crowded stage they alternate between two rows, each as wide as its row leaves room for. The layout knows each art's
// aspect (learned as it loads, kept per image) and the window's size, and follows both.

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { Facing, PlayerInsert } from '@common/types'
import { entryEdge, exitEdge, insertFacing, stageLayout, type StageSpot } from '@common/play-player'
import { useImage } from '@renderer/hooks/use-image'
import './stage.css'
import { usePlayerViewport, type PlayerViewport } from './viewport'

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
/** Each image's aspect (width over height), once it has loaded: the layout sizes its box by it. */
const aspects = new Map<string, number>()
const aspectListeners = new Set<() => void>()
let aspectsVersion = 0
const learn = (imageId: string, aspect: number) => {
  if (aspects.get(imageId) === aspect) return
  aspects.set(imageId, aspect)
  aspectsVersion++
  aspectListeners.forEach(f => f())
}
const subscribeAspects = (f: () => void) => { aspectListeners.add(f); return () => { aspectListeners.delete(f) } }

/**
 * The stage stands over a map (the Player window shows one, not a banner): its middle stays clear for the map's focus
 * (`StageFrame.map`). Provided by the Player window's map scene and, over the dashboard's miniature, by PlayerMiniature.
 */
export const StageOverMap = createContext(false)

/**
 * Where each insert stands at rest (`stageLayout` at the viewport's size, with the arts' aspects learned so far),
 * followed as either changes: the stage's, and the dashboard's slots over its miniature (play/panels.tsx), which line
 * up with it so.
 */
export function useStageLayout(inserts: readonly Pick<PlayerInsert, 'imageId' | 'side' | 'speaking'>[], size: PlayerViewport): StageSpot[] {
  useSyncExternalStore(subscribeAspects, () => aspectsVersion)
  const speaking = inserts.findIndex(i => i.speaking)
  const map = useContext(StageOverMap)
  return stageLayout(inserts.map(i => i.side ?? 'right'), speaking >= 0 ? speaking : undefined,
    { width: size.width, height: size.height, arts: inserts.map(i => i.imageId ? aspects.get(i.imageId) : undefined), map })
}

export function Stage({ inserts }: { inserts: PlayerInsert[] }) {
  const [shown, setShown] = useState<Shown[]>([])
  const before = useRef<Shown[]>([])
  const now = useStageLayout(inserts, usePlayerViewport())
  const key = JSON.stringify(inserts)
  const layout = () => now
  useEffect(() => {
    const lay = layout()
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
  // Where each stands now (the art's aspects and the window may have changed since it came on); those leaving keep theirs.
  const lay = layout()
  const spotOf = (s: Shown) => { const i = s.leaving ? -1 : inserts.findIndex(x => x.key === s.insert.key); return i >= 0 && lay[i] ? lay[i] : s.spot }
  const speaker = inserts.some(i => i.speaking)
  return (
    <div className={`stage${speaker ? ' has-speaker' : ''}`} aria-label="Stage">
      {shown.map(s => <Insert key={s.insert.key} shown={s} spot={spotOf(s)} learn={learn} />)}
      <div className="stage-plates" aria-hidden>
        {shown.map(s => <Plate key={s.insert.key} shown={s} spot={spotOf(s)} />)}
      </div>
    </div>
  )
}

/** Its name plate, the name players know, in the strip under its feet, kept with it as it walks, turns or leaves. */
function Plate({ shown: { insert, turning, entering, leaving }, spot }: { shown: Shown; spot: StageSpot }) {
  const edge = leaving ? exitEdge(spot) : entryEdge(spot)
  const cls = ['stage-nameplate', insert.speaking ? 'speaking' : '', entering ? 'entering' : '', leaving ? 'leaving' : '', turning ? 'turning' : ''].filter(Boolean).join(' ')
  return (
    <div className={cls} data-key={insert.key} data-row={spot.plateRow}
      style={{ left: `${spot.x * 100}%`, bottom: `${spot.plateY * 100}cqh`, fontSize: `${spot.plateFont}px`, zIndex: spot.z, '--from': edge === 'left' ? '-110cqw' : '110cqw',
        ...(spot.plateRoom !== undefined && { '--room': `${spot.plateRoom * 100}cqw` }) } as CSSProperties}>
      <span className="stage-plate-text">{insert.name}</span>
    </div>
  )
}

function Insert({ shown: { insert, facing, turns, turning, entering, leaving }, spot, learn }: { shown: Shown; spot: StageSpot; learn: (imageId: string, aspect: number) => void }) {
  const url = useImage(insert.imageId)
  const art = insert.facing ?? 'right'
  const flipped = facing !== art
  // It slides in by the edge behind it, out by the nearer one.
  const edge = leaving ? exitEdge(spot) : entryEdge(spot)
  const cls = ['stage-insert', insert.speaking ? 'speaking' : '', entering ? 'entering' : '', leaving ? 'leaving' : '',
    turns ? `turned-${turns % 2}` : '', turning ? 'turning' : ''].filter(Boolean).join(' ')
  return (
    <figure className={cls} data-key={insert.key} data-side={spot.side} data-facing={facing} data-flipped={flipped || undefined}
      style={{ left: `${spot.x * 100}%`, width: `${spot.width * 100}cqw`, height: `${spot.height * 100}cqh`, bottom: `${spot.strip * 100}cqh`, zIndex: spot.z,
        '--from': edge === 'left' ? '-110cqw' : '110cqw', '--turn-from': flipped ? 1 : -1, '--turn-to': flipped ? -1 : 1 } as CSSProperties}>
      {url ? <img className="stage-art" src={url} alt=""
        onLoad={e => { const i = e.currentTarget; if (insert.imageId && i.naturalWidth && i.naturalHeight) learn(insert.imageId, i.naturalWidth / i.naturalHeight) }} />
        : <span className="stage-art stage-art-none" />}
      {/* Its caption for assistive technology; the plate players see is drawn in the strip under it (Plate). */}
      <figcaption className="stage-plate">{insert.name}</figcaption>
    </figure>
  )
}
