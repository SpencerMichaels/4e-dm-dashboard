// Play, once an adventure is open: the play dashboard (the "Play Dashboard and Theater Inserts" proposal, steps 4-6).
// Location-first: a tab per group of active PCs at one place (@common/play, derived from where they are: any move
// anywhere reshapes them), with the party together one tab and no tab bar. A tab shows its place (Place) and what the
// DM opened (Notes) in one reading column, Place on top sized to its content (z or a click on its title bar folds
// it), Notes under it filling the rest; in the right column what
// players see (Player window) over one panel of lists as tabs (lists.tsx): who is in the scene (Cast), the active PCs
// (Party), what can happen here (Events), where its group can go (Nearby); `[` and `]` cycle them, p shows Party; `,` and `.`
// move the group to the previous / next place by key (Place's chevrons). One
// screen that never scrolls (panels scroll inside), every panel able to pop out; the map lives in a window of its own
// (Map, m). Ctrl+Tab, Ctrl+Shift+Tab and Ctrl+1-9 switch tabs; / or Ctrl+P is the quick search (CommandPalette, play
// results first); the focused tab's stage (theater inserts, @common/play-player): 1-9 makes that insert speak,
// Shift+1-9 takes it off, x clears it; Ctrl+Z undoes the last Done, reveal or stage change made here; Esc steps back in
// Notes; Alt+1-9 shows the nth pinned note in Notes. Combat steps aside the dashboard, as before.

import { useEffect, useRef } from 'react'
import { useAdventureStore } from '../../stores/adventure-store'
import { useCombatStore } from '../../stores/combat-store'
import { useUiStore } from '../../stores/ui-store'
import { pinsNow, useFocusedTab, usePlayStore, useTabView } from '../../stores/play-store'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { combatTitleText, useCombatTitle } from '../combat/combat-title'
import { NpcChip, PcChip } from '../adventure/location-pin'
import { companionsOf } from '@common/npcs'
import { Icon } from '../shared/Icon'
import { tabName } from '@common/play'
import { sideOf, type StageSide, type StageWho } from '@common/play-player'
import { NotesPanel, PlacePanel, PlayerPanel, handledHere, stepFocusedPlace, toggleFit } from './panels'
import { ListsPanel, cycleList, showList } from './lists'
import { ViewOnlyContext } from '../shared/view-only'
import '../creature/statblock.css'
import '../adventure/location-map.css'
import '../story/story.css'
import '../npc/npc.css'
import './play.css'

