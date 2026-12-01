import { useState, useRef, useEffect, useMemo } from 'react'
import { THEME_PREFERENCES, THEME_PREFERENCE_LABELS } from '@kit/theme'
import { listedCreatures } from '@common/npcs'
import { eventLabel } from '@common/story-events'
import { placeLabel } from '@common/location-map'
import { useUiStore } from '../../stores/ui-store'
import { placeView } from '../adventure/open-place'
import { useAdventureStore } from '../../stores/adventure-store'
import { encounterName } from '../adventure/encounter-name'
import { useLibraryStore } from '../../stores/library-store'
import { useAdventureActions } from '../../hooks/use-adventure'
import { Glyph, Icon } from '../shared/Icon'
import { usePlayStore } from '../../stores/play-store'
import { useTabFacts } from '../play/panels'
import { moveGroup, openEvent, openPlace } from '../play/play-actions'
import { eventElsewhere } from '@common/play'
import { ancestorsOf } from '@common/location-tree'
import styles from './CommandPalette.module.css'

interface Command {
  id: string
  icon: string  // an emoji (navigation, as in the sidebar) or a Lucide icon name
  label: string
  hint?: string
  action: () => void
  /** A second action (Ctrl+Enter, or its icon button in the row): on Home, moving the group to a place. */
  alt?: { icon: string; title: string; action: () => void }
}

/**
 * The command palette, and on Home the dashboard's quick search (the same box, / or Ctrl+P): its play results first,
 * for the focused tab (components/play/): places (Enter shows this tab's place or one inside it in Notes for
 * reference, opens any other on its tab, the one there or a new one with no PCs; the map pin, or Ctrl+Enter,
 * moves the group there), events (Enter pulls one into the tab and opens it; one already there just opens; one set
 * elsewhere opens on its place's tab, play-actions `openEvent`), NPCs
 * (Enter adds one to the cast); then everything else, acting as everywhere.
 */

