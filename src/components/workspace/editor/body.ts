import {
  EditorSelection,
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type TransactionSpec,
} from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'

import { bodyStart } from './lines'

/**
 * The top of the file that the head of the page already shows: its properties, and a
 * first title that repeats the file's name. It stays in the document, out of sight and
 * out of reach of the cursor.
 */

/** The top of the file was written by something other than typing: look at it again. */
export const topChanged = StateEffect.define<null>()

/** Changes the head makes. The only ones allowed up there. */
export const HEAD_EDIT = 'input.head'

class Nothing extends WidgetType {
  override eq() {
    return true
  }
  toDOM() {
    const nothing = document.createElement('div')
    nothing.className = 'md-top'
    return nothing
  }
  override get estimatedHeight() {
    return 0
  }
}
const nothing = new Nothing()

const bodyField = StateField.define<{ title: string; start: number }>({
  create: () => ({ title: '', start: 0 }),
  update(value, tr) {
    if (!tr.docChanged && !tr.effects.some((e) => e.is(topChanged))) return value
    let touched = tr.effects.some((e) => e.is(topChanged))
    // Undoing something the head did brings it back without its effect.
    if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) touched = true
    if (!touched) tr.changes.iterChangedRanges((from) => (touched ||= from < value.start))
    const start = touched
      ? bodyStart(tr.newDoc, value.title)
      : tr.changes.mapPos(value.start, -1)
    return start === value.start ? value : { ...value, start }
  },
  provide: (field) =>
    EditorView.decorations.from(field, ({ start }) =>
      start === 0
        ? Decoration.none
        : Decoration.set(
            Decoration.replace({ widget: nothing, block: true }).range(0, start - 1),
          ),
    ),
})

/** Where the text of the note starts, as it is drawn. */
export const bodyFrom = (state: EditorState) => state.field(bodyField, false)?.start ?? 0

export function hiddenTop(title: string): Extension {
  return [
    bodyField.init((state) => ({ title, start: bodyStart(state.doc, title) })),
    // Select everything, jump to the start, a search that lands up there: it is the text's.
    EditorState.transactionFilter.of((tr) => {
      if (!tr.selection && !tr.docChanged) return tr
      const start = tr.state.field(bodyField).start
      if (start === 0 || tr.newSelection.ranges.every((r) => r.from >= start)) return tr
      const clamp = (at: number) => Math.max(start, at)
      const inside: TransactionSpec = {
        selection: EditorSelection.create(
          tr.newSelection.ranges.map((r) =>
            EditorSelection.range(clamp(r.anchor), clamp(r.head)),
          ),
          tr.newSelection.mainIndex,
        ),
        sequential: true,
      }
      return [tr, inside]
    }),
    EditorState.changeFilter.of((tr) => {
      const { start } = tr.startState.field(bodyField)
      const typed = tr.isUserEvent('input') || tr.isUserEvent('delete')
      if (start === 0 || !typed || tr.isUserEvent(HEAD_EDIT)) return true
      return [0, start]
    }),
  ]
}
