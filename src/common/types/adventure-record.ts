import type { Disease, Monster, MonsterTemplate, MonsterTheme, SkillChallenge, Trap, Item as KitItem } from '@kit'

/** Adventure presentation that isn't part of the kit content: artwork and its map token. */
export interface RecordArt {
  imageId?: string
  /** Circular token; defaults to a crop of imageId. */
  tokenImageId?: string
  /** Last crop region used to make the token, so re-cropping starts there. */
  tokenCrop?: { x: number; y: number; size: number }
  /** Which way the artwork faces (default right): the stage turns it toward the middle (@common/play-player). */
  facing?: import('./scene').Facing
}

/**
 * An adventure's own creature, item, trap, disease, template, theme, or skill challenge: kit content in an envelope.
 * Bookkeeping stays outside `content`, so the content validates against the kit schema
 * and goes to agents or packs unchanged. Stored at adventures/<id>/<kind dir>/<id>.json.
 */
export interface AdventureRecord<T> {
  id: string
  createdAt: string
  updatedAt: string
  /** The published entry this was cloned from: "published/trap/<compendium id>". */
  basedOn?: string
  content: T
  art?: RecordArt
  /** An NPC's own creature (that NPC's id): kept with it, edited in its pane, left out of every creature list. */
  npcId?: string
}

export type CreatureRecord = AdventureRecord<Monster>
export type ItemRecord = AdventureRecord<KitItem>
export type TrapRecord = AdventureRecord<Trap>
export type DiseaseRecord = AdventureRecord<Disease>
export type TemplateRecord = AdventureRecord<MonsterTemplate>
export type ThemeRecord = AdventureRecord<MonsterTheme>
export type ChallengeRecord = AdventureRecord<SkillChallenge>
