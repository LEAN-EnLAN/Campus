import { syntaxTree } from '@codemirror/language'
import {
  EditorSelection,
  Prec,
  StateField,
  type EditorState,
  type Line,
  type Range,
} from '@codemirror/state'
import { Decoration, EditorView, keymap, type DecorationSet } from '@codemirror/view'
import type { SyntaxNodeRef } from '@lezer/common'

import { readEmbed } from './embed-source'
import { EmbedWidget } from './embeds'
import { reading } from './env'
import { FormulaWidget, texOf } from './formulas'
import { enterCell, TableWidget } from './tables'
import { openCard } from './card-state'

/**
 * What takes the place of whole lines: tables, formulas of their own and the files shown
 * in the note. The cursor goes over each as if it were one letter; how each is changed is
 * its own business.
 */
type Kind = 'table' | 'math' | 'embed'

function kindOf(state: EditorState, node: SyntaxNodeRef): Kind | null {
  const parent = node.node.parent
  if (node.name === 'MathBlock' || node.name === 'Table') {
    if (parent?.name !== 'Document') return null
    if (node.name === 'Table') return 'table'
    // One that was never closed is still being written.
    return /^\$\$[^]*\$\$\s*$/.test(state.sliceDoc(node.from, node.to)) &&
      node.to - node.from >= 4
      ? 'math'
      : null
  }
  if (node.name !== 'WikiEmbed' && node.name !== 'Image') return null
  if (depthOf(node) === null) return null
  const line = state.doc.lineAt(node.from)
  if (line.text.trim().length !== node.to - node.from) return null
  return readEmbed(line.text.trim()) ? 'embed' : null
}

/** How many lists the words of this node are inside of; null inside anything else. */
function depthOf({ node }: SyntaxNodeRef): number | null {
  let up = node.parent
  if (up?.name !== 'Paragraph' && up?.name !== 'Task') return null
  let depth = 0
  for (up = up.parent; up && up.name !== 'Document'; up = up.parent) {
    if (!LISTS.has(up.name)) return null
    if (up.name === 'ListItem') depth++
  }
  return depth
}
const LISTS = new Set(['BulletList', 'OrderedList', 'ListItem'])

export const drawnAsBlock = (state: EditorState, node: SyntaxNodeRef) =>
  kindOf(state, node) !== null

interface Block {
  kind: Kind
  /** In a list, how deep. */
  depth: number
  from: number
  to: number
}

function blocksOf(state: EditorState): Block[] {
  const found: Block[] = []
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name === 'Document') return
      const kind = kindOf(state, node)
      if (kind) {
        const from = state.doc.lineAt(node.from).from
        found.push({
          kind,
          depth: (kind === 'embed' && depthOf(node)) || 0,
          from,
          to: state.doc.lineAt(node.to).to,
        })
      }
      return (
        kind === null &&
        (node.name === 'Paragraph' || node.name === 'Task' || LISTS.has(node.name))
      )
    },
  })
  return found
}

const isSelected = (state: EditorState, { from, to }: Block) =>
  state.selection.ranges.some((range) => !range.empty && range.from <= from && range.to >= to)

function draw(state: EditorState, blocks: readonly Block[]): DecorationSet {
  const drawn: Range<Decoration>[] = blocks.map((block) => {
    const source = state.sliceDoc(block.from, block.to)
    const widget =
      block.kind === 'table'
        ? new TableWidget(source, state.facet(reading))
        : block.kind === 'math'
          ? new FormulaWidget(texOf(source), true, isSelected(state, block))
          : new EmbedWidget(source.trim(), isSelected(state, block), block.depth)
    return Decoration.replace({ widget, block: true }).range(block.from, block.to)
  })
  return Decoration.set(drawn)
}

const blockField = StateField.define<{ blocks: Block[]; drawn: DecorationSet }>({
  create(state) {
    const blocks = blocksOf(state)
    return { blocks, drawn: draw(state, blocks) }
  },
  update(value, tr) {
    const { state } = tr
    const same =
      !tr.docChanged &&
      syntaxTree(tr.startState) === syntaxTree(state) &&
      tr.startState.facet(reading) === state.facet(reading)
    if (same && (!tr.selection || !value.blocks.some((block) => block.kind !== 'table')))
      return value
    const blocks = same ? value.blocks : blocksOf(state)
    return { blocks, drawn: draw(state, blocks) }
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.drawn),
    EditorView.atomicRanges.of((view) => view.state.field(field).drawn),
  ],
})

