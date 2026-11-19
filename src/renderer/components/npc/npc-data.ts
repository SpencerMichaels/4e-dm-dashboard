// Making NPCs from the renderer: saved through main, which broadcasts them back to the adventure store.

import type { Npc } from '@common/types'
import { newNpc } from '@common/npcs'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'

/** Resolves once the adventure store has NPC `id` (its broadcast arrived), or after a short wait regardless. */
function stored(id: string): Promise<void> {
  if (useAdventureStore.getState().npcs.some(n => n.id === id)) return Promise.resolve()
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); unsubscribe(); resolve() }
    const unsubscribe = useAdventureStore.subscribe(s => { if (s.npcs.some(n => n.id === id)) done() })
    const timer = setTimeout(done, 2000)
  })
}

/** A new NPC in the open adventure, resolved once the adventure store has it. */
export async function createNpc(name: string, patch: Partial<Npc> = {}): Promise<Npc> {
  const npc = newNpc(generateId(), name, new Date().toISOString(), patch)
  await window.api.entity.save('npc', npc as unknown as Record<string, unknown>)
  await stored(npc.id)
  return npc
}
