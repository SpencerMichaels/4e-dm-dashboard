// A note's Markdown as a plain one-line excerpt (an entity's hover card): headings left out (the card has the name),
// link targets and formatting marks dropped, cut at a word near `length`.

export function markdownExcerpt(markdown: string | undefined, length = 220): string | undefined {
  if (!markdown) return undefined
  const text = markdown
    .split('\n').filter(line => !/^\s{0,3}#{1,6}\s/.test(line)).join('\n')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(>\s?|[-*+]\s+|\d+\.\s+)/gm, '')
    .replace(/\\([\\[\]*_`~])/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return undefined
  return text.length > length ? text.slice(0, length).replace(/\s+\S*$/, '') + '…' : text
}

/**
 * A note's Markdown as plain text, one line per paragraph, list item or heading (an NPC's background as its combatant's
 * description, which stat blocks print as text): link targets and formatting marks dropped.
 */
export function markdownText(markdown: string | undefined): string | undefined {
  if (!markdown) return undefined
  const text = markdown.split('\n')
    .map(line => line
      .replace(/^\s{0,3}#{1,6}\s+/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(>\s?|[-*+]\s+|\d+\.\s+)/, '')
      .replace(/\\([\\[\]*_`~])/g, '$1')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean).join('\n')
  return text || undefined
}
