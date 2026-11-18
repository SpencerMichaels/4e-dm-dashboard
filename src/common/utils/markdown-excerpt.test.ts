import { describe, expect, it } from 'vitest'
import { markdownExcerpt } from './markdown-excerpt'

describe('markdownExcerpt', () => {
  it('leaves out headings, link targets and marks', () => {
    expect(markdownExcerpt('## The vault\n\nA vault of **soot**, guarded by [Smoke Fight](encounter:smoke-fight).\n\n- a *plinth*\n> cold'))
      .toBe('A vault of soot, guarded by Smoke Fight. a plinth cold')
  })
  it('keeps escaped brackets as text, and is nothing without text', () => {
    expect(markdownExcerpt('The \\[sealed\\] door')).toBe('The [sealed] door')
    expect(markdownExcerpt('# Only a heading')).toBeUndefined()
    expect(markdownExcerpt('')).toBeUndefined()
  })
  it('cuts at a word', () => {
    expect(markdownExcerpt('one two three four', 9)).toBe('one two…')
  })
})
