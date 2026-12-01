// Keeps the dashboard's tabs (stores/play-store.ts) derived from where the active PCs are (@common/play `deriveTabs`),
// whatever moved them (the dashboard, the Location page, Move PCs, a PC chip dropped on a pin), and saved in
// adventure.json (`Adventure.play`), so a split party is still split next session. Mounted once, by AppShell. Focus
// follows the DM's doing: a tab a move opened gets it; a tab that closed (its PCs rejoined others) gives it to the tab
// holding most of its PCs.

import { useEffect, useMemo } from 'react'
import { deriveTabs, groupsOf, sameTabs } from '@common/play'
import { isActivePc } from '@common/rules/party'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'
import { saveTabs, usePlayStore } from '../../stores/play-store'

export function usePlaySync() {
  const adventureId = useAdventureStore(s => s.adventureId)
  const rootId = useAdventureStore(s => s.adventure?.rootLocationId)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const locations = useAdventureStore(s => s.locations)
  const active = useMemo(() => pcs.filter(isActivePc), [pcs])
  useEffect(() => {
    if (!adventureId) { if (usePlayStore.getState().adventureId) usePlayStore.getState().reset(); return }
    // Not until the adventure is in (its places with it: a list without its root is one still arriving).
    if (!rootId || !locations.some(l => l.id === rootId)) return
    const store = usePlayStore.getState()
    const saved = useAdventureStore.getState().adventure?.play?.tabs ?? []
    const previous = store.adventureId === adventureId ? store.tabs : saved
    const { tabs, opened, heirs } = deriveTabs(groupsOf(active, locations, rootId), previous, rootId, generateId)
    const was = store.adventureId === adventureId ? store.focused : null
    const focused = opened.length ? opened[opened.length - 1]
      : was && tabs.some(t => t.id === was) ? was
      : (was && heirs[was]) || tabs[0]?.id || null
    if (store.adventureId !== adventureId || !sameTabs(tabs, store.tabs) || focused !== store.focused) store.setTabs(adventureId, tabs, focused)
    if (!sameTabs(tabs, saved)) void saveTabs(tabs)
  }, [adventureId, rootId, active, locations])
  // The Player window shows the focused tab's state (@common/play-player): main hears which tab that is.
  const focused = usePlayStore(s => s.focused)
  const playAdventure = usePlayStore(s => s.adventureId)
  useEffect(() => { if (playAdventure) void window.api.play.focus(focused) }, [playAdventure, focused])
}
