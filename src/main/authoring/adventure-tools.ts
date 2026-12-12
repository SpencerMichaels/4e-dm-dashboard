// The authoring MCP server's adventure tools: an agent reads and writes the open adventure's records (places, events,
// links, Parts, NPCs, encounters, treasure, quests, connections, level plans) through main's own save, delete and story
// commands, so the open dashboard updates live and every rule main applies on a save (a place put in the tree, an NPC's
// history, a deleted place's contents moved up) applies to the agent's writes too. Compendium kinds (creatures, items,
// traps, diseases, templates, themes, skill challenges) are not here: they go through working copies (create_draft).
// Saves merge onto what is stored (a field given replaces it, null removes it), refuse a record that would break the
// app (a missing name, two holders), and report references to nothing as warnings: structure stays forgiving.

import type { Adventure, Arc, EntityType, Part, StoryEvent } from '../../common/types'
import { nextEventNumber } from '../../common/story-events'
import { nextArcOrder } from '../../common/story'

/** The record types an agent saves here; each with what it refers to and its Markdown fields. */
export const ADVENTURE_TYPES = ['location', 'event', 'event-link', 'connection', 'arc', 'part', 'npc', 'encounter', 'treasure', 'quest', 'level'] as const
export type AdventureType = typeof ADVENTURE_TYPES[number]

/** Fields naming another record, by the type they name. */
export const REFS: Record<AdventureType, [field: string, type: AdventureType | 'pc', many?: boolean][]> = {
  location: [['parentId', 'location'], ['partId', 'part']],
  event: [['partId', 'part'], ['where', 'location', true]],
  'event-link': [['a', 'event'], ['b', 'event']],
  connection: [['a', 'location'], ['b', 'location']],
  arc: [],
  part: [['arcId', 'arc']],
  npc: [['locationId', 'location'], ['with', 'pc']],
  encounter: [['locationId', 'location'], ['eventId', 'event'], ['partId', 'part']],
  treasure: [['locationId', 'location'], ['eventId', 'event'], ['questId', 'quest'], ['npcId', 'npc'], ['partId', 'part']],
  quest: [['partId', 'part'], ['eventId', 'event']],
  level: [],
}

/** Fields holding notes (Markdown with entity links, `[Name](kind:id)`). */
export const NOTES: Record<AdventureType, string[]> = {
  location: ['description'], event: ['notes'], 'event-link': [], connection: ['note'], arc: ['notes'], part: ['notes'],
  npc: ['background', 'developments', 'tactics'], encounter: ['description'], treasure: [], quest: ['notes'], level: [],
}

/** Entity link kinds kept in the adventure (compendium links may name the Library or the content pack: not checked). */
const LINK_TYPES: Record<string, AdventureType | 'pc'> = { location: 'location', event: 'event', npc: 'npc', encounter: 'encounter', pc: 'pc' }

/** Fields main keeps, never an agent's. */
const MAIN_FIELDS: Partial<Record<AdventureType, string[]>> = { npc: ['placeHistory'] }

/** What the tools need of main: the open adventure's store and its commands (adventure-handlers, story-handlers). */
export interface AdventureDeps {
  active(): Promise<Adventure | null>
  list(type: EntityType): Promise<Record<string, any>[]>
  get(type: EntityType, id: string): Promise<Record<string, any> | null>
  /** Main's ENTITY_SAVE: the record as saved. */
  save(type: EntityType, record: Record<string, any>): Promise<Record<string, any>>
  /** Main's ENTITY_DELETE. */
  remove(type: EntityType, id: string): Promise<void>
  update(patch: Partial<Adventure>): Promise<Adventure | null>
  create(name: string): Promise<Adventure>
  open(id: string): Promise<Adventure | null>
  importImage(path: string): Promise<string>
  partAdd(arcId: string | null | undefined, index: number | undefined): Promise<Part>
  partMove(partId: string, index: number, arcId: string | null): Promise<void>
  partDelete(partId: string): Promise<void>
  arcDelete(arcId: string): Promise<void>
  newId(): string
  now(): string
}

