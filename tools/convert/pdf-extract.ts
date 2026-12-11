// Extracts a published adventure (a PDF the DM owns) into a private working folder for the convert-adventure skill:
// its text in reading order, its art and its maps. Book-independent: which font is body text, a heading, a read-aloud
// box, a sidebar or a stat block differs per book, so the agent first lists the styles (`styles`), names their roles in
// roles.json, then assembles the text (`text`). Never run on, or write into, anything inside a repository: the output
// is the book's own text (skills/convert-adventure/SKILL.md). Needs poppler-utils (pdftohtml, pdfimages, pdftoppm),
// which the Nix dev shell has.
//
//   npm run --silent convert:pdf -- styles <book.pdf> [outDir]   -> styles.json (every text style, with samples)
//   npm run --silent convert:pdf -- text <book.pdf> [outDir]     -> text.md, hyphens.txt (needs roles.json)
//   npm run --silent convert:pdf -- images <book.pdf> [outDir]   -> img/*.png, images.json (soft masks composited)
//   npm run --silent convert:pdf -- render <book.pdf> [outDir] --pages 2,3 [--dpi 200]  -> pages/page-NNN.png
//   npm run --silent convert:pdf -- contact <book.pdf> [outDir]  -> contact-N.png: the images (after images), 20 a sheet,
//     numbered in contact.txt, to review them in one look
//   npm run --silent convert:pdf -- map <book.pdf> [outDir] --page 2 --name town [--crop l,t,r,b] [--dpi 200]
//     -> maps/town.png (that part of the page, l,t,r,b as fractions of it) and maps/town.labels.json: every text printed on
//        it (its keys) with its centre as x, y in 0-1 of the map: a place's mapPos.
//
// outDir defaults to a folder beside the PDF named after it ("~/Downloads/Feast of Ravenmoor/").

import { execFileSync } from 'child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'fs'
import { basename, dirname, join, resolve } from 'path'
import { inflateSync, deflateSync, crc32 } from 'zlib'

export const ROLES = ['body', 'h1', 'h2', 'h3', 'readaloud', 'sidebar', 'sidebar-head', 'stat', 'caption', 'folio', 'ignore'] as const
export type Role = typeof ROLES[number]

export interface Run { page: number; top: number; left: number; width: number; height: number; style: string; text: string }
export interface Page { number: number; width: number; height: number; runs: Run[] }

const decode = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** A run's text with bold and italics as Markdown (pdftohtml marks them with <b> and <i>). */
export function runText(inner: string): string {
  const s = inner.replace(/<a [^>]*>|<\/a>/g, '').replace(/<b>\s*<\/b>|<i>\s*<\/i>/g, '')
    .replace(/<b>(\s*)/g, '$1**').replace(/(\s*)<\/b>/g, '**$1').replace(/<i>(\s*)/g, '$1*').replace(/(\s*)<\/i>/g, '*$1')
  return decode(s.replace(/<[^>]+>/g, ''))
}

/** The pdftohtml -xml output as pages of runs; a style is size, family (its subset prefix dropped) and colour. */
export function parseXml(xml: string): Page[] {
  const fonts = new Map<string, string>()
  for (const m of xml.matchAll(/<fontspec id="(\d+)" size="(-?\d+)" family="([^"]*)" color="([^"]*)"/g)) fonts.set(m[1], `${m[2]}|${m[3].replace(/^[A-Z]{6}\+/, '')}|${m[4]}`)
  const pages: Page[] = []
  for (const pm of xml.matchAll(/<page number="(\d+)"[^>]*height="(\d+)" width="(\d+)">([\s\S]*?)<\/page>/g)) {
    const page: Page = { number: +pm[1], height: +pm[2], width: +pm[3], runs: [] }
    const seen = new Set<string>()
    for (const m of pm[4].matchAll(/<text top="(-?\d+)" left="(-?\d+)" width="(\d+)" height="(\d+)" font="(\d+)">([\s\S]*?)<\/text>/g)) {
      const text = runText(m[6])
      if (!text.trim()) continue
      // A run printed twice at one spot (a shadow, an outline) is one run.
      const key = `${m[1]}|${m[2]}|${text}`
      if (seen.has(key)) continue
      seen.add(key)
      page.runs.push({ page: page.number, top: +m[1], left: +m[2], width: +m[3], height: +m[4], style: fonts.get(m[5]) ?? m[5], text })
    }
    pages.push(page)
  }
  return pages
}

