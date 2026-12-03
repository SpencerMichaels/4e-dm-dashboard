// "Carried by Orryn Vale": a treasure an NPC carries (Treasure.npcId), the NPC a link (its pane in place where the pane
// around takes it, else the NPCs page). The Part pane's treasure list and the Rewards page's rows show it.

import { useAdventureStore } from '../../stores/adventure-store'
import { useOpenEntity } from '../entities/entity-open'
import { Icon } from '../shared/Icon'

export function CarriedBy({ npcId, style }: { npcId: string; style?: React.CSSProperties }) {
  const npc = useAdventureStore(s => s.npcs.find(n => n.id === npcId))
  const open = useOpenEntity()
  if (!npc) return null
  const name = npc.name || 'Unnamed'
  return (
    <span className="treasure-carried-by" title={`Carried by ${name}: the party finds it on them`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 3, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', ...style }}>
      <Icon name="user" style={{ flexShrink: 0 }} />carried by
      <a href="#" className="treasure-carrier-link" onClick={e => { e.preventDefault(); open('npc', npc.id) }}
        style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</a>
    </span>
  )
}
