// The NPC pane in an OS window of its own (the pop-out icon in its header, on the NPCs page or wherever it shows in
// place). It follows the NPCs page's selection while that page is open (j/k there move it), and keeps its NPC
// elsewhere. Its controls are the pane's own; Delete (the trash, or the key) only while the NPCs page is open, as
// there. Links in it: another NPC's shows that NPC's pane in its place (Esc back); an event's selects it on the main
// window's Story page; any other (a place) opens its page in the main window, raised. Closing the window brings the
// pane back into the NPCs page (an NPC popped from in place is just closed).

import { useEffect, useState } from 'react'
import type { Npc } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { usePopoutStore } from '../../stores/popout-store'
import { useUiStore } from '../../stores/ui-store'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { PoppedPane, typingIn } from '../shared/popped-pane'
import { EntityOpenContext } from '../entities/entity-open'
import { openFromPopout } from '../story/StoryPopout'
import { NpcPane } from './NpcPane'
import '../creature/statblock.css'
import './npc.css'

export function NpcPopout() {
  const id = usePopoutStore(s => s.npc)
  const npcs = useAdventureStore(s => s.npcs)
  const onPage = useUiStore(s => s.view.type === 'npcs')
  const [inPlace, setInPlace] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Npc | null>(null)
  // Its own creature goes with it (main deletes it): the confirm names it.
  const ownCreature = useAdventureStore(s => deleting ? s.creatures.find(r => r.npcId === deleting.id)?.content.name : undefined)
  useEffect(() => setInPlace(null), [id])
  const shown = npcs.find(n => n.id === (inPlace ?? id))
  const main = !inPlace ? shown : undefined
  const close = () => usePopoutStore.getState().closeNpc()

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    if (t.ownerDocument.querySelector('[role="dialog"], [role="menu"]')) return e.key === 'Escape' || e.key === 'Delete'
    if (e.key === 'Escape') {
      if (inPlace) setInPlace(null)
      return true
    }
    if (e.key === 'Delete' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !typingIn(t)) {
      if (onPage && main) setDeleting(main)
      return true
    }
    return false
  }

  return (
    <PoppedPane popKey="npc-pane" title={shown?.name || 'NPC'} className="npc-popout" onKey={onKey} onClosed={close}>
      <EntityOpenContext.Provider value={openFromPopout(setInPlace)}>
        {(inPlace ?? id) && <NpcPane key={inPlace ?? id!} id={inPlace ?? id!}
          // Deleted (here or elsewhere): on the NPCs page this window follows its new selection; elsewhere it closes.
          onGone={() => { if (inPlace) setInPlace(null); else if (useUiStore.getState().view.type !== 'npcs') close() }}
          onDelete={onPage && main ? () => setDeleting(main) : undefined} />}
      </EntityOpenContext.Provider>
      {deleting && (
        <ConfirmDialog message={`Delete NPC "${deleting.name}"${ownCreature ? ` and its own creature "${ownCreature}"` : ''}? This cannot be undone.`}
          onConfirm={() => { const npc = deleting; setDeleting(null); void window.api.entity.delete('npc', npc.id) }} onCancel={() => setDeleting(null)} />
      )}
    </PoppedPane>
  )
}
