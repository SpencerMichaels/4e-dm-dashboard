// The location page's menus, in the compendium's menu style (.record-menu): a place's (right click on its pin or row,
// or the context menu key / Shift+F10 on a focused one) and the page's (its ⋯, right click on the banner, or on the
// map's background for its map items). j/k or the arrows move, l or the right arrow opens a submenu, h, the left arrow
// or Esc closes it, Esc closes the menu, a click anywhere else too.

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../shared/Icon'
import { windowOf } from '../shared/host-window'

export interface MenuItem {
  label: React.ReactNode
  icon?: string
  /** A toggle (Secret, One-way): a checkbox in place of its icon; with an icon (Hidden: eye-off), a check after its label. */
  checked?: boolean
  /** A color dot before the label (a PC's). */
  dot?: string
  hint?: string
  title?: string
  danger?: boolean
  /** Shown but not choosable (Hide all with nothing shown). */
  disabled?: boolean
  onSelect?: () => void
  /** Double click on an item with a submenu (Move PCs: all of them). */
  onDoubleClick?: () => void
  submenu?: MenuItem[]
  /** A rule before it. */
  separated?: boolean
  /** An × after it (or Delete while it has focus) removes it from the list (the Pinned menu: unpin); the menu stays open. */
  onRemove?: () => void
  removeLabel?: string
  className?: string
}

/** Moves focus among a menu's own items (not its submenu's). */
function stepFocus(menu: HTMLElement, delta: number) {
  const items = [...menu.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled), :scope > .location-menu-sub > button, :scope > .location-menu-row > button:first-child')]
  const i = items.indexOf(menu.ownerDocument.activeElement as HTMLButtonElement)
  items[(i + delta + items.length) % items.length]?.focus()
}

function MenuList({ items, onClose, sub, style, className, label }: {
  items: MenuItem[]
  onClose: () => void
  /** A submenu: h, the left arrow and Esc go back to its parent item. */
  sub?: { onBack: () => void }
  style?: React.CSSProperties
  className?: string
  label?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [left, setLeft] = useState(false)
  const first = () => ref.current?.querySelector<HTMLButtonElement>(':scope > button:not(:disabled), :scope > .location-menu-sub > button, :scope > .location-menu-row > button:first-child')
  useEffect(() => { first()?.focus() }, [])
  // A submenu that would leave the window opens to the left.
  useLayoutEffect(() => { if (sub && ref.current && ref.current.getBoundingClientRect().right > windowOf(ref.current).innerWidth) setLeft(true) }, [])
  const openSub = (i: number) => setOpen(i)
  return (
    <div ref={ref} role="menu" aria-label={label} className={`record-menu location-menu${left ? ' left' : ''}${className ? ' ' + className : ''}`} style={style}
      onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => {
        if ((e.target as HTMLElement).closest('[role="menu"]') !== ref.current) return
        e.stopPropagation()
        if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); stepFocus(ref.current!, 1) }
        else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); stepFocus(ref.current!, -1) }
        else if (e.key === 'Delete') {
          // An item with an ×: Delete removes it, focus going to the next.
          const i = Number((e.target as HTMLElement).dataset.index)
          if (items[i]?.onRemove) {
            e.preventDefault()
            items[i].onRemove!()
            const menu = ref.current!
            requestAnimationFrame(() => (menu.querySelector<HTMLButtonElement>(`[data-index="${i}"]`) ?? first())?.focus())
          }
        }
        else if (e.key === 'ArrowRight' || e.key === 'l') {
          const i = Number((e.target as HTMLElement).dataset.index)
          if (items[i]?.submenu) { e.preventDefault(); openSub(i) }
        } else if (sub && (e.key === 'ArrowLeft' || e.key === 'h' || e.key === 'Escape')) { e.preventDefault(); sub.onBack() }
        else if (e.key === 'Escape') { e.preventDefault(); onClose() }
      }}>
      {items.map((item, i) => {
        const button = (
          <button role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={item.checked} data-index={i} title={item.title} className={`${item.danger ? 'danger' : 'neutral'}${item.className ? ' ' + item.className : ''}`}
            disabled={item.disabled} aria-haspopup={item.submenu ? 'menu' : undefined} aria-expanded={item.submenu ? open === i : undefined}
            onClick={() => { if (item.submenu) { openSub(i); return } onClose(); item.onSelect?.() }}
            onDoubleClick={item.onDoubleClick && (() => { onClose(); item.onDoubleClick!() })}>
            {item.checked !== undefined && !item.icon ? <Icon name={item.checked ? 'square-check' : 'square'} /> : item.icon && <Icon name={item.icon} />}
            {item.dot && <span className="location-menu-dot" style={{ background: item.dot }} />}
            <span>{item.label}</span>
            {item.hint && <span className="location-menu-hint">{item.hint}</span>}
            {item.checked !== undefined && item.icon && <span className="location-menu-hint" style={{ visibility: item.checked ? 'visible' : 'hidden' }}><Icon name="check" label={item.checked ? 'on' : undefined} /></span>}
            {item.submenu && <span className="location-menu-hint"><Icon name="chevron-right" /></span>}
          </button>
        )
        return <Fragment key={i}>
          {item.separated && i > 0 && <hr />}
          {item.onRemove
            ? <div className="location-menu-row">
                {button}
                <button className="location-menu-remove" aria-label={item.removeLabel ?? 'Remove'} title={`${item.removeLabel ?? 'Remove'} (Delete)`} tabIndex={-1}
                  onClick={() => { item.onRemove!(); first()?.focus() }}><Icon name="x" /></button>
              </div>
            : item.submenu
            ? <div className="location-menu-sub" onPointerEnter={() => setOpen(i)} onPointerLeave={() => setOpen(o => o === i ? null : o)}>
                {button}
                {open === i && <MenuList items={item.submenu} onClose={onClose} label={typeof item.label === 'string' ? item.label : undefined}
                  sub={{ onBack: () => { setOpen(null); ref.current?.querySelector<HTMLButtonElement>(`[data-index="${i}"]`)?.focus() } }} />}
              </div>
            : button}
        </Fragment>
      })}
    </div>
  )
}

/** A menu at a point (kept inside the window); closes on a click anywhere else. */
export function Menu({ items, x, y, onClose, label }: { items: MenuItem[]; x: number; y: number; onClose: () => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ left: x, top: y })
  useLayoutEffect(() => {
    const r = ref.current?.firstElementChild?.getBoundingClientRect()
    const win = windowOf(ref.current)
    if (r) setAt({ left: Math.max(4, Math.min(x, win.innerWidth - r.width - 8)), top: Math.max(4, Math.min(y, win.innerHeight - r.height - 8)) })
  }, [x, y])
  useEffect(() => {
    // Its own window's (the DM window's, or a popped-out pane's).
    const win = windowOf(ref.current)
    const close = () => onClose()
    win.addEventListener('mousedown', close)
    return () => win.removeEventListener('mousedown', close)
  }, [onClose])
  return <div ref={ref} style={{ position: 'fixed', left: at.left, top: at.top, zIndex: 1000 }}>
    <MenuList items={items} onClose={onClose} label={label} style={{ position: 'static' }} />
  </div>
}
