// An encounter's creatures as combatants: each row resolved to a kit monster (an adventure creature
// record, a Library one, or the published entry; a clone never stands in for its original) with the row's
// templates, theme, level adjustment, and minion setting applied. Library entries are used live, like
// published ones: an edit to one shows in every adventure's encounters (combat keeps what it started with).

import type { Monster, MonsterTemplate, MonsterTheme, SkillChallenge, Trap } from '@kit'
import type { AdventureRecord, ChallengeRecord, CombatantState, CompendiumAnnotation, CreatureRecord, Encounter, EncounterChallenge, EncounterCreature, EncounterRowPreview, EncounterTrap, Arc, Location, Npc, Part, PlayerCharacter, StoryEvent, TrapRef } from '@common/types'
import { asNpc, encounterRowName, npcCreatureRef } from '@common/npcs'
import { generateId } from '@common/utils/id'
import type { EncounterContents } from '@common/encounter-name'
import { adjustMonster, templateAllowed } from '@common/rules/adjust-monster'
import { challengeLevel, challengeXp, isSkillChallenge } from '@common/rules/rewards'
import { storyLevels } from '@common/story-levels'
import { designedPartySize, DEFAULT_PARTY_SIZE } from '@common/story'
import { plannedEncounterXp } from '@common/rules/encounter-target'
import { partyLevel } from '@common/rules/party'
import { getKitEntry, publishedTemplateList, publishedThemeList } from '../compendium/kit'
import { getActiveAdventure, getActiveAdventureId, listEntities, loadAnnotations } from '../data/adventure-store'
import { listLibrary } from '../data/library-store'

export interface EncounterSources {
  creatures: CreatureRecord[]
  /** The Library's creatures and traps (referenced by `libraryId`). */
  library?: { creatures: CreatureRecord[]; traps: AdventureRecord<Trap>[] }
  published: (id: string) => Monster | null
  templates: { ref: string; template: MonsterTemplate }[]
  themes: { ref: string; theme: MonsterTheme }[]
  annotations: Record<string, CompendiumAnnotation>
  traps: Trap[]
  publishedTrap: (id: string) => Trap | null
  /** Skill challenges: adventure records, the Library's, and a published one by id. */
  challenges?: ChallengeRecord[]
  libraryChallenges?: ChallengeRecord[]
  publishedChallenge?: (id: string) => SkillChallenge | null
  /** The party's level now: the level of an encounter without a Part (for challenges that follow the party). */
  partyLevel?: number
  /** An encounter's level frame, its derived level (@common/story-levels; for challenges that follow the party). */
  frameOf?: (e: Encounter) => number | undefined
  /** Traps noted on the encounter's location or event; they join its combat hidden. */
  locationTraps?: TrapRef[]
  /** The adventure's NPCs (rows naming one fight as its creature). */
  npcs?: Npc[]
  /** The party size the adventure is designed for: an empty encounter with a target level counts its budget for it. */
  partySize?: number
}

/** By ref ("adventure:<id>", "library:<id>", or a published name), falling back to the name (older encounters). */
function byRef<T extends { ref: string }>(list: T[], ref: string, name: (t: T) => string): T | undefined {
  return list.find(t => t.ref === ref) ?? list.find(t => name(t) === ref)
}

type RowBase = { monster: Monster; entityId?: string; imageId?: string; tokenImageId?: string; facing?: import('@common/types').Facing; npcId?: string; npcName?: string; knownAs?: string; nameRevealed?: boolean }

/**
 * The row's creature before adjustments, with the images combat shows for it. A row naming an NPC is its creature (linked
 * or its own, live) as the NPC: its name, background, portrait and token, each falling back to the creature's.
 */
