import { syntaxTree } from '@codemirror/language'
import {
  EditorSelection,
  StateEffect,
  StateField,
  type EditorState,
  type StateCommand,
} from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'

import { openCard } from './card-state'
import { textFrom } from './live'
import { partsOf } from './lines'

/**
 * Writing next to marks that are not seen. The rule: what happens is what would happen
 * if they were not there.
 */
const INLINE = new Set([
  'StrongEmphasis',
  'Emphasis',
  'Strikethrough',
  'Highlight',
  'InlineCode',
])
const MARK = new Set(['EmphasisMark', 'StrikethroughMark', 'HighlightMark', 'CodeMark'])

/** The marks that end at this place, and what they belong to, from the outside in. */
function marksBefore(state: EditorState, at: number): { at: number; closed: SyntaxNode[] } {
  const closed: SyntaxNode[] = []
  for (;;) {
    const mark = syntaxTree(state).resolveInner(at, -1)
    const parent = mark.parent
    if (!MARK.has(mark.name) || mark.to !== at || !parent || !INLINE.has(parent.name)) break
    if (mark.from !== parent.from) closed.push(parent)
    at = mark.from
  }
  return { at, closed }
}

/** Backspace after a hidden mark: the letter before it goes, and the mark stays. */
export const erasePastMarks: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection
  if (!main.empty || state.readOnly) return false
  const { at, closed } = marksBefore(state, main.head)
  if (at === main.head) {
    const link = syntaxTree(state).resolveInner(at, -1)
    const node = link.name === 'WikiLink' ? link : link.name === 'LinkMark' ? link.parent : null
    if (!node || node.to !== at || !['WikiLink', 'Link'].includes(node.name)) return false
    if (node.name === 'Link' && !node.getChild('URL')) return false
    // A link is let go of before its words are touched.
    const text = state.sliceDoc(node.from, node.to)
    const words =
      node.name === 'WikiLink'
        ? text.slice(2, -2).split(/[|/]/).at(-1)!
        : /^\[([^\]]*)\]/.exec(text)![1]!
    dispatch(
      state.update({
        changes: { from: node.from, to: node.to, insert: words },
        selection: { anchor: node.from + words.length },
        userEvent: 'delete.backward',
      }),
    )
    return true
  }
  // Its last letter: it goes whole, or its marks would be left with nothing in them.
  const outer = closed[0]
  const inner = closed.at(-1)
  if (outer && inner) {
    const open = inner.firstChild!
    if (at - open.to <= 1) {
      dispatch(
        state.update({
          changes: { from: outer.from, to: outer.to },
          userEvent: 'delete.backward',
        }),
      )
      return true
    }
  }
  // Right after them, as if they were not there: whatever Backspace does from here.
  dispatch(state.update({ selection: { anchor: at } }))
  return false
}

/**
 * `**hola` and a space: Markdown has no bold that ends in a space, so the space goes out
 * and comes back in with the next letter. Seen from outside, one simply goes on in bold.
 */
const waiting = StateEffect.define<string>()
const waitField = StateField.define<{ at: number; marks: string } | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects)
      if (effect.is(waiting)) return { at: tr.newSelection.main.head, marks: effect.value }
    return tr.docChanged || tr.selection ? null : value
  },
})

const goOn = EditorView.inputHandler.of((view, from, to, text) => {
  const { state } = view
  if (from !== to || view.composing || state.selection.ranges.length > 1) return false
  const wait = state.field(waitField)
  if (wait && wait.at === from && /^\S/.test(text)) {
    const start = from - 1 - wait.marks.length
    view.dispatch({
      changes: { from: start, to: from, insert: ` ${text}${wait.marks}` },
      selection: { anchor: start + 1 + text.length },
      userEvent: 'input.type',
    })
    return true
  }
  if (text !== ' ') return false
  // The marks that close right here.
  let end = from
  for (;;) {
    const mark = syntaxTree(state).resolveInner(end, 1)
    const parent = mark.parent
    if (!MARK.has(mark.name) || mark.from !== end || mark.to !== parent?.to) break
    if (!INLINE.has(parent.name) || parent.name === 'InlineCode') break
    end = mark.to
  }
  if (end === from) return false
  view.dispatch({
    changes: { from: end, insert: ' ' },
    selection: { anchor: end + 1 },
    effects: waiting.of(state.sliceDoc(from, end)),
    userEvent: 'input.type',
  })
  return true
})

/** Enter where Markdown would do something nobody asked for. */
export const enterLine: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection
  if (!main.empty || state.readOnly) return false
  const line = state.doc.lineAt(main.head)
  const { heading, indent, quote, list } = partsOf(line.text)
  // Before a title: a line above it, and the title stays a title.
  if (heading && main.head === textFrom(state, line) && line.to > main.head) {
    const from = line.from + indent.length + quote.length
    dispatch(
      state.update({
        changes: { from, insert: `\n${quote}` },
        selection: EditorSelection.cursor(main.head + 1 + quote.length),
        scrollIntoView: true,
        userEvent: 'input',
      }),
    )
    return true
  }
  // Out of a list: without a line in between, what follows would still be its last item.
  const above = line.number > 1 ? state.doc.line(line.number - 1) : null
  if (list && !indent && !quote && line.length === list.length && above?.text.trim()) {
    dispatch(
      state.update({
        changes: { from: line.from, to: line.to, insert: '\n' },
        selection: { anchor: line.from + 1 },
        scrollIntoView: true,
        userEvent: 'input',
      }),
    )
    return true
  }
  // `$$`: a formula to write, already closed.
  if (line.text.trim() === '$$' && main.head === line.to) {
    const after = line.number < state.doc.lines ? state.doc.line(line.number + 1).text : ''
    if (after.trim() !== '') return false
    dispatch(
      state.update({
        changes: { from: line.to, insert: `\n\n$$${line.to === state.doc.length ? '\n' : ''}` },
        effects: openCard.of(line.from),
        userEvent: 'input',
      }),
    )
    return true
  }
  // After a fence that opens: the one that closes it.
  if (/^```[\w+-]*$/.test(line.text.trim()) && main.head === line.to) {
    const node = syntaxTree(state).resolveInner(line.from, 1)
    const fence = node.name === 'FencedCode' ? node : node.parent
    const opens = fence?.name === 'FencedCode' && fence.from >= line.from
    const closed = fence?.lastChild?.name === 'CodeMark' && fence.lastChild.from > line.to
    if (!opens || closed) return false
    dispatch(
      state.update({
        changes: { from: line.to, insert: '\n\n```' },
        selection: { anchor: line.to + 1 },
        scrollIntoView: true,
        userEvent: 'input',
      }),
    )
    return true
  }
  return false
}

/** Backspace under a rule: the rule goes. It cannot be told apart from the line it is. */
export const eraseRule: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection
  const line = state.doc.lineAt(main.head)
  if (!main.empty || main.head !== line.from || line.number === 1) return false
  const above = state.doc.line(line.number - 1)
  const node = syntaxTree(state).resolveInner(above.from, 1)
  if (node.name !== 'HorizontalRule') return false
  dispatch(state.update({ changes: { from: above.from, to: line.from }, userEvent: 'delete' }))
  return true
}

export const typing = [waitField, goOn]
