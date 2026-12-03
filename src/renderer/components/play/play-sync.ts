// Keeps the dashboard's tabs (stores/play-store.ts) derived from where the active PCs are (@common/play `deriveTabs`),
// whatever moved them (the dashboard, the Location page, Move PCs, a PC chip dropped on a pin), and saved in
// adventure.json (`Adventure.play`), so a split party is still split next session. Mounted once, by AppShell. Focus
// follows the DM's doing: a tab a move opened (or a tab with no PCs the group joined) gets it; a tab that closed (its PCs
// rejoined others, or a tab with no PCs merged into the PCs' tab) gives it to its heir. A tab whose group arrived
// somewhere drops that place from its Notes if it was open there for reference (`withoutArrivedPlace`: it is the Place
// now), then opens the one event there not done (`arrivalEvent`) in its Notes.

import { useEffect, useMemo } from 'react'
import { deriveTabs, groupsOf, sameTabs } from '@common/play'
import { isActivePc } from '@common/rules/party'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'
import { saveTabs, usePlayStore } from '../../stores/play-store'
import { openArrival } from './play-actions'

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
    const same = store.adventureId === adventureId
    const previous = same ? store.tabs : saved
    const { tabs, opened, heirs, merged } = deriveTabs(groupsOf(active, locations, rootId), previous, rootId, generateId)
    const was = same ? store.focused : null
    const focused = opened.length ? opened[opened.length - 1]
      : was && tabs.some(t => t.id === was) ? was
      : (was && heirs[was]) || tabs[0]?.id || null
    if (same) for (const [from, into] of Object.entries(merged)) store.mergeView(from, into)
    if (!same || !sameTabs(tabs, store.tabs) || focused !== store.focused) store.setTabs(adventureId, tabs, focused)
    if (!sameTabs(tabs, saved)) void saveTabs(tabs)
    // Arrivals: a tab now at another place than before, a tab with no PCs a group joined, a tab a move opened.
    if (same) for (const tab of tabs) {
      const before = previous.find(t => t.id === tab.id)
      // Onto a block (a passage) is no arrival: nothing happens there, no event, no place for Notes to give up.
      const arrived = !tab.blockId && (before ? before.placeId !== tab.placeId || !!before.blockId || (!!before.noPcs && !tab.noPcs) : opened.includes(tab.id))
      // The place it arrived at, open in Notes for reference, moves from Notes to Place; then its one open event opens.
      if (arrived) { usePlayStore.getState().arrivedNotes(tab.id, tab.placeId); openArrival(tab.id, tab.placeId) }
    }
  }, [adventureId, rootId, active, locations])
  // The Player window shows the focused tab's state (@common/play-player): main hears which tab that is.
  const focused = usePlayStore(s => s.focused)
  const playAdventure = usePlayStore(s => s.adventureId)
  useEffect(() => { if (playAdventure) void window.api.play.focus(focused) }, [playAdventure, focused])
}
