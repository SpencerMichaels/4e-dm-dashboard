import { create } from 'zustand'
import type { CombatState } from '@common/types'
import type { PinnedCard } from '../components/combat/PinnedCardsPanel'

export interface CombatStoreState {
  combat: CombatState | null
  /**
   * The power cards the DM pinned in this combat (combat/PinnedCardsPanel.tsx). DM-side only, so kept here rather than
   * in main's combat state (the Player window never sees them): they outlive the combat page, so leaving it and coming
   * back keeps them, and they clear when the combat ends or another one starts (`pinsOf`, the combat's id).
   */
  pins: PinnedCard[]
  pinsOf: string | null
  setCombatState: (state: CombatState | null) => void
  /** Pins the card, or unpins it if it is pinned. */
  togglePin: (card: PinnedCard) => void
  unpin: (key: string) => void
}

export const useCombatStore = create<CombatStoreState>()((set) => ({
  combat: null,
  pins: [],
  pinsOf: null,
  setCombatState: (combat) => set(s => {
    const id = combat?.id ?? null
    return id === s.pinsOf ? { combat } : { combat, pins: [], pinsOf: id }
  }),
  togglePin: (card) => set(s => ({
    pins: s.pins.some(p => p.key === card.key) ? s.pins.filter(p => p.key !== card.key) : [...s.pins, card],
  })),
  unpin: (key) => set(s => ({ pins: s.pins.filter(p => p.key !== key) })),
}))
