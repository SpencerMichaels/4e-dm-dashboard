import { createContext, useContext, type ReactNode } from 'react'

/**
 * A host's controls for the pane or stat block it shows, drawn in that pane's own title bar right after the name,
 * before the pane's own icons: there is one title bar, never the host's over the pane's (no pane in pane). The
 * compendium page's controls for its entry (Edit/Done, where it lives, its menu), the dashboard's Notes icons (pop-out,
 * pin, Pinned, back) over the event, NPC, place, creature or PC it shows. A pane or stat block shown with no provider
 * draws nothing. A pane reads it once, for its own title bar (`useRecordHeader`), and clears it for what it holds
 * (`NoRecordHeader`), so a stat block inside it never takes its host's controls.
 */
export const RecordHeaderContext = createContext<ReactNode>(null)

/** The host's controls, for a pane drawing them in its own title bar's icons (first, right after the name). */
export const useRecordHeader = (): ReactNode => useContext(RecordHeaderContext)

/** What a pane holds under its title bar: its host's controls are its title bar's alone. */
export function NoRecordHeader({ children }: { children: ReactNode }) {
  return <RecordHeaderContext.Provider value={null}>{children}</RecordHeaderContext.Provider>
}

/** The slot, placed right after the name in every stat block header. */
export function RecordHeaderActions() {
  const actions = useContext(RecordHeaderContext)
  return actions ? <span className="sb-header-actions">{actions}</span> : null
}
