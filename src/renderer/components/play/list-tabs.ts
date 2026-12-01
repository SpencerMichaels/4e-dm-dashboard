// The lists panel's tab bar (lists.tsx), given to the list shown: its Panel draws it in place of its title, and its
// pop-out icon pops out the whole panel. A context of its own so panels.tsx needs nothing from lists.tsx.

import { createContext, type ReactNode } from 'react'

export const ListTabsContext = createContext<ReactNode | null>(null)
