import type { MapGrid } from '../map-grid'

export interface Adventure {
  id: string
  name: string
  systemId: string
  createdAt: string       // ISO 8601
  lastOpenedAt: string
  /** A thematic image for Play's banner, decoration only (never shown to players). */
  bannerImageId?: string
  /** The adventure's description on Play: a note (Markdown, with entity links), like a location's. */
  description?: string
  /**
   * Its top level: a place in its own right (the setting: a world, a region, a town), the one place with no parent;
   * every other place is inside it. Made with the adventure, or by legacy-root-location.ts when an older one opens
   * (which moves the adventure's old map fields onto it).
   */
  rootLocationId?: string
  /** 1 since the passages Find rooms made became map blocks, 2 once those left without squares went too (legacy-passages.ts, 2026-11-20). */
  mapVersion?: number
  /** Its first level, where the story starts unless a level mark says otherwise (@common/story-levels). */
  startLevel?: number
  /** The party size it's designed for (information only: the session's party is the active PCs). */
  partySize?: number
  /** The story's data version: 2 since Parts carry no level (legacy-story-v2.ts converts older adventures). */
  storyVersion?: number
  /** The play dashboard's tabs (Play, @common/play): each group of PCs, where they are, and what the DM added to it. */
  play?: import('../play').PlayState
}

/** A book or module-sized folder of Parts: a name, notes, and optionally the level-up that ends it. One file each in `arcs/`. */
export interface Arc {
  id: string
  name: string
  notes?: string
  /** Its place among the arcs (sorted; the values need not be contiguous). */
  order: number
  /** The level-up that ends it (the next Arc starts there); none: open-ended, the next starts at the level in effect. */
  endLevel?: number
  createdAt: string
  updatedAt: string
}

/**
 * A grouping of story content, with no level of its own: its levels come from level marks (@common/story-levels). Parts
 * keep reading order (Arc order, then their order within it) but may run side by side in play. One file each in `parts/`.
 */
export interface Part {
  id: string
  /** The Arc holding it; none after its Arc was deleted. */
  arcId?: string
  name: string
  notes?: string
  /** Its place among its Arc's Parts (sorted; the values need not be contiguous). */
  order: number
  /** "Level N from here": its entry level (@common/story-levels). */
  levelMark?: number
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
  parentId?: string         // The place holding it (a town's building, a crypt's room); none only on the adventure's root (`Adventure.rootLocationId`)
  /** Its Part; the places inside it take the same one unless they name their own (`effectivePart`). */
  partId?: string
  /** "Level N from here": the level of it and the places inside it (@common/story-levels). */
  levelMark?: number
  traps?: TrapRef[]         // Traps and hazards here, the location's own
  /** Its map, seen from above (apart from its banner `sceneImageId`): the places directly in it are pins on it. */
  mapImageId?: string
  /** A blank canvas for its places' pins instead of a map image (a place without one). */
  mapSketch?: boolean
  /** Its map turned clockwise in quarter turns (0, 90, 180, 270) as the DM reads it, here and on the Player window; `mapPos` stays in the unturned image's coordinates. */
  mapRotation?: number
  /** Its map's grid (a battle map's squares): found by Find rooms, adjusted by the DM (Grid…); its places' areas are squares of it (@common/map-grid). */
  mapGrid?: MapGrid
  /**
   * Floor on its map that is no place's (a corridor, a hall no key names): blocks of its grid's squares, unnamed, shown
   * on that map alone (@common/map-blocks). Find rooms makes them; the DM paints them, reveals them, or makes one a place.
   */
  mapBlocks?: MapBlock[]
  /**
   * Where the rooms and blocks on its map open into each other (a doorway, a door): the sides between squares of two
   * areas that Find rooms found open, written by it each time (@common/map-exits). None (a map Find rooms never ran on
   * since): any side two areas share counts, as it does for an area painted since.
   */
  mapOpenings?: MapOpenings
  /** Its pin on the map of the place holding it (none on the root), 0-1 of its width and height; none: not on it. */
  mapPos?: { x: number; y: number }
  /**
   * More points of its room on the map holding it, 0-1 like `mapPos`, when its key names several rooms (a label printed
   * in each: three guest rooms, a hall and its tower): Find rooms fills from each into this place. No pin is drawn for them.
   */
  mapSeeds?: { x: number; y: number }[]
  /** The letter of its map's keys ("C"), on the place holding the map. */
  keyPrefix?: string
  /** Its key on the map holding it ("3", "3a"), shown after that map's letter ("C3"). Keys never nest: a keyed place with its own map gets a letter of its own. */
  key?: string
  /** Its pin is shown to players (on the Player window's map); hidden by default. Revealed, its area shows them its part of the map. */
  revealed?: boolean
  /** Its room on the map holding it (a battle map): squares of that map's grid, found from its pin by Find rooms (@common/room-areas) or painted by the DM. */
  area?: LocationArea
  // Its encounter (at most one) is the one whose `locationId` is this location.
  tags: string[]
  createdAt: string
  updatedAt: string
}

/**
 * A place's area on its parent's map image: squares of that map's grid (`mapGrid`), a row to a string ("4: 3..9, 12";
 * @common/map-grid `encodeSquares`). A square belongs to one place at most; a place's squares may be in several pieces.
 */
export interface LocationArea {
  /** Its squares; none when the DM erased them all (until the next Find rooms). */
  squares: string[]
  /** Painted or erased by the DM since the last Find rooms (which replaces it, after asking). */
  manual?: boolean
}

