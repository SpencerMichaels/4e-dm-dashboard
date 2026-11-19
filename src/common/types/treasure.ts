// Treasure and level plans. An adventure may span several levels, so plannable things carry the party
// level they are planned for (their level frame): a treasure's `level` now, encounters later. A
// LevelPlan holds what belongs to a level as a whole (for now its treasure mode and rolled slots).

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
  /** The party level this treasure is planned for (its level frame). */
  level: number
  /** An item; `itemLevel` picks the version of a multi-level item (default its lowest). */
  item?: ItemRef & { itemLevel?: number }
  /** Coins, gems and art objects: what they are ("a jade idol and 40 gp") and their total value. */
  money?: { text: string; gp: number }
  /** The level plan's slot this treasure fills (a TreasureSlot key). */
  slot?: string
  /**
   * Where it is placed: a place (a location or an event) or a quest's reward (unplaced with neither). An encounter's
   * treasure is its place's (encounters held treasure until 2026-11-18, legacy-encounter-treasure.ts).
   */
  locationId?: string
  questId?: string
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

/** What belongs to one level as a whole. Stored per level (`levels/<level>.json`, id = the level). */
export interface LevelPlan {
  id: string
  level: number
  treasure?: {
    mode: TreasureMode
    /** The RC treasures rolled for this level, as slots (DMG slots are derived from the level and party size). */
    rolled?: TreasureSlot[]
  }
  updatedAt: string
}

/**
 * A quest: an XP (and treasure) reward for reaching its goal, planned for a level like an encounter.
 * Minor and Major are the books' kinds; Moderate is the RC's weightier minor quest (RC pp. 294-295).
 */
export type QuestKind = 'minor' | 'moderate' | 'major'

export interface Quest {
  id: string
  name: string
  kind: QuestKind
  /** The quest's level, which is also its level frame (the party level it is planned for). */
  level: number
  /** The party has completed it. */
  done?: boolean
  notes?: string
  createdAt: string
  updatedAt: string
}
