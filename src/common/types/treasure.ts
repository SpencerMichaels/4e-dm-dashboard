// Treasure, quests and level plans. A treasure's level is derived (@common/story-levels): its quest's, its event's,
// its place's, or (in none) its own Part's entry level.

/** An item by reference: an adventure item record, a Library one, or a published item. */
export interface ItemRef {
  itemId?: string
  /** A Library entry (shared by every adventure), used live like a published one. */
  libraryId?: string
  compendiumId?: string
}

/** One treasure: a magic item (or potion) by reference, or monetary treasure as text and its gp value. */
export interface Treasure {
  id: string
  /** Its Part, for treasure in no place, event or quest (theirs take theirs; `treasurePart`). */
  partId?: string
  /** An item; `itemLevel` picks the version of a multi-level item (default its lowest). */
  item?: ItemRef & { itemLevel?: number }
  /** Coins, gems and art objects: what they are ("a jade idol and 40 gp") and their total value. */
  money?: { text: string; gp: number }
  /** The slot of a level's treasure plan this treasure fills (a TreasureSlot key). */
  slot?: string
  /**
   * The level whose plan `slot` belongs to, written with the slot. Levels are derived, so a mark added later may move
   * the treasure to another level: then its slot is another level's and it gets the warning icon (`slotMismatch`).
   * None (a slot filled before 2026-11-20): the level it derives.
   */
  slotLevel?: number
  /**
   * Where it is placed: a place (a location), a story event, or a quest's reward (unplaced with none). An encounter's
   * treasure is its place's or its event's (encounters held treasure until 2026-11-18, legacy-encounter-treasure.ts).
   */
  locationId?: string
  eventId?: string
  questId?: string
  /**
   * Or the NPC carrying it (a fourth holder, exclusive with the others): at the level of where the NPC is now; End Combat
   * offers it when the NPC is defeated; deleting the NPC leaves it at the NPC's place.
   */
  npcId?: string
  /** The party has found it. */
  found?: boolean
  createdAt: string
  updatedAt: string
}

/** How a level's treasure is budgeted: DMG parcels, RC rolled treasures, or free (no slots). */
export type TreasureMode = 'dmg' | 'rc' | 'free'

/** A slot a treasure can fill: a magic item of a level (and, rolled, a rarity), or monetary treasure of a value. */
export interface TreasureSlot {
  key: string
  kind: 'item' | 'money'
  /** Item slots: the item's level. */
  itemLevel?: number
  rarity?: 'common' | 'uncommon' | 'rare'
  /** Money slots: the value in gp. */
  gp?: number
  /** "Parcel 5", "Treasure 3". */
  label: string
  /** Money slots: what was rolled ("2 gems worth 100 gp, 120 gp"). */
  text?: string
}

/** How a level's treasure is budgeted: its mode and, rolled, its RC treasures. */
export interface TreasurePlan {
  mode: TreasureMode
  /** The RC treasures rolled for its level, as slots (DMG slots are derived from the level and party size). */
  rolled?: TreasureSlot[]
}

/**
 * What belongs to one level as a whole (for now its treasure plan), shared by the Parts at that level. Stored per level
 * in `levels/<level>.json`, id = the level. (Parts held it as `Part.treasure` from 2026-11-19 to 11-20.)
 */
export interface LevelPlan {
  id: string
  level: number
  treasure?: TreasurePlan
  updatedAt: string
}

/**
 * A quest: an XP (and treasure) reward for reaching its goal, at its event's level, else its Part's.
 * Minor and Major are the books' kinds; Moderate is the RC's weightier minor quest (RC pp. 294-295).
 */
export type QuestKind = 'minor' | 'moderate' | 'major'

export interface Quest {
  id: string
  name: string
  kind: QuestKind
  /** Its Part, whose entry level is the quest's when it is on no event (@common/story-levels). */
  partId?: string
  /** Its event (a story award): it takes the event's level. */
  eventId?: string
  /** The party has completed it. */
  done?: boolean
  notes?: string
  createdAt: string
  updatedAt: string
}
