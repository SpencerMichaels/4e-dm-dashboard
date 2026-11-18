// The encounter builder's list rows: one look and one behavior for every kind of row (creatures, traps, skill
// challenges; and a location's treasure, LocationTreasure.tsx). A row is a striped grid on shared columns; click selects it (and
// previews it on the right), click again deselects; double click on the name renames; chevrons step the level;
// x (or Delete with the row selected) removes it. A kind leaves out what it doesn't have rather than doing it
// differently (a trap has no templates; an item can't be renamed, since a treasure has no name of its own).

import { useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../shared/Icon'
import { LEVEL_ADJUST_COLOR } from '../creature/dnd4e-utils'

/** The columns (name, level, role, XP, count, total, controls). A fixed controls column keeps every row aligned with the header. */
export const ENC_ROW_COLS = 'minmax(0, 1fr) 40px 60px 46px 40px 46px 92px'

const xs: CSSProperties = { fontSize: 'var(--font-size-xs)' }
/** A plain muted cell (level, role, XP). */
export const mutedCell: CSSProperties = { ...xs, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--muted)' }
/** The role cell of a row that isn't a creature: its kind (Trap, Challenge, Uncommon...) in italics. */
export const kindCell: CSSProperties = { ...mutedCell, fontStyle: 'italic' }
/** The total cell. */
export const totalCell: CSSProperties = { ...xs, color: 'var(--text-secondary)', fontWeight: 600 }
/** The controls cell: buttons at its right edge. */
export const controlsCell: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 3 }

/** The level and count columns: steppers (or fixed numbers) centered in them, so their labels center too. */
const STEPPER_COLUMNS = [1, 4]

/** The column header over the list (labels in column order; the controls column has none). */
export function ListHeader({ labels }: { labels: string[] }) {
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: ENC_ROW_COLS,
      gap: 'var(--space-2)', padding: '2px var(--space-2)',
      borderTop: '1px solid var(--sb-separator)',
      borderBottom: '1px solid var(--sb-separator, var(--border))',
      flexShrink: 0, color: 'var(--muted)', fontWeight: 600,
      fontSize: 'var(--font-size-xs)', userSelect: 'none',
    }}>
      {labels.map((l, i) => <span key={i} style={STEPPER_COLUMNS.includes(i) ? { textAlign: 'center' } : undefined}>{l}</span>)}
      <span></span>
    </div>
  )
}

/** A row: its `RowCells`, then anything under them (a creature's template chips). */
export function ListRow({ selected, onSelect, className, children, title }: {
  selected: boolean
  onSelect: () => void
  className?: string
  children: ReactNode
  title?: string
}) {
  return (
    <div className={className} onClick={onSelect} title={title} style={{ background: selected ? 'var(--active)' : undefined, cursor: 'pointer', userSelect: 'none' }}>
      {children}
    </div>
  )
}

/** A row's cells on the list's columns. */
export function RowCells({ children }: { children: ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: ENC_ROW_COLS, gap: 'var(--space-2)', alignItems: 'center', padding: '4px var(--space-2)', minHeight: 28 }}>{children}</div>
}

/**
 * The name cell: in the accent color when renamed, and renamed by double click (Enter or
 * leaving the field saves, Escape cancels; an empty name goes back to the original). `onRename` absent: not renameable.
 */
export function RowName({ name, original, renamed, warning, onRename, placeholder, suffix }: {
  name: string
  /** What the rename field starts from (default `name`). */
  original?: string
  renamed?: boolean
  warning?: ReactNode
  onRename?: (name: string | undefined) => void
  /** After the name, muted (where a location's trap comes from). */
  suffix?: ReactNode
  /** Shown muted when `name` is empty. */
  placeholder?: string
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const commit = () => { if (editing !== null) onRename!(editing.trim() || undefined); setEditing(null) }
  // A row: the name truncates on its own, with the warning after it; renaming, the field fills the cell.
  return (
    <span className="row-name" style={{ ...xs, display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap', minWidth: 0 }}
      onDoubleClick={onRename && (e => { e.stopPropagation(); setEditing(original ?? name) })}>
      {editing !== null ? (
        <input autoFocus value={editing} aria-label="Name"
          onChange={e => setEditing(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null) }}
          onClick={e => e.stopPropagation()}
          style={{ flex: 1, minWidth: 0, ...xs, padding: '0 2px', border: '1px solid var(--border)', borderRadius: 2, background: 'var(--background)', color: 'var(--text)' }} />
      ) : <>
        <span title={onRename ? 'Double-click to rename' : undefined} style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, color: renamed ? 'var(--accent)' : name ? undefined : 'var(--muted)' }}>
          {name || placeholder}{suffix && <span style={{ color: 'var(--muted)' }}> {suffix}</span>}
        </span>
        {warning}
      </>}
    </span>
  )
}

/** A number between down and up chevrons (the level and count cells). `labels` name the chevrons. */
function Stepper({ value, onStep, canDown, canUp, labels, title, style }: {
  value: number
  onStep: (delta: -1 | 1) => void
  canDown: boolean
  canUp: boolean
  labels: [string, string]
  title?: string
  style?: CSSProperties
}) {
  const chevron = (delta: -1 | 1, enabled: boolean) => (
    <button onClick={() => onStep(delta)} disabled={!enabled} title={labels[delta < 0 ? 0 : 1]} aria-label={labels[delta < 0 ? 0 : 1]}
      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex', color: 'var(--muted)', lineHeight: 1, opacity: enabled ? 1 : 0.3 }}>
      <Icon name={delta < 0 ? 'chevron-down' : 'chevron-up'} size={10} /></button>
  )
  return (
    <span style={{ ...mutedCell, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }} onClick={e => e.stopPropagation()}>
      {chevron(-1, canDown)}
      <span title={title} style={{ minWidth: 14, textAlign: 'center', ...style }}>{value}</span>
      {chevron(1, canUp)}
    </span>
  )
}

/** The level cell: the level between chevrons, colored when it differs from its base (`title` says how). */
export function LevelStepper({ level, adjusted, title, onStep, canDown = true, canUp = true }: {
  level: number
  adjusted: boolean
  title?: string
  onStep: (delta: -1 | 1) => void
  canDown?: boolean
  canUp?: boolean
}) {
  return <Stepper value={level} onStep={onStep} canDown={canDown} canUp={canUp} labels={['Lower level', 'Raise level']} title={title}
    style={adjusted ? { color: LEVEL_ADJUST_COLOR, fontWeight: 600 } : undefined} />
}

/** The count cell: how many of this row, between chevrons (at least 1). */
export function CountStepper({ count, onChange }: { count: number; onChange: (count: number) => void }) {
  return <Stepper value={count} onStep={d => onChange(Math.max(1, count + d))} canDown={count > 1} canUp labels={['One fewer', 'One more']}
    style={{ color: 'var(--text)' }} />
}

/** A number that can't change (a trap's or an item's level, a challenge's complexity as its count), centered where a stepper's sits. */
export function PlainNumber({ value, title }: { value: number | undefined; title?: string }) {
  return <span title={title} style={{ ...mutedCell, textAlign: 'center' }}>{value}</span>
}

/** The row's remove button. */
export function RemoveButton({ onClick, label = 'Remove from encounter' }: { onClick: () => void; label?: string }) {
  return (
    <button onClick={e => { e.stopPropagation(); onClick() }} title={label} aria-label={label}
      style={{ color: 'var(--muted)', padding: '0 4px', lineHeight: 1, cursor: 'pointer', background: 'transparent', border: 'none', display: 'inline-flex' }}><Icon name="x" /></button>
  )
}