function rowBase(ec: EncounterCreature, s: EncounterSources): RowBase | null {
  if (ec.npcId) {
    const npc = s.npcs?.find(n => n.id === ec.npcId)
    if (!npc?.creature) return null
    const base = rowBase({ ...npcCreatureRef(npc.creature), count: ec.count }, s)
    return base && asNpc(base, npc)
  }
  if (ec.creatureId || ec.libraryId) {
    const r = ec.creatureId ? s.creatures.find(x => x.id === ec.creatureId) : s.library?.creatures.find(x => x.id === ec.libraryId)
    return r ? { monster: structuredClone(r.content), entityId: r.id, imageId: r.art?.imageId, tokenImageId: r.art?.tokenImageId, facing: r.art?.facing } : null
  }
  if (!ec.compendiumId) return null
  const monster = s.published(ec.compendiumId)
  const ann = s.annotations[ec.compendiumId]
  return monster ? { monster, entityId: ec.compendiumId, imageId: ann?.imageId, tokenImageId: ann?.tokenImageId, facing: ann?.facing } : null
}

export type RowTheme = { name: string; attackPower: string; utilityPower: string; skillChoice?: number } | null

export type ResolvedRow = EncounterRowPreview

/**
 * Companions joining a fight on the party's side (`Npc.with`, DMG2 p. 33): each NPC as an encounter row naming it
 * would fight (its creature, linked or its own, as the NPC), one each, marked `ally`. One without a creature stays out.
 */
export function companionCombatants(npcs: readonly Npc[], s: EncounterSources): CombatantState[] {
  return npcs.flatMap(n => creatureCombatants({ creatures: [{ npcId: n.id, count: 1 }] } as unknown as Encounter, { ...s, npcs: s.npcs ?? [...npcs] })
    .map(c => ({ ...c, ally: true })))
}

/** One row's adjusted monster; `theme` previews a different theme choice (null: none). */
export function resolveRow(ec: EncounterCreature, s: EncounterSources, theme: RowTheme | undefined = ec.monsterTheme): ResolvedRow | null {
  const base = rowBase(ec, s)
  if (!base) return null
  const templates = (ec.monsterTemplates ?? []).flatMap(ref => byRef(s.templates, ref, t => t.template.name)?.template ?? [])
  const th = theme ? byRef(s.themes, theme.name, t => t.theme.name)?.theme : undefined
  const adjusted = adjustMonster(base.monster, {
    templates, levelAdjust: ec.levelAdjust, minion: ec.isMinion,
    theme: th && theme ? { theme: th, attack: theme.attackPower, utility: theme.utilityPower, skillChoice: theme.skillChoice } : undefined,
  })
  const eligible = s.templates.filter(t => templateAllowed(adjusted.monster, t.template)).map(t => t.ref)
  return { ...base, ...adjusted, baseRank: base.monster.rank, eligible }
}

export function encounterCombatants(encounter: Encounter, s: EncounterSources): CombatantState[] {
  return [...creatureCombatants(encounter, s), ...trapCombatants(encounter, s)]
}

function creatureCombatants(encounter: Encounter, s: EncounterSources): CombatantState[] {
  return encounter.creatures.flatMap(ec => {
    const row = resolveRow(ec, s)
    if (!row) return []
    const hp = ec.isMinion ? 1 : ec.overrideHp ?? row.monster.hp
    const name = encounterRowName(ec, row)
    // Creatures from the same row roll initiative as a group.
    const initiativeGroupId = ec.count > 1 ? generateId() : undefined
    return Array.from({ length: ec.count }, () => ({
      id: generateId(), name, baseName: name, isPC: false, hp, maxHp: hp, tempHp: 0,
      kind: 'creature' as const, content: row.monster, attribution: row.attribution,
      imageId: row.imageId, tokenImageId: row.tokenImageId, entityId: row.entityId, npcId: row.npcId, initiativeGroupId,
      // What players call it until the reveal: its NPC's (revealed with the NPC), else the row's.
      ...rowKnownAs(ec, row),
      conditions: [], effects: [], usedPowers: {}, usedActionPoints: 0,
    }))
  })
}

