import { create } from 'zustand'
import { useMemo } from 'react'
import { livePins, togglePin, unpin, withRecent, withNote, sameNote, withPlaceTab, withoutTab, withoutArrivedPlace, type PlayNote, type PlayTabRecord } from '@common/play'
import { generateId } from '@common/utils/id'
import type { StageSide, StageWho, TabPlayer } from '@common/play-player'
import { useAdventureStore } from './adventure-store'

/** The lists panel's tabs, in order (`[` and `]` cycle them). */
export type ListId = 'cast' | 'party' | 'events' | 'nearby'
export const LISTS: ListId[] = ['cast', 'party', 'events', 'nearby']

/**
 * The dashboard's panels (each can pop out), and its map in a window of its own. Cast, Party, Events and Nearby are the
 * tabs of one panel, `lists`, which pops out whole.
 */
export type PanelId = 'place' | 'notes' | 'player' | 'lists' | ListId
export type PopoutId = PanelId | 'map'

/** What the Notes panel shows (@common/play `PlayNote`). */
export type NotesEntry = PlayNote

/** A tab's view, for this session: what Notes shows (a stack: Esc steps back), its recently viewed notes (newest first), the selection in each list. */
export interface TabView {
  notes: NotesEntry[]
  /** Recently viewed in its Notes, newest first (@common/play `withRecent`). */
  recent?: NotesEntry[]
  event?: string
  cast?: string
  party?: string
  nearby?: string
  /** The lists panel's tab shown (Cast when none). */
  list?: ListId
  /** Place folded to its title bar, Notes taking the column (a click on its title bar, or z). */
  placeFolded?: boolean
  /** The top of Notes was shown from a list (a click, Enter, double click or j/k): the next such replaces it (@common/play `withNote`). */
  preview?: boolean
}

/** What Ctrl+Z on Play puts back: a Done toggle, a reveal, a stage change or a map's framing made there. */
export type UndoEntry = { kind: 'done'; eventId: string; was: boolean } | { kind: 'reveal'; npcId: string; was: boolean }
  /** A tab's stage as it was (who, in order, their sides, and who was speaking). */
  | { kind: 'stage'; tabId: string; stage: StageWho[]; speaking?: StageWho; sides?: Record<StageWho, StageSide> }
  /** How a tab's map was framed (around the party or all). */
  | { kind: 'fit'; tabId: string; party: boolean }

/**
 * The play dashboard's state in the DM window (components/play/): the tabs derived from where the PCs are
 * (@common/play `deriveTabs`, kept by play-sync.ts and saved in adventure.json), which one has focus (session state:
 * the DM's, never saved), each tab's view, the panels popped out, and Play's undo. Pop-outs follow the focused tab.
 */
