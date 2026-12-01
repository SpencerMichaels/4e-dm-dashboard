// The dashboard's lists panel, in the right column under the Player window: Cast, Party, Events and Nearby as the tabs
// of one panel (the DM, 2026-12-01), Cast first and the default. Its tab bar is its title bar (ListTabsContext: the
// list shown draws it in place of its title), each tab with its count ("Cast 6"), the selected one a background
// highlight; switching moves nothing else. `[` and `]` cycle them (Dashboard.tsx), `p` shows Party. Which one shows is
// per dashboard tab (the play store's TabView.list, session state like Notes'). Each list keeps its own keys, menus and
// selection; the pop-out icon pops out the whole panel.

import { useContext, useEffect, useRef } from 'react'
import type { PlayTabRecord } from '@common/play'
import { isActivePc } from '@common/rules/party'
import { useAdventureStore } from '../../stores/adventure-store'
import { LISTS, usePlayStore, useTabView, type ListId } from '../../stores/play-store'
import { CastPanel, EventsPanel, InWindowContext, NearbyPanel, Panel, useTabFacts } from './panels'
import { PartyList } from './party'
import { ListTabsContext } from './list-tabs'

export const LIST_TITLES: Record<ListId, string> = { cast: 'Cast', party: 'Party', events: 'Events', nearby: 'Nearby' }
const LIST_TIPS: Record<ListId, string> = {
  cast: 'Who is in the scene. Click (or j / k) shows someone in Notes; double click, Shift+click or Shift+Enter puts someone on stage or takes them off',
  party: 'The active PCs. Click (or j / k) shows a sheet in Notes',
  events: 'What can happen here. Click (or j / k) shows one in Notes',
  nearby: 'Where this group can go. Click (or j / k) shows one in Notes, Ctrl+Enter moves them',
}

/** The list a tab shows. */
export const listOf = (tabId: string | undefined): ListId => (tabId && usePlayStore.getState().views[tabId]?.list) || 'cast'

/** Shows a list in the focused tab's lists panel. */
export function showList(list: ListId) {
  const p = usePlayStore.getState()
  const tab = p.tabs.find(t => t.id === p.focused) ?? p.tabs[0]
  if (tab) p.setView(tab.id, { list })
}

/** The next (1) or previous (-1) list in the focused tab's lists panel (`]`, `[`). */
export function cycleList(step: 1 | -1) {
  const p = usePlayStore.getState()
  const tab = p.tabs.find(t => t.id === p.focused) ?? p.tabs[0]
  if (!tab) return
  const i = LISTS.indexOf(listOf(tab.id))
  showList(LISTS[(i + step + LISTS.length) % LISTS.length])
}

export function ListsPanel({ tab }: { tab: PlayTabRecord }) {
  const inWindow = useContext(InWindowContext)
  const popped = usePlayStore(s => !!s.popped.lists)
  const list = useTabView(tab.id).list ?? 'cast'
  const facts = useTabFacts(tab)
  const party = useAdventureStore(s => s.playerCharacters.filter(isActivePc).length)
  const box = useRef<HTMLDivElement>(null)
  // Focus inside the panel follows a switch (`[` `]` or a click on a tab): the new list's rows take j/k at once.
  const focused = useRef(false)
  useEffect(() => { if (focused.current) box.current?.querySelector<HTMLElement>('.play-panel-body')?.focus() }, [list])
  if (popped && !inWindow) return <Panel id="lists">{null}</Panel>
  const counts: Record<ListId, number | undefined> = { cast: facts?.cast.length, party, events: facts?.events.length, nearby: facts?.nearby.length }
  const tabs = (
    <span className="play-list-tabs" role="tablist" aria-label="Lists">
      {LISTS.map(l => (
        <button key={l} role="tab" className="play-list-tab" data-list={l} aria-selected={l === list} title={`${LIST_TIPS[l]} ([ and ] switch)`}
          onMouseDown={() => { focused.current = true }}
          onClick={() => usePlayStore.getState().setView(tab.id, { list: l })}>
          {LIST_TITLES[l]}<span className="play-list-count">{counts[l] ?? ''}</span>
        </button>
      ))}
    </span>
  )
  return (
    <div ref={box} className="play-lists-box" data-list={list} style={{ display: 'contents' }}
      onFocus={() => { focused.current = true }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focused.current = false }}>
      <ListTabsContext.Provider value={tabs}>
        {list === 'cast' ? <CastPanel tab={tab} />
          : list === 'party' ? <PartyList tab={tab} />
          : list === 'events' ? <EventsPanel tab={tab} />
          : <NearbyPanel tab={tab} />}
      </ListTabsContext.Provider>
    </div>
  )
}