/**
 * The open sides between squares of two areas on a map (`Location.mapOpenings`): `right`, the squares whose right side
 * is open into the square beside it; `down`, those whose bottom side is; each encoded as an area's squares
 * (@common/map-grid `encodeSquares`).
 */
export interface MapOpenings { right: string[]; down: string[] }

/**
 * A block of floor on a map (`Location.mapBlocks`): squares of that map's grid no place has, as
 * Find rooms found them or the DM painted them. Not a place: no name, no notes; it shows on its map and nowhere else.
 */
export interface MapBlock {
  /** Short, to tell it apart on its map (selection; Find rooms keeps it on the floor found again); unique on its map. */
  id: string
  /** Its squares, encoded as a place's (`LocationArea.squares`). */
  squares: string[]
  /** Shown to players (the Player window's map shows its squares). */
  revealed?: boolean
  /** Painted by the DM since the last Find rooms (which replaces it, after asking). */
  manual?: boolean
}

/**
 * A way between two places (a road, a door, a secret passage), drawn on the map holding them as a line, or as a stub
 * toward a place off that map. Any two places, not only two on one map. DM only: never
 * sent to the Player window. One file each in `connections/`.
 */
export interface ConnectionArc { along: number; across: number }

export interface Connection {
  id: string
  /**
   * Its ends, location ids; a one-way connection goes from `a` to `b`. An end may be a block of a battle map (an unnamed
   * hallway, stairs up from it; 2026-12-11): its `a` (or `b`) is then the place holding that map and `aBlock` (`bBlock`)
   * the block's id there (`Location.mapBlocks`). A block gone since (Find rooms changed the map, or it was deleted) reads
   * as that place (@common/location-connections `endKey`), the pane warning of it.
   */
  a: string
  b: string
  aBlock?: string
  bBlock?: string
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
 * Something that happens in the story: a node of a Part's storyline (docs/story-and-npcs-plan.md). It holds what a
 * Location event held until 2026-11-19 (notes, at most one encounter, traps, treasure) plus its place in the storyline.
 * Where it happens is an `@` link in its notes (`[Old Chapel](location:<id>)`), never a parent. Its encounter is the one
 * whose `eventId` is this event, its treasure the treasure whose `eventId` is; both take its Part. One file each in
 * `events/` (@common/story-events).
 */
export interface StoryEvent {
  id: string
  /** Its Part; none ("No part") only for events migrated from locations whose place had no Part. */
  partId?: string
  /** Its number in its Part's storyline ("1", "2a"). */
  number: string
  name: string
  /** A note (Markdown with entity links): what happens. Its links are mentions; where it happens is `where`. */
  notes: string
  /**
   * Where it happens: place ids, in the DM's order (none: not said). Set by the DM (the event pane's Where line), never
   * inferred from the notes' links (a converted book links every place a text mentions).
   */
  where?: string[]
  /** A trigger ("first return to town"): an event with one needs no incoming link to be reachable. */
  when?: string
  done?: boolean
  /** Its banner: the Player window's background for its encounter's fight unless the encounter has its own. */
  bannerImageId?: string
  /** Its card's centre on its Part's storyline graph, in canvas units (unbounded, negative too; before migration v3, 0-1 of a 1200x900 sheet). */
  pos?: { x: number; y: number }
  /** Traps and hazards in it (as a location's); they join its encounter's combat hidden. */
  traps?: TrapRef[]
  /** "Level N from here": the level of it and the events after it in its Part's storyline (@common/story-levels). */
  levelMark?: number
  createdAt: string
  updatedAt: string
}

/** "Leads to": a link from event `a` to event `b` (they may be in different Parts), optionally labelled. One file each in `event-links/`. */
export interface EventLink {
  id: string
  a: string
  b: string
  label?: string
  /** Drawn as an arc, as a connection's (`Connection.arc`). */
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
  /** How they fight or scheme: a note (Markdown with entity links), the third of the NPC pane's notes. */
  tactics?: string
  /** Full-body portrait, and the token cut from it (the PC's image editor). */
  imageId?: string
  tokenImageId?: string
  tokenCrop?: { x: number; y: number; size: number }
  /** Which way the portrait faces (default right): the stage turns it toward the middle (@common/play-player). */
  facing?: import('./scene').Facing
  /** Where they are now (a place): prep sets it, play moves it (main keeps `placeHistory`). */
  locationId?: string
  /** The block of that place's map they stand on, as a PC's (`PlayerCharacter.blockId`): a companion follows its PC into one. */
  blockId?: string
  /** The places they left, newest first (main records each move, @common/play `withVisit`), as a PC's. */
  placeHistory?: import('../play').PlaceVisit[]
  /**
   * A companion: the PC it goes with (@common/npcs `companionPc`). It goes wherever that PC goes (main moves it with the
   * PC, with history), is in that PC's tab's Cast, and joins combat from there on the party's side (DMG2 p. 33).
   */
  with?: string
  attitude?: NpcAttitude
  /** Its stat block: linked or its own (docs/story-and-npcs-plan.md, step 3). */
  creature?: NpcCreature
  dead?: boolean
  /** What players call them until they learn more ("the hooded stranger"): the Player window says it until `nameRevealed` (@common/known-as). */
  knownAs?: string
  /** The party has learned the name: everywhere at once (every combat too). */
  nameRevealed?: boolean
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
  // Treasure, quests, per-level plans, and the story's Arcs and Parts
  | 'treasure'
  | 'level'
  | 'quest'
  | 'arc'
  | 'part'
  | 'connection'
  | 'npc'
  // The story's events and the links between them
  | 'event'
  | 'event-link'
