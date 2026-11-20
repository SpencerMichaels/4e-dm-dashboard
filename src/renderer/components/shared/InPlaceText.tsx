// A short text (a name, a key) edited where it is by double click: it becomes editable in place with no box (a faint
// tint, location-map.css `.in-place-text`), Enter keeps it, Esc puts it back, clicking away keeps it.
// Starting to edit moves nothing: fixed text around the edited value (a Part's "Part 2: ", a key's map letter, a
// warning icon) is `prefix` / `suffix`, drawn outside the editable span in both states, and while the edited text is
// empty its `ghost` (what showed in its place) shows faintly, so the text after it stays where it was.

import { useEffect, useRef, useState } from 'react'

type Fixed = React.ReactNode | ((editing: boolean) => React.ReactNode)

export function InPlaceText({ value, shown, prefix, suffix, ghost, onCommit, autoEdit, commitUnchanged, onEditEnd, className, title, placeholder, style, label }: {
  /** The text editing starts from. */
  value: string
  /** What shows while not editing (default `value`, or `placeholder` when empty). */
  shown?: React.ReactNode
  /** Fixed text before the value, not edited ("Part 2: "), shown while editing too; a function gets whether it is. */
  prefix?: Fixed
  /** Fixed text after the value, shown while editing too. */
  suffix?: Fixed
  /** Shown faintly while the edited text is empty (default `placeholder`), so nothing after it moves. */
  ghost?: string
  /** The edited text, trimmed; not called when unchanged or put back. */
  onCommit: (text: string) => void
  /** Start editing at once, all of it selected (a new place's name). */
  autoEdit?: boolean
  /** Enter (or clicking away) keeps the text even when unchanged (a new value offered with a default). */
  commitUnchanged?: boolean
  /** Editing ended, kept or not. */
  onEditEnd?: () => void
  className?: string
  title?: string
  placeholder?: string
  style?: React.CSSProperties
  /** Its accessible name while editing ("Name"). */
  label: string
}) {
  const [editing, setEditing] = useState(!!autoEdit)
  const ref = useRef<HTMLSpanElement>(null)
  const cancelled = useRef(false)
  // React doesn't manage the editable text: it is set once and read back when editing ends.
  useEffect(() => {
    const el = ref.current
    if (!editing || !el) return
    el.textContent = value
    el.focus()
    // In its own window (a popped-out pane's, or the DM window's).
    const range = el.ownerDocument.createRange()
    range.selectNodeContents(el)
    const sel = el.ownerDocument.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }, [editing])
  const end = () => {
    if (!ref.current) return
    const text = (ref.current?.textContent ?? '').replace(/\s+/g, ' ').trim()
    ref.current = null
    setEditing(false)
    if (!cancelled.current && (commitUnchanged || text !== value.trim())) onCommit(text)
    cancelled.current = false
    onEditEnd?.()
  }
  const fixed = prefix !== undefined || suffix !== undefined
  const before = typeof prefix === 'function' ? prefix(editing) : prefix
  const after = typeof suffix === 'function' ? suffix(editing) : suffix
  const ghostText = ghost ?? placeholder
  const editor = (
    <span key="editing" ref={ref} className={`in-place-text${!fixed && className ? ' ' + className : ''}`} contentEditable="plaintext-only" role="textbox" aria-label={label}
      data-ghost={ghostText || undefined}
      suppressContentEditableWarning spellCheck={false} style={fixed ? undefined : style}
      onBlur={end} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Enter') { e.preventDefault(); end() }
        if (e.key === 'Escape') { e.preventDefault(); cancelled.current = true; end() }
      }} />
  )
  const text = shown ?? (value || <span style={{ color: 'var(--muted)', fontStyle: 'italic' }}>{placeholder}</span>)
  const start = (e: React.MouseEvent) => { e.stopPropagation(); setEditing(true) }
  // With fixed text: one span holding it and the value, the same in both states, so only the value's span changes.
  if (fixed) return (
    <span className={className} title={editing ? undefined : title} style={style} onDoubleClick={editing ? undefined : start}>
      {before != null && before !== false && <span className="in-place-fixed">{before}</span>}
      {editing ? editor : <span key="shown" className="in-place-shown">{text}</span>}
      {after != null && after !== false && <span className="in-place-fixed">{after}</span>}
    </span>
  )
  if (editing) return editor
  return (
    <span key="shown" className={className} title={title} style={style} onDoubleClick={start}>
      {text}
    </span>
  )
}
