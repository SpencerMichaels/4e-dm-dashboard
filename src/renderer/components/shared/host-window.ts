// The window a component is drawn in: the DM window, or a popped-out pane's OS window (popped-pane.tsx), whose
// elements are this renderer's (a React portal), so `window` and `document` in their code still mean the DM window's.
// Components that listen for keys or clicks on their window, or measure it, use this one.

import { createContext, useContext } from 'react'

export const HostWindowContext = createContext<Window | null>(null)

/** The window this component is drawn in. */
export function useHostWindow(): Window {
  return useContext(HostWindowContext) ?? window
}

/** The window an element is in (the DM window when it has none yet). */
export const windowOf = (el: Element | null | undefined): Window => el?.ownerDocument.defaultView ?? window
