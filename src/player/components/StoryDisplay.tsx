import type { SceneState } from '@common/types'
import { useImage } from '@renderer/hooks/use-image'
import { PlayerMap } from './PlayerMap'
import { Stage, StageOverMap } from './Stage'

interface Props {
  scene: SceneState
}

/**
 * What players see outside combat (the focused dashboard tab's): a place's banner or a map, and the stage over either
 * (over a map, its middle clear for what the map shows: `StageOverMap`).
 * Never a place's name: it may give away what is there ("Hydra's Lair"), or be the DM's alone.
 */
export function StoryDisplay({ scene }: Props) {
  const bgUrl = useImage(scene.backgroundImageId)
  const stage = scene.stage ?? []
  if (scene.map) return (
    <div className="player-map-scene" data-map={scene.mapOf?.locationId} style={{ position: 'relative', height: '100cqh', overflow: 'hidden' }}>
      <StageOverMap.Provider value>
        <PlayerMap map={scene.map} stage={stage} />
        <Stage inserts={stage} />
      </StageOverMap.Provider>
    </div>
  )

  return (
    <div className="player-banner-scene" style={{ height: '100cqh', background: 'var(--background)', position: 'relative', overflow: 'hidden' }}>
      {bgUrl && (
        <div className="player-background" style={{
          position: 'absolute', inset: 0,
          backgroundImage: `url(${bgUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }} />
      )}
      <Stage inserts={stage} />
    </div>
  )
}
