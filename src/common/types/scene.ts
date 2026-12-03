import type { Cell, MapGrid } from '../map-grid'
export interface SceneState {
  mode: 'story' | 'combat'
  locationId?: string
  /**
   * The shown place's banner, or a story event's (its image alone); never a name (it may give away what is there, or be
   * the DM's alone).
   */
  backgroundImageId?: string
  /**
   * Show a place's map (the location page's Show map): the location whose map it is (the adventure's root for its top
   * level). Main fills `map` from the adventure and refreshes it as PCs move and pins are revealed.
   */
  mapOf?: { locationId: string }
  map?: PlayerMap
  /**
   * Theater inserts (@common/play-player): full-body portraits standing along the bottom over the background or the
   * map, in stage order, each named as players know it (never the real name before the reveal). Outside combat only.
   */
  stage?: PlayerInsert[]
}

/** Which way a portrait faces as drawn. */
export type Facing = 'left' | 'right'

/** One portrait on the stage, as players see it. */
export interface PlayerInsert {
  /** Who it is, opaque (no name in it): stable while it stays on stage, for its animations. */
  key: string
  /** The name players know. */
  name: string
  imageId?: string
  /** Which way its art faces as drawn (default right); the stage mirrors it to face the way it stands or walks. */
  facing?: Facing
  /** The side of the stage it stands on (default right). */
  side?: 'left' | 'right'
  /** It is speaking: it comes forward, the others dim. */
  speaking?: boolean
}

/**
 * A map as players see it (location-map.ts `playerMap`): its image (or sketch), its revealed rooms, and the active PCs'
 * chips where they are (on a sketch, a dot for each revealed place too); never a place's name, key or other text, nor
 * an NPC.
 */
export interface PlayerMap {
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
  /** The revealed areas' squares (@common/map-grid `Cell`); never a hidden one's. Keyed opaquely (a place's `playerPlaceKey`, a block's `blockKey`). */
  areas?: { id: string; cells: Cell[] }[]
  /** Framed around the party (`TabPlayer.fit`): the group's PCs, and the squares of its area and those it opens into (@common/location-areas `partyFit`). */
  fit?: PlayerFit
}

/** What a map framed around the party fits: the group's PCs (their markers, with no area), and its area's and its neighbours' squares. */
export interface PlayerFit { pcs: string[]; cells?: Cell[] }

/** A place's point on the players' map: no name, key, face or record id (`id` is opaque: `playerPlaceKey`). */
export interface PlayerPin {
  id: string
  x: number
  y: number
  /** On a block of the map (a passage, no point of its own): the square they stand on, of `PlayerMap.grid` (`x`, `y` unused; @common/location-areas `pinPoint`). */
  cell?: Cell
  /** The PCs there (`inside`: in a place inside it). */
  pcs: { id: string; name: string; color?: string; imageId?: string; inside: boolean }[]
}
