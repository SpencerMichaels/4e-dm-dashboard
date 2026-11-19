// End Combat's question about defeated NPC fighters (docs/story-and-npcs-plan.md, step 4): Dead or Knocked out, one row
// per NPC (@common/combat/npc-fates `defeatedNpcs`). Like the treasure grant (treasure/grant.tsx), `askNpcFates` opens one
// dialog, mounted once in the DM window (`NpcFatesHost`), and resolves with the answers, or null for Cancel (combat
// goes on). The caller marks the Dead ones (`markDead`) once combat really ends.

import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { Npc } from '@common/types'
import type { NpcFate } from '@common/combat/npc-fates'
import { useAdventureStore } from '../../stores/adventure-store'
import { Modal } from '../shared/Modal'

interface Pending { npcs: { id: string; name: string }[]; resolve: (fates: Record<string, NpcFate> | null) => void }
const usePending = create<{ pending: Pending | null }>(() => ({ pending: null }))

/** Asks Dead or Knocked out for each of `npcs`; resolves at once with none to ask about, null on Cancel. */
export function askNpcFates(npcs: { id: string; name: string }[]): Promise<Record<string, NpcFate> | null> {
  if (!npcs.length) return Promise.resolve({})
  usePending.getState().pending?.resolve(null)
  return new Promise(resolve => usePending.setState({ pending: { npcs, resolve } }))
}

/** Marks NPCs `ids` dead. */
export async function markDead(ids: string[]): Promise<void> {
  const { npcs } = useAdventureStore.getState()
  const now = new Date().toISOString()
  await Promise.all(ids.flatMap(id => {
    const npc = npcs.find(n => n.id === id)
    return npc && !npc.dead ? [window.api.entity.save('npc', { ...npc, dead: true, updatedAt: now } satisfies Npc as unknown as Record<string, unknown>)] : []
  }))
}

export function NpcFatesHost() {
  const pending = usePending(s => s.pending)
  return pending ? <NpcFatesDialog key={pending.npcs.map(n => n.id).join()} pending={pending} /> : null
}

const FATES: { id: NpcFate; label: string; title: string }[] = [
  { id: 'dead', label: 'Dead', title: 'Marks the NPC dead' },
  { id: 'knocked-out', label: 'Knocked out', title: 'Alive: nothing changes' },
]

function NpcFatesDialog({ pending }: { pending: Pending }) {
  const [fates, setFates] = useState<Record<string, NpcFate>>(() => Object.fromEntries(pending.npcs.map(n => [n.id, 'dead' as const])))
  const close = (r: Record<string, NpcFate> | null) => { usePending.setState({ pending: null }); pending.resolve(r) }
  // Enter ends combat (Esc is the Modal's Cancel).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); close(fates) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <Modal title="Defeated NPCs" onClose={() => close(null)} minWidth={380} maxWidth={560}
      footer={<>
        <button className="btn" onClick={() => close(null)}>Cancel</button>
        <button className="btn btn-primary npc-fates-end" onClick={() => close(fates)}>End combat</button>
      </>}>
      <div className="npc-fates">
        {pending.npcs.map(n => (
          <div key={n.id} className="npc-fate-row sb-row" role="radiogroup" aria-label={n.name} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ flex: 1, fontSize: 'var(--font-size-sm)', fontWeight: 600 }}>{n.name}</span>
            {FATES.map(f => (
              <label key={f.id} title={f.title} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', cursor: 'pointer', fontSize: 'var(--font-size-sm)' }}>
                <input type="radio" name={`npc-fate-${n.id}`} checked={fates[n.id] === f.id} aria-label={`${n.name}: ${f.label}`}
                  onChange={() => setFates(s => ({ ...s, [n.id]: f.id }))} />
                {f.label}
              </label>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  )
}
