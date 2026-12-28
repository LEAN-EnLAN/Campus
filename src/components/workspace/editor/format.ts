import { syntaxTree } from '@codemirror/language'
import {
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type Line,
  type SelectionRange,
  type StateCommand,
  type TransactionSpec,
} from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'

import { listKind, partsOf, selectedLines, wordsFrom, type ListKind } from './lines'

/**
 * What the bar, the shortcuts and the "/" menu do to a note. Each is a change to its
 * Markdown and nothing else: what is selected stays selected, and one undo takes it back.
 */
const EVENT = 'input.format'

const command =
  (make: (state: EditorState) => TransactionSpec | null): StateCommand =>
  ({ state, dispatch }) => {
    const spec = state.readOnly ? null : make(state)
    if (!spec) return false
    dispatch(state.update(spec, { scrollIntoView: true, userEvent: EVENT }))
    return true
  }

// ---------------------------------------------------------------- inside a line

const INLINE = {
  bold: { mark: '**', node: 'StrongEmphasis' },
  italic: { mark: '*', node: 'Emphasis' },
  strike: { mark: '~~', node: 'Strikethrough' },
  highlight: { mark: '==', node: 'Highlight' },
  code: { mark: '`', node: 'InlineCode' },
} as const
export type InlineFormat = keyof typeof INLINE

/** The node of that name the whole range is in: also right after it, as when just typed. */
export function enclosing(
  state: EditorState,
  { from, to }: { from: number; to: number },
  name: string,
): SyntaxNode | null {
  for (const side of [1, -1] as const)
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, side);
      node;
      node = node.parent
    )
      if (node.name === name && node.from <= from && node.to >= to) return node
  return null
}

/** The stretches of a selection that a mark may go around: a line each, without its edges. */
function stretches(state: EditorState, range: SelectionRange): { from: number; to: number }[] {
  if (range.empty) {
    const word = state.wordAt(range.head)
    return word ? [word] : []
  }
  const found: { from: number; to: number }[] = []
  for (let at = range.from; at <= range.to;) {
    const line = state.doc.lineAt(at)
    const from = Math.max(range.from, wordsFrom(line))
    const text = state.sliceDoc(from, Math.min(range.to, line.to))
    const words = text.trim()
    if (words) {
      const start = from + text.indexOf(words)
      found.push({ from: start, to: start + words.length })
    }
    at = line.to + 1
  }
  return found
}

export const toggleInline = (kind: InlineFormat) =>
  command((state) => {
    const { mark, node } = INLINE[kind]
    return state.changeByRange((range) => {
      const around = enclosing(state, range, node)
      // At the end of it, and nothing selected: what comes next is not. Or is, coming back.
      if (around && range.empty) {
        const last = around.to - mark.length
        const out = range.head === last ? around.to : range.head === around.to ? last : null
        if (out !== null) return { range: EditorSelection.cursor(out) }
      }
      if (around) {
        const changes = state.changes([
          { from: around.from, to: around.from + mark.length },
          { from: around.to - mark.length, to: around.to },
        ])
        return {
          changes,
          range: EditorSelection.range(
            changes.mapPos(range.anchor, -1),
            changes.mapPos(range.head, -1),
          ),
        }
      }
      const inside = stretches(state, range)
      const pair = { from: range.head - mark.length, to: range.head + mark.length }
      // Pressed twice with nothing written in between.
      if (range.empty && pair.from >= 0 && state.sliceDoc(pair.from, pair.to) === mark + mark)
        return { changes: pair, range: EditorSelection.cursor(pair.from) }
      if (inside.length === 0) {
        // Alone in a line a pair of marks is a rule or a fence: a word goes in it, to type over.
        const line = state.doc.lineAt(range.head)
        const word = line.to === wordsFrom(line) ? 'texto' : ''
        const start = range.head + mark.length
        return {
          changes: { from: range.head, insert: mark + word + mark },
          range: EditorSelection.range(start, start + word.length),
        }
      }
      const changes = state.changes(
        inside.flatMap(({ from, to }) => [
          { from, insert: mark },
          { from: to, insert: mark },
        ]),
      )
      // The words stay selected and not the marks, so pressing again takes them off.
      const [first, last] = [inside[0]!, inside.at(-1)!]
      return {
        changes,
        range: range.empty
          ? EditorSelection.cursor(changes.mapPos(range.head, 1))
          : EditorSelection.range(changes.mapPos(first.from, 1), changes.mapPos(last.to, -1)),
      }
    })
  })

