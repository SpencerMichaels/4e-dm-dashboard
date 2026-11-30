import { create } from 'zustand'
import type { CombatEvent, CombatState } from '@common/types'
import type { PinnedCard } from '../components/combat/PinnedCardsPanel'
import type { ApplyHandlers } from '../components/combat/card-actions'

/** A combat page floating panel: the pinned cards, the log, or a combatant's stat block (`statblock:<id>`). */
export type CombatPanelKey = 'pins' | 'log' | `statblock:${string}`

export interface CombatStoreState {
  combat: CombatState | null
  /**
   * The power cards the DM pinned in this combat (combat/PinnedCardsPanel.tsx). DM-side only, so kept here rather than
   * in main's combat state (the Player window never sees them): they outlive the combat page, so leaving it and coming
   * back keeps them, and they clear when the combat ends or another one starts (`pinsOf`, the combat's id). So do the
   * log, the open panels and which of them are in their own windows (below).
   */
  pins: PinnedCard[]
  pinsOf: string | null
  /** The combat log (combat/CombatLogPanel.tsx), written by the combat page. */
  log: CombatEvent[]
  /** The open panels besides the pins (shown while there are some): the log, stat blocks in popping order. */
  open: CombatPanelKey[]
  /**
   * The panels popped out into OS windows of their own. combat/CombatPopouts.tsx, mounted by AppShell, draws them, so
   * they stay open while the DM visits other pages; the combat page leaves them out of its floating panels.
   */
  windows: CombatPanelKey[]
  /** The combat page's click-to-apply targeting, while that page is open (a popped card applies only then). */
  applyHandlers: ApplyHandlers | null
  setCombatState: (state: CombatState | null) => void
  /** Pins the card, or unpins it if it is pinned. */
  togglePin: (card: PinnedCard) => void
  unpin: (key: string) => void
  setLog: (update: (log: CombatEvent[]) => CombatEvent[]) => void
  openPanel: (key: CombatPanelKey) => void
  /** Closes the panel (and its window). */
  closePanel: (key: CombatPanelKey) => void
  togglePanel: (key: CombatPanelKey) => void
  popOut: (key: CombatPanelKey) => void
  /** Its window closed: the panel goes back into the combat page. */
  popIn: (key: CombatPanelKey) => void
  setApplyHandlers: (handlers: ApplyHandlers | null) => void
}

const without = <T,>(list: T[], x: T) => list.includes(x) ? list.filter(y => y !== x) : list

export const useCombatStore = create<CombatStoreState>()((set) => ({
  combat: null,
  pins: [],
  pinsOf: null,
  log: [],
  open: [],
  windows: [],
  applyHandlers: null,
  setCombatState: (combat) => set(s => {
    const id = combat?.id ?? null
    return id === s.pinsOf ? { combat } : { combat, pins: [], pinsOf: id, log: [], open: [], windows: [] }
  }),
  togglePin: (card) => set(s => {
    const pins = s.pins.some(p => p.key === card.key) ? s.pins.filter(p => p.key !== card.key) : [...s.pins, card]
    // The panel goes with its last card, its window too: the next pin shows it in the combat page again.
    return pins.length ? { pins } : { pins, windows: without(s.windows, 'pins') }
  }),
  unpin: (key) => set(s => {
    const pins = s.pins.filter(p => p.key !== key)
    return pins.length ? { pins } : { pins, windows: without(s.windows, 'pins') }
  }),
  setLog: (update) => set(s => ({ log: update(s.log) })),
  openPanel: (key) => set(s => s.open.includes(key) ? {} : { open: [...s.open, key] }),
  closePanel: (key) => set(s => ({ open: without(s.open, key), windows: without(s.windows, key) })),
  togglePanel: (key) => set(s => s.open.includes(key)
    ? { open: without(s.open, key), windows: without(s.windows, key) }
    : { open: [...s.open, key] }),
  popOut: (key) => set(s => s.windows.includes(key) ? {} : { windows: [...s.windows, key] }),
  popIn: (key) => set(s => ({ windows: without(s.windows, key) })),
  setApplyHandlers: (applyHandlers) => set({ applyHandlers }),
}))
