// Home, once an adventure is open: the play dashboard (the "Play Dashboard and Theater Inserts" proposal, step 4).
// Location-first: a tab per group of active PCs at one place (@common/play, derived from where they are: any move
// anywhere reshapes them), with the party together one tab and no tab bar. A tab shows its place, what can happen there
// (Events), what the DM opened (Notes), where its group can go (Nearby), who is in the scene (Cast) and what players
// see (Player window), every panel on one screen that never scrolls (panels scroll inside), every panel able to pop
// out; the map and the Party panel live in windows of their own (Map, m; Party, p). Ctrl+Tab, Ctrl+Shift+Tab and
// Ctrl+1-9 switch tabs; / or Ctrl+P is the quick search (CommandPalette, play results first); Ctrl+Z undoes the last
// Done or reveal made here; Esc steps back (Cast's pane, then Notes). Combat steps aside the dashboard, as before.

import { useEffect, useRef } from 'react'
import { useAdventureStore } from '../../stores/adventure-store'
import { useCombatStore } from '../../stores/combat-store'
import { useUiStore } from '../../stores/ui-store'
import { useFocusedTab, usePlayStore } from '../../stores/play-store'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { combatTitleText, useCombatTitle } from '../combat/combat-title'
import { PcChip } from '../adventure/location-pin'
import { Icon } from '../shared/Icon'
import { tabName } from '@common/play'
import { CastPanel, EventsPanel, NearbyPanel, NotesPanel, PlacePanel, PlayerPanel, handledHere } from './panels'
import '../creature/statblock.css'
import '../adventure/location-map.css'
import '../story/story.css'
import '../npc/npc.css'
import './play.css'

export function Dashboard() {
  const tabs = usePlayStore(s => s.tabs)
  const tab = useFocusedTab()
  const pcs = useAdventureStore(s => s.playerCharacters)
  const locations = useAdventureStore(s => s.locations)
  const combat = useCombatStore(s => s.combat)
  const setView = useUiStore(s => s.setView)
  const combatTitle = useCombatTitle(combat)
  useHomeUndo()

  const play = usePlayStore.getState
  useHotkeys([
    { key: 'Tab', ctrl: true, handler: () => play().cycle(1) },
    { key: 'Tab', ctrl: true, shift: true, handler: () => play().cycle(-1) },
    ...Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), ctrl: true, handler: () => { const t = play().tabs[i]; if (t) play().focus(t.id) } })),
    { key: 'm', handler: () => play().pop('map') },
    { key: 'p', handler: () => play().pop('party') },
    { key: 'z', ctrl: true, handler: () => void undoLast() },
  ])
  // Esc steps back: Cast's pane, then Notes. Its own listener: the app's Esc (closing the command palette) marks every
  // Esc handled, and a panel's own (Notes, Cast) or a field's comes first.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      if (handledHere(e) || t?.closest?.('[contenteditable="true"], input, textarea, select') || document.querySelector('[role="dialog"], [role="menu"]')) return
      if (useUiStore.getState().commandPaletteOpen) return
      const p = play()
      const tab = p.tabs.find(x => x.id === p.focused) ?? p.tabs[0]
      if (!tab) return
      if (p.views[tab.id]?.castShown) p.setView(tab.id, { castShown: undefined })
      else p.backNotes(tab.id)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  if (!tab) return <div className="play-dashboard" />
  const chips = (ids: string[]) => <span className="party-chips-inline">{ids.map(id => {
    const pc = pcs.find(p => p.id === id)
    return pc ? <PcChip key={id} pc={{ id, name: pc.name || '?', color: pc.color, imageId: pc.tokenImageId, inside: false }} /> : null
  })}</span>
  return (
    <div className="play-dashboard">
      <div className="play-toolbar">
        {tabs.length > 1
          ? <div className="play-tabs" role="tablist" aria-label="Groups of PCs">
              {tabs.map((t, i) => (
                <button key={t.id} role="tab" className="play-tab" data-tab={t.id} aria-selected={t.id === tab.id}
                  title={`${tabName(t, pcs, locations)} (Ctrl+${i + 1}; Ctrl+Tab next)`} onClick={() => play().focus(t.id)}>
                  {chips(t.pcs)}<span className="play-tab-name">{tabName(t, pcs, locations)}</span>
                </button>
              ))}
            </div>
          : <span className="play-solo" title={tab.pcs.length ? 'The party is together: one tab' : 'No active PCs: the adventure\'s top level'}>
              {chips(tab.pcs)}<span className="play-tab-name">{tabName(tab, pcs, locations)}</span>
            </span>}
        <span className="play-tools">
          {combat && <button className="btn btn-sm play-resume" title={`Back to the combat tracker: ${combatTitleText(combatTitle) ?? 'Combat'} (C)`} onClick={() => setView({ type: 'combat' })}>
            <Icon name="swords" /> Resume combat</button>}
          <button className="btn btn-sm play-search" title="Quick search: places, events, NPCs, then everything (/ or Ctrl+P)" onClick={() => useUiStore.getState().setCommandPaletteOpen(true)}>
            <Icon name="search" /> Search</button>
          <button className="btn btn-sm play-map" title="The map, in its own window (m)" onClick={() => play().pop('map')}><Icon name="map" /> Map</button>
          <button className="btn btn-sm play-party" title="The party, in its own window (p)" onClick={() => play().pop('party')}><Icon name="users" /> Party</button>
        </span>
      </div>
      <div className="play-grid">
        <div className="play-slot" style={{ gridArea: 'place' }}><PlacePanel tab={tab} /></div>
        <div className="play-slot" style={{ gridArea: 'notes' }}><NotesPanel tab={tab} /></div>
        <div className="play-slot" style={{ gridArea: 'events' }}><EventsPanel tab={tab} /></div>
        <div className="play-slot" style={{ gridArea: 'nearby' }}><NearbyPanel tab={tab} /></div>
        <div className="play-side" style={{ gridArea: 'side' }}>
          <div className="play-slot play-slot-player"><PlayerPanel tab={tab} /></div>
          <div className="play-slot play-slot-cast"><CastPanel tab={tab} /></div>
        </div>
      </div>
    </div>
  )
}

