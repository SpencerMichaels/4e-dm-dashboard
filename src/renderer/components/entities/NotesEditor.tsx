// A note edited as formatted text and stored as Markdown (TipTap): headings, bold, italics, lists, quotes, code, and
// entity links (`@` to link a location, an encounter, a creature…; EntityLink) and web links (Ctrl+K). Read only, it is
// how the note shows, so a note has one renderer either way. Not spellchecked: fantasy names aren't misspellings.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Extension, type Editor } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Markdown } from '@tiptap/markdown'
import { EntityLink } from './EntityLink'
import { EntitySuggest } from './entity-suggest'
import { usePopupPlace, type Anchor } from '../shared/popup-place'
import './notes.css'

/** A web page's address: http or https (no mail, file or script links). */
const isWebAddress = (url: string) => /^https?:\/\/\S+$/i.test(url)

export function NotesEditor({ value, onChange, editable, placeholder, label, className, style }: {
  value: string
  onChange: (markdown: string) => void
  editable: boolean
  placeholder?: string
  /** Its accessible name ("Description"). */
  label: string
  className?: string
  style?: React.CSSProperties
}) {
  // What this editor last saved: a value that differs came from elsewhere (another window, an agent) and replaces it.
  const lastSaved = useRef(value)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  // Ctrl+K's link box: where it sits (under the selection) and the address it starts with.
  const [linkBox, setLinkBox] = useState<{ anchor: Anchor; href: string } | null>(null)
  const openLinkBox = useRef<(editor: Editor) => boolean>(() => false)
  openLinkBox.current = editor => {
    if (!editor.isEditable) return false
    const at = editor.view.coordsAtPos(editor.state.selection.from)
    const current = editor.getAttributes('link').href as string | undefined
    setLinkBox({ anchor: { left: at.left, top: at.top, bottom: at.bottom }, href: current ?? '' })
    // Not in a link already: a web address on the clipboard starts it.
    if (!current) void navigator.clipboard?.readText().then(text => {
      const address = text.trim()
      if (isWebAddress(address)) setLinkBox(box => box && !box.href ? { ...box, href: address } : box)
    }).catch(() => {})
    return true
  }
  const editor = useEditor({
    extensions: [
      // Web links (the 4e wiki) open in the system browser (main sends them there); Ctrl+K adds one, as do typing
      // [text](https://…) and typing or pasting an address. No underline: Markdown has none.
      StarterKit.configure({
        underline: false,
        link: {
          openOnClick: false, markdownLinks: true, autolink: true, linkOnPaste: true, defaultProtocol: 'https',
          isAllowedUri: (url, { defaultValidate }) => isWebAddress(url) && defaultValidate(url),
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer', class: 'web-link' },
        },
      }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
      Extension.create({ name: 'linkShortcut', addKeyboardShortcuts() { return { 'Mod-k': () => openLinkBox.current(this.editor) } } }),
      Markdown,
      EntityLink,
      EntitySuggest,
    ],
    content: value,
    contentType: 'markdown',
    editable,
    editorProps: {
      attributes: { class: 'notes-prose', spellcheck: 'false', 'aria-label': label, role: 'textbox', 'aria-multiline': 'true' },
      handleDOMEvents: {
        // A web link opens on click while reading, on Ctrl or Cmd click while editing (a click there places the caret).
        click: (view, event) => {
          const a = (event.target as HTMLElement).closest?.('a.web-link[href]') as HTMLAnchorElement | null
          if (!a) return false
          event.preventDefault()
          if (!view.editable || event.ctrlKey || event.metaKey) window.open(a.href, '_blank')
          return true
        },
      },
    },
    onUpdate: ({ editor }) => {
      const markdown = editor.getMarkdown()
      lastSaved.current = markdown
      onChangeRef.current(markdown)
    },
  }, [])
  // Not an edit: switching between reading and editing saves nothing.
  useEffect(() => { editor?.setEditable(editable, false) }, [editor, editable])
  useEffect(() => {
    if (!editor || value === lastSaved.current) return
    lastSaved.current = value
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
  }, [editor, value])
  return <>
    <EditorContent editor={editor} className={`notes-editor${editable ? ' editing' : ''}${className ? ' ' + className : ''}`} style={style} />
    {linkBox && editor && <LinkBox doc={editor.view.dom.ownerDocument} {...linkBox} onClose={() => { setLinkBox(null); editor.commands.focus() }}
      onApply={href => { applyLink(editor, href); setLinkBox(null) }} />}
  </>
}

/**
 * Ctrl+K's result: a web address links the selection (or, with none, is inserted as its own link); an empty one unlinks
 * the link the caret is in. An address without a scheme gets https://; anything but a web page is refused.
 */
function applyLink(editor: Editor, address: string) {
  const chain = editor.chain().focus().extendMarkRange('link')
  const typed = address.trim()
  if (!typed) { chain.unsetLink().run(); return }
  const href = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`
  if (!isWebAddress(href)) { editor.commands.focus(); return }
  if (editor.state.selection.empty && !editor.isActive('link')) chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
  else chain.setLink({ href }).run()
}

/** The link box under the selection: Enter applies, Escape or leaving it cancels. */
function LinkBox({ doc, anchor, href, onApply, onClose }: { doc: Document; anchor: Anchor; href: string; onApply: (href: string) => void; onClose: () => void }) {
  const place = usePopupPlace<HTMLDivElement>(anchor)
  const [value, setValue] = useState(href)
  // The clipboard's address arrives a moment later; it fills the box unless something was typed.
  useEffect(() => setValue(v => v || href), [href])
  return createPortal(
    <div ref={place.ref} className="stat-block-4e link-box" style={place.style}>
      <input autoFocus className="ghost" value={value} onChange={e => setValue(e.target.value)} placeholder="https://…" aria-label="Link address"
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); onApply(value) }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
        }}
        onBlur={onClose} />
      <div className="link-box-hint">Enter to link · empty to unlink · Esc to cancel</div>
    </div>,
    // In the note's own window (a popped-out pane's, or the DM window's).
    doc.body)
}
