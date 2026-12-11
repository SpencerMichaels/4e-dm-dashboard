// Builds an adventure in the running dashboard from a conversion's content.json (skills/convert-adventure/build.md),
// through the authoring MCP server's own tools over its local connection: every record goes through the app's save
// path and the DM sees it land. Repeatable: records keep the ids content.json gives them (saves merge), and what the app
// names itself (imported images, Parts, the first Arc, custom items) is remembered in build-state.json beside it, so a
// second run after the DM's answers updates the same adventure instead of adding another.
//
//   npm run --silent convert:build -- <working folder>/content.json --adventure <id> [--connection <file>]
//
// The adventure must be open in the dashboard and be the one named (made for this conversion: adventure_create).

import { existsSync, readFileSync, statSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'
import { bridgeCall } from '../../src/main/authoring/bridge'
import { defaultConnectionFile } from '../../src/main/authoring/connection'

type Rec = Record<string, any>
export interface Content {
  adventure?: Rec; root?: Rec; arcs?: Rec[]; parts?: Rec[]; locations?: Rec[]; connections?: Rec[]; npcs?: Rec[]
  events?: Rec[]; eventLinks?: Rec[]; encounters?: Rec[]; quests?: Rec[]; items?: Rec[]; treasure?: Rec[]
  /** Skill challenges (kit SkillChallenge content with an id), made as adventure entries; encounters name them in rows. */
  challenges?: Rec[]
}
interface State { adventureId: string; ids: Record<string, string>; images: Record<string, { id: string; stamp: string }> }

/** Working-folder image fields and the app fields they become. */
export const IMAGE_FIELDS: Record<string, string> = { _map: 'mapImageId', _scene: 'sceneImageId', _banner: 'bannerImageId', _portrait: 'imageId', _token: 'tokenImageId' }
/** Fields naming a record (its own id too: the root, Parts and the first Arc have ids the app chose). */
const REF_FIELDS = ['id', 'parentId', 'partId', 'arcId', 'locationId', 'eventId', 'questId', 'npcId', 'a', 'b', 'where', 'with']
const NOTE_FIELDS = ['description', 'notes', 'background', 'developments', 'tactics', 'note']

/** `r` as sent: its `_` fields dropped, its references and note links to renamed records (the root, Parts, items) renamed. */
export function outgoing(r: Rec, ids: Record<string, string>, images: Record<string, string> = {}): Rec {
  const map = (id: string) => ids[id] ?? id
  const out: Rec = {}
  for (const [k, v] of Object.entries(r)) {
    if (k in IMAGE_FIELDS) { if (images[v]) out[IMAGE_FIELDS[k]] = images[v]; continue }
    if (k.startsWith('_')) continue
    if (REF_FIELDS.includes(k)) out[k] = Array.isArray(v) ? v.map(map) : typeof v === 'string' ? map(v) : v
    else if (NOTE_FIELDS.includes(k) && typeof v === 'string') out[k] = v.replace(/\]\(([a-z-]+):([^)\s]+)\)/g, (_, kind, id) => `](${kind}:${map(id)})`)
    else if (k === 'item' && v && typeof v === 'object' && v.itemId) out[k] = { ...v, itemId: map(v.itemId) }
    else if (k === 'challenges' && Array.isArray(v)) out[k] = v.map(row => row?.challengeId ? { ...row, challengeId: map(row.challengeId) } : row)
    else out[k] = v
  }
  return out
}

/** An item's description as the kit holds it: paragraphs (strings) become text parts; parts pass as they are. */
export const itemDescription = (d: unknown): unknown[] => (Array.isArray(d) ? d : [d]).map(p => typeof p === 'string' ? { type: 'text', text: p } : p)

/** Places with their parents first, so a place is saved after the place holding it. */
export function parentsFirst(places: Rec[]): Rec[] {
  const byId = new Map(places.map(p => [p.id, p]))
  const out: Rec[] = [], seen = new Set<string>()
  const visit = (p: Rec, depth = 0) => {
    if (seen.has(p.id) || depth > places.length) return
    const parent = p.parentId && byId.get(p.parentId)
    if (parent) visit(parent, depth + 1)
    seen.add(p.id); out.push(p)
  }
  for (const p of places) visit(p)
  return out
}