export const ADVENTURE_METHODS = ['adventure', 'adventure_create', 'adventure_open', 'adventure_update', 'records', 'save_records', 'delete_records', 'import_image', 'part_add', 'part_move', 'part_delete', 'arc_delete', 'check_adventure'] as const
export const isAdventureMethod = (m: string): m is typeof ADVENTURE_METHODS[number] => (ADVENTURE_METHODS as readonly string[]).includes(m)

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const str = (v: unknown) => typeof v === 'string'
const typeOf = (t: unknown): AdventureType => {
  if (typeof t !== 'string' || !(ADVENTURE_TYPES as readonly string[]).includes(t)) throw new Error(`type must be one of ${ADVENTURE_TYPES.join(', ')} (compendium kinds go through create_draft)`)
  return t as AdventureType
}
const pick = (r: Record<string, any>, fields?: string[]) => fields?.length ? Object.fromEntries(['id', ...fields].filter(f => f in r).map(f => [f, r[f]])) : r

/** The ids each link in `md` names, by kind: `[Name](kind:id)`. */
export function linksIn(md: string): { kind: string; id: string }[] {
  return [...md.matchAll(/\]\(([a-z-]+):([^)\s]+)\)/g)].map(m => ({ kind: m[1], id: m[2] }))
}

/** Why `r` can't be saved as a `type` (empty: it can). */
export function problemsOf(type: AdventureType, r: Record<string, any>): string[] {
  const p: string[] = []
  const need = (f: string) => { if (!str(r[f]) || !r[f].trim()) p.push(`${f} is required`) }
  const opt = (f: string, check: (v: any) => boolean, what: string) => { if (r[f] !== undefined && !check(r[f])) p.push(`${f} must be ${what}`) }
  const level = (v: any) => Number.isInteger(v) && v >= 1 && v <= 30
  const point = (v: any) => v && typeof v.x === 'number' && typeof v.y === 'number'
  for (const [f, , many] of REFS[type]) opt(f, many ? v => Array.isArray(v) && v.every(str) : str, many ? 'a list of ids' : 'an id')
  for (const f of NOTES[type]) opt(f, str, 'text (Markdown)')
  switch (type) {
    case 'location':
      need('name')
      opt('description', str, 'text'); opt('tags', v => Array.isArray(v) && v.every(str), 'a list of strings')
      opt('mapPos', v => point(v) && v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1, '{x, y} within 0-1 of its parent\'s map')
      opt('mapSeeds', v => Array.isArray(v) && v.every(point), 'a list of {x, y}')
      opt('key', str, 'text'); opt('keyPrefix', v => str(v) && /^[A-Z]$/.test(v), 'one letter A-Z')
      opt('levelMark', level, 'a level 1-30'); opt('revealed', v => typeof v === 'boolean', 'true or false')
      if (r.parentId && r.parentId === r.id) p.push('a place can\'t hold itself')
      break
    case 'event':
      need('name'); need('number'); opt('when', str, 'text'); opt('done', v => typeof v === 'boolean', 'true or false')
      opt('pos', point, '{x, y}'); opt('levelMark', level, 'a level 1-30')
      break
    case 'event-link':
      need('a'); need('b')
      if (r.a && r.a === r.b) p.push('a and b must differ')
      opt('label', str, 'text')
      break
    case 'connection':
      // An end may be a block of a battle map: `a` the place holding the map, `aBlock` the block's id there.
      need('a'); need('b')
      opt('aBlock', str, 'a block id on the map of a'); opt('bBlock', str, 'a block id on the map of b')
      if (r.a && r.a === r.b && (r.aBlock ?? '') === (r.bBlock ?? '')) p.push('a and b must differ')
      opt('label', str, 'text')
      break
    case 'arc': need('name'); opt('order', Number.isFinite, 'a number'); opt('endLevel', level, 'a level 1-30'); break
    case 'part': opt('name', str, 'text'); opt('levelMark', level, 'a level 1-30'); break
    case 'npc':
      need('name')
      opt('attitude', v => ['helpful', 'friendly', 'indifferent', 'unfriendly', 'hostile'].includes(v), 'helpful, friendly, indifferent, unfriendly or hostile')
      opt('dead', v => typeof v === 'boolean', 'true or false'); opt('knownAs', str, 'text')
      opt('creature', v => v && ['creatureId', 'libraryId', 'compendiumId', 'ownId'].filter(k => str(v[k])).length === 1, 'one of {creatureId}, {libraryId}, {compendiumId}, {ownId}')
      break
    case 'encounter':
      opt('name', str, 'text'); opt('creatures', Array.isArray, 'a list'); opt('targetLevel', level, 'a level 1-30')
      if (r.locationId && r.eventId) p.push('an encounter belongs to a place or an event, not both')
      break
    case 'treasure': {
      const holders = ['locationId', 'eventId', 'questId', 'npcId'].filter(f => r[f])
      if (holders.length > 1) p.push(`a treasure has one holder at most (${holders.join(', ')})`)
      if (!r.item && !r.money) p.push('a treasure is an item ({item: {itemId | libraryId | compendiumId}}) or money ({money: {text, gp}})')
      opt('item', v => v && ['itemId', 'libraryId', 'compendiumId'].filter(k => str(v[k])).length === 1, 'one of {itemId}, {libraryId}, {compendiumId}')
      opt('money', v => v && str(v.text) && typeof v.gp === 'number' && v.gp >= 0, '{text, gp}')
      break
    }
    case 'quest':
      need('name')
      if (!['minor', 'moderate', 'major'].includes(r.kind)) p.push('kind must be minor, moderate or major')
      break
    case 'level':
      if (!level(r.level)) p.push('level must be a level 1-30')
      else if (r.id !== String(r.level)) p.push('a level plan\'s id is its level')
      break
  }
  return p
}

