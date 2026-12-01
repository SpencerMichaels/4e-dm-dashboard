import { create } from 'zustand'
import { useMemo } from 'react'
import type { PlayTabRecord } from '@common/play'
import type { StageSide, StageWho, TabPlayer } from '@common/play-player'
import { useAdventureStore } from './adventure-store'

/** The dashboard's panels (each can pop out), and its two pop-outs of their own (the map and the Party panel). */
export type PanelId = 'place' | 'events' | 'notes' | 'nearby' | 'cast' | 'player'
export type PopoutId = PanelId | 'map' | 'party'

/** What the Notes panel shows: an event, an NPC's pane, or a place opened for reference. */
export type NotesEntry = { kind: 'event' | 'npc' | 'place'; id: string }

/** What the Cast panel shows in place of its list: an NPC's pane, or an encounter creature's stat block. */
export type CastShown = { kind: 'npc'; id: string } | { kind: 'creature'; encounterId: string; index: number }

/** A tab's view, for this session: what Notes shows (a stack: Esc steps back), the selection in each list. */
export interface TabView {
  notes: NotesEntry[]
  event?: string
  cast?: string
  nearby?: string
  castShown?: CastShown
}

/** What Ctrl+Z on Home puts back: a Done toggle, a reveal or a stage change made there. */
export type UndoEntry = { kind: 'done'; eventId: string; was: boolean } | { kind: 'reveal'; npcId: string; was: boolean }
  /** A tab's stage as it was (who, in order, their sides, and who was speaking). */
  | { kind: 'stage'; tabId: string; stage: StageWho[]; speaking?: StageWho; sides?: Record<StageWho, StageSide> }

/**
 * The play dashboard's state in the DM window (components/play/): the tabs derived from where the PCs are
 * (@common/play `deriveTabs`, kept by play-sync.ts and saved in adventure.json), which one has focus (session state:
 * the DM's, never saved), each tab's view, the panels popped out, and Home's undo. Pop-outs follow the focused tab.
 */
export interface PlayStoreState {
  adventureId: string | null
  tabs: PlayTabRecord[]
  focused: string | null
  views: Record<string, TabView>
  popped: Partial<Record<PopoutId, boolean>>
  undo: UndoEntry[]
  /** The tabs derived anew (play-sync.ts). */
  setTabs: (adventureId: string, tabs: PlayTabRecord[], focused: string | null) => void
  focus: (id: string) => void
  /** The next (1) or previous (-1) tab, wrapping. */
  cycle: (delta: number) => void
  setView: (tabId: string, patch: Partial<TabView>) => void
  /** Shows something in a tab's Notes (on top of what it showed; the same thing again stays one). */
  openNotes: (tabId: string, entry: NotesEntry) => void
  /** One step back in Notes; false when there was nothing to step back from. */
  backNotes: (tabId: string) => boolean
  /** Changes what a tab keeps (pulled events, its cast), saved in adventure.json. */
  patchTab: (tabId: string, patch: Partial<Pick<PlayTabRecord, 'pulled' | 'cast'>>) => void
  pop: (id: PopoutId) => void
  unpop: (id: PopoutId) => void
  pushUndo: (entry: UndoEntry) => void
  popUndo: () => UndoEntry | undefined
  reset: () => void
}

const EMPTY_VIEW: TabView = { notes: [] }

/** Saves the tabs (and what they keep) in adventure.json. */
export const saveTabs = (tabs: PlayTabRecord[]) => window.api.adventure.update({ play: { tabs } })

export const usePlayStore = create<PlayStoreState>()((set, get) => ({
  adventureId: null,
  tabs: [],
  focused: null,
  views: {},
  popped: {},
  undo: [],
  setTabs: (adventureId, tabs, focused) => set(s => ({
    adventureId, tabs, focused,
    // Views of tabs that closed go with them.
    views: Object.fromEntries(Object.entries(s.adventureId === adventureId ? s.views : {}).filter(([id]) => tabs.some(t => t.id === id))),
    ...(s.adventureId !== adventureId && { undo: [], popped: {} }),
  })),
  focus: id => { if (get().tabs.some(t => t.id === id)) set({ focused: id }) },
  cycle: delta => {
    const { tabs, focused } = get()
    if (tabs.length < 2) return
    const i = tabs.findIndex(t => t.id === focused)
    set({ focused: tabs[(i + delta + tabs.length) % tabs.length].id })
  },
  setView: (tabId, patch) => set(s => ({ views: { ...s.views, [tabId]: { ...(s.views[tabId] ?? EMPTY_VIEW), ...patch } } })),
  openNotes: (tabId, entry) => set(s => {
    const view = s.views[tabId] ?? EMPTY_VIEW
    const top = view.notes[view.notes.length - 1]
    if (top && top.kind === entry.kind && top.id === entry.id) return {}
    return { views: { ...s.views, [tabId]: { ...view, notes: [...view.notes, entry].slice(-20) } } }
  }),
  backNotes: tabId => {
    const view = get().views[tabId]
    if (!view?.notes.length) return false
    set(s => ({ views: { ...s.views, [tabId]: { ...view, notes: view.notes.slice(0, -1) } } }))
    return true
  },
  patchTab: (tabId, patch) => {
    const tabs = get().tabs.map(t => {
      if (t.id !== tabId) return t
      const next: PlayTabRecord = { ...t, ...patch }
      if (!next.pulled?.length) delete next.pulled
      if (!next.cast?.length) delete next.cast
      return next
    })
    set({ tabs })
    void saveTabs(tabs)
  },
  pop: id => set(s => ({ popped: { ...s.popped, [id]: true } })),
  unpop: id => set(s => ({ popped: { ...s.popped, [id]: false } })),
  pushUndo: entry => set(s => ({ undo: [...s.undo, entry].slice(-50) })),
  popUndo: () => {
    const { undo } = get()
    const last = undo[undo.length - 1]
    if (last) set({ undo: undo.slice(0, -1) })
    return last
  },
  reset: () => set({ adventureId: null, tabs: [], focused: null, views: {}, popped: {}, undo: [] }),
}))

/** The focused tab (the first, when focus was never set). */
export function useFocusedTab(): PlayTabRecord | undefined {
  return usePlayStore(s => s.tabs.find(t => t.id === s.focused) ?? s.tabs[0])
}

/** A tab's view. */
export function useTabView(tabId: string | undefined): TabView {
  return usePlayStore(s => (tabId && s.views[tabId]) || EMPTY_VIEW)
}

/** What players see for a tab (@common/play-player), as main saved it with the tab (the play store's copy may be older). */
export function useTabPlayer(tabId: string | undefined): TabPlayer | undefined {
  return useAdventureStore(s => tabId ? s.adventure?.play?.tabs.find(t => t.id === tabId)?.player : undefined)
}

/** A tab's stage: who is on it, in order (left to right), the side each stands on, and who is speaking. */
export function useStage(tabId: string | undefined): { stage: StageWho[]; sides?: Record<StageWho, StageSide>; speaking?: StageWho } {
  const player = useTabPlayer(tabId)
  return useMemo(() => ({ stage: player?.stage ?? [], sides: player?.sides, speaking: player?.speaking }), [player?.stage, player?.sides, player?.speaking])
}
