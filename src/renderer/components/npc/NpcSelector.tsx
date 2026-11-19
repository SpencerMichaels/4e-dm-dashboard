// The encounter builder's NPCs tab (docs/story-and-npcs-plan.md, step 4): the adventure's NPCs as a selector table like
// the Traps and Skill challenges lists (portrait, name, attitude, its creature with level and role; search). Click
// previews the NPC's creature as it would fight (main's row preview: the NPC's name, portrait and background); double
// click adds a row naming the NPC. An NPC without a creature can't fight: its row is disabled ("No creature").

import { useMemo, useState } from 'react'
import type { Npc } from '@common/types'
import { byName } from '@common/npcs'
import { capitalize } from '@common/utils/format'
import { useAdventureStore } from '../../stores/adventure-store'
import { CombatToken } from '../combat/CombatToken'
import { RecordCount } from '../compendium/RecordList'
import { AttitudePill } from './npc-attitude'
import { useNpcCreature } from './NpcCreature'

// Columns: name (with its portrait), attitude, creature, role, level (the Traps list's Level column).
const COLUMNS = '1fr 92px 1fr 90px 34px'

export function NpcSelector({ selectedId, onSelect, onAdd }: {
  selectedId: string | null
  onSelect: (npc: Npc) => void
  onAdd: (npc: Npc) => void
}) {
  const npcs = useAdventureStore(s => s.npcs)
  const [search, setSearch] = useState('')
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (q ? npcs.filter(n => n.name.toLowerCase().includes(q)) : [...npcs]).sort(byName)
  }, [npcs, search])
  return (
    <div className="stat-block-4e record-compendium encounter-selector encounter-selector-npcs"
      style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12 }}>
      <div className="sb-header" style={{ flexShrink: 0 }}>
        <input className="ghost sb-name" value={search} placeholder="Search..." aria-label="Search NPCs" onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }} />
      </div>
      <div className="record-columns" style={{ gridTemplateColumns: COLUMNS }}>
        <span>Name</span><span>Attitude</span><span>Creature</span><span>Role</span><span>Level</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {npcs.length === 0 ? <div className="record-empty">No NPCs yet</div>
          : rows.map(n => <NpcSelectorRow key={n.id} npc={n} active={n.id === selectedId} onSelect={onSelect} onAdd={onAdd} />)}
      </div>
      <RecordCount>{`${rows.length} of ${npcs.length}`}</RecordCount>
    </div>
  )
}

function NpcSelectorRow({ npc, active, onSelect, onAdd }: { npc: Npc; active: boolean; onSelect: (npc: Npc) => void; onAdd: (npc: Npc) => void }) {
  const creature = useNpcCreature(npc)
  const m = creature?.content
  // Without a creature (or with one that is gone) it can't fight.
  const disabled = !creature || creature.content === null
  const rank = m && m.rank !== 'standard' ? `${capitalize(m.rank)} ` : ''
  return (
    <div className={`record-row npc-selector-row${active ? ' active' : ''}${disabled ? ' disabled' : ''}`} data-id={npc.id}
      aria-disabled={disabled || undefined} title={disabled ? 'No creature' : undefined}
      style={{ gridTemplateColumns: COLUMNS, height: 28, ...(disabled ? { cursor: 'default', opacity: 0.6 } : {}) }}
      onClick={() => { if (!disabled) onSelect(npc) }} onDoubleClick={() => { if (!disabled) onAdd(npc) }}>
      <span className="record-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <CombatToken name={npc.name || '?'} imageId={npc.imageId} tokenImageId={npc.tokenImageId} hp={1} maxHp={1} size={22} hideHpRing isDead={npc.dead} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', ...(npc.dead ? { textDecoration: 'line-through' } : {}) }}>{npc.name || 'Unnamed'}</span>
      </span>
      <span>{npc.attitude ? <AttitudePill attitude={npc.attitude} /> : <span className="record-cell">–</span>}</span>
      <span className="record-cell">{disabled ? 'No creature' : m?.name ?? '…'}</span>
      <span className="record-cell">{m ? `${rank}${capitalize(m.role ?? m.classRole ?? '')}` : ''}</span>
      <span>{m?.level ?? ''}</span>
    </div>
  )
}