/** A trap row's trap: an adventure record, a Library one, or a published trap. */
export function rowTrap(et: EncounterTrap, s: EncounterSources): Trap | null {
  if (et.trapId) return s.traps.find(t => t.id === et.trapId) ?? null
  if (et.libraryId) return s.library?.traps.find(r => r.id === et.libraryId)?.content ?? null
  return et.compendiumId ? s.publishedTrap(et.compendiumId) : null
}

/** A trap reference's identity, the same in main and the renderer (`trap-refs.tsx`). */
export const trapRefKey = (r: TrapRef) => r.trapId ? `trap:${r.trapId}` : r.libraryId ? `library:${r.libraryId}` : `published:${r.compendiumId}`

/** Traps join hidden from the Player window unless their row says otherwise. HP-less traps have 0 HP; combat reads that from the content. */
/** The encounter's traps plus those noted on its location (once each; the encounter's own row wins). */
export function encounterTrapRows(encounter: Encounter, locationTraps: TrapRef[]): EncounterTrap[] {
  const own = encounter.traps ?? []
  const key = trapRefKey
  return [...own, ...locationTraps.filter(r => !own.some(t => key(t) === key(r))).map(r => ({ ...r, count: 1 }))]
}


/** A challenge row's challenge: an adventure record, a Library one, or a published one. */
export function rowChallenge(row: EncounterChallenge, s: EncounterSources): SkillChallenge | null {
  if (row.challengeId) return s.challenges?.find(r => r.id === row.challengeId)?.content ?? null
  if (row.libraryId) return s.libraryChallenges?.find(r => r.id === row.libraryId)?.content ?? null
  return row.compendiumId ? s.publishedChallenge?.(row.compendiumId) ?? null : null
}

/** What an encounter holds, each row resolved as for its XP: creature and trap groups (name, XP each, count), skill challenges by name. */
export function encounterContents(encounter: Encounter, s: EncounterSources): EncounterContents {
  const creatures = encounter.creatures.flatMap(ec => {
    const row = resolveRow(ec, s)
    return row ? [{ name: encounterRowName(ec, row), xp: row.monster.xp ?? 0, count: ec.count }] : []
  })
  const traps = encounterTrapRows(encounter, isSkillChallenge(encounter) ? [] : s.locationTraps ?? []).flatMap(et => {
    const t = rowTrap(et, s)
    return t ? [{ name: et.overrideName || t.name, xp: t.xp ?? 0, count: et.count }] : []
  })
  const challenges = (encounter.challenges ?? []).flatMap(row => { const c = rowChallenge(row, s); return c ? [c.name] : [] })
  return { creatures, traps, challenges }
}

/**
 * An encounter's XP: each creature row's adjusted monster's and each of its traps' (its own and its location's), times the
 * row's count, and its skill challenge's. One holding nothing yet with a target level counts the target's budget for the
 * designed party size (@common/rules/encounter-target).
 */
export function encounterXp(encounter: Encounter, s: EncounterSources): number {
  return plannedEncounterXp(encounter, () => contentsXp(encounter, s), s.partySize ?? DEFAULT_PARTY_SIZE)
}

function contentsXp(encounter: Encounter, s: EncounterSources): number {
  let xp = 0
  for (const ec of encounter.creatures) xp += (resolveRow(ec, s)?.monster.xp ?? 0) * ec.count
  // A skill challenge standing on its own is no fight: its location's traps don't join it.
  for (const et of encounterTrapRows(encounter, isSkillChallenge(encounter) ? [] : s.locationTraps ?? [])) xp += (rowTrap(et, s)?.xp ?? 0) * et.count
  for (const row of encounter.challenges ?? []) {
    const c = rowChallenge(row, s)
    if (c) xp += challengeXp(challengeLevel(row, c, s.frameOf?.(encounter) ?? s.partyLevel), c.complexity)
  }
  return xp
}
function trapCombatants(encounter: Encounter, s: EncounterSources): CombatantState[] {
  return encounterTrapRows(encounter, s.locationTraps ?? []).flatMap(et => {
    const trap = rowTrap(et, s)
    if (!trap) return []
    const name = et.overrideName || trap.name
    const initiativeGroupId = et.count > 1 ? generateId() : undefined
    return Array.from({ length: et.count }, () => ({
      id: generateId(), name, baseName: name, isPC: false, hp: trap.hp ?? 0, maxHp: trap.hp ?? 0, tempHp: 0,
      kind: 'trap' as const, content: trap, hidden: !et.visible, entityId: et.trapId ?? et.libraryId ?? et.compendiumId, initiativeGroupId,
      conditions: [], effects: [], usedPowers: {}, usedActionPoints: 0,
    }))
  })
}

