import type { PlayerCombatState, SceneState } from '@common/types'
import { CombatDisplay } from './CombatDisplay'
import { StoryDisplay } from './StoryDisplay'
import './player-view.css'

/**
 * What players see: the fight while a combat runs, else the scene (a banner or a map, the stage over it). Drawn by the
 * Player window and, scaled down, by the dashboard's Player window panel (play/PlayerMiniature.tsx), from the same
 * player-safe state.
 */
export function PlayerView({ combat, scene }: { combat: PlayerCombatState | null; scene: SceneState }) {
  if (combat && combat.phase !== 'ended') return <CombatDisplay combat={combat} backgroundImageId={scene.backgroundImageId} />
  return <StoryDisplay scene={scene} />
}

/** Whether the fight is shown (no stage then). */
export const showsCombat = (combat: PlayerCombatState | null) => !!combat && combat.phase !== 'ended'
