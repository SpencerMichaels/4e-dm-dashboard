// The @ picker: typing @ in a note lists entities matching what follows (spaces allowed, for "@Smoke Va"); Up and
// Down move, Enter or Tab or a click inserts an entity link, Escape closes. Placed under the caret, kept inside the
// window (shifted left, or above the caret: popup-place.ts). A name matching
// nothing offers "New NPC: <name>", which makes the NPC and links it.

import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Extension } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { entityKind, searchEntities, type EntityHit } from './entity-kinds'
import { useAdventureStore } from '../../stores/adventure-store'
import { createNpc } from '../npc/npc-data'
import { RefName } from './place-ref'
import { usePopupPlace } from '../shared/popup-place'

/** A new NPC from @ is being made (a second Enter meanwhile makes no second one). */
let creating = false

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
  const place = usePopupPlace<HTMLDivElement>(rect)
  if (!rect) return null
  return (
    <div ref={place.ref} className="stat-block-4e entity-suggest" role="listbox" aria-label="Link to" style={place.style}>
      {items.length === 0
        ? <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>No matches</div>
        : <div className="striped-rows">{items.map((hit, i) => (
          <div key={hit.create ? 'new' : `${hit.kind}:${hit.id}`} role="option" aria-selected={i === selected} className="entity-suggest-row"
            onMouseDown={e => { e.preventDefault(); command(hit) }} onMouseEnter={() => setSelected(i)}
            style={{ background: i === selected ? 'var(--active)' : undefined }}>
            {hit.create
              ? <span className="entity-suggest-name entity-suggest-new">New NPC: {hit.name}</span>
              : <>
                <span className="entity-suggest-name"><RefName name={hit.name} refKey={hit.refKey} /></span>
                <span className="entity-suggest-kind">{entityKind(hit.kind)?.label}{hit.detail ? ` · ${hit.detail}` : ''}</span>
              </>}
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
      // A name matching nothing is offered as a new NPC (in an open adventure).
      items: async ({ query }) => {
        const hits = await searchEntities(query)
        const name = query.trim()
        return hits.length || !name || !useAdventureStore.getState().adventureId ? hits : [{ kind: 'npc', id: '', name, create: true }]
      },
      command: ({ editor, range, props: hit }) => {
        // A new NPC is made first, and linked once the adventure store has it (so the link never reads "Missing").
        if (hit.create) {
          if (creating) return
          creating = true
          void createNpc(hit.name).finally(() => { creating = false }).then(npc => editor.chain().focus().insertContentAt(range, [
            { type: 'entityLink', attrs: { kind: 'npc', id: npc.id, label: npc.name } },
            { type: 'text', text: ' ' },
          ]).run())
          return
        }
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
            // In the note's own window (a popped-out pane's, or the DM window's).
            props.editor.view.dom.ownerDocument.body.appendChild(list.element)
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
