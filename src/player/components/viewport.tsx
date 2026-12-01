// The Player window's viewport: the box everything players see is laid out in. In the Player window it is the window;
// in the dashboard's Player window panel (play/PlayerMiniature.tsx) it is a box at the Player window's real size,
// scaled down to the panel. The player view sizes things in container units (cqw, cqh) of `.player-viewport`, never
// vw or vh, and code that needs its size in pixels (the stage's layout) reads it here, so both lay out the same.

import { createContext, useContext, useEffect, useState } from 'react'

export interface PlayerViewport { width: number; height: number }

/** The miniature's size (the Player window's); none: the window this is drawn in is the viewport. */
export const PlayerViewportContext = createContext<PlayerViewport | null>(null)

function useWindowSize(): PlayerViewport {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight })
  useEffect(() => {
    const on = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}

/** The viewport's size in CSS pixels, followed as it changes. */
export function usePlayerViewport(): PlayerViewport {
  const own = useWindowSize()
  return useContext(PlayerViewportContext) ?? own
}