/** The active adventure's creatures, templates, themes, traps, and compendium annotations, the Library's, and the traps of the encounter's place or event (`home`). */
export async function adventureSources(home?: Pick<Encounter, 'locationId' | 'eventId'>): Promise<EncounterSources> {
  const adventureId = getActiveAdventureId()
  const [creatures, templates, themes, annotations, traps, libCreatures, libTemplates, libThemes, libTraps, challenges, libChallenges, pcs] = await Promise.all([
    listEntities<CreatureRecord>('creature'),
    listEntities<AdventureRecord<MonsterTemplate>>('template'),
    listEntities<AdventureRecord<MonsterTheme>>('theme'),
    adventureId ? loadAnnotations(adventureId) : Promise.resolve({}),
    listEntities<AdventureRecord<Trap>>('trap'),
    listLibrary<Monster>('creature'),
    listLibrary<MonsterTemplate>('template'),
    listLibrary<MonsterTheme>('theme'),
    listLibrary<Trap>('trap'),
    listEntities<ChallengeRecord>('challenge'),
    listLibrary<SkillChallenge>('challenge'),
    listEntities<PlayerCharacter>('player-character'),
  ])
  const [npcs, adventure, arcs, parts, locations, events] = await Promise.all([listEntities<Npc>('npc'), getActiveAdventure(), listEntities<Arc>('arc'), listEntities<Part>('part'), listEntities<Location>('location'), listEntities<StoryEvent>('event')])
  const levels = storyLevels({ adventure, arcs, parts, locations, events })
  const event = home?.eventId ? events.find(e => e.id === home.eventId) : undefined
  const location = !event && home?.locationId ? locations.find(l => l.id === home.locationId) : undefined
  return {
    creatures,
    library: { creatures: libCreatures, traps: libTraps },
    published: id => getKitEntry('monster', id) as Monster | null,
    templates: [...publishedTemplateList().map(t => ({ ref: t.name, template: t })), ...templates.map(r => ({ ref: `adventure:${r.id}`, template: r.content })), ...libTemplates.map(r => ({ ref: `library:${r.id}`, template: r.content }))],
    themes: [...publishedThemeList().map(t => ({ ref: t.name, theme: t })), ...themes.map(r => ({ ref: `adventure:${r.id}`, theme: r.content })), ...libThemes.map(r => ({ ref: `library:${r.id}`, theme: r.content }))],
    annotations,
    traps: traps.map(r => r.content),
    publishedTrap: id => getKitEntry('trap', id) as Trap | null,
    locationTraps: (event ?? location)?.traps ?? [],
    challenges, libraryChallenges: libChallenges,
    publishedChallenge: id => getKitEntry('challenge', id) as SkillChallenge | null,
    partyLevel: partyLevel(pcs),
    frameOf: e => levels.encounter(e).level,
    npcs,
    partySize: designedPartySize(adventure),
  }
}

/** A row's known-as name for its combatants: its NPC's (and whether the NPC's name is revealed), else its own. */
export function rowKnownAs(ec: Pick<EncounterCreature, 'knownAs'>, row: Pick<RowBase, 'npcId' | 'knownAs' | 'nameRevealed'>): { knownAs?: string; nameRevealed?: boolean } {
  if (row.npcId) return row.knownAs ? { knownAs: row.knownAs, ...(row.nameRevealed ? { nameRevealed: true } : {}) } : {}
  const k = ec.knownAs?.trim()
  return k ? { knownAs: k } : {}
}