/** Is this line the end or the start of one of them? */
export const touchesBlock = (state: EditorState, line: Line) =>
  state
    .field(blockField, false)
    ?.blocks.some((block) => block.to === line.to || block.from === line.from) ?? false

/** The one that ends right above this place, or starts right below it. */
function beside(state: EditorState, at: number, way: 1 | -1): Block | null {
  const line = state.doc.lineAt(at)
  const edge = way === 1 ? line.to + 1 : line.from - 1
  const { blocks } = state.field(blockField)
  return blocks.find((block) => (way === 1 ? block.from : block.to) === edge) ?? null
}

const domOf = (view: EditorView, block: Block) => {
  const dom = view.domAtPos(block.from)
  const at = dom.node.childNodes[dom.offset]
  return at instanceof HTMLElement ? at : null
}

/** Into a table, onto a file or a formula, with the arrows. */
const step = (way: 1 | -1) => (view: EditorView) => {
  const { state } = view
  const { main } = state.selection
  const inside = state
    .field(blockField)
    .blocks.find((b) => b.from <= main.from && b.to >= main.to)
  if (inside && !main.empty) {
    // It was on one: out by the other side.
    const at = way === 1 ? inside.to + 1 : inside.from - 1
    if (at < 0 || at > state.doc.length) return false
    view.dispatch({ selection: { anchor: at }, scrollIntoView: true, userEvent: 'select' })
    return true
  }
  if (!main.empty) return false
  // Only from the row of the screen that is next to it.
  const next = view.moveVertically(main, way === 1)
  const line = state.doc.lineAt(main.head)
  if (next.head >= line.from && next.head <= line.to && next.head !== main.head) return false
  const block = beside(state, main.head, way)
  if (!block) return false
  if (block.kind === 'table') {
    const el = domOf(view, block)
    const rows = el?.querySelectorAll('tr').length ?? 0
    return el?.matches('.md-table') ? enterCell(el, way === 1 ? 0 : rows - 1, 0) : false
  }
  view.dispatch({
    selection: EditorSelection.range(block.from, block.to),
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

/** A Backspace next to one takes it first, and only the second one takes it away. */
const erase = (way: 1 | -1) => (view: EditorView) => {
  const { state } = view
  const { main } = state.selection
  if (!main.empty) return false
  const line = state.doc.lineAt(main.head)
  if (main.head !== (way === 1 ? line.to : line.from)) return false
  const block = beside(state, main.head, way)
  if (!block) return false
  // An empty line between the two has nothing to say.
  if (line.length === 0 && state.doc.lines > 1 && line.to < state.doc.length) {
    const changes = { from: line.from, to: line.to + 1 }
    view.dispatch({ changes, userEvent: 'delete' })
  }
  const now = view.state
    .field(blockField)
    .blocks.find(
      (b) => b.kind === block.kind && b.from === (way === 1 ? line.from : block.from),
    )
  const { from, to } = now ?? block
  view.dispatch({ selection: EditorSelection.range(from, to), userEvent: 'select' })
  return true
}

/** Enter on one: a formula is opened, and after a file the writing goes on. */
const enter = (view: EditorView) => {
  const { main } = view.state.selection
  const block = view.state
    .field(blockField)
    .blocks.find((each) => each.from === main.from && each.to === main.to)
  if (!block) return false
  if (block.kind === 'math') view.dispatch({ effects: openCard.of(block.from) })
  else
    view.dispatch({
      changes: { from: block.to, insert: '\n' },
      selection: { anchor: block.to + 1 },
      scrollIntoView: true,
      userEvent: 'input',
    })
  return true
}

export const blockView = [
  blockField,
  Prec.high(
    keymap.of([
      { key: 'ArrowDown', run: step(1) },
      { key: 'ArrowUp', run: step(-1) },
      { key: 'Backspace', run: erase(-1) },
      { key: 'Delete', run: erase(1) },
      { key: 'Enter', run: enter },
    ]),
  ),
]