/** A link around what is selected, with the cursor where the address goes. */
export const insertLink = command((state) => {
  const range = state.selection.main
  const said = state.sliceDoc(range.from, range.to).trim()
  if (/^https?:\/\/\S+$/.test(said))
    return {
      changes: { from: range.from, to: range.to, insert: `[](${said})` },
      selection: { anchor: range.from + 1 },
    }
  const words = said || 'texto'
  const at = range.from + words.length + 3
  return {
    changes: { from: range.from, to: range.to, insert: `[${words}](https://)` },
    selection: said ? { anchor: at + 8 } : { anchor: range.from + 1, head: at - 2 },
  }
})

// ---------------------------------------------------------------- whole lines

/** A change to the start of each selected line that has something, or to a blank one alone. */
function onLines(
  state: EditorState,
  change: (line: Line, index: number) => { from: number; to: number; insert: string } | null,
): TransactionSpec | null {
  const lines = selectedLines(state)
  const said = lines.filter((line) => line.text.trim() !== '')
  const changes = (said.length > 0 ? said : lines).flatMap((line, i) => change(line, i) ?? [])
  if (changes.length === 0) return null
  const set = state.changes(changes)
  // Mapped forward: on an empty line the cursor ends after the mark, ready to type.
  return { changes: set, selection: state.selection.map(set, 1) }
}

export const setHeading = (level: number) =>
  command((state) =>
    onLines(state, (line) => {
      const { indent, quote, list, heading } = partsOf(line.text)
      const now = heading.trim().length
      const mark = level === 0 || now === level ? '' : `${'#'.repeat(level)} `
      // A title is not an item of a list: the list's mark goes.
      const from = line.from + indent.length + quote.length
      const to = from + list.length + heading.length
      return mark === heading && !(mark && list) ? null : { from, to, insert: mark }
    }),
  )

const MARKS: Record<ListKind, (n: number) => string> = {
  bullet: () => '- ',
  number: (n) => `${n + 1}. `,
  task: () => '- [ ] ',
}

export const toggleList = (kind: ListKind) =>
  command((state) => {
    const lines = selectedLines(state).filter((line) => line.text.trim() !== '')
    const all = lines.length > 0 && lines.every((l) => listKind(partsOf(l.text).list) === kind)
    return onLines(state, (line, i) => {
      const { indent, quote, list, heading } = partsOf(line.text)
      const from = line.from + indent.length + quote.length
      const to = from + list.length + heading.length
      return { from, to, insert: all ? '' : MARKS[kind](i) }
    })
  })

export const toggleQuote = command((state) => {
  const all = selectedLines(state).every((line) => partsOf(line.text).quote !== '')
  return onLines(state, (line) => {
    const { indent, quote } = partsOf(line.text)
    const from = line.from + indent.length
    return all
      ? { from, to: from + quote.length, insert: '' }
      : { from, to: from, insert: '> ' }
  })
})

/** Lines of their own, below the one with the cursor or in its place when it is blank. */
function insertBlock(
  state: EditorState,
  text: string,
  select?: { from: number; to: number },
): TransactionSpec {
  const line = state.doc.lineAt(state.selection.main.head)
  const blank = line.text.trim() === ''
  const from = blank ? line.from : line.to
  const before = blank ? '' : '\n\n'
  // Something to go on writing in, always: what was inserted may have no text of its own.
  const after = line.to === state.doc.length ? '\n' : ''
  const at = from + before.length
  return {
    changes: { from, to: line.to, insert: before + text + after },
    selection: select
      ? { anchor: at + select.from, head: at + select.to }
      : { anchor: at + text.length + 1 },
  }
}

export const insertRule = command((state) => insertBlock(state, '---'))

export const insertText = (text: string) =>
  command((state) => {
    const { from, to } = state.selection.main
    return { changes: { from, to, insert: text }, selection: { anchor: from + text.length } }
  })

const fenced = (open: string, close: string, node: string) =>
  command((state) => {
    const range = state.selection.main
    const inside = enclosing(state, range, node)
    if (inside) {
      const first = state.doc.lineAt(inside.from)
      const last = state.doc.lineAt(inside.to)
      if (last.number <= first.number) return null
      const changes: ChangeSpec[] = [{ from: first.from, to: first.to + 1 }]
      if (last.text.trim().startsWith(close)) changes.push({ from: last.from - 1, to: last.to })
      return { changes }
    }
    const first = state.doc.lineAt(range.from)
    const last = state.doc.lineAt(range.to)
    if (range.empty) return insertBlock(state, `${open}\n\n${close}`, at(open.length + 1))
    return {
      changes: [
        { from: first.from, insert: `${open}\n` },
        { from: last.to, insert: `\n${close}` },
      ],
    }
  })
const at = (n: number) => ({ from: n, to: n })

export const toggleCodeBlock = fenced('```', '```', 'FencedCode')