type Index = Map<string, Set<string>>
async function indexOf(deps: AdventureDeps): Promise<Index> {
  const ix: Index = new Map()
  for (const t of [...ADVENTURE_TYPES, 'player-character'] as const) ix.set(t === 'player-character' ? 'pc' : t, new Set((await deps.list(t)).map(r => r.id)))
  // The blocks of each map, as "<place id>:<block id>" (a connection may end on one).
  ix.set('block', new Set((await deps.list('location')).flatMap(l => (l.mapBlocks ?? []).map((b: { id: string }) => `${l.id}:${b.id}`))))
  return ix
}

/** References in `r` (a `type`) to records that don't exist. */
function danglingIn(type: AdventureType, r: Record<string, any>, ix: Index): string[] {
  const out: string[] = []
  for (const [f, to, many] of REFS[type]) {
    const ids: string[] = many ? (Array.isArray(r[f]) ? r[f] : []) : r[f] ? [r[f]] : []
    for (const id of ids) if (!ix.get(to)?.has(id)) out.push(`${f}: no ${to} ${id}`)
  }
  if (type === 'connection') for (const side of ['a', 'b']) {
    const block = r[`${side}Block`]
    if (block && ix.get('location')?.has(r[side]) && !ix.get('block')?.has(`${r[side]}:${block}`)) out.push(`${side}Block: no block ${block} on the map of ${r[side]} (it reads as that place)`)
  }
  for (const f of NOTES[type]) for (const l of linksIn(r[f] ?? '')) {
    const to = LINK_TYPES[l.kind]
    if (to && !ix.get(to)?.has(l.id)) out.push(`${f}: link to no ${l.kind} ${l.id}`)
    if (to === type && l.id === r.id) out.push(`${f}: links to itself`)
  }
  return out
}

/** The adventure's own text fields (its description). */
function adventureDangling(a: Adventure, ix: Index): string[] {
  return linksIn(a.description ?? '').filter(l => LINK_TYPES[l.kind] && !ix.get(LINK_TYPES[l.kind])?.has(l.id)).map(l => `description: link to no ${l.kind} ${l.id}`)
}

