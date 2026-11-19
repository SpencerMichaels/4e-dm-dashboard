import type { SceneState } from '@common/types'
import { useImage } from '@renderer/hooks/use-image'
import { PlayerMap } from './PlayerMap'

interface Props {
  scene: SceneState
}

export function StoryDisplay({ scene }: Props) {
  const bgUrl = useImage(scene.backgroundImageId)
  const portraitUrl = useImage(scene.portrait?.imageId)
  if (scene.map) return <PlayerMap map={scene.map} />

  return (
    <div style={{
      height: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--background)',
      color: 'var(--text)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {bgUrl && (
        <div style={{
          position: 'absolute', inset: 0,
          backgroundImage: `url(${bgUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }} />
      )}

      {/* An NPC's portrait, centered, its name under it. */}
      {scene.portrait && (
        <figure className="player-portrait" style={{ zIndex: 1, margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5vh', maxHeight: '92vh' }}>
          {portraitUrl && <img src={portraitUrl} alt="" style={{ maxHeight: '78vh', maxWidth: '80vw', objectFit: 'contain', filter: 'drop-shadow(0 4px 24px var(--player-text-shadow))' }} />}
          <figcaption style={{ fontSize: '3rem', fontWeight: 700, textAlign: 'center', textShadow: '0 2px 20px var(--player-text-shadow)' }}>{scene.portrait.name}</figcaption>
        </figure>
      )}

      {!scene.portrait && scene.title && (
        <h1 style={{
          fontSize: '4rem',
          fontWeight: 700,
          textAlign: 'center',
          textShadow: '0 2px 20px var(--player-text-shadow)',
          zIndex: 1,
        }}>
          {scene.title}
        </h1>
      )}
    </div>
  )
}
