// When a key belongs to the page or the app (useHotkeys) and when it belongs to something else: a text field or a
// select box being typed in, or a dialog or menu open over the page (its own keys come first). Pure, so it is tested
// without a DOM (hotkey-guards.test.ts).

/** The element takes typed keys: a text field, a select box, or editable text (a note). */
export const typingIn = (t: { tagName?: string; isContentEditable?: boolean } | null | undefined): boolean =>
  !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || !!t.isContentEditable)

/** A dialog or menu is open over the page (its own keys come first). */
export const overlayOpen = (doc: Pick<Document, 'querySelector'> = document): boolean =>
  !!doc.querySelector('[role="dialog"], [role="menu"]')

export interface HotkeyDef {
  key: string           // e.g. 'k', 'Enter', 'Escape'
  /** Match the physical key instead (`KeyboardEvent.code`, e.g. 'Digit1': Shift+1 is "!" on most layouts). */
  code?: string
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  /** Also while typing in a text field (Escape always is). */
  inText?: boolean
  /** Also while a dialog or menu is open (Escape always is: the caller handles it). */
  overDialog?: boolean
  handler: (e: KeyboardEvent) => void
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'> & Partial<Pick<KeyboardEvent, 'code'>>

/** The first hotkey the event matches and may fire here, if any. */
export function hotkeyFor(e: KeyLike, hotkeys: HotkeyDef[], ctx: { typing: boolean; overlay: boolean }): HotkeyDef | undefined {
  for (const hk of hotkeys) {
    const ctrlMatch = hk.ctrl ? (e.ctrlKey || e.metaKey) : !(e.ctrlKey || e.metaKey)
    const shiftMatch = hk.shift ? e.shiftKey : !e.shiftKey
    const altMatch = hk.alt ? e.altKey : !e.altKey
    if ((hk.code ? e.code !== hk.code : e.key !== hk.key) || !ctrlMatch || !shiftMatch || !altMatch) continue
    const escape = e.key === 'Escape'
    if (ctx.typing && !escape && !hk.inText) return undefined
    if (ctx.overlay && !escape && !hk.overDialog) return undefined
    return hk
  }
  return undefined
}