/** Puts back the last Done or reveal made on Home (Ctrl+Z). */
async function undoLast() {
  const entry = usePlayStore.getState().popUndo()
  if (!entry) return
  undoing.push(entry.kind === 'done' ? `done:${entry.eventId}` : `reveal:${entry.npcId}`)
  const s = useAdventureStore.getState()
  const at = new Date().toISOString()
  if (entry.kind === 'done') {
    const ev = s.events.find(e => e.id === entry.eventId)
    if (ev) await window.api.entity.save('event', { ...ev, done: entry.was || undefined, updatedAt: at })
  } else {
    const n = s.npcs.find(x => x.id === entry.npcId)
    if (n) await window.api.entity.save('npc', { ...n, nameRevealed: entry.was || undefined, updatedAt: at })
  }
}

/** The changes an undo made, not to be recorded as ones to undo when they come back. */
const undoing: string[] = []
const undid = (key: string) => { const i = undoing.indexOf(key); if (i < 0) return false; undoing.splice(i, 1); return true }

/**
 * Records, while Home shows, each event's Done toggled and each NPC's name revealed or hidden (in a row, a pane in
 * Notes or Cast, anywhere on the dashboard), for Ctrl+Z.
 */
function useHomeUndo() {
  const adventureId = useAdventureStore(s => s.adventureId)
  const seen = useRef<{ id: string | null; done: Map<string, boolean>; revealed: Map<string, boolean> } | null>(null)
  useEffect(() => {
    const snapshot = () => {
      const s = useAdventureStore.getState()
      return { id: s.adventureId, done: new Map(s.events.map(e => [e.id, !!e.done])), revealed: new Map(s.npcs.map(n => [n.id, !!n.nameRevealed])) }
    }
    seen.current = snapshot()
    return useAdventureStore.subscribe(() => {
      const before = seen.current
      const now = snapshot()
      seen.current = now
      if (!before || before.id !== now.id) return
      const play = usePlayStore.getState()
      for (const [id, done] of now.done) if (before.done.has(id) && before.done.get(id) !== done && !undid(`done:${id}`)) play.pushUndo({ kind: 'done', eventId: id, was: !done })
      for (const [id, revealed] of now.revealed) if (before.revealed.has(id) && before.revealed.get(id) !== revealed && !undid(`reveal:${id}`)) play.pushUndo({ kind: 'reveal', npcId: id, was: !revealed })
    })
  }, [adventureId])
}
