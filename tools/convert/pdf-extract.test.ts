import { describe, it, expect } from 'vitest'
import { deflateSync } from 'zlib'
import { bookText, composite, mapLabels, parseXml, readPng, styleList, writeRgbaPng, type Role } from './pdf-extract'

// Invented text, laid out as pdftohtml -xml lays out a two-column page.
const xml = `<pdf2xml>
<page number="7" position="absolute" top="0" left="0" height="800" width="600">
<fontspec id="0" size="13" family="ABCDEF+BookSerif" color="#000000"/>
<fontspec id="1" size="21" family="ABCDEF+Fancy" color="#779056"/>
<fontspec id="2" size="15" family="ABCDEF+Fancy" color="#779056"/>
<fontspec id="3" size="13" family="ABCDEF+BookSans" color="#5e120e"/>
<fontspec id="4" size="20" family="ABCDEF+BookSans" color="#a6b28d"/>
<text top="100" left="50" width="10" height="21" font="1"><b>T</b></text>
<text top="104" left="61" width="80" height="15" font="2"><b>he Mill</b></text>
<text top="130" left="50" width="240" height="15" font="0">The mill-</text>
<text top="145" left="50" width="240" height="15" font="0">stone of a two-</text>
<text top="160" left="50" width="240" height="15" font="0">story mill: <i>nobody</i> tends the millstone.</text>
<text top="130" left="320" width="240" height="15" font="3">Flour dust hangs in the air.</text>
<text top="190" left="50" width="240" height="15" font="0">A new paragraph after a gap.</text>
<text top="770" left="560" width="12" height="20" font="4"><b>7</b></text>
</page>
</pdf2xml>`

describe('pdf-extract', () => {
  it('lists styles without the subset prefix', () => {
    const styles = styleList(parseXml(xml))
    expect(styles[0]).toMatchObject({ style: '13|BookSerif|#000000', size: 13, family: 'BookSerif' })
  })

  it('assembles headings, paragraphs in column order, read-aloud and the printed page', () => {
    const roles: Record<string, Role> = { '13|BookSerif|#000000': 'body', '21|Fancy|#779056': 'h2', '15|Fancy|#779056': 'h2', '13|BookSans|#5e120e': 'readaloud', '20|BookSans|#a6b28d': 'folio' }
    const { md, hyphens, unassigned } = bookText(parseXml(xml), roles)
    expect(md).toContain('<!-- page 7 (printed 7) -->')
    expect(md).toContain('## The Mill\n')
    expect(md.indexOf('The millstone of a two-story mill: *nobody* tends the millstone.')).toBeGreaterThan(md.indexOf('## The Mill'))
    expect(md.indexOf('A new paragraph after a gap.')).toBeLessThan(md.indexOf('> Flour dust hangs in the air.'))
    expect(hyphens).toEqual(['joined mill-stone', 'kept   two-story'])
    expect(unassigned).toEqual([])
  })

  it('keeps text wrapped round art one paragraph, and ends one at a short last line', () => {
    const wrap = `<pdf2xml><page number="1" position="absolute" top="0" left="0" height="800" width="600">
<fontspec id="0" size="13" family="ABCDEF+BookSerif" color="#000000"/>
<text top="100" left="320" width="240" height="15" font="0">The mill stands at the end of the lane</text>
<text top="115" left="380" width="180" height="15" font="0">where the reeds grow tall and the</text>
<text top="130" left="370" width="190" height="15" font="0">water runs slow beside its wheel.</text>
<text top="145" left="350" width="110" height="15" font="0">Nobody lives there.</text>
<text top="160" left="320" width="240" height="15" font="0">The miller left years ago, they say.</text>
<text top="175" left="320" width="150" height="15" font="0">Art on the right shortens</text>
<text top="190" left="320" width="150" height="15" font="0">these lines, and the next,</text>
<text top="205" left="320" width="240" height="15" font="0">until the art ends here and the</text>
<text top="220" left="320" width="60" height="15" font="0">line ends.</text>
</page></pdf2xml>`
    const { md } = bookText(parseXml(wrap), { '13|BookSerif|#000000': 'body' })
    expect(md).toContain('The mill stands at the end of the lane where the reeds grow tall and the water runs slow beside its wheel. Nobody lives there.\n\nThe miller left years ago, they say. Art on the right shortens these lines, and the next, until the art ends here and the line ends.')
  })

  it('gives the labels printed on a part of a page as 0-1 of that part', () => {
    const page = parseXml(xml)[0]
    // The right half of the page: the read-aloud line (centre 440, 137.5 of 600 by 800) and the folio.
    expect(mapLabels(page, [0.5, 0, 1, 1])).toEqual([
      { text: 'Flour dust hangs in the air.', style: '13|BookSans|#5e120e', x: 0.4667, y: 0.1719 },
      { text: '7', style: '20|BookSans|#a6b28d', x: 0.8867, y: 0.975 },
    ])
  })

  it('composites an image with its soft mask', () => {
    // A 2x1 RGB PNG and a 2x1 gray mask, written as pdfimages writes them (filter 0 rows).
    const png = (type: number, channels: number, px: number[]) => {
      const raw = Buffer.from([0, ...px])
      const chunk = (t: string, c: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(c.length); return Buffer.concat([l, Buffer.from(t, 'latin1'), c, Buffer.alloc(4)]) }
      const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(px.length / channels, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = type
      return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
    }
    const out = readPng(composite(png(2, 3, [10, 20, 30, 40, 50, 60]), png(0, 1, [255, 0])))
    expect([...out.data]).toEqual([10, 20, 30, 255, 40, 50, 60, 0])
    expect(readPng(writeRgbaPng(1, 1, Buffer.from([1, 2, 3, 4]))).data).toEqual(Buffer.from([1, 2, 3, 4]))
  })
})