/** Every style with how much text it holds, where, and a few samples: what the agent names roles from. */
export function styleList(pages: Page[]) {
  const by = new Map<string, { chars: number; runs: number; pages: Set<number>; samples: string[] }>()
  for (const p of pages) for (const r of p.runs) {
    const s = by.get(r.style) ?? by.set(r.style, { chars: 0, runs: 0, pages: new Set(), samples: [] }).get(r.style)!
    s.chars += r.text.length; s.runs++; s.pages.add(p.number)
    if (s.samples.length < 4 && r.text.trim().length > 3 && !s.samples.includes(r.text.trim())) s.samples.push(r.text.trim().slice(0, 80))
  }
  return [...by].sort((a, b) => b[1].chars - a[1].chars).map(([style, s]) => {
    const [size, family, color] = style.split('|')
    const pg = [...s.pages].sort((a, b) => a - b)
    return { style, size: +size, family, color, chars: s.chars, runs: s.runs, pages: pg.length > 12 ? `${pg.length} pages, ${pg[0]}-${pg.at(-1)}` : pg.join(', '), samples: s.samples }
  })
}

interface Line { top: number; left: number; right: number; height: number; role: Role; text: string }
const STREAM: Record<Role, 'flow' | 'side' | 'caption' | 'folio' | null> = {
  body: 'flow', h1: 'flow', h2: 'flow', h3: 'flow', readaloud: 'flow', stat: 'flow',
  sidebar: 'side', 'sidebar-head': 'side', caption: 'caption', folio: 'folio', ignore: null,
}

/** Runs on one baseline (within 3pt) and close together, left to right, as a line; its role the one holding most of its characters. */
/** `r` sits on `line`: the same top within 3pt, or (a drop cap, a small-caps heading) most of the shorter one's height shared. */
function sameLine(line: Run[], r: Run): boolean {
  return line.some(x => Math.abs(x.top - r.top) <= 3 || Math.min(x.top + x.height, r.top + r.height) - Math.max(x.top, r.top) >= 0.6 * Math.min(x.height, r.height))
}

function linesOf(runs: Run[], roles: Record<string, Role>): Line[] {
  const sorted = [...runs].sort((a, b) => a.left - b.left || a.top - b.top)
  const lines: Run[][] = []
  for (const r of sorted) {
    // A gap wider than about a word space is a gutter: the next column's line, never this one's.
    const l = lines.find(l => { const end = Math.max(...l.map(x => x.left + x.width)); return sameLine(l, r) && r.left >= end - 2 && r.left - end <= Math.max(8, r.height * 0.8) })
    if (l) l.push(r); else lines.push([r])
  }
  return lines.map(rs => {
    rs.sort((a, b) => a.left - b.left)
    const count = new Map<Role, number>()
    for (const r of rs) { const role = roles[r.style] ?? 'ignore'; count.set(role, (count.get(role) ?? 0) + r.text.length) }
    const role = [...count].sort((a, b) => b[1] - a[1])[0][0]
    let text = ''
    for (const r of rs) text += text && !/\s$/.test(text) && !/^\s/.test(r.text) && r.left - (rs[rs.indexOf(r) - 1].left + rs[rs.indexOf(r) - 1].width) > 1 ? ' ' + r.text : r.text
    return { top: rs[0].top, left: rs[0].left, right: Math.max(...rs.map(r => r.left + r.width)), height: rs[0].height, role, text: text.replace(/\*\*\*\*/g, '').replace(/\s+$/, '') }
  })
}