export function CommandPalette() {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const { setView, setCommandPaletteOpen, toggleTheme, setThemePreference, toggleSidebar } = useUiStore()
  const { adventureId, creatures, encounters, locations, items, playerCharacters, npcs, events } = useAdventureStore()
  const onHome = useUiStore(s => s.view.type === 'home')
  const tab = usePlayStore(s => s.tabs.find(t => t.id === s.focused) ?? s.tabs[0])
  const tabs = usePlayStore(s => s.tabs)
  const adventure = useAdventureStore(s => s.adventure)
  // The events its Events panel lists: Open; any other: Pull in.
  const listed = useTabFacts(onHome ? tab : undefined)
  const library = useLibraryStore()
  const { createCreature, createEncounter, createLocation, createItem } = useAdventureActions()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const play = useMemo<Command[]>(() => {
    if (!onHome || !adventureId || !tab) return []
    const store = usePlayStore.getState
    const here = new Set(listed?.events.map(r => r.event.id))
    const group = tab.pcs.map(id => playerCharacters.find(p => p.id === id)?.name || '?').join(', ')
    // A place or an event elsewhere opens on its place's tab: the one there ("Its tab"), else a new one with no PCs.
    const rootId = adventure?.rootLocationId
    const tabHint = (placeId: string) => tabs.some(t => t.placeId === placeId) ? 'Its tab' : 'New tab'
    const inside = (placeId: string) => tab.placeId === rootId || ancestorsOf(locations, placeId).some(l => l.id === tab.placeId)
    return [
      ...locations.filter(l => l.id !== tab.placeId).map((l): Command => ({
        id: `play-place-${l.id}`, icon: 'map-pin', label: placeLabel(l, locations), hint: inside(l.id) ? 'Open' : tabHint(l.id),
        action: () => openPlace(tab.id, l.id),
        ...(tab.pcs.length && { alt: { icon: 'map-pin', title: `Move ${group} here (Ctrl+Enter)`, action: () => moveGroup(tab, l.id) } }),
      })),
      ...events.map((ev): Command => {
        const at = (tab.pulled ?? []).includes(ev.id) ? undefined : eventElsewhere(ev, tab.placeId, locations, rootId)
        return {
          id: `play-event-${ev.id}`, icon: 'scroll-text', label: eventLabel(ev), hint: at ? tabHint(at) : here.has(ev.id) ? 'Open' : 'Pull in',
          action: () => {
            if (!at && !here.has(ev.id)) store().patchTab(tab.id, { pulled: [...(tab.pulled ?? []), ev.id] })
            openEvent(tab.id, ev.id)
          },
        }
      }),
      ...npcs.map((n): Command => ({
        id: `play-npc-${n.id}`, icon: 'user', label: n.name || 'Unnamed', hint: (tab.cast ?? []).includes(n.id) ? 'In the cast' : 'Add to cast',
        action: () => {
          if (!(tab.cast ?? []).includes(n.id)) store().patchTab(tab.id, { cast: [...(tab.cast ?? []), n.id] })
          store().setView(tab.id, { cast: `npc:${n.id}` })
        },
      })),
    ]
  }, [onHome, adventureId, adventure, tab, tabs, locations, events, npcs, playerCharacters, listed])

  const commands = useMemo<Command[]>(() => {
    const cmds: Command[] = [
      // Navigation
      { id: 'home', icon: '🏠', label: adventureId ? 'Go to Home' : 'Browse Adventures', action: () => nav({ type: 'home' }) },
      { id: 'combat', icon: '⚔️', label: 'Go to Combat', action: () => nav({ type: 'combat' }) },
      { id: 'story', icon: '📜', label: 'Go to Story', action: () => nav({ type: 'story' }) },
      { id: 'npcs', icon: '👤', label: 'Go to NPCs', action: () => nav({ type: 'npcs' }) },

      // Create
      { id: 'new-creature', icon: '👹', label: 'New Creature', hint: 'Create', action: async () => { const c = await createCreature('New Creature'); nav({ type: 'compendium', kind: 'creature', id: c.id }) } },
      { id: 'new-encounter', icon: '⚔️', label: 'New Encounter', hint: 'Create', action: async () => { const e = await createEncounter('New Encounter'); nav({ type: 'encounter', encounterId: e.id }) } },
      { id: 'new-location', icon: '📍', label: 'New Location', hint: 'Create', action: async () => { const l = await createLocation('New Location'); nav(placeView(l.id, { rename: true })) } },
      { id: 'new-item', icon: '🎒', label: 'New Item', hint: 'Create', action: async () => { const i = await createItem('New Item'); nav({ type: 'compendium', kind: 'item', id: i.id }) } },

      // Settings
      { id: 'toggle-theme', icon: '◐', label: 'Cycle Theme (system / light / dark)', hint: 'Setting', action: toggleTheme },
      ...THEME_PREFERENCES.map(p => ({ id: `theme-${p}`, icon: '◐', label: `Theme: ${THEME_PREFERENCE_LABELS[p]}`, hint: 'Setting', action: () => setThemePreference(p) })),
      { id: 'toggle-sidebar', icon: 'panel-left', label: 'Toggle Sidebar', hint: 'Ctrl+B', action: toggleSidebar },

      // Entity jump-to
      ...listedCreatures(creatures).map(c => ({ id: `creature-${c.id}`, icon: '👹', label: c.content.name, hint: 'Creature', action: () => nav({ type: 'compendium', kind: 'creature', id: c.id }) })),
      ...encounters.map(e => ({ id: `encounter-${e.id}`, icon: '⚔️', label: encounterName(e, [...locations, ...events]), hint: 'Encounter', action: () => nav({ type: 'encounter', encounterId: e.id }) })),
      ...locations.map(l => ({ id: `location-${l.id}`, icon: '📍', label: placeLabel(l, locations), hint: 'Location', action: () => nav(placeView(l.id)) })),
      ...items.map(i => ({ id: `item-${i.id}`, icon: '🎒', label: i.content.name, hint: 'Item', action: () => nav({ type: 'compendium', kind: 'item', id: i.id }) })),
      // The Library's entries, shared by every adventure
      ...library.creatures.map(c => ({ id: `library-creature-${c.id}`, icon: '👹', label: c.content.name, hint: 'Shared creature', action: () => nav({ type: 'compendium', kind: 'creature', id: c.id }) })),
      ...library.items.map(i => ({ id: `library-item-${i.id}`, icon: '🎒', label: i.content.name, hint: 'Shared item', action: () => nav({ type: 'compendium', kind: 'item', id: i.id }) })),
      ...playerCharacters.map(p => ({ id: `pc-${p.id}`, icon: '🧑', label: p.name || 'Unnamed Character', hint: 'PC', action: () => nav({ type: 'entity-list', entityType: 'player-character' }) })),
      ...npcs.map(n => ({ id: `npc-${n.id}`, icon: '👤', label: n.name || 'Unnamed', hint: 'NPC', action: () => nav({ type: 'npcs', id: n.id }) })),
      ...events.map(ev => ({ id: `event-${ev.id}`, icon: '📜', label: eventLabel(ev), hint: 'Event', action: () => nav({ type: 'story', eventId: ev.id }) })),
    ]
    return [...play, ...cmds]
  }, [play, adventureId, creatures, encounters, locations, items, playerCharacters, library.creatures, library.items, npcs, events])

  const filtered = useMemo(() => {
    if (!query) return commands.slice(0, 20)
    const q = query.toLowerCase()
    return commands.filter(c => c.label.toLowerCase().includes(q)).slice(0, 20)
  }, [query, commands])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  function nav(view: any) {
    setView(view)
    setCommandPaletteOpen(false)
  }

  function execute(cmd: Command, alt = false) {
    if (alt) { if (!cmd.alt) return; cmd.alt.action() } else cmd.action()
    setCommandPaletteOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault()
      execute(filtered[selectedIndex], e.ctrlKey || e.metaKey)
    } else if (e.key === 'Escape') {
      setCommandPaletteOpen(false)
    }
  }

  return (
    <div className={styles.overlay} onClick={() => setCommandPaletteOpen(false)}>
      <div className={styles.palette} onClick={e => e.stopPropagation()}>
        <input
          ref={inputRef}
          className={styles.input}
          placeholder="Type a command or search..."
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className={styles.results} role="listbox" aria-label="Commands">
          {filtered.length === 0 ? (
            <div className={styles.empty}>No results</div>
          ) : (
            filtered.map((cmd, i) => (
              <div
                key={cmd.id}
                role="option"
                data-id={cmd.id}
                aria-selected={i === selectedIndex}
                className={`${styles.resultItem} ${i === selectedIndex ? styles.selected : ''}`}
                onClick={() => execute(cmd)}
              >
                <span className={styles.resultIcon}><Glyph icon={cmd.icon} /></span>
                <span className={styles.resultLabel}>{cmd.label}</span>
                {cmd.hint && <span className={styles.resultHint}>{cmd.hint}</span>}
                {cmd.alt && <button className={`${styles.resultAlt} palette-alt`} aria-label={cmd.alt.title} title={cmd.alt.title}
                  onClick={e => { e.stopPropagation(); execute(cmd, true) }}><Icon name={cmd.alt.icon} /></button>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
