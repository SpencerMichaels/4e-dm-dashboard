// Play is for viewing (the DM, 2026-12-01): on the play dashboard, its panels, Notes and their windows, the app's panes
// (an event's, an NPC's, a place's summary, a creature's stat block, a PC's sheet) show no editing controls: no ⋯ menus
// of editing actions, image editors, pickers or add buttons. Each instead has one `arrow-right` icon, "Open its page",
// opening the full reference page for it in the main window, where it is edited. State vs detail (the DM, 2026-12-01):
// changing an entity's state is play and stays (Dead, conditions, Done, Found, reveals, the stage, Start combat, where
// PCs are, links); changing its detail is editing and goes (art, attitude, its place, a map's rotation and pins, level
// marks, menus of edits). Text stays editable in place by double click, which shows no control. The dashboard and its
// windows provide it; a pane reads it with `useViewOnly`.

import { createContext, useContext } from 'react'
import { useUiStore, type ViewMode } from '../../stores/ui-store'
import { Icon } from './Icon'
import { useHostWindow } from './host-window'

export const ViewOnlyContext = createContext(false)

/** Whether the pane shows here for viewing (Play): no editing controls, one "Open its page" icon. */
export const useViewOnly = () => useContext(ViewOnlyContext)

/**
 * "Open its page": the same-size icon a pane shows on Play, opening `view` in the main window (and raising it from a
 * window of its own).
 */
export function OpenPageButton({ view, open, title, className }: { view?: ViewMode; open?: () => void; title: string; className?: string }) {
  const win = useHostWindow()
  return (
    <button className={`sb-icon-btn${className ? ` ${className}` : ''} open-page`} aria-label="Open its page" title={title}
      onClick={() => {
        if (open) open()
        else if (view) useUiStore.getState().setView(view)
        if (win !== window) void window.api.dmWindow.focus()
      }}><Icon name="arrow-right" /></button>
  )
}
