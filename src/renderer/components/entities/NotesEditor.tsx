// A note edited as formatted text and stored as Markdown (TipTap): headings, bold, italics, lists, quotes, code, and
// entity links (`@` to link a location, an encounter, a creature…; EntityLink) and web links. Read only, it is how the
// note shows, so a note has one renderer either way. Not spellchecked: fantasy names aren't misspellings.

import { useEffect, useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Markdown } from '@tiptap/markdown'
import { EntityLink } from './EntityLink'
import { EntitySuggest } from './entity-suggest'
import './notes.css'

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
  const editor = useEditor({
    extensions: [
      // Web links (the 4e wiki) open in the system browser (main sends them there); typing [text](https://…) makes one,
      // as do typing or pasting a URL. No underline: Markdown has none.
      StarterKit.configure({
        underline: false,
        link: { openOnClick: false, markdownLinks: true, autolink: true, linkOnPaste: true, defaultProtocol: 'https', HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer', class: 'web-link' } },
      }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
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
  useEffect(() => { editor?.setEditable(editable) }, [editor, editable])
  useEffect(() => {
    if (!editor || value === lastSaved.current) return
    lastSaved.current = value
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
  }, [editor, value])
  return <EditorContent editor={editor} className={`notes-editor${editable ? ' editing' : ''}${className ? ' ' + className : ''}`} style={style} />
}
