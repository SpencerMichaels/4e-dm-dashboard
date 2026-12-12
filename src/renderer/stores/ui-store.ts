import { create } from 'zustand'
import { useAuthoringStore } from './authoring-store'
import { useAdventureStore } from './adventure-store'
import type { EntityType } from '@common/types'
import type { RecordType } from '@common/adventure-records'
import { DEFAULT_THEME_PREFERENCE, nextThemePreference, type ResolvedTheme, type ThemePreference } from '@kit/theme'

export type ViewMode =
  /** Play: the play dashboard (with no adventure open, the adventure browser). Was 'home' before 2026-12-01 (`playView`). */
  | { type: 'play' }
  | { type: 'encounter'; encounterId?: string }
  /**
   * A location's page (a container: open-place.ts), or the adventure's root without `locationId`; `selectId` selects a
   * place in it (a room opened, or coming back from that place), `rename` starts typing its name; `n` makes each view new.
   */
  | { type: 'location'; locationId?: string; selectId?: string; /** A block of its map selected (a connection's end followed there). */ selectBlock?: string; rename?: boolean; n?: number }
  | { type: 'combat' }
  /** Rewards (experience and treasure) by level frame; `level` selects a level. */
  | { type: 'rewards'; level?: number }
  /** The NPCs page; `id` selects one. */
  | { type: 'npcs'; id?: string }
  /** The Story page: the adventure's Parts (`selectId` selects one), a Part's storyline (`partId`), the events in no Part (`noPart`); `eventId` shows an event in its Part. */
  | { type: 'story'; partId?: string; eventId?: string; selectId?: string; noPart?: boolean }
  | { type: 'entity-list'; entityType: EntityType; id?: string }
  /** A kind's compendium page: published and adventure entries, and Workshop drafts. `id` selects an adventure entry, `draftId` a draft. */
  | { type: 'compendium'; kind: RecordType; id?: string; draftId?: string }

/**
 * A view as it is now: Home was renamed Play (2026-12-01), so a view from before it (`{ type: 'home' }`, as a pop-out
 * or a link may still hand one over) reads as Play.
 */
export const playView = (view: ViewMode | { type: 'home' }): ViewMode => view.type === 'home' ? { type: 'play' } : view

export interface UiState {
  view: ViewMode
  /**
   * The Locations page last shown in each adventure (by its id: the page's `locationId`, null for the root), where the
   * sidebar's Locations opens again: the page is for reference and editing, so it comes back where the DM left it, never
   * where the party is (Play's). Session state.
   */
  lastLocations: Record<string, string | null>
  /** The AI agent connection setting (mirrored from main): comment markers and agent tools only while on. */
  agentConnection: boolean
  setAgentConnection: (on: boolean) => void
  /** Stored theme preference (mirrored from main via initThemeSync) */
  themePreference: ThemePreference
  /** Theme currently shown (<html data-theme>) */
  resolvedTheme: ResolvedTheme
  /** The sidebar as a slim rail of page icons (Ctrl+B, or its footer button); remembered in localStorage. */
  sidebarCollapsed: boolean
  commandPaletteOpen: boolean
  systemPlugin: any | null  // Serialized plugin data from main

  /** keepEdits: the same editor stays mounted with its unapplied edits (a new draft becoming saved), so do not ask to discard them. */
  setView: (view: ViewMode, options?: { keepEdits?: boolean }) => void
  /** Ask main to store a theme preference; it broadcasts the result to both windows. */
  setThemePreference: (preference: ThemePreference) => void
  /** Cycle system → light → dark */
  toggleTheme: () => void
  toggleSidebar: () => void
  setCommandPaletteOpen: (open: boolean) => void
  setSystemPlugin: (plugin: any) => void
  skipAutoOpen: boolean
  setSkipAutoOpen: (skip: boolean) => void
  reorderMode: boolean
  setReorderMode: (on: boolean) => void
}

// The sidebar's state is a per-window convenience: localStorage, which may be empty or throw (a fresh profile, tests).
const SIDEBAR_KEY = 'sidebar-collapsed'
const storedSidebar = (): boolean => { try { return localStorage.getItem(SIDEBAR_KEY) === '1' } catch { return false } }
const storeSidebar = (collapsed: boolean) => { try { localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0') } catch { /* a convenience */ } }

export const useUiStore = create<UiState>()((set, get) => ({
  view: { type: 'play' },
  lastLocations: {},
  agentConnection: false,
  setAgentConnection: (on) => { void window.api.settings.setAgentConnection(on) },
  themePreference: DEFAULT_THEME_PREFERENCE,
  resolvedTheme: 'light',
  sidebarCollapsed: storedSidebar(),
  commandPaletteOpen: false,
  systemPlugin: null,
  skipAutoOpen: false,
  setView: (next, options) => {
    const view = playView(next)
    if (!options?.keepEdits && JSON.stringify(view) !== JSON.stringify(get().view) && useAuthoringStore.getState().pendingFields.length && !window.confirm('Discard unapplied edits and leave this view?')) return
    const adventureId = useAdventureStore.getState().adventure?.id
    set(view.type === 'location' && adventureId ? { view, lastLocations: { ...get().lastLocations, [adventureId]: view.locationId ?? null } } : { view })
  },
  setThemePreference: (preference) => {
    window.api.settings.setTheme(preference)
  },
  toggleTheme: () => {
    window.api.settings.setTheme(nextThemePreference(get().themePreference))
  },
  toggleSidebar: () => {
    const collapsed = !get().sidebarCollapsed
    storeSidebar(collapsed)
    set({ sidebarCollapsed: collapsed })
  },
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setSystemPlugin: (plugin) => set({ systemPlugin: plugin }),
  setSkipAutoOpen: (skip) => set({ skipAutoOpen: skip }),
  reorderMode: false,
  setReorderMode: (on) => set({ reorderMode: on }),
}))
