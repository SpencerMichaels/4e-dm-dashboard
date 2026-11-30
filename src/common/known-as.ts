// Alternate names: what players call someone until they learn more ("the hooded stranger"). An NPC keeps its own
// (`Npc.knownAs`, `Npc.nameRevealed`); an encounter row names a monster the party hasn't identified
// (`EncounterCreature.knownAs`), and its combatants carry it (`CombatantState.knownAs`; a non-NPC combatant's reveal is
// combat state, an NPC combatant's is its NPC's). The Player window only ever gets the known-as name before the reveal:
// main masks every real name in what it sends there (`playerCombatNames`, `maskNames`).

/** What can carry a known-as name. */
export interface KnownAs {
  knownAs?: string
  nameRevealed?: boolean
}

/** Its known-as name while the real one is hidden from players (set and not revealed), else undefined. */
export function hiddenAs(x: KnownAs): string | undefined {
  const k = x.knownAs?.trim()
  return k && !x.nameRevealed ? k : undefined
}

/** The name players see: the known-as name until the reveal, else the name. */
export const playerName = (x: KnownAs & { name: string }) => hiddenAs(x) ?? x.name

/**
 * A combatant's name as players see it: its display name ("Red Orc Raider 2 (bow)") with the creature's name in it
 * (`baseName`) put as its known-as name ("Red a shadowy figure 2 (bow)" reads badly, so the known-as name keeps only the
 * mini number: "a shadowy figure 2"), or the known-as name alone when the name has no creature name in it.
 */
export function combatantPlayerName(c: KnownAs & { name: string; baseName?: string; miniNumber?: number }): string {
  const k = hiddenAs(c)
  if (!k) return c.name
  return c.miniNumber != null ? `${k} ${c.miniNumber}` : k
}

/** Real name to the name players see, for `maskNames`. */
export type NameMask = [real: string, shown: string]

/** The masks for these combatants: each hidden one's display name and creature name (and its NPC's name, `npcName`). */
export function combatNameMasks(cs: Iterable<KnownAs & { name: string; baseName?: string; miniNumber?: number; npcName?: string }>): NameMask[] {
  const masks: NameMask[] = []
  for (const c of cs) {
    const k = hiddenAs(c)
    if (!k) continue
    masks.push([c.name, combatantPlayerName(c)])
    if (c.baseName) masks.push([c.baseName, k])
    if (c.npcName) masks.push([c.npcName, k])
  }
  return masks
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Puts each real name in `text` as players know it: whole words only ("Al" never touches "Also"), longest first (so
 * "Red Orc Raider 2" goes before "Orc Raider").
 */
export function maskText(text: string, masks: readonly NameMask[]): string {
  const real = masks.filter(([r, s]) => r.trim() && r !== s)
  if (!real.length || !text) return text
  const sorted = [...real].sort((a, b) => b[0].length - a[0].length)
  const shown = new Map(sorted.map(([r, s]) => [r, s]))
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${sorted.map(([r]) => escape(r)).join('|')})(?![\\p{L}\\p{N}])`, 'gu')
  return text.replace(re, m => shown.get(m) ?? m)
}

/** Every string in `value` (deep: objects, arrays) with the real names masked; keys and other values as they are. */
export function maskNames<T>(value: T, masks: readonly NameMask[]): T {
  if (!masks.some(([r, s]) => r.trim() && r !== s)) return value
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return maskText(v, masks)
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    return v
  }
  return walk(value) as T
}

/** The DM side's tooltip for a known-as name. */
export const knownAsTitle = (k: string) => `Players know them as ${k}`
