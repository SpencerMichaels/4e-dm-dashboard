// Granting treasure when something is over: an encounter's (its place's treasure, or its story event's, and what its
// defeated NPCs carry) or a quest's (its reward, which has no found checkboxes of its own; the Rewards page keeps
// them, to correct a grant).
// Whatever ends it (End Combat, a Done mark, a standalone skill challenge reaching its end) awaits `askGrant`, which opens one dialog, mounted once in the DM window
// (`GrantTreasureHost`): the treasure not yet found, each ticked, to grant all or some of it, or none.

import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { Treasure } from '@common/types'
import { ungrantedOf, type TreasureHolder } from '@common/treasure-holders'
import { useAdventureStore } from '../../stores/adventure-store'
import { Modal } from '../shared/Modal'
import { useItemFacts } from './item-refs'
import { gp, saveTreasure } from './treasure-data'
import { missingName } from '../shared/missing'

export type GrantPlace = TreasureHolder
/** `none`: nothing to grant; `granted`: some or all granted; `skipped`: ended without granting; `cancel`: not ended. */
export type GrantResult = 'none' | 'granted' | 'skipped' | 'cancel'

interface Pending { title: string; skipLabel: string; treasures: Treasure[]; resolve: (r: GrantResult) => void }
const usePending = create<{ pending: Pending | null }>(() => ({ pending: null }))

/** The treasure at `place` (or at any of several) not yet found. */
export const ungranted = (place: GrantPlace | GrantPlace[]) => ungrantedOf(useAdventureStore.getState().treasures, Array.isArray(place) ? place : [place])

/**
 * Offers to grant `place`'s treasure not yet found. Resolves `none` at once when there is none; otherwise when the DM
 * answers. `skipLabel` names ending without granting ("End without granting", "Don't grant").
 */
export function askGrant(place: GrantPlace | GrantPlace[], title: string, skipLabel = 'Don\'t grant'): Promise<GrantResult> {
  const treasures = ungranted(place)
  if (!treasures.length) return Promise.resolve('none')
  // A second ask while one is open cancels the first.
  usePending.getState().pending?.resolve('cancel')
  return new Promise(resolve => usePending.setState({ pending: { title, skipLabel, treasures, resolve } }))
}

export function GrantTreasureHost() {
  const pending = usePending(s => s.pending)
  return pending ? <GrantDialog key={pending.treasures.map(t => t.id).join()} pending={pending} /> : null
}

function GrantDialog({ pending }: { pending: Pending }) {
  const facts = useItemFacts()
  const [picked, setPicked] = useState(() => new Set(pending.treasures.map(t => t.id)))
  const close = (r: GrantResult) => { usePending.setState({ pending: null }); pending.resolve(r) }
  const grant = async () => {
    await Promise.all(pending.treasures.filter(t => picked.has(t.id)).map(t => saveTreasure({ ...t, found: true })))
    close(picked.size ? 'granted' : 'skipped')
  }
  // Enter grants (Esc is the Modal's Cancel).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLButtonElement || (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox')
      if (e.key === 'Enter' && !typing && picked.size) { e.preventDefault(); void grant() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const npcs = useAdventureStore(s => s.npcs)
  const npcName = (id: string) => npcs.find(n => n.id === id)?.name || 'an NPC'
  const name = (t: Treasure) => {
    if (t.money) return `${t.money.text || 'Currency'} (${gp(t.money.gp)})`
    const f = t.item ? facts(t.item) : undefined
    return f === undefined ? 'Loading…' : f === null ? missingName('item', t.item!) : f.name
  }
  return (
    <Modal title={pending.title} onClose={() => close('cancel')} minWidth={420} maxWidth={620}
      footer={<>
        <button className="btn" onClick={() => close('cancel')}>Cancel</button>
        <button className="btn" onClick={() => close('skipped')}>{pending.skipLabel}</button>
        <button className="btn btn-primary" onClick={() => void grant()} disabled={!picked.size}>Grant treasure</button>
      </>}>
      <div className="grant-treasure">
        <p style={{ color: 'var(--muted)', fontSize: 'var(--font-size-sm)', margin: '0 0 var(--space-2)' }}>Untick anything the party didn't find.</p>
        {pending.treasures.map(t => (
          <label key={t.id} className="grant-treasure-row sb-row" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={picked.has(t.id)} aria-label={`Grant ${name(t)}`}
              onChange={e => setPicked(s => { const next = new Set(s); if (e.target.checked) next.add(t.id); else next.delete(t.id); return next })} />
            <span style={{ fontSize: 'var(--font-size-sm)' }}>{name(t)}</span>
            {t.npcId && <span className="grant-treasure-carrier" style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)' }}>carried by {npcName(t.npcId)}</span>}
          </label>
        ))}
      </div>
    </Modal>
  )
}

/**
 * Offers to grant what an encounter's event or place holds, and what the NPCs in `carriers` carry (End Combat: its
 * defeated NPCs, @common/combat/npc-fates `defeatedCarriers`), in one dialog; `none` when there is nothing.
 */
export const askGrantEncounter = (e: { locationId?: string; eventId?: string }, title: string, skipLabel?: string, carriers: readonly string[] = []): Promise<GrantResult> =>
  askGrant([...(e.eventId ? [{ eventId: e.eventId }] : e.locationId ? [{ locationId: e.locationId }] : []), ...carriers.map(npcId => ({ npcId }))], title, skipLabel)
