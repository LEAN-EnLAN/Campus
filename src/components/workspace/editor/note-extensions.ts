import { completionKeymap } from '@codemirror/autocomplete'
import {
  defaultKeymap,
  deleteCharBackward,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands'
import { deleteMarkupBackward, insertNewlineContinueMarkup } from '@codemirror/lang-markdown'
import { search, searchKeymap } from '@codemirror/search'
import { EditorState, Prec, type Extension } from '@codemirror/state'
import {
  drawSelection,
  dropCursor,
  EditorView,
  keymap,
  placeholder,
  tooltips,
} from '@codemirror/view'

import { attachments } from './attach'
import { blockView } from './blocks'
import { hiddenTop } from './body'
import { cards } from './cards'
import { runAndOpen, suggestions } from './complete'
import { noteEnv, reading, type NoteEnv } from './env'
import { follow } from './follow'
import {
  insertLink,
  insertMath,
  moveItem,
  setHeading,
  stripMark,
  toggleCodeBlock,
  toggleInline,
  toggleList,
  toggleQuote,
} from './format'
import { noteLanguage } from './grammar'
import { liveView } from './live'
import { noteTheme, sourceColours } from './theme'
import { enterLine, erasePastMarks, eraseRule, typing } from './typing'

export type NoteMode = 'write' | 'read' | 'source'

const formats = keymap.of([
  { key: 'Mod-b', run: toggleInline('bold') },
  { key: 'Mod-i', run: toggleInline('italic') },
  { key: 'Mod-Shift-x', run: toggleInline('strike') },
  { key: 'Mod-Shift-h', run: toggleInline('highlight') },
  { key: 'Mod-Shift-c', run: toggleInline('code') },
  // With nothing chosen to be a link, it is the search of the whole app.
  {
    key: 'Mod-k',
    run: (view) => !view.state.selection.main.empty && runAndOpen(insertLink)(view),
  },
  { key: 'Mod-Shift-m', run: runAndOpen(insertMath) },
  { key: 'Mod-Alt-0', run: setHeading(0) },
  { key: 'Mod-Alt-1', run: setHeading(1) },
  { key: 'Mod-Alt-2', run: setHeading(2) },
  { key: 'Mod-Alt-3', run: setHeading(3) },
  { key: 'Mod-Alt-c', run: toggleCodeBlock },
  { key: 'Mod-Shift-7', run: toggleList('number') },
  { key: 'Mod-Shift-8', run: toggleList('bullet') },
  { key: 'Mod-Shift-9', run: toggleList('task') },
  { key: 'Mod-Shift-.', run: toggleQuote },
  { key: 'Tab', run: moveItem(1), shift: moveItem(-1) },
])

const live = [
  liveView,
  blockView,
  cards,
  typing,
  keymap.of([
    { key: 'Enter', run: enterLine },
    { key: 'Backspace', run: stripMark },
    { key: 'Backspace', run: eraseRule },
    { key: 'Backspace', run: erasePastMarks },
  ]),
]

/** What a note is edited with in each of its three looks. */
export function noteMode(
  mode: NoteMode,
  { env, title, pick }: { env: NoteEnv; title: string; pick: (() => void) | null },
): Extension {
  const read = mode === 'read'
  return [
    noteEnv.of(env),
    reading.of(read),
    mode === 'source' ? sourceColours : [live, hiddenTop(title)],
    read
      ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
      : [suggestions(pick), attachments, placeholder('Escribí acá…')],
  ]
}

/** How much of the end of the page the bar takes, wherever the screen puts it. */
function underBar(view: EditorView): number {
  const page = view.dom.closest('.note-scroll')?.getBoundingClientRect()
  const bar = view.dom.closest('.note')?.querySelector('.note-bar')?.getBoundingClientRect()
  return page && bar ? Math.max(0, page.bottom - bar.top) : 0
}

/** What does not change with the look, nor between a note and any other text. */
export const always: Extension = [
  history(),
  noteTheme,
  EditorView.lineWrapping,
  drawSelection({ cursorBlinkRate: 1100 }),
  dropCursor(),
  search({ top: true }),
  // The bar lies over the end of the page: neither the cursor nor a menu goes under it.
  EditorView.scrollMargins.of((view) => ({ top: 8, bottom: underBar(view) + 24 })),
  tooltips({
    tooltipSpace: (view) => {
      const page = view.dom.closest('.note-scroll') ?? view.scrollDOM
      const { top, left, bottom, right } = page.getBoundingClientRect()
      return { top, left: left + 8, bottom: bottom - underBar(view) - 8, right: right - 8 }
    },
  }),
  EditorView.contentAttributes.of({
    'aria-label': 'Contenido de la nota',
    'aria-multiline': 'true',
    spellcheck: 'true',
    lang: 'es',
  }),
]

export const markdownKeys: Extension = [
  noteLanguage,
  follow,
  formats,
  // After what the marks that are not seen need, and before what any text does.
  Prec.low(
    keymap.of([
      { key: 'Enter', run: insertNewlineContinueMarkup },
      { key: 'Backspace', run: deleteMarkupBackward },
      { key: 'Backspace', run: deleteCharBackward },
    ]),
  ),
]

export const commonKeys: Extension = Prec.lowest(
  keymap.of([
    ...completionKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...defaultKeymap,
    indentWithTab,
  ]),
)
