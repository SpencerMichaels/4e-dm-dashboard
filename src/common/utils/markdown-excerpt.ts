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
