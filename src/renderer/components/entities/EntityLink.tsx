// A link to an entity in a note: an inline node holding its kind, id and the name it had when linked. In Markdown it
// is a plain link, `[Name](kind:id)` (readable on disk; a link to an unknown kind stays text). It shows the entity's
// name now (a rename shows at once; a link to a deleted one says so), opens it on click (Ctrl or Cmd click while
// editing, where a click selects it), and shows the kind's hover card after a moment.

import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { entityKind, type EntityKind } from './entity-kinds'
import { missingName } from '../shared/missing'
import { usePopupPlace, type Anchor } from '../shared/popup-place'
import { useOpenEntity } from './entity-open'
import { RefName } from './place-ref'
import { placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'

/** `kind:id`, the target of an entity link. */
const TARGET = /^([a-z][a-z-]*):(.+)$/

/** An entity link as plain text, as it reads. */
export function linkText({ kind, id, label }: { kind: string; id: string; label: string }): string {
  if (kind === 'location') {
    const locations = useAdventureStore.getState().locations
    const place = locations.find(l => l.id === id)
    if (place) return placeLabel(place, locations, place.name)
  }
  return entityKind(kind)?.nameNow(id) ?? label ?? ''
}

/** A Markdown link's text, with the characters that would end it escaped. */
const escapeText = (s: string) => s.replace(/([\\[\]])/g, '\\$1')

export const EntityLink = Node.create({
  name: 'entityLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  // Ahead of any link handling, so `kind:id` links become entity links.
  priority: 1001,

  addAttributes() {
    return {
      kind: { default: null, renderHTML: () => ({}) },
      id: { default: null, renderHTML: () => ({}) },
      label: { default: '', renderHTML: () => ({}) },
    }
  },

  parseHTML() {
    return [{
      tag: 'a[data-entity-kind]',
      getAttrs: el => ({ kind: el.getAttribute('data-entity-kind'), id: el.getAttribute('data-entity-id'), label: el.textContent ?? '' }),
    }]
  },

  renderHTML({ node }) {
    const { kind, id, label } = node.attrs
    return ['a', { 'data-entity-kind': kind, 'data-entity-id': id, href: `${kind}:${id}` }, label]
  },

  markdownTokenName: 'link',
  parseMarkdown: (token, helpers) => {
    const m = TARGET.exec(token.href ?? '')
    if (m && entityKind(m[1])) return { type: 'entityLink', attrs: { kind: m[1], id: decodeURIComponent(m[2]), label: token.text ?? '' } }
    // Any other link is a web link (the Link mark, as its own handler would make it): inline links get only the first
    // handler for their token, which is this one.
    return helpers.applyMark('link', helpers.parseInline(token.tokens || []), { href: token.href, title: token.title || null })
  },
  // Saved under its name now, when known (so the file reads right after a rename).
  renderMarkdown: (node) => {
    const { kind, id, label } = node.attrs ?? {}
    const name = entityKind(kind)?.nameNow(id) ?? label ?? ''
    return `[${escapeText(name)}](${kind}:${encodeURIComponent(id)})`
  },

  // Its plain text, for copying and the editor's text: as it reads, a place "Sitting Room (A8)", anything else its name
  // now (the saved name for a missing one). Without it a copied note lost every link's words.
  renderText: ({ node }) => linkText(node.attrs as { kind: string; id: string; label: string }),

  addNodeView() {
    return ReactNodeViewRenderer(EntityLinkView)
  },
})

function EntityLinkView({ node, editor }: NodeViewProps) {
  const { kind: key, id, label } = node.attrs as { kind: string; id: string; label: string }
  const kind = entityKind(key)
  return (
    <NodeViewWrapper as="span" className="entity-link-wrap">
      {kind ? <EntityChip key={`${key}:${id}`} kind={kind} id={id} label={label} editable={() => editor.isEditable} />
        : <span className="entity-link missing">{label}</span>}
    </NodeViewWrapper>
  )
}

/** A link to an entity outside a note ("NPCs here"): its name now, its hover card, and a click opening it. */
export function EntityChip({ kind, id, label, editable }: { kind: EntityKind; id: string; label: string; editable: () => boolean }) {
  const info = kind.useInfo(id)
  const open = useOpenEntity()
  const ref = useRef<HTMLAnchorElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [card, setCard] = useState<DOMRect | null>(null)
  const missing = info === null
  const name = info?.name ?? (missing ? missingName(kind.label) : label)
  const Card = kind.Card
  const show = () => { if (Card && info) timer.current = window.setTimeout(() => setCard(ref.current?.getBoundingClientRect() ?? null), 300) }
  const hide = () => { window.clearTimeout(timer.current); setCard(null) }
  return <>
    <a ref={ref} className={`entity-link${missing ? ' missing' : ''}`} href={`${kind.key}:${id}`} data-entity-kind={kind.key} data-entity-id={id}
      onMouseEnter={show} onMouseLeave={hide}
      onClick={e => {
        e.preventDefault()
        if (missing || (editable() && !e.ctrlKey && !e.metaKey)) return
        hide()
        open(kind.key, id)
      }}>{missing ? name : <RefName name={name} refKey={info?.refKey} />}</a>
    {card && Card && info && createPortal(
      <HoverCard anchor={card}>
        <div className="sb-header"><span className="sb-name"><RefName name={info.name} refKey={info.refKey} /></span><span style={{ fontWeight: 'normal' }}>{kind.label[0].toUpperCase() + kind.label.slice(1)}</span></div>
        <Card info={info} />
      </HoverCard>,
      // In the link's own window (a popped-out pane's, or the DM window's).
      ref.current?.ownerDocument.body ?? document.body)}
  </>
}

/** An entity link's hover card: under the link, kept inside the window (popup-place.ts). */
/** `beside`: next to the anchor instead of under it (for a row as wide as its panel). */
export function HoverCard({ anchor, beside, children }: { anchor: Anchor; beside?: boolean; children: React.ReactNode }) {
  const place = usePopupPlace<HTMLDivElement>(anchor, beside)
  return <div ref={place.ref} className="stat-block-4e entity-card" role="tooltip" style={place.style}>{children}</div>
}
