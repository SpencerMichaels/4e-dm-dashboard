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
import { Glyph } from '../shared/Icon'
import styles from './CommandPalette.module.css'

interface Command {
  id: string
  icon: string  // an emoji (navigation, as in the sidebar) or a Lucide icon name
  label: string
  hint?: string
  action: () => void
}

export function CommandPalette() {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const { setView, setCommandPaletteOpen, toggleTheme, setThemePreference, toggleSidebar } = useUiStore()
  const { adventureId, creatures, encounters, locations, items, playerCharacters, npcs, events } = useAdventureStore()
  const library = useLibraryStore()
  const { createCreature, createEncounter, createLocation, createItem } = useAdventureActions()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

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
    return cmds
  }, [adventureId, creatures, encounters, locations, items, playerCharacters, library.creatures, library.items, npcs, events])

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

  function execute(cmd: Command) {
    cmd.action()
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
      execute(filtered[selectedIndex])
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
              <button
                key={cmd.id}
                role="option"
                aria-selected={i === selectedIndex}
                className={`${styles.resultItem} ${i === selectedIndex ? styles.selected : ''}`}
                onClick={() => execute(cmd)}
              >
                <span className={styles.resultIcon}><Glyph icon={cmd.icon} /></span>
                <span className={styles.resultLabel}>{cmd.label}</span>
                {cmd.hint && <span className={styles.resultHint}>{cmd.hint}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