/** Inside a line, around the selection; on a line of its own, a formula of its own. */
export const insertMath = command((state) => {
  const { from, to, empty } = state.selection.main
  const line = state.doc.lineAt(from)
  if (empty && line.text.trim() === '') return insertBlock(state, '$$\n\n$$', at(3))
  const said = state.sliceDoc(from, to).trim() || 'x'
  return {
    changes: { from, to, insert: `$${said}$` },
    selection: { anchor: from + 1, head: from + 1 + said.length },
  }
})

export const insertTable = command((state) =>
  insertBlock(state, '|     |     |     |\n| --- | --- | --- |\n|     |     |     |'),
)

export const insertCallout = (kind: string) =>
  command((state) => {
    const { from, to, empty } = state.selection.main
    const open = `> [!${kind}]\n> `
    if (empty) return insertBlock(state, open, at(open.length))
    const first = state.doc.lineAt(from)
    const last = state.doc.lineAt(to)
    const said = state.sliceDoc(first.from, last.to).split('\n').join('\n> ')
    return { changes: { from: first.from, to: last.to, insert: open + said } }
  })

// ---------------------------------------------------------------- keys

/**
 * Backspace where the words of a line start: what goes is what the line is, and the words
 * stay. An item inside another comes out one level first.
 */
export const stripMark: StateCommand = ({ state, dispatch }) => {
  const range = state.selection.main
  const line = state.doc.lineAt(range.head)
  const { indent, quote, list, heading } = partsOf(line.text)
  const mark = heading || list || quote
  if (state.readOnly || !range.empty || !mark || range.head !== wordsFrom(line)) return false
  if (list && !heading && indent) return moveItem(-1)({ state, dispatch })
  dispatch(
    state.update({
      changes: { from: range.head - mark.length, to: range.head },
      userEvent: 'delete.backward',
    }),
  )
  return true
}

/** The item above this one, in the same list or the one around it. */
function itemAbove(state: EditorState, line: Line, narrower: number | null) {
  for (let n = line.number - 1; n > 0; n--) {
    const above = state.doc.line(n)
    const parts = partsOf(above.text)
    if (above.text.trim() === '') continue
    if (!parts.list) {
      if (parts.indent === '') return null
      continue
    }
    if (parts.indent.length <= (narrower ?? partsOf(line.text).indent.length)) return parts
  }
  return null
}

/** Tab and Shift+Tab in a list: in under the item above, or out beside the one around it. */
export const moveItem =
  (way: 1 | -1): StateCommand =>
  ({ state, dispatch }) => {
    if (state.readOnly) return false
    const lines = selectedLines(state)
    const first = lines[0]!
    const own = partsOf(first.text)
    if (!own.list) return false
    const now = own.indent.length
    let to: number
    if (way === 1) {
      const above = itemAbove(state, first, null)
      // Under the words of the item above, or it is not inside it.
      to = above ? above.indent.length + /^\S+\s+/.exec(above.list)![0].length : now
    } else to = now === 0 ? 0 : (itemAbove(state, first, now - 1)?.indent.length ?? 0)
    if (to === now) return true
    // What hangs from it goes with it.
    const all = [...lines]
    for (let n = lines.at(-1)!.number + 1; n <= state.doc.lines; n++) {
      const line = state.doc.line(n)
      if (line.text.trim() === '' || /^\s*/.exec(line.text)![0].length <= now) break
      all.push(line)
    }
    const changes = all.map((line) => {
      const indent = /^\s*/.exec(line.text)![0].length
      const next = ' '.repeat(Math.max(0, indent + to - now))
      return { from: line.from, to: line.from + indent, insert: next }
    })
    dispatch(state.update({ changes, userEvent: way === 1 ? 'input.indent' : 'delete.dedent' }))
    return true
  }

// ---------------------------------------------------------------- what is on

export interface Formats {
  inline: Record<InlineFormat, boolean>
  heading: number
  list: ListKind | null
  quote: boolean
}

export function formatsAt(state: EditorState): Formats {
  const range = state.selection.main
  const { list, heading, quote } = partsOf(state.doc.lineAt(range.head).text)
  // Right after its mark the cursor is out of it: what is typed there is plain.
  const on = (kind: InlineFormat) => {
    const { node, mark } = INLINE[kind]
    const around = enclosing(state, range, node)
    return (
      around !== null &&
      range.from >= around.from + mark.length &&
      range.to <= around.to - mark.length
    )
  }
  return {
    inline: {
      bold: on('bold'),
      italic: on('italic'),
      strike: on('strike'),
      highlight: on('highlight'),
      code: on('code'),
    },
    heading: heading.trim().length,
    list: listKind(list),
    quote: quote !== '',
  }
}
