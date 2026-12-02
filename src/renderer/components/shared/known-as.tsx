// Alternate names on the DM side (@common/known-as): the real name first, then what players call them, muted and
// italic, while it is hidden from them; and the reveal, one eye / eye-off toggle drawn the same everywhere (its icon the state:
// eye-off while the name is hidden from players: click reveals, click again hides).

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

/**
 * The reveal toggle: only for something with a known-as name. Drawn as every reveal is (places too, 2026-12-01): the
 * icon shows the state (`eye` shown, `eye-off` hidden), no pressed tint, the state in its label and tooltip.
 * `className`: its neighbours' icon button class. `reserve`: without a known-as name its slot stays, unseen (a title bar
 * of `.sb-icon-btn`s, whose icons keep their places).
 */
export function RevealButton({ of: x, onToggle, className, style, reserve }: { of: KnownAs; onToggle: (revealed: boolean) => void; className?: string; style?: React.CSSProperties; reserve?: boolean }) {
  const k = x.knownAs?.trim()
  if (!k) return reserve ? <span className="sb-icon-btn reveal-name-slot" aria-hidden="true" style={{ ...style, visibility: 'hidden' }}><Icon name="eye" /></span> : null
  const hidden = !x.nameRevealed
  const label = hidden ? `Name hidden (known as ${k})` : 'Name shown'
  return (
    <button className={`reveal-name${className ? ' ' + className : ''}`} aria-label={label} style={style} title={label}
      onClick={e => { e.stopPropagation(); onToggle(hidden) }}><Icon name={hidden ? 'eye-off' : 'eye'} /></button>
  )
}
