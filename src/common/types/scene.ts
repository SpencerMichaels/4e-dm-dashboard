export interface SceneState {
  mode: 'story' | 'combat'
  locationId?: string
  backgroundImageId?: string    // From location's sceneImageId
  title?: string
  /**
   * Show a place's map (the location page's Show map): the location whose map it is, null for the adventure's top
   * level. Main fills `map` from the adventure and refreshes it as PCs move and pins are revealed.
   */
  mapOf?: { locationId: string | null }
  map?: PlayerMap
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
