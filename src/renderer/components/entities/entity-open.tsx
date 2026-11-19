// Opening an entity from a link. By default a link opens its kind's page (entity-kinds.tsx `open`); a pane may show
// some kinds in its own place instead (a click on an NPC's link shows the NPC's pane where the location's pane was,
// Esc going back): it provides `EntityOpenContext`, which says whether it took the link.

import { createContext, useContext } from 'react'
import { entityKind } from './entity-kinds'

/** Shows `kind:id` in place and returns true, or returns false to let the link open its page. */
export type OpenInPlace = (kind: string, id: string) => boolean

export const EntityOpenContext = createContext<OpenInPlace | null>(null)

/** Opens an entity: in place when the pane around it takes it, else on its page. */
export function useOpenEntity(): (kind: string, id: string) => void {
  const inPlace = useContext(EntityOpenContext)
  return (kind, id) => { if (!inPlace?.(kind, id)) entityKind(kind)?.open(id) }
}
