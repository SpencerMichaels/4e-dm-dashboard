// Alternate names on the DM side (@common/known-as): the real name first, then what players call them, muted and
// italic, while it is hidden from them; and the reveal, one eye-off toggle drawn the same everywhere (pressed while the
// name is hidden from players: click reveals, click again hides).

import { hiddenAs, knownAsTitle, type KnownAs } from '@common/known-as'
import { Icon } from './Icon'

/**
 * The known-as name after a real name while players don't know the real one; nothing once revealed or without one.
 * `reserve`: once revealed it keeps its room, unseen (a list column sized by its rows, which revealing must not move).
 */
export function KnownAsName({ of: x, className, style, reserve }: { of: KnownAs; className?: string; style?: React.CSSProperties; reserve?: boolean }) {
  const k = hiddenAs(x)
  const cls = `known-as${className ? ' ' + className : ''}`
  if (!k) return reserve && x.knownAs?.trim() ? <span className={cls + ' reserved'} aria-hidden="true" style={{ ...style, visibility: 'hidden' }}>{x.knownAs.trim()}</span> : null
  return <span className={cls} title={knownAsTitle(k)} style={style}>{k}</span>
}

/** The reveal toggle: only for something with a known-as name. `className`: its neighbours' icon button class. */
export function RevealButton({ of: x, onToggle, className, style }: { of: KnownAs; onToggle: (revealed: boolean) => void; className?: string; style?: React.CSSProperties }) {
  const k = x.knownAs?.trim()
  if (!k) return null
  const hidden = !x.nameRevealed
  return (
    <button className={`reveal-name${className ? ' ' + className : ''}`} aria-pressed={hidden} aria-label="Name hidden from players" style={style}
      title={hidden ? `Players know them as ${k} (click: reveal the name)` : `Name revealed to players (click: hide it, as ${k})`}
      onClick={e => { e.stopPropagation(); onToggle(hidden) }}><Icon name="eye-off" /></button>
  )
}
