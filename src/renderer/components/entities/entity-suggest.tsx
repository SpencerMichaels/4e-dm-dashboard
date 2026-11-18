// The @ picker: typing @ in a note lists entities matching what follows (spaces allowed, for "@Smoke Va"); Up and
// Down move, Enter or Tab or a click inserts an entity link, Escape closes. Placed under the caret.

import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Extension } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { entityKind, searchEntities, type EntityHit } from './entity-kinds'

interface ListHandle { onKeyDown: (props: SuggestionKeyDownProps) => boolean }

const EntityList = forwardRef<ListHandle, SuggestionProps<EntityHit, EntityHit>>(function EntityList({ items, command, clientRect }, ref) {
  const [selected, setSelected] = useState(0)
  useEffect(() => setSelected(0), [items])
  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (event.key === 'ArrowDown') { setSelected(s => (s + 1) % Math.max(1, items.length)); return true }
      if (event.key === 'ArrowUp') { setSelected(s => (s - 1 + items.length) % Math.max(1, items.length)); return true }
      if ((event.key === 'Enter' || event.key === 'Tab') && items[selected]) { command(items[selected]); return true }
      return false
    },
  }), [items, selected, command])
  const rect = clientRect?.()
  if (!rect) return null
  return (
    <div className="stat-block-4e entity-suggest" role="listbox" aria-label="Link to"
      style={{ position: 'fixed', top: rect.bottom + 4, left: Math.min(rect.left, window.innerWidth - 300) }}>
      {items.length === 0
        ? <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>No matches</div>
        : <div className="striped-rows">{items.map((hit, i) => (
          <div key={`${hit.kind}:${hit.id}`} role="option" aria-selected={i === selected} className="entity-suggest-row"
            onMouseDown={e => { e.preventDefault(); command(hit) }} onMouseEnter={() => setSelected(i)}
            style={{ background: i === selected ? 'var(--active)' : undefined }}>
            <span className="entity-suggest-name">{hit.name}</span>
            <span className="entity-suggest-kind">{entityKind(hit.kind)?.label}{hit.detail ? ` · ${hit.detail}` : ''}</span>
          </div>
        ))}</div>}
    </div>
  )
})

export const EntitySuggest = Extension.create({
  name: 'entitySuggest',
  addProseMirrorPlugins() {
    return [Suggestion<EntityHit, EntityHit>({
      editor: this.editor,
      char: '@',
      allowSpaces: true,
      items: ({ query }) => searchEntities(query),
      command: ({ editor, range, props: hit }) => {
        editor.chain().focus().insertContentAt(range, [
          { type: 'entityLink', attrs: { kind: hit.kind, id: hit.id, label: hit.name } },
          { type: 'text', text: ' ' },
        ]).run()
      },
      render: () => {
        let list: ReactRenderer<ListHandle, SuggestionProps<EntityHit, EntityHit>> | null = null
        const close = () => { list?.destroy(); list?.element.remove(); list = null }
        return {
          onStart: props => {
            list = new ReactRenderer(EntityList, { props, editor: props.editor })
            document.body.appendChild(list.element)
          },
          onUpdate: props => list?.updateProps(props),
          onKeyDown: props => {
            if (props.event.key === 'Escape') { close(); return true }
            return list?.ref?.onKeyDown(props) ?? false
          },
          onExit: close,
        }
      },
    })]
  },
})
