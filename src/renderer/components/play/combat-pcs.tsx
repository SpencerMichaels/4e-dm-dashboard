// Start combat from a tab with no PCs (the DM, 2026-12-01): which PCs join? One dialog lists the active PCs, all ticked,
// each with its token, name and where it is now; Start combat begins it with the ticked ones (none: the encounter
// alone), Cancel does nothing. Enter starts, Esc cancels. A tab with PCs starts with its group without asking.

import { useEffect, useRef, useState } from 'react'
import type { PlayerCharacter } from '@common/types'
import { pcPlace } from '@common/location-map'
import { isActivePc } from '@common/rules/party'
import { useAdventureStore } from '../../stores/adventure-store'
import { Modal } from '../shared/Modal'
import { useHostWindow } from '../shared/host-window'
import { CombatToken } from '../combat/CombatToken'
import { PlaceName } from '../entities/place-ref'

/** Asks which active PCs join; `onStart` with their ids, `onCancel` to start nothing. */
export function CombatPcsDialog({ onStart, onCancel }: { onStart: (pcIds: string[]) => void; onCancel: () => void }) {
  const pcs = useAdventureStore(s => s.playerCharacters)
  const locations = useAdventureStore(s => s.locations)
  const top = useAdventureStore(s => s.adventure?.name) || 'Top level'
  // The active PCs as it opened.
  const [active] = useState<PlayerCharacter[]>(() => pcs.filter(isActivePc))
  const [picked, setPicked] = useState(() => new Set(active.map(p => p.id)))
  const start = () => onStart(active.filter(p => picked.has(p.id)).map(p => p.id))
  const startRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { startRef.current?.focus() }, [])
  // Enter starts (Esc is the Modal's Cancel); a focused button takes its own Enter.
  const win = useHostWindow()
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); start() }
    }
    win.addEventListener('keydown', key)
    return () => win.removeEventListener('keydown', key)
  })
  return (
    <Modal title="Start combat" onClose={onCancel} minWidth={380} maxWidth={560}
      footer={<>
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button ref={startRef} className="btn btn-primary play-combat-pcs-start" onClick={start}>Start combat</button>
      </>}>
      <div className="play-combat-pcs" role="list" aria-label="PCs joining">
        {!active.length && <div className="play-empty">No active PCs</div>}
        {active.map(pc => {
          const name = pc.name || 'Unnamed Character'
          const at = pcPlace(locations, pc)
          const place = at ? locations.find(l => l.id === at) : undefined
          return (
            <label key={pc.id} role="listitem" data-pc={pc.id} className="play-combat-pc sb-row" title={`${name} joins the fight`}
              style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={picked.has(pc.id)} aria-label={name}
                onChange={e => setPicked(s => { const next = new Set(s); if (e.target.checked) next.add(pc.id); else next.delete(pc.id); return next })} />
              <CombatToken name={pc.name || '?'} imageId={pc.imageId} tokenImageId={pc.tokenImageId} hp={1} maxHp={1} size={24} hideHpRing={!!pc.color} solidRingColor={pc.color} />
              <span className="play-combat-pc-name" style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
              <span className="play-combat-pc-where" title="Where it is now"
                style={{ marginLeft: 'auto', fontSize: 'var(--font-size-sm)', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {place ? <PlaceName place={place} /> : top}
              </span>
            </label>
          )
        })}
      </div>
    </Modal>
  )
}
