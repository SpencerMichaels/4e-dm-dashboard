import { useEffect } from 'react'
import { usePlayerStore } from '../stores/player-store'
import { PlayerView } from './PlayerView'
import { initThemeSync } from '../../renderer/theme'

declare global {
  interface Window {
    api: import('../../preload/player').PlayerApi
  }
}

export function PlayerShell() {
  const { combat, scene, setCombat, setScene } = usePlayerStore()

  useEffect(() => {
    const unsubs = [
      window.api.on.playerState((state) => setCombat(state)),
      window.api.on.sceneState((state) => setScene(state)),
    ]
    // The Player window follows the DM's theme preference
    unsubs.push(initThemeSync({ get: window.api.settings.get, subscribe: window.api.on.appSettings }))
    // Request current state on mount — covers race where broadcasts arrive before listeners
    window.api.requestState?.()
    return () => unsubs.forEach(fn => fn())
  }, [])

  // The window is the viewport (viewport.tsx); the dashboard's miniature draws the same view in a box of this size.
  return (
    <div className="player-viewport" style={{ width: '100vw', height: '100vh' }}>
      <PlayerView combat={combat} scene={scene} />
    </div>
  )
}