/**
 * A page's lines in reading order: lines wider than a column (spanning the gutter) cut the page into bands; within a
 * band the left column, then the right, each top to bottom.
 */
export function readingOrder(lines: Line[], width: number): Line[] {
  const mid = width / 2
  const spans = (l: Line) => l.left < mid - 20 && l.right > mid + 20
  const cuts = lines.filter(spans).map(l => l.top).sort((a, b) => a - b)
  const band = (l: Line) => cuts.filter(c => c < l.top).length * 2 + (spans(l) ? 1 : 0)
  return [...lines].sort((a, b) => band(a) - band(b) || (spans(a) ? 0 : (a.left < mid ? 0 : 1)) - (spans(b) ? 0 : (b.left < mid ? 0 : 1)) || a.top - b.top || a.left - b.left)
}

const HYPHEN = '\u0000'

/**
 * Line-end hyphens: poppler already joins the words the typesetter broke at a syllable (soft hyphens), so a hyphen left at
 * a line's end is printed (corn-husk, two-story) and stays, unless the joined form is printed elsewhere in the book.
 * Every decision is listed for the agent to check.
 */
export function unhyphenate(md: string): { md: string; decisions: string[] } {
  const words = new Set(md.replace(new RegExp(`[A-Za-z]+${HYPHEN}[a-z]+`, 'g'), ' ').toLowerCase().match(/[a-z]+(?:-[a-z]+)*/g) ?? [])
  const decisions = new Set<string>()
  const out = md.replace(new RegExp(`([A-Za-z]+)${HYPHEN}([a-z]+)`, 'g'), (_, a: string, b: string) => {
    const lo = `${a}-${b}`.toLowerCase(), joined = (a + b).toLowerCase()
    const keep = words.has(lo) || !words.has(joined)
    decisions.add(`${keep ? 'kept  ' : 'joined'} ${a}-${b}`)
    return keep ? `${a}-${b}` : a + b
  })
  return { md: out, decisions: [...decisions].sort() }
}

/**
 * Lines of one role into paragraphs; line-end hyphens marked. A paragraph starts at a role change, a gap, a new column, a
 * line after one that ends a sentence well short of the next line (the last line of justified text), or a first-line indent
 * (a line further in than both the line before and the line after it). Text wrapped round art, on either side, stays one
 * paragraph: its lines move their edges together.
 */
