// The Story page's pane in an OS window of its own (the pop-out icon in an event's or a Part's pane header). It shows
// what the page's pane would (popout-store `story`): it follows the selection on the Story page, and keeps the last
// thing shown while the DM is on another page. Its controls are the pane's own: an event's ⋯ menu (Connect to… opens
// its picker here, When… its When line, Delete its confirm), Done, names and notes edited in place. Links in it: an
// NPC's shows the NPC's pane in its place (Esc back); an event's (Comes after, Leads to, or one in its notes) selects
// that event on the main window's Story page, which this window follows; any other (a place) opens its page in the
// main window, raised. Esc steps back an NPC or the picker, else is the Story page's (deselect, then up), whose pane
// this is; Delete asks to delete the event shown. Closing the window brings the pane back into the page.

import { useEffect, useState } from 'react'
import type { StoryEvent } from '@common/types'
import { isOneShot, partTitle } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { usePopoutStore } from '../../stores/popout-store'
import { useUiStore } from '../../stores/ui-store'
import { useStory } from '../../hooks/use-story'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { PoppedPane, typingIn } from '../shared/popped-pane'
import { EntityOpenContext } from '../entities/entity-open'
import { entityKind } from '../entities/entity-kinds'
import { NpcPane } from '../npc/NpcPane'
import { Menu } from '../adventure/location-menus'
import { EventPane } from './EventPane'
import { AdventurePane, NoPartPane, PartPane } from './StoryPanes'
import { EventConnectPicker, eventMenu } from './story-menus'
import '../creature/statblock.css'
import '../adventure/location-map.css'
import './story.css'

/** A link in a popped-out pane: an NPC's in place (`inPlace`); an event's on the Story page; anything else on its page in the main window, raised. */
export function openFromPopout(inPlace: (id: string) => void) {
  return (kind: string, id: string) => {
    if (kind === 'npc') { inPlace(id); return true }
    const k = entityKind(kind)
    if (!k) return false
    k.open(id)
    if (kind !== 'event') void window.api.dmWindow.focus()
    return true
  }
}

export function StoryPopout() {
  const shown = usePopoutStore(s => s.story)
  const pageWhen = usePopoutStore(s => s.storyWhen)
  const adventure = useAdventureStore(s => s.adventure)
  const events = useAdventureStore(s => s.events)
  const npcs = useAdventureStore(s => s.npcs)
  const setView = useUiStore(s => s.setView)
  const story = useStory()
  const [npc, setNpc] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [whenId, setWhenId] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [deleting, setDeleting] = useState<StoryEvent | null>(null)
  // Something else shown (the page's selection moved): back from an NPC or the picker.
  const shownKey = JSON.stringify(shown)
  useEffect(() => { setNpc(null); setConnecting(false); setMenu(null) }, [shownKey])

  const event = shown.kind === 'event' ? events.find(e => e.id === shown.eventId) : undefined
  const part = shown.kind === 'part' ? story.byId(shown.partId) : undefined
  const shownNpc = npc ? npcs.find(n => n.id === npc) : undefined
  const title = shownNpc ? shownNpc.name || 'Unnamed NPC'
    : event ? event.name || 'Unnamed event'
    : part ? (isOneShot(story) ? adventure?.name || 'Adventure' : partTitle(part))
    : shown.kind === 'no-part' ? 'No part' : adventure?.name || 'Adventure'

  // An event link (Comes after, Leads to) selects it on the Story page; this window follows.
  const go = (id: string) => setView({ type: 'story', eventId: id })
  const editWhen = !!event && (whenId === event.id || pageWhen === event.id)
  const whenEnd = () => { setWhenId(null); usePopoutStore.getState().setStoryWhen(null) }

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    // A menu's or a dialog's own keys; none of them goes on to the main window.
    if (t.ownerDocument.querySelector('[role="dialog"], [role="menu"]')) return e.key === 'Escape' || e.key === 'Delete'
    if (e.key === 'Escape') {
      if (connecting) { setConnecting(false); return true }
      if (npc) { setNpc(null); return true }
      if (typingIn(t)) return true
      // The Story page's Esc (the selection, then up), which this window follows; on another page, nothing.
      return useUiStore.getState().view.type !== 'story'
    }
    if (e.key === 'Delete' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !typingIn(t)) {
      if (event && !npc && !connecting) setDeleting(event)
      return true
    }
    return false
  }

  const body = shownNpc
    ? <NpcPane id={shownNpc.id} onGone={() => setNpc(null)} onPopout={() => { usePopoutStore.getState().popNpc(shownNpc.id); setNpc(null) }} />
    : connecting && event
      ? <EventConnectPicker from={event} onDone={() => setConnecting(false)} />
      : event
        ? <EventPane key={event.id} event={event} onGo={go} onMenu={(x, y) => setMenu({ x, y })} editWhen={editWhen} onWhenEnd={whenEnd} />
        : part
          ? <PartPane key={part.part.id} info={part} oneShot={isOneShot(story)} onOpen={shown.kind === 'part' && shown.fromTable ? () => setView({ type: 'story', partId: part.part.id }) : undefined} />
          : shown.kind === 'no-part' ? <NoPartPane /> : <AdventurePane />

  return (
    <PoppedPane popKey="story-pane" title={title} className="story-popout" onKey={onKey} onClosed={() => usePopoutStore.getState().closeStory()}>
      <EntityOpenContext.Provider value={openFromPopout(setNpc)}>{body}</EntityOpenContext.Provider>
      {menu && event && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Event" items={eventMenu(event, story, {
        connect: () => setConnecting(true),
        when: id => setWhenId(id),
        remove: ev => setDeleting(ev),
        moved: id => setView({ type: 'story', eventId: id }),
      }, 'pane')} />}
      {deleting && <ConfirmDialog message={`Delete "${deleting.name || 'Unnamed event'}"? Its links go too; its encounter and treasure stay, in no event.`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const ev = deleting
          setDeleting(null)
          // The page's pane (and so this one) shows its Part once it is gone.
          void window.api.entity.delete('event', ev.id).then(() => {
            const now = usePopoutStore.getState().story
            if (now.kind === 'event' && now.eventId === ev.id) usePopoutStore.getState().showStory(ev.partId && story.byId(ev.partId) ? { kind: 'part', partId: ev.partId } : { kind: 'adventure' })
          })
        }} />}
    </PoppedPane>
  )
}

