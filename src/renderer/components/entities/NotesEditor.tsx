// A note edited as formatted text and stored as Markdown (TipTap): headings, bold, italics, lists, quotes, code, and
// entity links (`@` to link a location, an encounter, a creature…; EntityLink). Read only, it is how the note shows,
// so a note has one renderer either way. Not spellchecked: fantasy names aren't misspellings. Web links are not
// supported (a `[text](https://…)` reads as its text).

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
      // No web links (a click would leave the app) and no underline (Markdown has none).
      StarterKit.configure({ link: false, underline: false }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
      Markdown,
      EntityLink,
      EntitySuggest,
    ],
    content: value,
    contentType: 'markdown',
    editable,
    editorProps: { attributes: { class: 'notes-prose', spellcheck: 'false', 'aria-label': label, role: 'textbox', 'aria-multiline': 'true' } },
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
