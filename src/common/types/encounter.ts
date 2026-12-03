import type { TrapRef } from './adventure'

export interface EncounterCreature {
  creatureId?: string            // Adventure creature ID (custom or cloned)
  libraryId?: string             // Library creature ID: shared by every adventure, used live like a published one
  compendiumId?: string          // Official compendium entry ID (no import needed)
  /** An NPC (docs/story-and-npcs-plan.md, step 4): its creature fights, under its name, portrait, token and background. */
  npcId?: string
  count: number
  overrideName?: string       // optional rename for this encounter only
  /** What players call it until they identify it ("a shadowy figure"); its combatants carry it. An NPC row uses its NPC's. */
  knownAs?: string
  miniIndicators?: string[]   // One per instance
  overrideHp?: number         // optional HP override (e.g. 1 for minions)
  isMinion?: boolean          // mark as minion: HP=1, XP = standard / 4
  levelAdjust?: number         // ±1 to ±5 level adjustment (DMG p.174)
  monsterTemplates?: string[]  // functional template names, max 2 (1=elite, 2=solo)
  monsterTheme?: {
    name: string              // theme ref: a published theme's name, adventure:<id>, or library:<id>
    attackPower: string       // selected attack power name
    utilityPower: string      // selected utility power name
    skillChoice?: number      // index into parsed skill choice groups (when theme has "X or Y" skills)
  }
}

/** A trap or hazard in an encounter: an adventure trap record or a published trap. */
export interface EncounterTrap extends TrapRef {
  count: number
  overrideName?: string
  /** Shown in the Player window from the start; traps start hidden unless this is set. */
  visible?: boolean
}


/**
 * A skill challenge in an encounter (RC p. 157: on its own as a noncombat encounter, or part of a combat one),
 * by reference like a trap: an adventure challenge record, a Library one, or a published one.
 */
export interface EncounterChallenge {
  challengeId?: string
  /** A Library entry (shared by every adventure), used live like a published one. */
  libraryId?: string
  compendiumId?: string
  /** Its level here: default the challenge's own, or for one that follows the party's, the encounter's. */
  level?: number
  /** Its name in this encounter (a rename, like a creature or trap row's). */
  overrideName?: string
  /** Progress while it runs: checks that succeeded and failed so far. */
  successes?: number
  failures?: number
}

export interface Encounter {
  id: string
  name: string
  description?: string
  creatures: EncounterCreature[]
  traps?: EncounterTrap[]
  /** Its skill challenges; with no creatures or traps, the encounter is a skill challenge on its own. */
  challenges?: EncounterChallenge[]
  /** Its place: an encounter belongs to a place, an event (`eventId`), or neither (then it names its own `partId`). */
  locationId?: string
  /** Its event (a story event's encounter, @common/story-events): it takes the event's Part. */
  eventId?: string
  /**
   * Its Part, for an encounter in no place or event (one planned for a level on the Rewards page); one in a place takes its
   * place's. Its level frame is that Part's level, for the adventure's party size (`encounterPart`, @common/story).
   */
  partId?: string
  /** The party has overcome it (set when its combat ends; the DM can change it). */
  done?: boolean
  backgroundImageId?: string  // encounter-specific background for player display
  /**
   * The encounter level the DM is building toward (DMG pp. 56-57, "Step-by-Step Encounters"): the builder's budget. While
   * the encounter holds nothing yet, its XP everywhere it is counted is that budget (@common/rules/encounter-target).
   */
  targetLevel?: number
  /** The DMG encounter template it's built to (DMG pp. 58-59), by name: a guide for picking its monsters. */
  template?: string
  tags: string[]
  createdAt: string
  updatedAt: string
}

/** An encounter row resolved for preview and combat: the kit monster with the row's adjustments applied. */
export interface EncounterRowPreview {
  monster: import('@kit').Monster
  attribution: import('../rules/adjust-monster').Attribution
  entityId?: string
  imageId?: string
  tokenImageId?: string
  /** Which way its art (imageId) faces (default right). */
  facing?: import('./scene').Facing
  /** A row naming an NPC: the NPC, and its name (the row's name before a rename). */
  npcId?: string
  npcName?: string
  /** A row naming an NPC: the NPC's known-as name and whether it is revealed. */
  knownAs?: string
  nameRevealed?: boolean
  /** Rank before the row's adjustments (a printed minion can't take templates). */
  baseRank: import('@kit').Rank
  /** Refs of the templates whose prerequisites the adjusted monster meets. */
  eligible: string[]
}
