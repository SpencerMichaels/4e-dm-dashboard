import { Modal } from '../shared/Modal'

export interface HotkeySection {
  title: string
  keys: { key: string; desc: string }[]
}

interface Props {
  sections: HotkeySection[]
  onClose: () => void
}

export function HotkeysModal({ sections, onClose }: Props) {
  return (
    <Modal title="Keyboard Shortcuts" onClose={onClose} minWidth={400} maxWidth={500}
      footer={<button onClick={onClose} className="btn">Close</button>}>

      {sections.map(section => (
        <div key={section.title} style={{ marginBottom: 'var(--space-4)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 'var(--space-1)' }}>
            {section.title}
          </div>
          {section.keys.map(({ key, desc }) => (
            <div key={key + desc} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: '2px 0', fontSize: 12 }}>
              <kbd style={{
                minWidth: 80, textAlign: 'center',
                padding: '1px 6px', borderRadius: 'var(--radius-sm)',
                background: 'var(--surface-raised)', border: '1px solid var(--border)',
                fontSize: 11, fontFamily: 'monospace', fontWeight: 600,
              }}>{key}</kbd>
              <span>{desc}</span>
            </div>
          ))}
        </div>
      ))}
    </Modal>
  )
}

/** Hotkey definitions: Global, then the page's own (`pageHotkeys`). Terse: the key and a few words. */
export const GLOBAL_HOTKEYS: HotkeySection[] = [
  {
    title: 'Global',
    keys: [
      { key: 'G', desc: 'Go to Play' },
      { key: 'C', desc: 'Go to combat' },
      { key: '/', desc: 'Command palette' },
      { key: 'Ctrl+P', desc: 'Command palette (toggle)' },
      { key: 'Ctrl+B', desc: 'Toggle sidebar' },
      { key: 'Ctrl+K', desc: 'Web link (in a note being edited)' },
      { key: '?', desc: 'This help' },
      { key: 'Esc', desc: 'Close / step back' },
    ],
  },
]

// The map's and the storyline graph's view (useMapView).
const VIEW_KEYS = [
  { key: '+ / - / 0', desc: 'Zoom in / out / fit' },
  { key: 'Wheel / pinch', desc: 'Zoom' },
  { key: 'Middle drag', desc: 'Pan (touchpad: three-finger tap, then drag)' },
]

export const PLAY_HOTKEYS: HotkeySection[] = [
  {
    title: 'Play',
    keys: [
      { key: '/ or Ctrl+P', desc: 'Quick search: places, events, NPCs first' },
      { key: 'Ctrl+Enter', desc: 'In the search: move this group to the place' },
      { key: 'Ctrl+Tab', desc: 'Next tab' },
      { key: 'Ctrl+Shift+Tab', desc: 'Previous tab' },
      { key: 'Ctrl+1-9', desc: 'Tab N' },
      { key: '[ / ]', desc: 'Previous / next list (Cast, Party, Events, Nearby)' },
      { key: 'Click', desc: 'Select a row and show it in Notes (the next replaces it; Esc: back)' },
      { key: 'j / k', desc: 'Next / previous in the list, shown in Notes' },
      { key: 'Enter', desc: 'Show the selected in Notes' },
      { key: 'Ctrl+Enter', desc: 'Move this group to the selected place (Nearby)' },
      { key: 'Double click', desc: 'On stage / off (Cast); edit text' },
      { key: 'Right click', desc: 'Menu (Move PCs; Cast: side, remove)' },
      { key: 'm', desc: 'Map in its own window' },
      { key: 'Wheel / middle drag', desc: 'Zoom / pan the Map window (for viewing: a left drag does nothing)' },
      { key: 'Drag a chip (Map)', desc: 'Move that PC or NPC onto a pin, row or room' },
      { key: 'Click an arrow (Map)', desc: 'Move this group through that exit' },
      { key: 'z', desc: 'Fold / unfold Place (or click its title bar)' },
      { key: 'p', desc: 'Party (the lists)' },
      { key: ', / .', desc: 'Move this group to the previous / next place by key' },
      { key: 'Shift+Enter', desc: 'On stage / off (the selected in Cast)' },
      { key: '1-9', desc: 'That insert speaks (again: nobody)' },
      { key: 'Shift+1-9', desc: 'Take that insert off the stage' },
      { key: 'x', desc: 'Clear the stage' },
      { key: 'f', desc: 'Player window map: around the party / all' },
      { key: 'Click a portrait', desc: 'It speaks (again: nobody; Player window panel)' },
      { key: 'Double click a portrait', desc: 'Take it off the stage' },
      { key: 'Right click a portrait', desc: 'Speaking, side, reveal the name, open in Notes, off stage' },
      { key: 'Drag a portrait', desc: 'Reorder the stage (across the middle: other side)' },
      { key: 'Ctrl+Z', desc: 'Undo a Done, a reveal, a stage change or the map\'s framing' },
      { key: 'Alt+1-9', desc: 'Pinned note N in Notes' },
      { key: 'Delete', desc: 'Unpin (Pinned menu); remove an added NPC (Cast)' },
      { key: 'Esc', desc: 'Back (Notes)' },
    ],
  },
]

