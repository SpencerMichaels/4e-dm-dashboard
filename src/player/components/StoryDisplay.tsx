import type { SceneState } from '@common/types'
import { useImage } from '@renderer/hooks/use-image'
import { PlayerMap } from './PlayerMap'
import { Stage } from './Stage'

interface Props {
  scene: SceneState
}

/** What players see outside combat (the focused dashboard tab's): a place's banner and name, or a map, and the stage over either. */
export function StoryDisplay({ scene }: Props) {
  const bgUrl = useImage(scene.backgroundImageId)
  const stage = scene.stage ?? []
  if (scene.map) return (
    <div style={{ position: 'relative', height: '100vh', overflow: 'hidden' }}>
      <PlayerMap map={scene.map} />
      <Stage inserts={stage} />
    </div>
  )

  return (
    <div style={{
      height: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      // With people on stage, the title goes to the top, clear of them.
      justifyContent: stage.length ? 'flex-start' : 'center',
      background: 'var(--background)',
      color: 'var(--text)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {bgUrl && (
        <div className="player-background" style={{
          position: 'absolute', inset: 0,
          backgroundImage: `url(${bgUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }} />
      )}

      {scene.title && (
        <h1 style={{
          fontSize: stage.length ? '2.6rem' : '4rem',
          fontWeight: 700,
          textAlign: 'center',
          textShadow: '0 2px 20px var(--player-text-shadow)',
          margin: stage.length ? '3vh 0 0' : undefined,
          zIndex: 1,
        }}>
          {scene.title}
        </h1>
      )}

      <Stage inserts={stage} />
    </div>
  )
}
