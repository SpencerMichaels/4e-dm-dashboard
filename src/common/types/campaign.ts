export interface Campaign {
  id: string
  name: string
  systemId: string
  createdAt: string       // ISO 8601
  lastOpenedAt: string
  /** A thematic image for the Home board's banner, decoration only (never shown to players). */
  bannerImageId?: string
  /** The campaign's description on the Home board: a note (Markdown, with entity links), like a location's. */
  description?: string
}

/** A trap by reference: a campaign trap record, a Library one, or a published trap. */
export interface TrapRef {
  trapId?: string
  /** A Library entry (shared by every campaign), used live like a published one. */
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
  /**
   * An event, not a place: something that happens in the place holding it (an ambush anywhere in town), listed with
   * places as the books list events. Like a place it has a description, at most one encounter, traps and treasure; it
   * never holds places and is never on a map. A place where it may happen can @-mention it.
   */
  event?: boolean
  traps?: TrapRef[]         // Traps and hazards here, the location's own
  // Its encounter (at most one) is the one whose `locationId` is this location.
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface MapData {
  id: string
  name: string
  imageId: string
  pins: MapPin[]
  createdAt: string
  updatedAt: string
}

export interface MapPin {
  id: string
  x: number               // 0-1 normalized
  y: number               // 0-1 normalized
  label: string
  linkedEntityType?: EntityType
  linkedEntityId?: string
}

export type EntityType =
  | 'creature'
  | 'encounter'
  | 'location'
  | 'item'
  | 'player-character'
  | 'map'
  // Kit-native records in a CampaignRecord envelope
  | 'trap'
  | 'disease'
  | 'template'
  | 'theme'
  | 'challenge'
  // Treasure (per level frame) and per-level plans
  | 'treasure'
  | 'level'
  | 'quest'
