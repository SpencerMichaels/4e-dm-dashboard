import { useEffect } from 'react'
import { hotkeyFor, overlayOpen, typingIn, type HotkeyDef } from './hotkey-guards'

export type { HotkeyDef }

/** Keys for the page or the app. They don't fire while typing in a text field or select box, or while a dialog or
 *  menu is open, unless the hotkey says so (`inText`, `overDialog`); Escape always reaches its handler. */
export function useHotkeys(hotkeys: HotkeyDef[]): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return   // a page's own listener took it
      const hk = hotkeyFor(e, hotkeys, { typing: typingIn(e.target as HTMLElement), overlay: overlayOpen() })
      if (!hk) return
      e.preventDefault()
      hk.handler(e)
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [hotkeys])
}