export function Dashboard() {
  const tabs = usePlayStore(s => s.tabs)
  const tab = useFocusedTab()
  const pcs = useAdventureStore(s => s.playerCharacters)
  const npcs = useAdventureStore(s => s.npcs)
  const locations = useAdventureStore(s => s.locations)
  const combat = useCombatStore(s => s.combat)
  const setView = useUiStore(s => s.setView)
  const combatTitle = useCombatTitle(combat)
  const view = useTabView(tab?.id)
  usePlayUndo()

  const play = usePlayStore.getState
  useHotkeys([
    { key: 'Tab', ctrl: true, handler: () => play().cycle(1) },
    { key: 'Tab', ctrl: true, shift: true, handler: () => play().cycle(-1) },
    ...Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), ctrl: true, handler: () => { const t = play().tabs[i]; if (t) play().focus(t.id) } })),
    { key: 'm', handler: () => play().pop('map') },
    { key: 'z', handler: toggleFold },
    { key: 'p', handler: () => showList('party') },
    // The previous / next place by key (the Place panel's chevrons).
    { key: ',', handler: () => stepFocusedPlace(-1) },
    { key: '.', handler: () => stepFocusedPlace(1) },
    // The lists panel's tabs (Cast, Party, Events, Nearby).
    { key: '[', handler: () => cycleList(-1) },
    { key: ']', handler: () => cycleList(1) },
    // The stage (theater inserts): 1-9 that insert speaks, Shift+1-9 takes it off (by the physical key), x clears it.
    ...Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), handler: () => speakSlot(i) })),
    ...Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), code: `Digit${i + 1}`, shift: true, handler: () => unstageSlot(i) })),
    // Pinned notes: Alt+1-9 shows the nth in Notes (by the physical key: Alt, a real modifier; digits alone are the stage's).
    ...Array.from({ length: 9 }, (_, i) => ({ key: String(i + 1), code: `Digit${i + 1}`, alt: true, handler: () => showPin(i) })),
    { key: 'x', handler: clearStage },
    // How the Player window's map is framed: around the party, or all (while it shows the map).
    { key: 'f', handler: toggleFocusedFit },
    { key: 'z', ctrl: true, handler: () => void undoLast() },
  ])
  // Esc steps back in Notes. Its own listener: the app's Esc (closing the command palette) marks every Esc handled, and
  // a panel's own (Notes') or a field's comes first.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      if (handledHere(e) || t?.closest?.('[contenteditable="true"], input, textarea, select') || document.querySelector('[role="dialog"], [role="menu"]')) return
      if (useUiStore.getState().commandPaletteOpen) return
      const p = play()
      const tab = p.tabs.find(x => x.id === p.focused) ?? p.tabs[0]
      if (!tab) return
      p.backNotes(tab.id)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  if (!tab) return <div className="play-dashboard" />
  const chips = (ids: string[]) => <span className="party-chips-inline">{ids.map(id => {
    const pc = pcs.find(p => p.id === id)
    return pc ? <PcChip key={id} pc={{ id, name: pc.name || '?', color: pc.color, imageId: pc.tokenImageId, inside: false }} /> : null
  })}
    {/* Their companions after them (`Npc.with`). */}
    {companionsOf(npcs, ids).map(n => <NpcChip key={n.id} npc={{ id: n.id, name: n.name || '?', imageId: n.tokenImageId, inside: false }}
      title={`${n.name || 'Unnamed'} (companion, with ${pcs.find(p => p.id === n.with)?.name || 'a PC'})`} />)}
  </span>
  return (
    <div className="play-dashboard">
      <div className="play-toolbar">
        {tabs.length > 1 || tabs.some(t => t.noPcs)
          ? <div className="play-tabs" role="tablist" aria-label="Tabs: groups of PCs, and places opened with none">
              {tabs.map((t, i) => {
                const name = tabName(t, pcs, locations)
                const tip = `${name}${t.noPcs ? ' (no PCs here)' : ''} (Ctrl+${i + 1}; Ctrl+Tab next)`
                return (
                  <span key={t.id} className={`play-tab-slot${t.noPcs ? ' play-tab-free' : ''}`}>
                    <button role="tab" className="play-tab" data-tab={t.id} aria-selected={t.id === tab.id}
                      title={tip} onClick={() => play().focus(t.id)}>
                      {chips(t.pcs)}<span className="play-tab-name">{name}</span>
                    </button>
                    {t.noPcs && <button className="play-tab-close" aria-label={`Close ${name}`} title="Close this tab (it has no PCs)"
                      onClick={() => play().closeTab(t.id)}><Icon name="x" /></button>}
                  </span>
                )
              })}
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
        </span>
      </div>
      {/* Play is for viewing: its panes show no editing controls, each its page by one arrow (shared/view-only.tsx). */}
      <ViewOnlyContext.Provider value>
      <div className="play-grid">
        {/* One reading column (play.css): Place on top sized to its content (at most 40%), Notes filling the rest; with
            nothing in Notes, Place takes it all and Notes is its title bar; Place folded, its title bar alone. */}
        <div className={`play-main${view.notes.length ? '' : ' notes-empty'}${view.placeFolded ? ' place-folded' : ''}`}>
          <div className="play-slot play-slot-place"><PlacePanel tab={tab} folded={!!view.placeFolded} onFold={toggleFold} /></div>
          <div className="play-slot play-slot-notes"><NotesPanel tab={tab} /></div>
        </div>
        <div className="play-side">
          <div className="play-slot play-slot-player"><PlayerPanel tab={tab} /></div>
          <div className="play-slot play-slot-lists"><ListsPanel tab={tab} /></div>
        </div>
      </div>
      </ViewOnlyContext.Provider>
    </div>
  )
}

/** Folds the focused tab's Place to its title bar, or unfolds it (z, a click on its title bar): remembered per tab. */
function toggleFold() {
  const p = usePlayStore.getState()
  const tab = p.tabs.find(t => t.id === p.focused) ?? p.tabs[0]
  if (tab) p.setView(tab.id, { placeFolded: !p.views[tab.id]?.placeFolded })
}

/** Puts back the last Done, reveal or stage change made on Play (Ctrl+Z). */
async function undoLast() {
  const entry = usePlayStore.getState().popUndo()
  if (!entry) return
  undoing.push(entry.kind === 'done' ? `done:${entry.eventId}` : entry.kind === 'reveal' ? `reveal:${entry.npcId}` : `${entry.kind}:${entry.tabId}`)
  const s = useAdventureStore.getState()
  const at = new Date().toISOString()
  if (entry.kind === 'done') {
    const ev = s.events.find(e => e.id === entry.eventId)
    if (ev) await window.api.entity.save('event', { ...ev, done: entry.was || undefined, updatedAt: at })
  } else if (entry.kind === 'reveal') {
    const n = s.npcs.find(x => x.id === entry.npcId)
    if (n) await window.api.entity.save('npc', { ...n, nameRevealed: entry.was || undefined, updatedAt: at })
  } else if (entry.kind === 'fit') {
    if (s.adventure?.play?.tabs.some(t => t.id === entry.tabId)) await window.api.play.player({ kind: 'fit', fit: entry.party ? 'party' : 'all' }, entry.tabId)
    else undid(`fit:${entry.tabId}`)
  } else if (s.adventure?.play?.tabs.some(t => t.id === entry.tabId)) {
    await window.api.play.player({ kind: 'set-stage', stage: entry.stage, speaking: entry.speaking, sides: entry.sides }, entry.tabId)
  } else undid(`stage:${entry.tabId}`)
}