export interface PlayStoreState {
  adventureId: string | null
  tabs: PlayTabRecord[]
  focused: string | null
  views: Record<string, TabView>
  popped: Partial<Record<PopoutId, boolean>>
  /** Notes popped out, each in a window of its own that stays on it. */
  noteWindows: NotesEntry[]
  undo: UndoEntry[]
  /** The tabs derived anew (play-sync.ts). */
  setTabs: (adventureId: string, tabs: PlayTabRecord[], focused: string | null) => void
  focus: (id: string) => void
  /** The next (1) or previous (-1) tab, wrapping. */
  cycle: (delta: number) => void
  setView: (tabId: string, patch: Partial<TabView>) => void
  /**
   * Shows something in a tab's Notes (on top of what it showed; the same thing again stays one). `preview`: shown from a
   * list row, replacing the top when that was too (@common/play `withNote`).
   */
  openNotes: (tabId: string, entry: NotesEntry, preview?: boolean) => void
  /** One step back in Notes; false when there was nothing to step back from. */
  backNotes: (tabId: string) => boolean
  /** The tab's group arrived at a place: that place, open in its Notes for reference, leaves Notes (it is the Place now). */
  arrivedNotes: (tabId: string, placeId: string) => void
  /** Changes what a tab keeps (pulled events, its cast; a tab with no PCs, its place), saved in adventure.json. */
  patchTab: (tabId: string, patch: Partial<Pick<PlayTabRecord, 'pulled' | 'cast' | 'placeId'>>) => void
  /**
   * Focuses the tab on a place: the one already there, else a new tab with no PCs (saved with the adventure). Its id,
   * and whether it was opened now.
   */
  openPlaceTab: (placeId: string) => { id: string; created: boolean }
  /** Closes a tab with no PCs (its view goes with it); focus goes to the tab before it. */
  closeTab: (tabId: string) => void
  /**
   * A tab with no PCs merged into another (@common/play `deriveTabs`): its Notes go on top of that tab's (what the DM
   * had open there shows), its recently viewed after that tab's own.
   */
  mergeView: (from: string, into: string) => void
  pop: (id: PopoutId) => void
  unpop: (id: PopoutId) => void
  /** Opens a note in a window of its own (already open: nothing). */
  popNote: (entry: NotesEntry) => void
  closeNote: (entry: NotesEntry) => void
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
  noteWindows: [],
  undo: [],
  setTabs: (adventureId, tabs, focused) => set(s => ({
    adventureId, tabs, focused,
    // Views of tabs that closed go with them.
    views: Object.fromEntries(Object.entries(s.adventureId === adventureId ? s.views : {}).filter(([id]) => tabs.some(t => t.id === id))),
    ...(s.adventureId !== adventureId && { undo: [], popped: {}, noteWindows: [] }),
  })),
  focus: id => { if (get().tabs.some(t => t.id === id)) set({ focused: id }) },
  cycle: delta => {
    const { tabs, focused } = get()
    if (tabs.length < 2) return
    const i = tabs.findIndex(t => t.id === focused)
    set({ focused: tabs[(i + delta + tabs.length) % tabs.length].id })
  },
  setView: (tabId, patch) => set(s => ({ views: { ...s.views, [tabId]: { ...(s.views[tabId] ?? EMPTY_VIEW), ...patch } } })),
  openNotes: (tabId, entry, preview = false) => set(s => {
    const view = s.views[tabId] ?? EMPTY_VIEW
    const next = withNote(view.notes, !!view.preview, entry, preview)
    if (sameNote(view.notes[view.notes.length - 1], entry) && next.preview === !!view.preview) return {}
    return { views: { ...s.views, [tabId]: { ...view, notes: next.notes, preview: next.preview, recent: withRecent(view.recent, entry) } } }
  }),
  backNotes: tabId => {
    const view = get().views[tabId]
    if (!view?.notes.length) return false
    // Under a preview is never one (a preview replaces a preview).
    set(s => ({ views: { ...s.views, [tabId]: { ...view, notes: view.notes.slice(0, -1), preview: false } } }))
    return true
  },
  arrivedNotes: (tabId, placeId) => set(s => {
    const view = s.views[tabId]
    if (!view) return {}
    const notes = withoutArrivedPlace(view.notes, placeId)
    return notes.length === view.notes.length ? {} : { views: { ...s.views, [tabId]: { ...view, notes, preview: !!view.preview && sameNote(notes[notes.length - 1], view.notes[view.notes.length - 1]) } } }
  }),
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
  openPlaceTab: placeId => {
    const { tabs, id, created } = withPlaceTab(get().tabs, placeId, generateId)
    set({ tabs, focused: id })
    if (created) void saveTabs(tabs)
    return { id, created }
  },
  closeTab: tabId => {
    const { tabs: before, focused, views } = get()
    const tabs = withoutTab(before, tabId)
    if (tabs.length === before.length) return
    const i = before.findIndex(t => t.id === tabId)
    const { [tabId]: _gone, ...rest } = views
    set({ tabs, views: rest, focused: focused === tabId ? (tabs[Math.max(0, i - 1)]?.id ?? null) : focused })
    void saveTabs(tabs)
  },
  mergeView: (from, into) => set(s => {
    const a = s.views[into] ?? EMPTY_VIEW, b = s.views[from]
    if (!b) return {}
    // Recently viewed: the PCs' tab's own first (newest first), then the other's.
    let recent: NotesEntry[] | undefined
    for (const n of [...b.recent ?? []].reverse()) recent = withRecent(recent, n)
    for (const n of [...a.recent ?? []].reverse()) recent = withRecent(recent, n)
    return { views: { ...s.views, [into]: { ...a, notes: [...a.notes, ...b.notes].slice(-20), recent, preview: b.notes.length ? !!b.preview : a.preview } } }
  }),
  pop: id => set(s => ({ popped: { ...s.popped, [id]: true } })),
  unpop: id => set(s => ({ popped: { ...s.popped, [id]: false } })),
  popNote: entry => set(s => s.noteWindows.some(n => sameNote(n, entry)) ? {} : { noteWindows: [...s.noteWindows, { kind: entry.kind, id: entry.id }] }),
  closeNote: entry => set(s => ({ noteWindows: s.noteWindows.filter(n => !sameNote(n, entry)) })),
  pushUndo: entry => set(s => ({ undo: [...s.undo, entry].slice(-50) })),
  popUndo: () => {
    const { undo } = get()
    const last = undo[undo.length - 1]
    if (last) set({ undo: undo.slice(0, -1) })
    return last
  },
  reset: () => set({ adventureId: null, tabs: [], focused: null, views: {}, popped: {}, noteWindows: [], undo: [] }),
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

/** The world a note may name (@common/play `NoteWorld`), from the adventure store. */
function noteWorld() {
  const s = useAdventureStore.getState()
  return { events: s.events, npcs: s.npcs, locations: s.locations, pcs: s.playerCharacters, encounters: s.encounters }
}

/** The notes pinned for every tab (saved with the adventure), without those whose things were deleted. */
export function usePins(): NotesEntry[] {
  const pins = useAdventureStore(s => s.adventure?.play?.pins)
  const events = useAdventureStore(s => s.events)
  const npcs = useAdventureStore(s => s.npcs)
  const locations = useAdventureStore(s => s.locations)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const encounters = useAdventureStore(s => s.encounters)
  return useMemo(() => livePins(pins, { events, npcs, locations, pcs, encounters }), [pins, events, npcs, locations, pcs, encounters])
}

/** The pins now (live), outside React. */
export const pinsNow = (): NotesEntry[] => livePins(useAdventureStore.getState().adventure?.play?.pins, noteWorld())

/** The note exists (outside React). */
export const noteLive = (entry: NotesEntry): boolean => livePins([entry], noteWorld()).length > 0

/** Pins a note, or unpins it (saved with the adventure; deleted things' pins drop out on the way). */
export const togglePinned = (entry: NotesEntry) => window.api.adventure.update({ play: { pins: togglePin(pinsNow(), entry) } })

/** Unpins a note. */
export const unpinNote = (entry: NotesEntry) => window.api.adventure.update({ play: { pins: unpin(pinsNow(), entry) } })
