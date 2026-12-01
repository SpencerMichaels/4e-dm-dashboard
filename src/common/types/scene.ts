import type { Cell, MapGrid } from '../map-grid'
export interface SceneState {
  mode: 'story' | 'combat'
  locationId?: string
  backgroundImageId?: string    // From location's sceneImageId
  title?: string
  /**
   * Show a place's map (the location page's Show map): the location whose map it is (the adventure's root for its top
   * level). Main fills `map` from the adventure and refreshes it as PCs move and pins are revealed.
   */
  mapOf?: { locationId: string }
  map?: PlayerMap
  /**
   * An NPC's portrait (the NPC pane's Show on Player window): its full-body portrait (else its token) and its name,
   * nothing else, centered over the scene's background. Main keeps the background shown before; showing a location or
   * a map replaces it. With `npcId`, main names it as players know the NPC (@common/known-as: its known-as name until
   * the reveal), whatever name the DM window sent, and renames it when the NPC changes.
   */
  portrait?: { name: string; imageId?: string; npcId?: string }
}

/** A map as players see it (location-map.ts `playerMap`): its image, and only the pins revealed or with PCs there. */
export interface PlayerMap {
  title: string
  imageId?: string
  /** A blank canvas instead of an image. */
  sketch?: boolean
  /** Turned clockwise in quarter turns, as the DM reads it. */
  rotation?: number
  pins: PlayerPin[]
  /** Some place on it has an area: only the revealed areas show the image, the rest is dark (@common/location-areas). */
  masked?: boolean
  /** The map's grid (in the image's pixels), for `areas`. */
  grid?: MapGrid
  /** The revealed areas' squares (@common/map-grid `Cell`); never a hidden one's. */
  areas?: { id: string; cells: Cell[] }[]
}

export interface PlayerPin {
  id: string
  name: string
  x: number
  y: number
  /** Its face: the place's banner (else its own map). */
  faceImageId?: string
  /** The PCs there (`inside`: in a place inside it). */
  pcs: { id: string; name: string; color?: string; imageId?: string; inside: boolean }[]
}

/** Which way a portrait faces as drawn. */
export type Facing = 'left' | 'right'