async function main() {
  const args = process.argv.slice(2)
  const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined }
  const connection = opt('--connection') ?? process.env.FOUR_E_AUTHORING_CONNECTION ?? defaultConnectionFile()
  const adventureId = opt('--adventure')
  const file = args[0] && resolve(args[0])
  if (!file || !adventureId) throw new Error('convert:build <content.json> --adventure <id> [--connection <file>]')
  const dir = dirname(file)
  const content = JSON.parse(readFileSync(file, 'utf8')) as Content
  const statePath = join(dir, 'build-state.json')
  const state: State = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { adventureId, ids: {}, images: {} }
  if (state.adventureId !== adventureId) throw new Error(`build-state.json is for adventure ${state.adventureId}, not ${adventureId}`)
  const save = () => writeFileSync(statePath, JSON.stringify(state, null, 1))
  const call = (method: string, a: Rec = {}) => bridgeCall(connection, method, a) as Promise<any>
  const log: string[] = []

  const open = (await call('adventure')).adventure
  if (open?.id !== adventureId) throw new Error(`Open ${adventureId} in the dashboard first (it has ${open ? open.id : 'none'} open)`)
  state.ids.root = open.rootLocationId

  // Images, each imported once (again when the file changed).
  const images: Record<string, string> = {}
  const all = [content.adventure, content.root, ...(content.locations ?? []), ...(content.npcs ?? []), ...(content.events ?? [])].filter(Boolean) as Rec[]
  for (const r of all) for (const k of Object.keys(IMAGE_FIELDS)) {
    const path = r[k]
    if (typeof path !== 'string' || images[path]) continue
    const abs = resolve(dir, path)
    if (!existsSync(abs)) throw new Error(`No image ${path}`)
    const stamp = `${statSync(abs).size}:${statSync(abs).mtimeMs}`
    if (state.images[path]?.stamp !== stamp) { state.images[path] = { id: (await call('import_image', { path: abs })).imageId, stamp }; save() }
    images[path] = state.images[path].id
  }
  const send = (r: Rec) => outgoing(r, state.ids, images)

  if (content.adventure) await call('adventure_update', send(content.adventure))

  // The story: the adventure's first Arc and Part stand for the first ones in content.json; more Parts by part_add.
  const story = async () => {
    const arcs = await call('records', { type: 'arc' }) as Rec[], parts = await call('records', { type: 'part' }) as Rec[]
    const [arc0, ...moreArcs] = content.arcs ?? []
    if (arc0 && !state.ids[arc0.id]) state.ids[arc0.id] = [...arcs].sort((a, b) => a.order - b.order)[0]?.id
    const arcsToSave = [arc0, ...moreArcs].filter(Boolean)
    if (arcsToSave.length) await call('save_records', { type: 'arc', records: arcsToSave.map(send) })
    const [part0, ...moreParts] = content.parts ?? []
    if (part0 && !state.ids[part0.id]) state.ids[part0.id] = [...parts].sort((a, b) => a.order - b.order)[0]?.id
    for (const p of moreParts) {
      if (state.ids[p.id] && parts.some(x => x.id === state.ids[p.id])) continue
      state.ids[p.id] = (await call('part_add', { arcId: p.arcId ? state.ids[p.arcId] ?? p.arcId : undefined })).id
      save()
    }
    if (content.parts?.length) await call('save_records', { type: 'part', records: content.parts.map(send) })
  }
  await story()

  const batch = async (type: string, records: Rec[] | undefined, quiet = false) => {
    for (let i = 0; i < (records?.length ?? 0); i += 100) {
      const r = await call('save_records', { type, records: records!.slice(i, i + 100).map(send) })
      if (!quiet) for (const w of r.warnings ?? []) log.push(`${type} ${w}`)
    }
  }
  // Places a first time without their text (it may link places, NPCs and events saved later), then whole.
  const places = parentsFirst(content.locations ?? [])
  const root: Rec[] = content.root ? [{ ...content.root, id: 'root' }] : []
  await batch('location', [...root, ...places].map(({ description: _d, ...p }) => p), true)
  // NPCs a first time without their notes too (they may link events), then whole with the places.
  await batch('npc', content.npcs?.map(({ background: _b, developments: _d, tactics: _t, ...n }) => n), true)
  await batch('event', content.events)
  await batch('location', [...root, ...places])
  await batch('npc', content.npcs)
  await batch('event-link', content.eventLinks)
  await batch('connection', content.connections)
  await batch('encounter', content.encounters?.map(({ challenges, ...e }) => challenges?.some((r: Rec) => r.challengeId && !state.ids[r.challengeId]) ? e : { ...e, challenges }))
  await batch('quest', content.quests)

  // Compendium entries of the adventure (custom items, skill challenges): made through a working copy, as the DM's New
  // does; on a rebuild, their working copy takes the fields content.json sets.
  const entry = async (kind: string, rec: Rec, fields: Rec) => {
    if (state.ids[rec.id]) {
      const draft = await call('edit_entry', { adventureId, kind, entityId: state.ids[rec.id] }).catch(() => null)
      if (draft) {
        const changes = Object.entries(fields).filter(([k, v]) => JSON.stringify(draft.content[k]) !== JSON.stringify(v)).map(([k, v]) => ({ path: `/content/${k}`, value: v }))
        if (changes.length) await call('patch_draft', { id: draft.id, revision: draft.revision, changes })
        return
      }
    }
    const scaffold = await call('scaffold', { kind, name: rec.name, level: rec.level ?? 1 })
    const draft = await call('create_draft', { kind, content: { ...scaffold, ...fields }, intent: rec._intent ?? `${rec.name}, from the book` })
    const id = draft.destinations?.[0]?.entityId ?? (await call('list_drafts') as Rec[]).find(d => d.id === draft.id)?.destinations?.[0]?.entityId
    if (!id) throw new Error(`No entry for ${kind} ${rec.name}`)
    state.ids[rec.id] = id; save()
  }
  for (const item of content.items ?? []) {
    if (item.compendiumId) continue
    await entry('item', item, { name: item.name, ...(item.flavor && { flavor: item.flavor }), ...(item.description && { description: itemDescription(item.description) }) })
  }
  for (const ch of content.challenges ?? []) {
    const { id: _i, ...fields } = Object.fromEntries(Object.entries(ch).filter(([k]) => !k.startsWith('_')))
    await entry('challenge', ch, { secondarySkills: [], ...fields })
  }
  // Encounters again: their skill challenge rows name entries that exist only now.
  if (content.challenges?.length) await batch('encounter', content.encounters?.filter(e => e.challenges?.length))
  await batch('treasure', content.treasure)

  const { problems } = await call('check_adventure')
  save()
  writeFileSync(join(dir, 'build-log.txt'), [`Built ${new Date().toISOString()} into ${adventureId}`, ...log.map(l => `warning: ${l}`), ...problems.map((p: string) => `check: ${p}`)].join('\n') + '\n')
  console.log(`Built. ${log.length} warnings, ${problems.length} problems from check_adventure (build-log.txt).`)
}

if (process.argv[1] && /build\.ts$/.test(process.argv[1])) main().catch(e => { console.error(e.message); process.exitCode = 1 })