/** The changes an undo made, not to be recorded as ones to undo when they come back. */
const undoing: string[] = []
const undid = (key: string) => { const i = undoing.indexOf(key); if (i < 0) return false; undoing.splice(i, 1); return true }

type StageNow = { stage: StageWho[]; speaking?: StageWho; sides?: Record<StageWho, StageSide> }
type Seen = { id: string | null; done: Map<string, boolean>; revealed: Map<string, boolean>; stages: Map<string, StageNow>; fits: Map<string, boolean> }
const stageText = (x: StageNow | undefined) => JSON.stringify([x?.stage ?? [], x?.speaking ?? null, (x?.stage ?? []).map(w => sideOf(x, w))])

/**
 * Records, while Play shows, each event's Done toggled, each NPC's name revealed or hidden (in a row, a pane in Notes or
 * Cast, anywhere on the dashboard) and each tab's stage changed, for Ctrl+Z.
 */
function usePlayUndo() {
  const adventureId = useAdventureStore(s => s.adventureId)
  const seen = useRef<Seen | null>(null)
  useEffect(() => {
    const snapshot = (): Seen => {
      const s = useAdventureStore.getState()
      return {
        id: s.adventureId, done: new Map(s.events.map(e => [e.id, !!e.done])), revealed: new Map(s.npcs.map(n => [n.id, !!n.nameRevealed])),
        stages: new Map((s.adventure?.play?.tabs ?? []).map(t => [t.id, { stage: t.player?.stage ?? [], speaking: t.player?.speaking, sides: t.player?.sides }])),
        fits: new Map((s.adventure?.play?.tabs ?? []).map(t => [t.id, t.player?.fit === 'party'])),
      }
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
      for (const [id, party] of now.fits) if (before.fits.has(id) && before.fits.get(id) !== party && !undid(`fit:${id}`)) play.pushUndo({ kind: 'fit', tabId: id, party: !party })
      for (const [id, stage] of now.stages) {
        const was = before.stages.get(id)
        if (was && stageText(was) !== stageText(stage) && !undid(`stage:${id}`)) play.pushUndo({ kind: 'stage', tabId: id, stage: was.stage, ...(was.speaking ? { speaking: was.speaking } : {}), ...(was.sides ? { sides: was.sides } : {}) })
      }
    })
  }, [adventureId])
}

/** The focused tab and its stage, now. */
function focusedStage() {
  const p = usePlayStore.getState()
  const tab = p.tabs.find(t => t.id === p.focused) ?? p.tabs[0]
  const player = tab ? useAdventureStore.getState().adventure?.play?.tabs.find(t => t.id === tab.id)?.player : undefined
  return { tab, stage: player?.stage ?? [], speaking: player?.speaking }
}

/** Insert n (0-based) of the focused tab's stage speaks (again: nobody speaks). */
function speakSlot(i: number) {
  const { tab, stage } = focusedStage()
  if (tab && stage[i]) void window.api.play.player({ kind: 'speak', who: stage[i] }, tab.id)
}

/** Takes insert n (0-based) of the focused tab's stage off it. */
function unstageSlot(i: number) {
  const { tab, stage } = focusedStage()
  if (tab && stage[i]) void window.api.play.player({ kind: 'unstage', who: stage[i] }, tab.id)
}

/** Clears the focused tab's stage. */
function clearStage() {
  const { tab, stage } = focusedStage()
  if (tab && stage.length) void window.api.play.player({ kind: 'clear-stage' }, tab.id)
}

/** The nth (0-based) pinned note, in the focused tab's Notes. */
function showPin(i: number) {
  const p = usePlayStore.getState()
  const tab = p.tabs.find(t => t.id === p.focused) ?? p.tabs[0]
  const pin = pinsNow()[i]
  if (tab && pin) p.openNotes(tab.id, pin)
}

/** Frames the focused tab's map on the Player window around its group, or all of it (`f`; while it shows the map). */
function toggleFocusedFit() {
  const { tab } = focusedStage()
  const player = tab ? useAdventureStore.getState().adventure?.play?.tabs.find(t => t.id === tab.id)?.player : undefined
  if (tab && player?.view === 'map') toggleFit(tab.id, player.fit !== 'party')
}
