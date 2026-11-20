// A short text (a name, a key) edited where it is by double click: it becomes editable in place with no box (a faint
// tint, location-map.css `.in-place-text`), Enter keeps it, Esc puts it back, clicking away keeps it.

import { useEffect, useRef, useState } from 'react'

export function InPlaceText({ value, shown, onCommit, autoEdit, commitUnchanged, onEditEnd, className, title, placeholder, style, label }: {
  /** The text editing starts from. */
  value: string
  /** What shows while not editing (default `value`, or `placeholder` when empty). */
  shown?: React.ReactNode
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
  if (editing) return (
    <span key="editing" ref={ref} className={`in-place-text${className ? ' ' + className : ''}`} contentEditable="plaintext-only" role="textbox" aria-label={label}
      suppressContentEditableWarning spellCheck={false} style={style}
      onBlur={end} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Enter') { e.preventDefault(); end() }
        if (e.key === 'Escape') { e.preventDefault(); cancelled.current = true; end() }
      }} />
  )
  return (
    <span key="shown" className={className} title={title} style={style}
      onDoubleClick={e => { e.stopPropagation(); setEditing(true) }}>
      {shown ?? (value || <span style={{ color: 'var(--muted)', fontStyle: 'italic' }}>{placeholder}</span>)}
    </span>
  )
}