export function paragraphs(lines: Line[], _hyphens: string[]): { role: Role; text: string }[] {
  const out: { role: Role; text: string; last: Line }[] = []
  const sameColumn = (a: Line, b: Line) => Math.abs(a.right - b.right) < 120 || Math.abs(a.left - b.left) < 120
  for (const [i, l] of lines.entries()) {
    const p = out.at(-1)
    const prev = lines[i - 1], next = lines[i + 1]
    const gap = p ? l.top - p.last.top : 0
    // Short: a sentence's end well before the next line's end in its column (art on the right shortens both alike, and
    // where the art ends, the line before it rarely ends a sentence).
    const short = !!prev && sameColumn(l, prev) && prev.right < l.right - 15 && /[.!?:”"')\]]\**$/.test(prev.text.trim())
    const indented = !!prev && l.left - prev.left > 5 && l.left - prev.left < 30 && !!next && next.role === l.role && Math.abs(next.left - prev.left) <= 3
    const stat = l.role === 'stat'
    const fresh = !p || p.role !== l.role || stat || gap > p.last.height * 1.7 || gap < -5 || short || indented
    if (fresh) { out.push({ role: l.role, text: l.text, last: l }); continue }
    const m = /([A-Za-z]+)-$/.exec(p.text)
    // A line-end hyphen: marked, and decided once the whole book is read (`unhyphenate`).
    if (m && /^[a-z]/.test(l.text)) p.text = p.text.slice(0, -1) + HYPHEN + l.text
    else p.text += (p.text.endsWith('­') ? '' : ' ') + l.text
    p.text = p.text.replace('­', '')
    p.last = l
  }
  return out.map(({ role, text }) => ({ role, text: text.replace(/\s+/g, ' ').trim() }))
}

/** The book as Markdown, page by page: headings, read-aloud as quotes, stat blocks and sidebars fenced, captions apart. */
export function bookText(pages: Page[], roles: Record<string, Role>): { md: string; hyphens: string[]; unassigned: { style: string; chars: number }[] } {
  const hyphens: string[] = []
  const unassigned = new Map<string, number>()
  const out: string[] = []
  for (const p of pages) {
    for (const r of p.runs) if (!(r.style in roles)) unassigned.set(r.style, (unassigned.get(r.style) ?? 0) + r.text.length)
    const lines = linesOf(p.runs, roles)
    const folio = lines.filter(l => l.role === 'folio').map(l => l.text.replace(/\*/g, '').trim()).find(t => /^\d+$/.test(t))
    out.push(`\n<!-- page ${p.number}${folio ? ` (printed ${folio})` : ''} -->\n`)
    const stream = (s: string) => readingOrder(lines.filter(l => STREAM[l.role] === s), p.width)
    for (const para of paragraphs(stream('flow'), hyphens)) {
      const plain = para.text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
      if (para.role === 'h1') out.push(`# ${plain}\n`)
      else if (para.role === 'h2') out.push(`## ${plain}\n`)
      else if (para.role === 'h3') out.push(`### ${plain}\n`)
      else if (para.role === 'readaloud') out.push(`> ${para.text}\n`)
      else if (para.role === 'stat') out.push('```stat\n' + para.text + '\n```\n')
      else out.push(para.text + '\n')
    }
    const side = paragraphs(stream('side'), hyphens)
    if (side.length) out.push('::: sidebar\n' + side.map(s => s.role === 'sidebar-head' ? `**${s.text.replace(/^\*\*|\*\*$/g, '')}**\n` : s.text + '\n').join('\n') + ':::\n')
    for (const c of paragraphs(stream('caption'), hyphens)) out.push(`::: caption\n${c.text}\n:::\n`)
  }
  // Stat lines are kept one per printed line: consecutive stat fences merge into one block.
  const { md, decisions } = unhyphenate(out.join('\n').replace(/\n```\n\n```stat\n/g, '\n'))
  return { md, hyphens: decisions, unassigned: [...unassigned].map(([style, chars]) => ({ style, chars })).sort((a, b) => b.chars - a.chars) }
}

// PNG, enough for pdfimages' output (8-bit, not interlaced): read, and write RGBA.
export function readPng(buf: Buffer): { width: number; height: number; channels: number; data: Buffer } {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('Not a PNG')
  let i = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0
  const idat: Buffer[] = []
  while (i < buf.length) {
    const n = buf.readUInt32BE(i), t = buf.toString('latin1', i + 4, i + 8), c = buf.subarray(i + 8, i + 8 + n)
    if (t === 'IHDR') { width = c.readUInt32BE(0); height = c.readUInt32BE(4); depth = c[8]; type = c[9]; interlace = c[12] }
    if (t === 'IDAT') idat.push(c)
    i += 12 + n
  }
  if (depth !== 8 || interlace) throw new Error(`PNG depth ${depth}${interlace ? ', interlaced' : ''} not handled`)
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type]
  if (!channels) throw new Error(`PNG colour type ${type} not handled`)
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels, data = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), out = data.subarray(y * stride, (y + 1) * stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0, b = y ? data[(y - 1) * stride + x] : 0, c = x >= channels && y ? data[(y - 1) * stride + x - channels] : 0
      const pr = () => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      out[x] = (line[x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? pr() : 0)) & 255
    }
  }
  return { width, height, channels, data }
}

