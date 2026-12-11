// Audits a conversion (skills/convert-adventure/audit.md): every paragraph of the book's text (text.md) against the
// adventure the dashboard holds, read through the authoring MCP server. Read-aloud must be there word for word with no
// link inside; other paragraphs placed as printed, changed (a DC converted, a link added), deliberately left out
// (content.json `_omitted`), or missing; stat blocks must not be there; PF numbers left in the adventure's text listed.
//
//   npm run --silent convert:audit -- <working folder> [--connection <file>]   -> <working folder>/audit.md

import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'
import { bridgeCall } from '../../src/main/authoring/bridge'
import { defaultConnectionFile } from '../../src/main/authoring/connection'

export interface Para { page: string; kind: 'heading' | 'readaloud' | 'body' | 'stat' | 'sidebar' | 'caption'; text: string }

/** text.md as paragraphs, each with its printed page and kind. */
export function paragraphsOf(md: string): Para[] {
  const out: Para[] = []
  let page = '', fence: Para['kind'] | null = null, buf: string[] = []
  const flush = () => { if (buf.length && fence) out.push({ page, kind: fence, text: buf.join(fence === 'stat' ? '\n' : ' ') }); buf = [] }
  for (const line of md.split('\n')) {
    const p = /^<!-- page (\d+)(?: \(printed (\d+)\))? -->$/.exec(line)
    if (p) { page = p[2] ?? `pdf ${p[1]}`; continue }
    if (fence) {
      if (line === '```' || line === ':::') { flush(); fence = null }
      else if (fence === 'stat') buf.push(line)
      // A sidebar's title (a bold line alone) is a heading.
      else if (line.trim()) out.push({ page, kind: /^\*\*.*\*\*$/.test(line.trim()) ? 'heading' : fence, text: line.replace(/^\*\*(.*)\*\*$/, '$1') })
      continue
    }
    if (line === '```stat') { fence = 'stat'; continue }
    if (line === '::: sidebar') { fence = 'sidebar'; continue }
    if (line === '::: caption') { fence = 'caption'; continue }
    if (!line.trim()) continue
    if (/^#{1,3} /.test(line)) out.push({ page, kind: 'heading', text: line.replace(/^#+ /, '') })
    else if (line.startsWith('> ')) out.push({ page, kind: 'readaloud', text: line.slice(2) })
    else out.push({ page, kind: 'body', text: line })
  }
  return out
}

/** Text as compared: links as their text, no emphasis, one kind of quote and dash, single spaces. */
export function plain(s: string, keepLinks = false): string {
  return (keepLinks ? s : s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')).replace(/[*_]/g, '').replace(/^>\s?/gm, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
}

const words = (s: string) => plain(s).toLowerCase().match(/[a-z0-9']+/g) ?? []

/** The share of `para`'s 6-word runs found in `hay` (0-1). */
export function overlap(para: string, hayShingles: Set<string>): number {
  const w = words(para)
  if (w.length < 6) return hayShingles.has(w.join(' ')) ? 1 : 0
  let hit = 0, n = 0
  for (let i = 0; i + 6 <= w.length; i++, n++) if (hayShingles.has(w.slice(i, i + 6).join(' '))) hit++
  return hit / n
}

export function shingles(texts: string[]): Set<string> {
  const s = new Set<string>()
  for (const t of texts) { const w = words(t); for (let i = 0; i + 6 <= w.length; i++) s.add(w.slice(i, i + 6).join(' ')); if (w.length < 6) s.add(w.join(' ')) }
  return s
}

/** PF numbers left in a record's text: a PF-style check ("DC 20 Sense Motive"), a CR, an XP award, a gp amount. */
export function pfNumbers(text: string): string[] {
  const t = plain(text)
  return [...t.matchAll(/\bDC \d+ (?!\))[A-Z][a-z]+(?: [A-Z][a-z]+)?|\bCR \d+(?:\/\d)?\b|\bXP \d[\d,]*|\b\d[\d,]* (?:gp|sp|cp|pp)\b|\bcaster level \d+|\b(?:Fort|Ref|Will|Fortitude|Reflex) (?:save )?DC \d+/g)].map(m => m[0])
}

interface Holder { label: string; text: string }

async function main() {
  const args = process.argv.slice(2)
  const c = args.indexOf('--connection')
  const connection = c >= 0 ? args.splice(c, 2)[1] : process.env.FOUR_E_AUTHORING_CONNECTION || defaultConnectionFile()
  const dir = args[0] && resolve(args[0])
  if (!dir || !existsSync(join(dir, 'text.md'))) throw new Error('convert:audit <working folder with text.md> [--connection <file>]')
  const call = (method: string, a: Record<string, unknown> = {}) => bridgeCall(connection, method, a) as Promise<any>
  const content = existsSync(join(dir, 'content.json')) ? JSON.parse(readFileSync(join(dir, 'content.json'), 'utf8')) : {}
  const omitted: { page?: string; starts: string; why: string }[] = content._omitted ?? []

  // Everything the adventure says, by record.
  const { adventure } = await call('adventure')
  if (!adventure) throw new Error('No adventure is open in the dashboard')
  const holders: Holder[] = [{ label: 'adventure', text: adventure.description ?? '' }]
  const fields: Record<string, string[]> = { location: ['name', 'description'], event: ['name', 'notes', 'when'], 'event-link': ['label'], connection: ['label', 'note'], arc: ['name', 'notes'], part: ['name', 'notes'], npc: ['name', 'knownAs', 'background', 'developments', 'tactics'], encounter: ['name', 'description'], quest: ['name', 'notes'], treasure: [] }
  for (const [type, fs] of Object.entries(fields)) for (const r of await call('records', { type })) {
    const text = fs.map(f => r[f]).filter(Boolean).join('\n\n') + (r.money ? `\n\n${r.money.text}` : '')
    holders.push({ label: `${type} ${r.name ?? r.id}`, text })
  }
  for (const d of await call('list_drafts')) {
    if (!d.destinations?.some((x: any) => x.id === adventure.id)) continue
    const draft = await call('get_draft', { id: d.id })
    const desc = (draft.content.description ?? []).map((p: any) => typeof p === 'string' ? p : p.text ?? '').join('\n\n')
    holders.push({ label: `${d.kind} ${draft.content.name}`, text: [draft.content.flavor, desc].filter(Boolean).join('\n\n') })
  }
  const all = holders.map(h => plain(h.text))
  const hay = shingles(all)
  const findIn = (p: string) => { const t = plain(p); return holders.find((_, i) => all[i].includes(t)) }

  const rows: string[] = []
  const counts: Record<string, number> = {}
  const count = (k: string) => { counts[k] = (counts[k] ?? 0) + 1 }
  const excerpt = (s: string) => plain(s).split(' ').slice(0, 8).join(' ') + (plain(s).split(' ').length > 8 ? ' ...' : '')
  for (const p of paragraphsOf(readFileSync(join(dir, 'text.md'), 'utf8'))) {
    const skip = omitted.find(o => plain(p.text).startsWith(plain(o.starts)))
    // Headings, sidebar titles and the name labels under portraits are not text to place.
    if (p.kind === 'heading' || p.kind === 'caption' && p.text.split(' ').length <= 6) continue
    if (skip) { count('left out'); rows.push(`| ${p.page} | ${p.kind} | left out: ${skip.why} | | ${excerpt(p.text)} |`); continue }
    if (p.kind === 'stat') {
      const o = overlap(p.text, hay)
      if (o > 0.3) { count('stat block in text'); rows.push(`| ${p.page} | stat | **stat block in text** (${Math.round(o * 100)}%) | | ${excerpt(p.text)} |`) }
      continue
    }
    const exact = findIn(p.text)
    if (p.kind === 'readaloud') {
      // Found once links are read as their text, but not with them: a link inside.
      const linked = exact && !holders.some(h => plain(h.text, true).includes(plain(p.text)))
      if (!exact) { count('read-aloud changed or missing'); rows.push(`| ${p.page} | read-aloud | **changed or missing** (${Math.round(overlap(p.text, hay) * 100)}% found) | | ${excerpt(p.text)} |`) }
      else if (linked) { count('read-aloud with a link'); rows.push(`| ${p.page} | read-aloud | **a link inside** | ${exact.label} | ${excerpt(p.text)} |`) }
      else count('read-aloud exact')
      continue
    }
    if (exact) { count('placed'); continue }
    const o = overlap(p.text, hay)
    if (o >= 0.5) { count('changed'); rows.push(`| ${p.page} | ${p.kind} | changed (${Math.round(o * 100)}% as printed) | | ${excerpt(p.text)} |`) }
    else { count('missing'); rows.push(`| ${p.page} | ${p.kind} | **missing** (${Math.round(o * 100)}%) | | ${excerpt(p.text)} |`) }
  }
  const pf = holders.flatMap(h => pfNumbers(h.text).map(n => `- ${h.label}: ${n}`))
  const report = [
    `# Audit of ${adventure.name}`, '', `${new Date().toISOString()}: text.md against the adventure in the dashboard.`, '',
    ...Object.entries(counts).map(([k, n]) => `- ${k}: ${n}`), '',
    '| Page | Kind | Status | Where | Starts |', '|---|---|---|---|---|', ...rows, '',
    `## PF numbers left in the adventure (${pf.length})`, '', ...pf, '',
  ].join('\n')
  writeFileSync(join(dir, 'audit.md'), report)
  console.log(`audit.md: ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', ')}; PF numbers ${pf.length}`)
}

if (process.argv[1] && /audit\.ts$/.test(process.argv[1])) main().catch(e => { console.error(e.message); process.exitCode = 1 })
