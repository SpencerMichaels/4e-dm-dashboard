// Level marks ("Level N from here", docs/story-and-npcs-plan.md, Revision 2), as books' Advancement Tracks print them:
// optional, on an event (it and what follows it in its Part), a place (its subtree) and a Part (from its start). A mark
// shows as a small chip (`LevelMark`: the chevrons and its level, "⌃4") beside an event's number (graph cards, table
// rows, its pane), on a place's level line (its summary, this location's pane) and on a Part (its row in the Parts
// table, its pane); never on map pins. "Level from here…" in a menu shows the chip with its number being typed (one
// above the level in effect there); Enter keeps it, Esc puts it back (a new one goes). Double click edits a chip;
// Delete (the chip focused) or "Remove level mark" removes it. A mark below the level in effect there gets the
// warning icon, its tooltip saying why (`markWarningText`); never refused.

import { create } from 'zustand'
import type { Location, Part, StoryEvent } from '@common/types'
import { markWarningText, newMarkLevel } from '@common/story-levels'
import { useAdventureStore } from '../../stores/adventure-store'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import type { MenuItem } from '../adventure/location-menus'
import { WarningIcon } from '../adventure/level-warnings'
import { useLevelNames } from './level-chip'

export type MarkOn = 'event' | 'place' | 'part'
/** Where a chip is: a row (or a graph card) or a pane. A record may show in both at once; one of them is edited. */
export type MarkWhere = 'row' | 'pane'

/** The chip whose number is being typed: a record's, in a row or a pane. */
export const useMarkEdit = create<{ editing: { on: MarkOn; id: string; where: MarkWhere } | null }>(() => ({ editing: null }))
export const startMarkEdit = (on: MarkOn, id: string, where: MarkWhere) => useMarkEdit.setState({ editing: { on, id, where } })
const endMarkEdit = () => useMarkEdit.setState({ editing: null })

const TYPES = { event: 'event', place: 'location', part: 'part' } as const

/** The record as last stored. */
function latest(on: MarkOn, id: string): (StoryEvent | Location | Part) | undefined {
  const s = useAdventureStore.getState()
  return on === 'event' ? s.events.find(e => e.id === id) : on === 'place' ? s.locations.find(l => l.id === id) : s.parts.find(p => p.id === id)
}

/** Sets a record's mark (`undefined`: removes it). */
export function saveMark(on: MarkOn, id: string, mark: number | undefined) {
  const r = latest(on, id)
  if (!r) return
  const { levelMark: _, ...rest } = r as { levelMark?: number }
  const next = mark == null ? rest : { ...rest, levelMark: mark }
  return window.api.entity.save(TYPES[on], { ...next, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>)
}

/** "Level from here…" and, with a mark, "Remove level mark", for a record's menu (`where`: the chip to edit). */
export function markMenuItems(on: MarkOn, id: string, mark: number | undefined, where: MarkWhere, before?: () => void): MenuItem[] {
  return [
    { label: 'Level from here…', icon: 'chevrons-up', className: 'menu-level-mark', hint: mark != null ? 'Double click' : undefined,
      title: on === 'place' ? 'A level mark: this place and the places in it are at that level' : on === 'part' ? 'A level mark: this Part starts at that level'
        : 'A level mark: this event and those after it in its Part are at that level',
      onSelect: () => { before?.(); startMarkEdit(on, id, where) } },
    ...(mark != null ? [{ label: 'Remove level mark', icon: 'x', className: 'menu-level-mark-remove', hint: 'Del', onSelect: () => void saveMark(on, id, undefined) } as MenuItem] : []),
  ]
}

/** Whether a record's chip is being typed in `where`. */
export const useMarkEditing = (on: MarkOn, id: string, where: MarkWhere) =>
  useMarkEdit(s => !!s.editing && s.editing.on === on && s.editing.id === id && s.editing.where === where)

/**
 * A record's level mark as a chip, or nothing without one (unless it is being made). `inEffect`: the level a new one
 * starts one above.
 */
export function LevelMark({ on, id, mark, inEffect, where, className, style }: {
  on: MarkOn; id: string; mark: number | undefined; inEffect: number; where: MarkWhere; className?: string; style?: React.CSSProperties
}) {
  const editing = useMarkEditing(on, id, where)
  const story = useStory()
  const names = useLevelNames()
  if (mark == null && !editing) return null
  const warnings = story.levels.warningsOf(id).filter(w => w.on === on)
  const commit = (t: string) => {
    const digits = t.replace(/[^\d]/g, '')
    if (!digits) { if (mark != null) void saveMark(on, id, undefined); return }
    const n = Number(digits)
    if (n >= 1 && n <= 30 && n !== mark) void saveMark(on, id, n)
  }
  return (
    <span className={`level-mark${className ? ` ${className}` : ''}`} tabIndex={0} data-mark={mark}
      title={mark != null ? `Level ${mark} from here (a level mark): double click to change, Delete removes it` : 'Level from here'} style={style}
      onDoubleClick={e => { e.stopPropagation(); startMarkEdit(on, id, where) }}
      onKeyDown={e => {
        if ((e.key === 'Delete' || e.key === 'Backspace') && mark != null && e.target === e.currentTarget) { e.preventDefault(); e.stopPropagation(); void saveMark(on, id, undefined) }
      }}>
      <Icon name="chevrons-up" label="Level from here" />
      <InPlaceText key={editing ? 'edit' : 'shown'} className="level-mark-level" value={String(mark ?? newMarkLevel(inEffect))} label="Level from here"
        autoEdit={editing} commitUnchanged={mark == null} onEditEnd={endMarkEdit} onCommit={commit} />
      {warnings.map((w, i) => <WarningIcon key={i} icon="triangle-exclamation-point" text={markWarningText(w, names)} />)}
    </span>
  )
}
