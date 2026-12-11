// Checks a conversion's content.json before the plan is shown and before it is built (skills/convert-adventure): each
// record as the MCP adventure tools would check it, ids, references and note links within the file, links inside
// read-aloud, image files, skill challenges' shape, and PF numbers left in its text. Offline: no dashboard needed.
//
//   npm run --silent convert:check -- <working folder>/content.json   (exit code 1 on errors)

import { existsSync, readFileSync } from 'fs'
import { dirname, resolve } from 'path'
import { NOTES, REFS, linksIn, problemsOf, type AdventureType } from '../../src/main/authoring/adventure-tools'
import { pfNumbers } from './audit'
import { IMAGE_FIELDS, type Content } from './build'

type Rec = Record<string, any>
const LISTS: [keyof Content, AdventureType][] = [['locations', 'location'], ['events', 'event'], ['eventLinks', 'event-link'], ['connections', 'connection'], ['arcs', 'arc'], ['parts', 'part'], ['npcs', 'npc'], ['encounters', 'encounter'], ['quests', 'quest'], ['treasure', 'treasure']]
const LINK_TYPES: Record<string, AdventureType | 'challenge'> = { location: 'location', event: 'event', npc: 'npc', encounter: 'encounter' }
const MONEY = /\b(?:gp|sp|cp|pp)$/
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

export function checkContent(c: Content & { challenges?: Rec[]; _omitted?: Rec[] }, dir?: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = []
  // Coin amounts can't be told from converted ones: counted, for the agent to check they are 4e values.
  let money = 0
  const ids = new Map<string, Set<string>>()
  const add = (type: string, id: string) => (ids.get(type) ?? ids.set(type, new Set()).get(type)!).add(id)
  add('location', 'root')
  for (const [list, type] of LISTS) for (const r of (c[list] as Rec[] | undefined) ?? []) {
    if (typeof r.id !== 'string' || !ID.test(r.id) || r.id === 'root') errors.push(`${list}: id ${JSON.stringify(r.id)} must be letters, digits, - and _ (not first), not "root"`)
    else if (ids.get(type)?.has(r.id)) errors.push(`${list}: id ${r.id} twice`)
    else add(type, r.id)
  }
  for (const r of c.items ?? []) add('item', r.id)
  for (const r of c.challenges ?? []) add('challenge', r.id)
  const label = (list: string, r: Rec) => `${list} ${r.id}${r.name ? ` (${r.name})` : ''}`
  const textOf = (r: Rec, type: AdventureType) => NOTES[type].map(f => r[f]).filter((x): x is string => typeof x === 'string')
  const checkText = (where: string, texts: string[], self?: [string, string]) => {
    for (const t of texts) {
      for (const l of linksIn(t)) {
        const to = LINK_TYPES[l.kind]
        if (to && !ids.get(to)?.has(l.id)) errors.push(`${where}: link to no ${l.kind} ${l.id}`)
        if (self && l.kind === self[0] && l.id === self[1]) errors.push(`${where}: links to itself`)
        if (!to && !['pc', 'creature', 'item', 'trap', 'disease', 'challenge', 'http', 'https'].includes(l.kind)) errors.push(`${where}: unknown link kind ${l.kind}`)
      }
      for (const line of t.split('\n')) if (/^>/.test(line) && /\]\([a-z-]+:/.test(line)) errors.push(`${where}: a link inside read-aloud ("${line.slice(2, 50)}...")`)
      for (const n of pfNumbers(t)) if (MONEY.test(n)) money++; else warnings.push(`${where}: PF number "${n}"`)
    }
  }
  const images = (where: string, r: Rec) => {
    for (const k of Object.keys(IMAGE_FIELDS)) if (typeof r[k] === 'string' && dir && !existsSync(resolve(dir, r[k]))) errors.push(`${where}: no image ${r[k]}`)
  }
  if (c.adventure) { checkText('adventure', [c.adventure.description ?? '']); images('adventure', c.adventure) }
  if (c.root) { checkText('root', textOf(c.root, 'location'), ['location', 'root']); images('root', c.root) }
  for (const [list, type] of LISTS) for (const r of (c[list] as Rec[] | undefined) ?? []) {
    const where = label(list, r)
    const sent = Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')))
    // What the build fills in: an event's number, a Part's existence (part_add).
    for (const p of problemsOf(type, { ...sent, ...(type === 'event' && !sent.number && { number: '1' }) })) errors.push(`${where}: ${p}`)
    for (const [f, to, many] of REFS[type]) {
      if (to === 'pc') continue
      for (const id of many ? (Array.isArray(r[f]) ? r[f] : []) : r[f] ? [r[f]] : []) if (!ids.get(to)?.has(id)) errors.push(`${where}: ${f} names no ${to} ${id}`)
    }
    if (type === 'treasure' && r.item?.itemId && !ids.get('item')?.has(r.item.itemId)) errors.push(`${where}: item names no item ${r.item.itemId}`)
    if (type === 'encounter') for (const row of r.challenges ?? []) if (row.challengeId && !ids.get('challenge')?.has(row.challengeId)) errors.push(`${where}: names no challenge ${row.challengeId}`)
    checkText(where, textOf(r, type), [type, r.id])
    images(where, r)
  }
  for (const ch of c.challenges ?? []) {
    const where = `challenges ${ch.id} (${ch.name})`
    if (!ch.name) errors.push(`${where}: name is required`)
    if (!(Number.isInteger(ch.complexity) && ch.complexity >= 1 && ch.complexity <= 5)) errors.push(`${where}: complexity 1-5 (RC p. 159)`)
    if (!(ch.level === null || Number.isInteger(ch.level) && ch.level >= 1 && ch.level <= 30)) errors.push(`${where}: level 1-30, or null to follow the party`)
    if (!Array.isArray(ch.primarySkills) || !ch.primarySkills.length) errors.push(`${where}: primarySkills needed`)
    for (const s of [...ch.primarySkills ?? [], ...ch.secondarySkills ?? []]) {
      if (!s.skill || typeof s.text !== 'string') errors.push(`${where}: each skill needs skill and text`)
      if (s.dc !== undefined && !['easy', 'moderate', 'hard'].includes(s.dc) && typeof s.dc !== 'number') errors.push(`${where}: dc is easy, moderate, hard or a number`)
    }
    for (const t of [ch.setup, ch.success, ch.failure, ch.special].filter(Boolean)) for (const n of pfNumbers(t)) if (MONEY.test(n)) money++; else warnings.push(`${where}: PF number "${n}"`)
  }
  for (const o of c._omitted ?? []) if (typeof o.starts !== 'string' || typeof o.why !== 'string') errors.push(`_omitted: each needs starts and why (${JSON.stringify(o).slice(0, 60)})`)
  if (money) warnings.push(`${money} coin amounts in text: check each is a 4e value (converted by the treasure factor)`)
  return { errors, warnings }
}

if (process.argv[1] && /check\.ts$/.test(process.argv[1])) {
  const file = process.argv[2] && resolve(process.argv[2])
  if (!file || !existsSync(file)) { console.error('convert:check <content.json>'); process.exit(2) }
  const { errors, warnings } = checkContent(JSON.parse(readFileSync(file, 'utf8')), dirname(file))
  for (const e of errors) console.log(`error: ${e}`)
  for (const w of warnings) console.log(`warning: ${w}`)
  console.log(`${errors.length} errors, ${warnings.length} warnings`)
  if (errors.length) process.exitCode = 1
}
