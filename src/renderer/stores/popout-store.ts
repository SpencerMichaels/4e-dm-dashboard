import { create } from 'zustand'

/** What the Story page's pane shows: the adventure's, a Part's, an event's, or the note for the events in no Part. */
export type StoryShown =
  | { kind: 'adventure' }
  /** `fromTable`: selected in the Parts table (its pane has the icon opening its storyline). */
  | { kind: 'part'; partId: string; fromTable?: boolean }
  | { kind: 'event'; eventId: string }
  | { kind: 'no-part' }

/**
 * The panes popped out into OS windows of their own (story/StoryPopout.tsx, npc/NpcPopout.tsx, mounted by AppShell so
 * they outlive their pages): the Story page's pane and the NPC pane. Each page says what its pane shows (`showStory`,
 * `showNpc`), so a popped pane follows the page's selection, and keeps the last thing shown after the DM leaves the
 * page. Not saved: popped panes close with the adventure.
 */
export interface PopoutState {
  /** The Story page's pane is in its own window. */
  storyPopped: boolean
  /** What the Story page's pane shows (popped or not). */
  story: StoryShown
  /** When… picked on the page while popped: that event's When line, typed at once in the popped pane. */
  storyWhen: string | null
  /** The NPC pane is in its own window, showing `npc`. */
  npcPopped: boolean
  npc: string | null
  showStory: (shown: StoryShown) => void
  popStory: (shown: StoryShown) => void
  closeStory: () => void
  setStoryWhen: (id: string | null) => void
  /** The NPCs page's selection: the popped NPC pane follows it. */
  showNpc: (id: string) => void
  popNpc: (id: string) => void
  closeNpc: () => void
  closeAll: () => void
}

const same = (a: StoryShown, b: StoryShown) => JSON.stringify(a) === JSON.stringify(b)

export const usePopoutStore = create<PopoutState>()((set, get) => ({
  storyPopped: false,
  story: { kind: 'adventure' },
  storyWhen: null,
  npcPopped: false,
  npc: null,
  showStory: shown => { if (!same(get().story, shown)) set({ story: shown }) },
  popStory: shown => set({ storyPopped: true, story: shown }),
  closeStory: () => set({ storyPopped: false, storyWhen: null }),
  setStoryWhen: id => set({ storyWhen: id }),
  showNpc: id => { if (get().npcPopped && get().npc !== id) set({ npc: id }) },
  popNpc: id => set({ npcPopped: true, npc: id }),
  closeNpc: () => set({ npcPopped: false }),
  closeAll: () => set({ storyPopped: false, storyWhen: null, npcPopped: false }),
}))