export function writeRgbaPng(width: number, height: number, rgba: Buffer): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  const chunk = (t: string, c: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(c.length); const tc = Buffer.concat([Buffer.from(t, 'latin1'), c]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tc) >>> 0); return Buffer.concat([len, tc, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** An image and its soft mask (same size) as one RGBA PNG. */
export function composite(image: Buffer, mask: Buffer): Buffer {
  const img = readPng(image), m = readPng(mask)
  if (img.width !== m.width || img.height !== m.height) throw new Error('mask size differs')
  const out = Buffer.alloc(img.width * img.height * 4)
  for (let p = 0; p < img.width * img.height; p++) {
    const gray = img.channels < 3
    out[p * 4] = img.data[p * img.channels]; out[p * 4 + 1] = img.data[p * img.channels + (gray ? 0 : 1)]; out[p * 4 + 2] = img.data[p * img.channels + (gray ? 0 : 2)]
    out[p * 4 + 3] = m.data[p * m.channels]
  }
  return writeRgbaPng(img.width, img.height, out)
}

/**
 * Images as one sheet: a grid of `cols` columns of `cell` pixel squares, each image scaled to fit (nearest pixel) on a
 * checkerboard so transparency shows, on a mid grey.
 */
export function contactSheet(images: Buffer[], cols = 5, cell = 220): Buffer {
  const rows = Math.max(1, Math.ceil(images.length / cols)), pad = 8, W = cols * (cell + pad) + pad, H = rows * (cell + pad) + pad
  const out = Buffer.alloc(W * H * 4)
  for (let i = 0; i < W * H; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 96; out[i * 4 + 3] = 255 }
  images.forEach((buf, k) => {
    const img = readPng(buf), s = Math.min(cell / img.width, cell / img.height, 1)
    const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s))
    const ox = pad + (k % cols) * (cell + pad) + Math.floor((cell - w) / 2), oy = pad + Math.floor(k / cols) * (cell + pad) + Math.floor((cell - h) / 2)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sp = (Math.min(img.height - 1, Math.floor(y / s)) * img.width + Math.min(img.width - 1, Math.floor(x / s))) * img.channels
      const gray = img.channels < 3
      const [r, g, b] = gray ? [img.data[sp], img.data[sp], img.data[sp]] : [img.data[sp], img.data[sp + 1], img.data[sp + 2]]
      const a = img.channels === 4 ? img.data[sp + 3] / 255 : img.channels === 2 ? img.data[sp + 1] / 255 : 1
      const bg = ((x >> 3) + (y >> 3)) % 2 ? 200 : 240
      const o = ((oy + y) * W + ox + x) * 4
      out[o] = Math.round(r * a + bg * (1 - a)); out[o + 1] = Math.round(g * a + bg * (1 - a)); out[o + 2] = Math.round(b * a + bg * (1 - a))
    }
  })
  return writeRgbaPng(W, H, out)
}

/** The text printed on a part of a page (fractions l, t, r, b of it), each run's centre as 0-1 of that part. */
export function mapLabels(page: Page, crop: [number, number, number, number]): { text: string; style: string; x: number; y: number }[] {
  const [l, t, r, b] = crop
  return page.runs.map(run => ({ run, cx: (run.left + run.width / 2) / page.width, cy: (run.top + run.height / 2) / page.height }))
    .filter(({ cx, cy }) => cx >= l && cx <= r && cy >= t && cy <= b)
    .map(({ run, cx, cy }) => ({ text: run.text.replace(/\*/g, '').trim(), style: run.style, x: +((cx - l) / (r - l)).toFixed(4), y: +((cy - t) / (b - t)).toFixed(4) }))
    .filter(x => x.text)
}