/** Runs one adventure tool. */
export async function adventureCall(deps: AdventureDeps, method: string, a: any): Promise<unknown> {
  const needOpen = async () => {
    const adventure = await deps.active()
    if (!adventure) throw new Error('No adventure is open in the dashboard: open one (adventure_open) or make one (adventure_create)')
    return adventure
  }
  switch (method) {
    case 'adventure': {
      const adventure = await deps.active()
      if (!adventure) return { adventure: null }
      const { play: _play, ...rest } = adventure
      const counts = Object.fromEntries(await Promise.all(ADVENTURE_TYPES.map(async t => [t, (await deps.list(t)).length])))
      return { adventure: rest, counts }
    }
    case 'adventure_create': {
      if (!str(a.name) || !a.name.trim()) throw new Error('name is required')
      return deps.create(a.name.trim())
    }
    case 'adventure_open': {
      if (!str(a.id)) throw new Error('id is required')
      const adventure = await deps.open(a.id)
      if (!adventure) throw new Error(`No adventure ${a.id}`)
      return adventure
    }
    case 'adventure_update': {
      await needOpen()
      const patch: Record<string, unknown> = {}
      const allowed: Record<string, (v: any) => boolean> = {
        name: v => str(v) && v.trim() !== '', description: str, bannerImageId: str,
        startLevel: v => Number.isInteger(v) && v >= 1 && v <= 30, partySize: v => Number.isInteger(v) && v >= 1 && v <= 12,
      }
      for (const [k, v] of Object.entries(a)) {
        if (!(k in allowed)) throw new Error(`adventure_update sets ${Object.keys(allowed).join(', ')}`)
        if (v === null && (k === 'description' || k === 'bannerImageId')) patch[k] = undefined
        else if (!allowed[k](v)) throw new Error(`Invalid ${k}`)
        else patch[k] = v
      }
      const updated = await deps.update(patch as Partial<Adventure>)
      if (!updated) throw new Error('The adventure is gone')
      const { play: _play, ...rest } = updated
      return rest
    }
    case 'records': {
      await needOpen()
      const type = typeOf(a.type)
      const ids: string[] | undefined = a.ids
      const all = await deps.list(type)
      return all.filter(r => !ids || ids.includes(r.id)).map(r => pick(r, a.fields))
    }
    case 'save_records': {
      await needOpen()
      const type = typeOf(a.type)
      if (!Array.isArray(a.records) || !a.records.length) throw new Error('records: a list of records')
      if (a.records.length > 200) throw new Error('At most 200 records per call')
      // Check every record before saving any, so a batch is saved whole or not at all (as far as checks can tell).
      const now = deps.now()
      const events = type === 'event' ? await deps.list('event') as StoryEvent[] : []
      const arcs = type === 'arc' ? await deps.list('arc') as Arc[] : []
      const prepared: Record<string, any>[] = []
      const errors: string[] = []
      const seen = new Set<string>()
      for (const [i, input] of (a.records as Record<string, any>[]).entries()) {
        const label = `records[${i}]${input?.name ? ` (${input.name})` : ''}`
        if (!input || typeof input !== 'object' || Array.isArray(input)) { errors.push(`${label}: not an object`); continue }
        if (input.id !== undefined && (!str(input.id) || !ID.test(input.id))) { errors.push(`${label}: id must be letters, digits, - and _ (not first), at most 64`); continue }
        if (input.id && seen.has(input.id)) { errors.push(`${label}: id ${input.id} twice in one call`); continue }
        const stored = input.id ? await deps.get(type, input.id) : null
        if (type === 'part' && !stored) { errors.push(`${label}: make Parts with part_add (it orders them in their Arc), then save their name and notes here`); continue }
        const base = stored && !a.replace ? stored : {}
        const merged: Record<string, any> = { ...base }
        for (const [k, v] of Object.entries(input)) {
          if (['createdAt', 'updatedAt'].includes(k) || MAIN_FIELDS[type]?.includes(k)) continue
          if (v === null) delete merged[k]; else merged[k] = v
        }
        merged.id = type === 'level' ? String(merged.level) : merged.id ?? deps.newId()
        if (stored && a.replace) for (const k of MAIN_FIELDS[type] ?? []) if (stored[k] !== undefined) merged[k] = stored[k]
        if (type !== 'level') merged.createdAt = stored?.createdAt ?? now
        merged.updatedAt = now
        // What a new record of its type starts with in the dashboard.
        if (!stored) {
          if (type === 'location') { merged.description ??= ''; merged.tags ??= [] }
          if (type === 'encounter') { merged.name ??= ''; merged.creatures ??= []; merged.tags ??= [] }
          if (type === 'event') {
            merged.notes ??= ''
            merged.number ??= nextEventNumber([...events, ...prepared as StoryEvent[]], merged.partId)
          }
          if (type === 'arc') merged.order ??= nextArcOrder([...arcs, ...prepared as Arc[]])
        }
        const p = problemsOf(type, merged)
        if (p.length) { errors.push(`${label}: ${p.join('; ')}`); continue }
        seen.add(merged.id)
        prepared.push(merged)
      }
      if (errors.length) throw new Error(`Nothing saved. ${errors.join('. ')}`)
      const saved: Record<string, any>[] = []
      for (const r of prepared) saved.push(await deps.save(type, r))
      const ix = await indexOf(deps)
      const warnings = saved.flatMap(r => danglingIn(type, r, ix).map(w => `${r.id}${r.name ? ` (${r.name})` : ''}: ${w}`))
      return { saved: saved.map(r => ({ id: r.id, ...(r.name !== undefined && { name: r.name }), ...(type === 'event' && { number: r.number }) })), ...(warnings.length && { warnings }) }
    }
    case 'delete_records': {
      const adventure = await needOpen()
      const type = typeOf(a.type)
      if (type === 'part' || type === 'arc') throw new Error(`Delete ${type === 'part' ? 'Parts with part_delete' : 'Arcs with arc_delete'}: they leave what named them in none`)
      if (!Array.isArray(a.ids) || !a.ids.every(str)) throw new Error('ids: a list of ids')
      if (type === 'location' && a.ids.includes(adventure.rootLocationId)) throw new Error('The top level can\'t be deleted')
      const missing: string[] = []
      for (const id of a.ids) {
        if (!await deps.get(type, id)) { missing.push(id); continue }
        await deps.remove(type, id)
      }
      return { deleted: a.ids.length - missing.length, ...(missing.length && { missing }) }
    }
    case 'import_image': {
      await needOpen()
      if (!str(a.path) || !a.path.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(a.path)) throw new Error('path: an absolute path to an image file')
      if (!/\.(png|jpe?g|gif|webp|bmp)$/i.test(a.path)) throw new Error('An image: png, jpg, gif, webp or bmp')
      return { imageId: await deps.importImage(a.path) }
    }
    case 'part_add': {
      await needOpen()
      const part = await deps.partAdd(a.arcId === undefined ? undefined : a.arcId, a.index ?? undefined)
      const extra = Object.fromEntries(['name', 'notes', 'levelMark'].filter(k => a[k] !== undefined).map(k => [k, a[k]]))
      if (!Object.keys(extra).length) return part
      const named = { ...part, ...extra, updatedAt: deps.now() }
      const p = problemsOf('part', named)
      if (p.length) throw new Error(`Part ${part.id} made, but not named: ${p.join('; ')}`)
      return deps.save('part', named)
    }
    case 'part_move': {
      await needOpen()
      if (!str(a.id) || !Number.isInteger(a.index)) throw new Error('id and index are required')
      await deps.partMove(a.id, a.index, a.arcId ?? null)
      return { moved: a.id }
    }
    case 'part_delete': await needOpen(); await deps.partDelete(String(a.id)); return { deleted: a.id }
    case 'arc_delete': await needOpen(); await deps.arcDelete(String(a.id)); return { deleted: a.id }
    case 'check_adventure': {
      const adventure = await needOpen()
      const ix = await indexOf(deps)
      const problems: string[] = adventureDangling(adventure, ix).map(w => `adventure: ${w}`)
      for (const type of ADVENTURE_TYPES) for (const r of await deps.list(type)) {
        const label = `${type} ${r.id}${r.name ? ` (${r.name})` : ''}`
        for (const w of [...problemsOf(type, r), ...danglingIn(type, r, ix)]) problems.push(`${label}: ${w}`)
      }
      // A place holds at most one encounter (the books' convention).
      const byPlace = new Map<string, string[]>()
      for (const e of await deps.list('encounter')) if (e.locationId) byPlace.set(e.locationId, [...byPlace.get(e.locationId) ?? [], e.id])
      for (const [place, ids] of byPlace) if (ids.length > 1) problems.push(`location ${place}: ${ids.length} encounters (${ids.join(', ')}); a place has one`)
      return { problems }
    }
  }
  throw new Error(`Unknown adventure operation: ${method}`)
}