export const LOCATION_HOTKEYS: HotkeySection[] = [
  {
    title: 'Location page',
    keys: [
      { key: 'Click', desc: 'Select' },
      { key: 'Double click', desc: 'Open a place / edit text' },
      { key: 'Enter', desc: 'Open the selected place' },
      { key: 'Right click', desc: 'Menu (on release)' },
      { key: 'Shift+F10', desc: 'Menu of the focused place' },
      { key: 'Delete', desc: 'Delete the selected' },
      { key: 'Ctrl+Z', desc: 'Undo a move or Hide / Show all' },
      { key: 'Double click map', desc: 'New place there' },
      { key: 'Drag', desc: 'Move a pin (from the tray: place it), bend a line, move an NPC\'s chip (PCs move on Play)' },
      { key: 'Right drag', desc: 'Connect two places (pin onto pin, room or passage)' },
      { key: 'Drag the link handle', desc: 'Connect the selected place to another' },
      ...VIEW_KEYS,
    ],
  },
  {
    title: 'Painting rooms',
    keys: [
      { key: 'Drag', desc: 'Paint squares' },
      { key: 'Right drag', desc: 'Erase squares' },
      { key: 'Middle drag', desc: 'Pan' },
      { key: 'Ctrl+Z', desc: 'Undo a stroke' },
      { key: 'Esc', desc: 'Stop painting' },
    ],
  },
]

export const STORY_HOTKEYS: HotkeySection[] = [
  {
    title: 'Parts',
    keys: [
      { key: 'j / k', desc: 'Next / previous' },
      { key: 'Click', desc: 'Select' },
      { key: 'Double click', desc: 'Open / edit text' },
      { key: 'Enter', desc: 'Open the selected Part' },
      { key: 'Right click', desc: 'Menu' },
      { key: 'Delete', desc: 'Delete the selected Part' },
      { key: 'Drag the grip', desc: 'Move a Part (into any Arc)' },
    ],
  },
  {
    title: 'Storyline',
    keys: [
      { key: 'j / k', desc: 'Next / previous (table)' },
      { key: 'Click', desc: 'Select' },
      { key: 'Double click', desc: 'Edit text' },
      { key: 'Double click canvas', desc: 'New event there' },
      { key: 'Right click', desc: 'Menu (on release on the graph)' },
      { key: 'Delete', desc: 'Delete the selected' },
      { key: 'Drag', desc: 'Move a card or bend a link (graph)' },
      { key: 'Right drag', desc: 'Link two events (card onto card)' },
      { key: 'Drag the link handle', desc: 'Link the selected event to another' },
      { key: 'Ctrl+Z', desc: 'Undo a move' },
      ...VIEW_KEYS,
    ],
  },
]

export const NPC_HOTKEYS: HotkeySection[] = [
  {
    title: 'NPCs',
    keys: [
      { key: 'N', desc: 'New NPC' },
      { key: 'j / k', desc: 'Next / previous' },
      { key: 'Delete', desc: 'Delete the selected NPC' },
      { key: 'Double click', desc: 'Edit text' },
    ],
  },
]

export const PC_HOTKEYS: HotkeySection[] = [
  {
    title: 'PCs',
    keys: [
      { key: 'N', desc: 'New character' },
      { key: 'I', desc: 'Import characters' },
    ],
  },
]

export const COMPENDIUM_HOTKEYS: HotkeySection[] = [
  {
    title: 'Compendium',
    keys: [
      { key: 'Click', desc: 'Preview' },
      { key: 'Double click', desc: 'Edit' },
      { key: 'E', desc: 'Edit / done' },
      { key: 'Right click', desc: 'Menu (custom entries)' },
    ],
  },
]

export const ENCOUNTER_HOTKEYS: HotkeySection[] = [
  {
    title: 'Encounter builder',
    keys: [
      { key: 'Click', desc: 'Select and preview' },
      { key: 'Double click', desc: 'Add / rename' },
      { key: 'Delete', desc: 'Remove the selected row' },
    ],
  },
]

export const COMBAT_HOTKEYS: HotkeySection[] = [
  {
    title: 'Turns',
    keys: [
      { key: 'Space / Enter', desc: 'End turn' },
      { key: 'j', desc: 'End turn' },
      { key: 'Y', desc: 'Delay' },
      { key: 'R', desc: 'Ready an action' },
    ],
  },
  {
    title: 'Targeting',
    keys: [
      { key: 'd / D', desc: 'Damage: one / several' },
      { key: 'h / H', desc: 'Heal: one / several' },
      { key: 'a / A', desc: 'Attack: one / several' },
      { key: 'Space / Enter', desc: 'Confirm targets' },
      { key: 'Shift+click', desc: 'Inspect several' },
    ],
  },
  {
    title: 'Attack',
    keys: [
      { key: 'h / m', desc: 'Hit / miss' },
      { key: 'Backspace', desc: 'Undo last hit/miss' },
      { key: 'Shift+Enter', desc: 'Apply with the resistance (damage)' },
    ],
  },
  {
    title: 'Start / end of turn',
    keys: [
      { key: 's / f', desc: 'Save succeeds / fails' },
      { key: 'n', desc: 'Death save: no result' },
      { key: 'Space', desc: 'Apply ongoing damage' },
    ],
  },
  {
    title: 'Other',
    keys: [
      { key: 'Right click', desc: 'Condition menu' },
      { key: 'Shift+click', desc: 'Pick several conditions' },
      { key: 'Esc', desc: 'Cancel / close' },
    ],
  },
]

/** The page's sections for the view shown. */
export function pageHotkeys(view: { type: string; entityType?: string }): HotkeySection[] {
  switch (view.type) {
    case 'play': return PLAY_HOTKEYS
    case 'location': return LOCATION_HOTKEYS
    case 'story': return STORY_HOTKEYS
    case 'npcs': return NPC_HOTKEYS
    case 'combat': return COMBAT_HOTKEYS
    case 'encounter': return ENCOUNTER_HOTKEYS
    case 'compendium': return COMPENDIUM_HOTKEYS
    case 'entity-list': return view.entityType === 'player-character' ? PC_HOTKEYS : COMPENDIUM_HOTKEYS
    default: return []
  }
}
