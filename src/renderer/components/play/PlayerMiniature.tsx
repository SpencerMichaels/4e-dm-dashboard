// The dashboard's Player window panel draws what players see as a live miniature: the Player window's own components
// (src/player: PlayerView, its stage, map and fight), fed the same player-safe state main sends the Player window (the
// scene, `SceneState`, and the fight, `PlayerCombatState`, never the DM's), laid out in a box at the Player window's
// real size (`PlayerViewportContext`: the player view sizes itself in its container units) and scaled down to the
// panel's width with a CSS transform, so layout, fonts, the stage's sizing and the plates match the window exactly.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { PlayerCombatState, SceneState } from '@common/types'
import { PlayerView, showsCombat } from '@player/components/PlayerView'
import { PlayerViewportContext, type PlayerViewport } from '@player/components/viewport'
import { StageOverMap } from '@player/components/Stage'
import { windowOf } from '../shared/host-window'
import './player-miniature.css'

export interface PlayerViewState {
  scene: SceneState
  combat: PlayerCombatState | null
  /** The Player window's size (CSS pixels); none while it is closed. */
  size: PlayerViewport | null
}

/** The size the Player window opens at (main's createPlayerWindow): the miniature's while it is closed. */
export const CLOSED_SIZE: PlayerViewport = { width: 1920, height: 1080 }

/** What the Player window shows (or would, while closed), followed: main sends the DM window the same state. */
export function usePlayerView(): PlayerViewState | null {
  const [state, setState] = useState<PlayerViewState | null>(null)
  useEffect(() => {
    let live = true
    const offs = [
      window.api.on.sceneState(scene => setState(s => s && { ...s, scene: scene ?? { mode: 'story' } })),
      window.api.on.playerCombatState(combat => setState(s => s && { ...s, combat })),
      window.api.on.playerWindowSize(size => setState(s => s && { ...s, size })),
    ]
    void window.api.playerWindow.view().then(v => { if (live) setState(v) }).catch(() => {})
    return () => { live = false; offs.forEach(off => off()) }
  }, [])
  return state
}

/**
 * The miniature: the Player window's view at its size, scaled to fit the box it is in (letterboxed on black), with
 * `overlay` over it in the same frame (fractions of the frame are fractions of the Player window; over a map, the
 * stage's layout keeps the middle clear there too, `StageOverMap`). Inert: the overlay
 * takes the pointer.
 */
export function PlayerMiniature({ view, overlay }: { view: PlayerViewState | null; overlay?: (size: PlayerViewport) => ReactNode }) {
  const size = view?.size ?? CLOSED_SIZE
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    // The panel may be drawn in a popped-out window: its own ResizeObserver.
    const observer = new (windowOf(el) as Window & typeof globalThis).ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const aspect = size.width / size.height
  return (
    <div ref={frame} className="play-mini-frame" data-closed={view && !view.size ? '' : undefined}
        style={{ aspectRatio: `${size.width} / ${size.height}`, ...(aspect >= 16 / 9 ? { width: '100%' } : { height: '100%' }) }}>
      <div className="player-viewport play-mini" inert aria-hidden
        style={{ width: size.width, height: size.height, transform: `scale(${width / size.width})`, visibility: width ? undefined : 'hidden' }}>
        <PlayerViewportContext.Provider value={size}>
          {view && <PlayerView combat={view.combat} scene={view.scene} />}
        </PlayerViewportContext.Provider>
      </div>
      {view && !showsCombat(view.combat) && <StageOverMap.Provider value={!!view.scene.map}>{overlay?.(size)}</StageOverMap.Provider>}
    </div>
  )
}
