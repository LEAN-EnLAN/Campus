import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags } from '@lezer/highlight'

/**
 * CodeMirror's own boxes, out of the way: how a note looks is in styles/note.css, in the
 * tokens of the app, so night, contrast and the accent reach it like the rest.
 *
 * The page scrolls, not the editor: the title above the text goes up with it.
 */
export const noteTheme = EditorView.theme({
  '&': { color: 'inherit', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'visible', fontFamily: 'inherit', lineHeight: 'inherit' },
  // The end of the page is the editor's: what is measured against its own box, like
  // where a menu may open, counts the room the bar takes.
  '.cm-content': { padding: '0 0 var(--note-end)', caretColor: 'var(--c-accent)' },
  '.cm-line': { padding: '0' },
  '.cm-cursor': { borderLeft: '2px solid var(--c-accent)', marginLeft: '-1px' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { background: 'var(--color-selection)' },
})

/** Code in a note, and any file that is not one. */
const code = [
  { tag: tags.keyword, color: 'var(--color-accent-ink)' },
  { tag: tags.string, color: 'var(--color-success-ink)' },
  { tag: tags.comment, color: 'var(--color-ink-muted)', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool], color: 'var(--color-warning)' },
]
export const codeColours = syntaxHighlighting(HighlightStyle.define(code))

/** "Ver Markdown": everything that is written, with what is not words set back. */
export const sourceColours = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.heading, fontWeight: 'var(--font-weight-title)' },
    { tag: tags.strong, fontWeight: 'var(--font-weight-title)' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: tags.link, color: 'var(--color-accent-ink)' },
    { tag: tags.monospace, fontFamily: 'var(--font-mono)' },
    {
      tag: [
        tags.processingInstruction,
        tags.url,
        tags.meta,
        tags.labelName,
        tags.contentSeparator,
      ],
      color: 'var(--color-ink-muted)',
    },
  ]),
)
