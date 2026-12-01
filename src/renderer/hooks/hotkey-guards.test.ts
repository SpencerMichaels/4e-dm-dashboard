import { describe, expect, it } from 'vitest'
import { hotkeyFor, overlayOpen, typingIn, type HotkeyDef } from './hotkey-guards'

const key = (k: string, mods: Partial<{ ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }> = {}) =>
  ({ key: k, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods })
const noop = () => {}
const keys: HotkeyDef[] = [
  { key: 'g', handler: noop },
  { key: 'Escape', handler: noop },
  { key: 'p', ctrl: true, inText: true, handler: noop },
  { key: 'b', ctrl: true, handler: noop },
  { key: '?', shift: true, overDialog: true, handler: noop },
]
const free = { typing: false, overlay: false }

describe('hotkey guards', () => {
  it('matches keys and modifiers exactly', () => {
    expect(hotkeyFor(key('g'), keys, free)?.key).toBe('g')
    expect(hotkeyFor(key('g', { ctrlKey: true }), keys, free)).toBeUndefined()
    expect(hotkeyFor(key('p', { metaKey: true }), keys, free)?.key).toBe('p')
    expect(hotkeyFor(key('?', { shiftKey: true }), keys, free)?.key).toBe('?')
  })
  it('matches the physical key when asked (Shift+1 is "!")', () => {
    const digits: HotkeyDef[] = [{ key: '1', code: 'Digit1', shift: true, handler: noop }, { key: '1', handler: noop }]
    expect(hotkeyFor({ ...key('!', { shiftKey: true }), code: 'Digit1' }, digits, free)?.code).toBe('Digit1')
    expect(hotkeyFor({ ...key('1'), code: 'Digit1' }, digits, free)?.code).toBeUndefined()
    expect(hotkeyFor({ ...key('1'), code: 'Digit1' }, digits, free)?.key).toBe('1')
  })
  it('skips keys while typing, but Escape and inText chords', () => {
    const typing = { typing: true, overlay: false }
    expect(hotkeyFor(key('g'), keys, typing)).toBeUndefined()
    expect(hotkeyFor(key('b', { ctrlKey: true }), keys, typing)).toBeUndefined()
    expect(hotkeyFor(key('p', { ctrlKey: true }), keys, typing)?.key).toBe('p')
    expect(hotkeyFor(key('Escape'), keys, typing)?.key).toBe('Escape')
  })
  it('skips keys behind a dialog or menu, but Escape and overDialog keys', () => {
    const overlay = { typing: false, overlay: true }
    expect(hotkeyFor(key('g'), keys, overlay)).toBeUndefined()
    expect(hotkeyFor(key('p', { ctrlKey: true }), keys, overlay)).toBeUndefined()
    expect(hotkeyFor(key('Escape'), keys, overlay)?.key).toBe('Escape')
    expect(hotkeyFor(key('?', { shiftKey: true }), keys, overlay)?.key).toBe('?')
  })
  it('counts select boxes and editable text as typing', () => {
    expect(typingIn({ tagName: 'SELECT' })).toBe(true)
    expect(typingIn({ tagName: 'INPUT' })).toBe(true)
    expect(typingIn({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(typingIn({ tagName: 'BUTTON' })).toBe(false)
    expect(typingIn(null)).toBe(false)
  })
  it('sees an open dialog or menu', () => {
    expect(overlayOpen({ querySelector: (s: string) => s.includes('dialog') ? ({} as Element) : null } as Pick<Document, 'querySelector'>)).toBe(true)
    expect(overlayOpen({ querySelector: () => null } as Pick<Document, 'querySelector'>)).toBe(false)
  })
})
