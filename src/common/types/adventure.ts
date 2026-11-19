import type { PartTreasure } from './treasure'

export interface Adventure {
  id: string
  name: string
  systemId: string
  createdAt: string       // ISO 8601
  lastOpenedAt: string
  /** A thematic image for the Home board's banner, decoration only (never shown to players). */
  bannerImageId?: string
  /** The adventure's description on the Home board: a note (Markdown, with entity links), like a location's. */
  description?: string
  /** The adventure's widest map, holding the top-level places as pins (the Locations page's top level). */
  mapImageId?: string
  /** Its map turned clockwise in quarter turns, like a location's `mapRotation`. */
  mapRotation?: number
  /** The first Part's level: each Part's level is this plus its place in the order (@common/story). */
  startLevel?: number
  /** The party size it's designed for (information only: the session's party is the active PCs). */
  partySize?: number
}

/** A folder over consecutive Parts: a name and notes. One file each in `arcs/`. */
export interface Arc {
  id: string
  name: string
  notes?: string
  /** Its place among the arcs (sorted; the values need not be contiguous). */
  order: number
  createdAt: string
  updatedAt: string
}

/**
 * One level of the story. Its level is the adventure's `startLevel` plus its index in the order, its number ("Part 2")
 * that index plus one, so the Parts cover one unbroken run of levels by construction (@common/story). One file each in
 * `parts/`.
 */
export interface Part {
  id: string
  /** The Arc holding it; an Arc's Parts are consecutive. */
  arcId: string
  name: string
  notes?: string
  /** Its place in the order (sorted; the values need not be contiguous). */
  order: number
  /** How its level's treasure is budgeted (was a level plan, `levels/<n>.json`). */
  treasure?: PartTreasure
  createdAt: string
  updatedAt: string
}

/** A trap by reference: an adventure trap record, a Library one, or a published trap. */
export interface TrapRef {
  trapId?: string
  /** A Library entry (shared by every adventure), used live like a published one. */
  libraryId?: string
  compendiumId?: string
}

export interface Location {
  id: string
  name: string
  description: string      // What the place is and notes about what is there (plain text)
  imageId?: string          // Reference to uploaded image
  sceneImageId?: string     // Background for the player screen and the location page's banner
  parentId?: string         // The place holding it (a town's building, a crypt's room); none at the top level
  /** Its Part (the story's level it belongs to); the places inside it take the same one unless they name their own (`effectivePart`). */
  partId?: string
  /**
   * An event, not a place: something that happens in the place holding it (an ambush anywhere in town), listed with
   * places as the books list events. Like a place it has a description, at most one encounter, traps and treasure; it
   * never holds places and is never on a map. A place where it may happen can @-mention it.
   */
  event?: boolean
  traps?: TrapRef[]         // Traps and hazards here, the location's own
  /** Its map, seen from above (apart from its banner `sceneImageId`): the places directly in it are pins on it. */
  mapImageId?: string
  /** A blank canvas for its places' pins instead of a map image (a place without one). */
  mapSketch?: boolean
  /** Its map turned clockwise in quarter turns (0, 90, 180, 270) as the DM reads it, here and on the Player window; `mapPos` stays in the unturned image's coordinates. */
  mapRotation?: number
  /** Its pin on the map of the place holding it (the adventure's map at the top level), 0-1 of its width and height; none: not on it. */
  mapPos?: { x: number; y: number }
  /** The letter of its map's keys ("C"), on the place holding the map. */
  keyPrefix?: string
  /** Its key on the map holding it ("3", "3a"), shown after that map's letter ("C3"). Keys never nest: a keyed place with its own map gets a letter of its own. */
  key?: string
  /** Its pin is shown to players (on the Player window's map); hidden by default. */
  revealed?: boolean
  // Its encounter (at most one) is the one whose `locationId` is this location.
  tags: string[]
  createdAt: string
  updatedAt: string
}

/**
 * A way between two places (a road, a door, a secret passage), drawn on the map holding them as a line, or as a stub
 * toward a place off that map. Places only, never events; any two places, not only two on one map. DM only: never
 * sent to the Player window. One file each in `connections/`.
 */
export interface ConnectionArc { along: number; across: number }

export interface Connection {
  id: string
  /** Its ends, location ids; a one-way connection goes from `a` to `b`. */
  a: string
  b: string
  label?: string
  oneWay?: boolean
  /** A way the players don't know of (drawn dashed). */
  secret?: boolean
  /** A note (Markdown, like a description). */
  note?: string
  /**
   * Drawn as an arc through a point given relative to a→b, in the map image's pixels, as fractions of the a→b length:
   * `along` it (0 at a, 1 at b) and `across` it (positive: to the left of a→b). None is straight
   * (@common/location-connections; an older `bend` reads as `{ along: 0.5, across: bend }`, `arcOf`).
   */
  arc?: ConnectionArc
  createdAt: string
  updatedAt: string
}

/**
 * An NPC's attitude toward the party. 4e defines none; these are PF2e's attitude conditions (Pathfinder Player Core
 * pp. 444, 447): Helpful, Friendly, Indifferent, Unfriendly, Hostile. Unset by default.
 */
export type NpcAttitude = 'helpful' | 'friendly' | 'indifferent' | 'unfriendly' | 'hostile'

/**
 * An NPC's creature: linked (an adventure, Shared or published creature, used live as encounter rows use them), or its
 * own (`ownId`: a creature record in the adventure's `creatures/` with `npcId` set, kept with the NPC and out of every
 * creature list).
 */
export type NpcCreature = { creatureId: string } | { libraryId: string } | { compendiumId: string } | { ownId: string }

/** A non-player character: only the name is required. Adventure only (no Shared NPCs yet). One file each in `npcs/`. */
export interface Npc {
  id: string
  name: string
  /** Who they are, as written or as the book prints: a note (Markdown with entity links). */
  background?: string
  /** What changed in play: a note (Markdown with entity links). */
  developments?: string
  /** Full-body portrait, and the token cut from it (the PC's image editor). */
  imageId?: string
  tokenImageId?: string
  tokenCrop?: { x: number; y: number; size: number }
  /** Where they usually are (a place). */
  locationId?: string
  attitude?: NpcAttitude
  /** Its stat block: linked or its own (docs/story-and-npcs-plan.md, step 3). */
  creature?: NpcCreature
  dead?: boolean
  createdAt: string
  updatedAt: string
}

export type EntityType =
  | 'creature'
  | 'encounter'
  | 'location'
  | 'item'
  | 'player-character'
  // Kit-native records in an AdventureRecord envelope
  | 'trap'
  | 'disease'
  | 'template'
  | 'theme'
  | 'challenge'
  // Treasure, quests, and the story's Arcs and Parts
  | 'treasure'
  | 'quest'
  | 'arc'
  | 'part'
  | 'connection'
  | 'npc'
