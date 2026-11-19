// An encounter row naming an NPC, previewed as it would fight (main's row preview): its creature's stat block under the
// NPC's name, with its portrait and background, each falling back to the creature's.

import { useEffect, useState } from 'react'
import type { EncounterCreature, EncounterRowPreview } from '@common/types'
import { encounterRowName } from '@common/npcs'
import { useAdventureStore } from '../../stores/adventure-store'
import { kitViewCreature } from '../creature/kit-view'
import { Dnd4eCreatureViewer } from '../creature/Dnd4eCreatureViewer'

export function NpcRowPreview({ row, tooltip }: { row: EncounterCreature; tooltip?: (term: string) => string }) {
  const [preview, setPreview] = useState<EncounterRowPreview | null | undefined>(undefined)
  // It follows the NPC and its creature as they change.
  const npcs = useAdventureStore(s => s.npcs)
  const creatures = useAdventureStore(s => s.creatures)
  const key = JSON.stringify(row)
  useEffect(() => {
    let cancelled = false
    void window.api.combat.previewRow(row).then((p: EncounterRowPreview | null) => { if (!cancelled) setPreview(p) })
    return () => { cancelled = true }
  }, [key, npcs, creatures])
  if (!preview) return null
  const creature = kitViewCreature(preview.monster, preview.attribution, {
    id: `npc-preview:${row.npcId}`, name: encounterRowName(row, preview), imageId: preview.imageId, tokenImageId: preview.tokenImageId,
  })
  return <div className="npc-row-preview"><Dnd4eCreatureViewer creature={creature} tooltip={tooltip} /></div>
}
