import { describe, it, expect } from 'vitest'
import { overlap, paragraphsOf, pfNumbers, plain, shingles } from './audit'

// Invented text in text.md's shape.
const md = `
<!-- page 9 (printed 7) -->

## The Old Mill

> The wheel creaks in the brown water.

The miller keeps a ledger under the floorboards of the loft.

\`\`\`stat
Bog Rat CR 1
XP 400
\`\`\`

::: sidebar
**Mill Lore**

Nobody grinds flour here after dark.
:::
`

describe('convert:audit', () => {
  it('reads text.md as typed paragraphs with their printed page', () => {
    expect(paragraphsOf(md)).toEqual([
      { page: '7', kind: 'heading', text: 'The Old Mill' },
      { page: '7', kind: 'readaloud', text: 'The wheel creaks in the brown water.' },
      { page: '7', kind: 'body', text: 'The miller keeps a ledger under the floorboards of the loft.' },
      { page: '7', kind: 'stat', text: 'Bog Rat CR 1\nXP 400' },
      { page: '7', kind: 'sidebar', text: 'Mill Lore' },
      { page: '7', kind: 'sidebar', text: 'Nobody grinds flour here after dark.' },
    ])
  })

  it('compares text as read: links as their text, or kept to find a link inside', () => {
    expect(plain('> The *wheel* creaks near [the miller](npc:m1).')).toBe('The wheel creaks near the miller.')
    expect(plain('The wheel creaks near [the miller](npc:m1).', true)).toBe('The wheel creaks near [the miller](npc:m1).')
    const hay = shingles(['The miller keeps a ledger under the floorboards of the loft, a moderate Perception check (DC 12) finds it.'])
    expect(overlap('The miller keeps a ledger under the floorboards of the loft.', hay)).toBe(1)
    expect(overlap('Nobody grinds flour here after dark at all.', hay)).toBe(0)
  })

  it('finds PF numbers but not converted checks', () => {
    expect(pfNumbers('A DC 20 Sense Motive check reveals it. The chest holds 40 gp. Bog rats (CR 1) and XP 400. A Will DC 13 save.'))
      .toEqual(['DC 20 Sense Motive', '40 gp', 'CR 1', 'XP 400', 'Will DC 13'])
    expect(pfNumbers('A hard Insight check (DC 17) reveals it.')).toEqual([])
  })
})