/** `dir` (or the nearest folder holding it that exists) is in a git work tree. */
function insideRepository(dir: string): boolean {
  let d = dir
  while (!existsSync(d)) d = dirname(d)
  try { return execFileSync('git', ['-C', d, 'rev-parse', '--is-inside-work-tree'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() === 'true' } catch { return false }
}

function main() {
  const args = process.argv.slice(2)
  const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined }
  const pagesOpt = opt('--pages'), dpi = opt('--dpi') ?? '200', pageOpt = opt('--page'), nameOpt = opt('--name'), cropOpt = opt('--crop')
  const [command, pdfArg, outArg] = args
  if (!command || !pdfArg || !['styles', 'text', 'images', 'contact', 'render', 'map'].includes(command)) {
    console.error('convert:pdf <styles|text|images|contact|render|map> <book.pdf> [outDir] [--pages 2,3] [--page 2 --name town --crop l,t,r,b] [--dpi 200]')
    process.exit(2)
  }
  const pdf = resolve(pdfArg)
  const out = resolve(outArg ?? join(dirname(pdf), basename(pdf).replace(/\.pdf$/i, '')))
  if (insideRepository(out)) throw new Error(`${out} is inside a git repository: book text stays out of repositories`)
  mkdirSync(out, { recursive: true })
  const xmlPath = join(out, 'pdf.xml')
  const pages = () => {
    if (!existsSync(xmlPath)) writeFileSync(xmlPath, execFileSync('pdftohtml', ['-xml', '-i', '-q', '-stdout', pdf], { maxBuffer: 1 << 30 }))
    return parseXml(readFileSync(xmlPath, 'utf8'))
  }
  if (command === 'styles') {
    const list = styleList(pages())
    writeFileSync(join(out, 'styles.json'), JSON.stringify(list, null, 1))
    const roles = join(out, 'roles.json')
    if (!existsSync(roles)) writeFileSync(roles, JSON.stringify(Object.fromEntries(list.map(s => [s.style, s.chars > 2000 ? 'body' : 'ignore'])), null, 1))
    console.log(`${list.length} styles in ${join(out, 'styles.json')}; name each one's role (${ROLES.join(', ')}) in ${roles}, then run text`)
  } else if (command === 'text') {
    const rolesPath = join(out, 'roles.json')
    if (!existsSync(rolesPath)) throw new Error(`No ${rolesPath}: run styles first`)
    const roles = JSON.parse(readFileSync(rolesPath, 'utf8')) as Record<string, Role>
    for (const [s, r] of Object.entries(roles)) if (!ROLES.includes(r)) throw new Error(`roles.json: ${s} has role ${r}; roles are ${ROLES.join(', ')}`)
    const { md, hyphens, unassigned } = bookText(pages(), roles)
    writeFileSync(join(out, 'text.md'), md)
    writeFileSync(join(out, 'hyphens.txt'), hyphens.join('\n') + '\n')
    console.log(`text.md (${md.length} characters), hyphens.txt (${hyphens.length} line-end hyphens kept or joined: check them)`)
    if (unassigned.length) console.log(`Styles not in roles.json, left out: ${unassigned.map(u => `${u.style} (${u.chars})`).join('; ')}`)
  } else if (command === 'images') {
    const dir = join(out, 'img'), raw = join(out, 'img', 'raw')
    mkdirSync(raw, { recursive: true })
    const list = execFileSync('pdfimages', ['-list', pdf]).toString().split('\n').slice(2).map(l => l.trim().split(/\s+/)).filter(c => c.length > 10)
    execFileSync('pdfimages', ['-png', '-p', pdf, join(raw, 'i')])
    const files = readdirSync(raw).sort()
    const manifest: { file: string; page: number; width: number; height: number; alpha: boolean; object: string }[] = []
    const done = new Set<string>()
    for (let k = 0; k < list.length; k++) {
      const [page, num, type, width, height, , , , , , object] = list[k]
      if (type !== 'image') continue
      const file = files.find(f => f.endsWith(`-${num.padStart(3, '0')}.png`))
      // Repeats of one object (page furniture), tiny images (ornaments) and masks alone are skipped.
      if (!file || done.has(object) || +width < 120 || +height < 120) continue
      done.add(object)
      const next = list[k + 1], maskFile = next?.[2] === 'smask' ? files.find(f => f.endsWith(`-${next[1].padStart(3, '0')}.png`)) : undefined
      const name = `p${page.padStart(3, '0')}-${num.padStart(3, '0')}.png`
      let alpha = false
      try {
        if (maskFile) { writeFileSync(join(dir, name), composite(readFileSync(join(raw, file)), readFileSync(join(raw, maskFile)))); alpha = true }
        else renameSync(join(raw, file), join(dir, name))
      } catch (e) { console.log(`${file}: ${(e as Error).message}; kept without its mask`); renameSync(join(raw, file), join(dir, name)) }
      manifest.push({ file: `img/${name}`, page: +page, width: +width, height: +height, alpha, object })
    }
    rmSync(raw, { recursive: true, force: true })
    writeFileSync(join(out, 'images.json'), JSON.stringify(manifest, null, 1))
    console.log(`${manifest.length} images in ${dir} (images.json); maps with printed labels: render their pages`)
  } else if (command === 'contact') {
    const manifestPath = join(out, 'images.json')
    if (!existsSync(manifestPath)) throw new Error('Run images first')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { file: string; page: number; width: number; height: number; alpha: boolean }[]
    const lines: string[] = []
    for (let s = 0; s * 20 < manifest.length; s++) {
      const part = manifest.slice(s * 20, s * 20 + 20)
      writeFileSync(join(out, `contact-${s + 1}.png`), contactSheet(part.map(m => readFileSync(join(out, m.file)))))
      part.forEach((m, k) => lines.push(`contact-${s + 1}.png #${k + 1} (row ${Math.floor(k / 5) + 1}, column ${k % 5 + 1}): ${m.file}, page ${m.page}, ${m.width}x${m.height}${m.alpha ? ', transparent' : ''}`))
    }
    writeFileSync(join(out, 'contact.txt'), lines.join('\n') + '\n')
    console.log(`${Math.ceil(manifest.length / 20)} contact sheets, numbered in contact.txt`)
  } else if (command === 'map') {
    if (!pageOpt || !nameOpt || !/^[\w-]+$/.test(nameOpt)) throw new Error('map needs --page N and --name (letters, digits, - and _)')
    const page = pages().find(p => p.number === +pageOpt)
    if (!page) throw new Error(`No page ${pageOpt}`)
    const crop = (cropOpt ?? '0,0,1,1').split(',').map(Number) as [number, number, number, number]
    if (crop.length !== 4 || crop.some(n => !(n >= 0 && n <= 1)) || crop[0] >= crop[2] || crop[1] >= crop[3]) throw new Error('--crop l,t,r,b: fractions of the page, l < r, t < b')
    mkdirSync(join(out, 'maps'), { recursive: true })
    // pdftohtml lays pages out at 108 pixels an inch (its zoom 1.5); the render's pixels are the same fractions of the page.
    const px = (n: number) => String(Math.round(n * +dpi / 108))
    const [l, t, r, b] = crop
    execFileSync('pdftoppm', ['-png', '-r', dpi, '-f', pageOpt, '-l', pageOpt, '-singlefile', '-x', px(l * page.width), '-y', px(t * page.height), '-W', px((r - l) * page.width), '-H', px((b - t) * page.height), pdf, join(out, 'maps', nameOpt)])
    const labels = mapLabels(page, crop)
    writeFileSync(join(out, 'maps', `${nameOpt}.labels.json`), JSON.stringify(labels, null, 1))
    console.log(`maps/${nameOpt}.png and maps/${nameOpt}.labels.json (${labels.length} labels: ${labels.slice(0, 30).map(x => x.text).join(', ')}${labels.length > 30 ? ', ...' : ''})`)
  } else {
    if (!pagesOpt) throw new Error('render needs --pages')
    mkdirSync(join(out, 'pages'), { recursive: true })
    for (const p of pagesOpt.split(',').map(Number)) execFileSync('pdftoppm', ['-png', '-r', dpi, '-f', String(p), '-l', String(p), '-singlefile', pdf, join(out, 'pages', `page-${String(p).padStart(3, '0')}`)])
    console.log(`pages/ ${pagesOpt} at ${dpi} dpi`)
  }
}

if (process.argv[1] && /pdf-extract\.ts$/.test(process.argv[1])) main()
