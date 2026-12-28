import { syntaxTree } from '@codemirror/language'
import { EditorSelection, EditorState, type Line, type Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common'
import { Check, Copy } from 'lucide-react'

import { drawnAsBlock, touchesBlock } from './blocks'
import { calloutOf } from './callouts'
import { FormulaWidget, texOf } from './formulas'
import { InlineEmbed } from './embeds'
import { noteEnv } from './env'
import { button, iconOf } from './icons'
import { wordsFrom } from './lines'

/**
 * A note as it reads, while it is written: the Markdown is all there and none of it is
 * shown. It is never brought back by the cursor either, so nothing on the page moves when
 * a line is clicked. What a mark does is undone from its own words (see keys.ts), the
 * bar, or "Ver Markdown".
 *
 * Only what is on the screen is worked out. What takes the place of whole lines (tables,
 * formulas of their own, attachments) is in blocks.ts: CodeMirror wants those from a field.
 */

const hidden = Decoration.replace({})

class Bullet extends WidgetType {
  readonly text: string
  constructor(text: string) {
    super()
    this.text = text
  }
  override eq(other: Bullet) {
    return other.text === this.text
  }
  toDOM() {
    const mark = document.createElement('span')
    mark.className = this.text ? 'md-number' : 'md-bullet'
    mark.textContent = this.text
    return mark
  }
}

class Checkbox extends WidgetType {
  readonly done: boolean
  constructor(done: boolean) {
    super()
    this.done = done
  }
  override eq(other: Checkbox) {
    return other.done === this.done
  }
  toDOM(view: EditorView) {
    const holder = document.createElement('span')
    holder.className = 'md-task'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = this.done
    box.setAttribute('aria-label', 'Hecho')
    box.addEventListener('mousedown', (event) => event.preventDefault())
    box.addEventListener('click', (event) => {
      event.preventDefault()
      const line = view.state.doc.lineAt(view.posAtDOM(holder))
      const at = /\[([ xX])\]/.exec(line.text)
      if (!at) return
      const from = line.from + at.index + 1
      view.dispatch({
        changes: { from, to: from + 1, insert: at[1] === ' ' ? 'x' : ' ' },
        userEvent: 'input.task',
      })
    })
    holder.append(box)
    return holder
  }
  // The same box changes: it is the tick that is animated, and the focus that stays.
  override updateDOM(dom: HTMLElement) {
    const box = dom.querySelector('input')
    if (!box) return false
    box.checked = this.done
    return true
  }
  override ignoreEvent() {
    return true
  }
}

class Rule extends WidgetType {
  override eq() {
    return true
  }
  toDOM() {
    const rule = document.createElement('span')
    rule.className = 'md-rule'
    rule.setAttribute('role', 'separator')
    return rule
  }
}

class CopyCode extends WidgetType {
  override eq() {
    return true
  }
  toDOM(view: EditorView) {
    const copy = button(Copy, 'Copiar', () => {
      const node = nodeOver(view.state, view.posAtDOM(copy), 'FencedCode')
      if (!node) return
      void navigator.clipboard?.writeText(codeIn(view.state, node)).then(() => {
        copy.replaceChildren(iconOf(Check))
        copy.dataset.done = ''
        setTimeout(() => {
          copy.replaceChildren(iconOf(Copy))
          delete copy.dataset.done
        }, 1200)
      })
    })
    copy.className = 'md-copy'
    return copy
  }
  override ignoreEvent() {
    return true
  }
}

class CalloutMark extends WidgetType {
  readonly kind: string
  readonly named: boolean
  constructor(kind: string, named: boolean) {
    super()
    this.kind = kind
    this.named = named
  }
  override eq(other: CalloutMark) {
    return other.kind === this.kind && other.named === this.named
  }
  toDOM() {
    const { Icon, label } = calloutOf(this.kind)
    const mark = document.createElement('span')
    mark.className = 'md-callout-mark'
    mark.append(iconOf(Icon))
    if (!this.named) mark.append(label)
    return mark
  }
}

function nodeOver(state: EditorState, at: number, name: string): SyntaxNode | null {
  for (const side of [1, -1] as const)
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(at, side);
      node;
      node = node.parent
    )
      if (node.name === name) return node
  return null
}

function codeIn(state: EditorState, fence: SyntaxNode): string {
  const first = state.doc.lineAt(fence.from)
  const last = state.doc.lineAt(fence.to)
  const closed = fence.lastChild?.name === 'CodeMark' && last.number > first.number
  const end = closed ? last.from - 1 : fence.to
  return first.to + 1 > end ? '' : state.sliceDoc(first.to + 1, end)
}

/** The parts of a `[[link]]`: what it goes to, and where the words that show start. */
export function wikiParts(text: string) {
  const open = text.startsWith('!') ? 3 : 2
  const inside = text.slice(open, -2)
  const pipe = inside.indexOf('|')
  const target = (pipe === -1 ? inside : inside.slice(0, pipe)).trim()
  // Of a path, its last name.
  const shown = pipe === -1 || pipe === inside.length - 1 ? inside.lastIndexOf('/') : pipe
  return { target, extra: pipe === -1 ? '' : inside.slice(pipe + 1), shown: open + shown + 1 }
}

interface LineLook {
  classes: Set<string>
  style: Record<string, number>
  data: Record<string, string>
}

function draw(view: EditorView): { all: DecorationSet; skipped: DecorationSet } {
  const { state } = view
  const { doc } = state
  const env = state.facet(noteEnv)
  const looks = new Map<number, LineLook>()
  const drawn: Range<Decoration>[] = []
  const skipped: Range<Decoration>[] = []

  const look = (line: Line): LineLook => {
    let found = looks.get(line.from)
    if (!found) looks.set(line.from, (found = { classes: new Set(), style: {}, data: {} }))
    return found
  }
  const hide = (from: number, to: number, widget?: WidgetType) => {
    if (from >= to) return
    const range = (widget ? Decoration.replace({ widget }) : hidden).range(from, to)
    drawn.push(range)
    skipped.push(range)
  }
  const mark = (from: number, to: number, className: string, attributes = {}) => {
    if (from < to) drawn.push(Decoration.mark({ class: className, attributes }).range(from, to))
  }
  /** Past the spaces after a mark, within its line. */
  const spaced = (at: number, most = Infinity) => {
    let to = at
    while (to - at < most && /[ \t]/.test(doc.sliceString(to, to + 1))) to++
    return to
  }

  for (const visible of view.visibleRanges) {
    const eachLine = (node: SyntaxNodeRef, run: (line: Line, first: boolean) => void) => {
      const from = Math.max(node.from, visible.from)
      const to = Math.min(node.to, visible.to)
      for (let at = from; at <= to;) {
        const line = doc.lineAt(at)
        run(line, line.from <= node.from)
        at = line.to + 1
      }
    }
    for (let at = visible.from; at <= visible.to;) {
      const line = doc.lineAt(at)
      at = line.to + 1
      // The empty line Markdown wants around a title or a table takes half of one.
      if (line.length > 0 || line.number === 1 || line.number === doc.lines) continue
      const [above, below] = [doc.line(line.number - 1), doc.line(line.number + 1)]
      if (!above.length || !below.length) continue
      if (
        /^#{1,6} /.test(above.text) ||
        touchesBlock(state, above) ||
        touchesBlock(state, below)
      )
        look(line).classes.add('md-gap')
    }
    syntaxTree(state).iterate({
      from: visible.from,
      to: visible.to,
      enter(node) {
        const { name, from, to } = node
        if (drawnAsBlock(state, node)) return false

        const heading = /^ATXHeading(\d)$/.exec(name)
        if (heading) {
          const start = node.node.firstChild!
          const words = spaced(start.to)
          // `#hola` and a lone `#` are not titles yet.
          if (words === start.to) return
          const line = doc.lineAt(from)
          look(line).classes.add(`md-h${heading[1]}`)
          look(line).data['data-level'] = `H${heading[1]}`
          hide(start.from, words)
          return
        }
        switch (name) {
          case 'Blockquote': {
            const first = doc.lineAt(from)
            const said = /^\s*>\s*\[!([\p{L}\d_-]+)\][+-]?[ \t]*/u.exec(first.text)
            const kind =
              said && !node.node.parent?.name.startsWith('Blockquote') ? said[1]! : null
            eachLine(node, (line) => {
              const at = look(line)
              if (kind) {
                at.classes.add('md-callout')
                at.data['data-kind'] = calloutOf(kind).tone
                if (line.from === first.from) at.classes.add('md-callout-first')
                if (line.to >= to) at.classes.add('md-callout-last')
              } else {
                at.classes.add('md-quote')
                at.style['--quote'] = (at.style['--quote'] ?? 0) + 1
              }
            })
            if (said && kind) {
              const open = first.from + first.text.indexOf('[!')
              const end = first.from + said[0].length
              hide(open, end, new CalloutMark(kind, end < first.to))
            }
            return
          }
          case 'QuoteMark':
            hide(from, spaced(to, 1))
            return
          case 'ListItem': {
            let depth = 1
            for (let up = node.node.parent; up; up = up.parent)
              if (up.name === 'ListItem') depth++
            const start = node.node.firstChild!
            const line = doc.lineAt(start.from)
            let words = spaced(start.to)
            // A lone dash may be the start of anything.
            if (words === start.to) return
            const task = /^\[([ xX])\][ \t]+/.exec(doc.sliceString(words, line.to))
            const text = doc.sliceString(start.from, start.to)
            const number = /^\d/.test(text) ? text : ''
            if (task) words += task[0].length
            const done = task !== null && task[1] !== ' '
            const before = doc.sliceString(line.from, start.from)
            const indent = /[ \t]*$/.exec(before)![0].length
            eachLine(node, (each) => {
              const at = look(each)
              at.classes.add('md-item')
              at.style['--depth'] = depth
              if (each.from === line.from) {
                if (done) at.classes.add('md-done')
                return
              }
              const rest = /^[ \t]+/.exec(each.text)
              const inner = Math.min(rest?.[0].length ?? 0, words - line.from)
              const ownWords = !/^[ \t]*(?:[-*+]|\d+[.)])[ \t]/.test(each.text)
              if (inner && ownWords && !touchesBlock(state, each))
                hide(each.from, each.from + inner)
            })
            hide(start.from - indent, words, task ? new Checkbox(done) : new Bullet(number))
            return
          }
          case 'Task':
          case 'TaskMarker':
          case 'ListMark':
          case 'HeaderMark':
            return
          case 'HorizontalRule':
            hide(from, to, new Rule())
            return
          case 'FencedCode': {
            const open = node.node.firstChild!
            const last = node.node.lastChild!
            const closed = last.name === 'CodeMark' && last.from > open.from
            eachLine(node, (line, first) => {
              look(line).classes.add('md-code')
              if (first) look(line).classes.add('md-code-first')
              if (line.to < to) return
              look(line).classes.add('md-code-last')
              if (closed) look(line).classes.add('md-code-shut')
            })
            if (open.from >= visible.from) {
              hide(open.from, open.to)
              const line = doc.lineAt(open.from)
              drawn.push(Decoration.widget({ widget: new CopyCode(), side: 1 }).range(line.to))
            }
            if (closed) hide(last.from, last.to)
            return false
          }
          case 'EmphasisMark':
          case 'StrikethroughMark':
          case 'HighlightMark':
            hide(from, to)
            return
          case 'StrongEmphasis':
            mark(from, to, 'md-strong')
            return
          case 'Emphasis':
            mark(from, to, 'md-em')
            return
          case 'Strikethrough':
            mark(from, to, 'md-strike')
            return
          case 'Highlight':
            mark(from, to, 'md-highlight')
            return
          case 'InlineCode': {
            const open = node.node.firstChild!
            const close = node.node.lastChild!
            mark(open.to, close.from, 'md-inline-code')
            hide(from, open.to)
            hide(close.from, to)
            return false
          }
          case 'Escape':
            hide(from, from + 1)
            return
          case 'InlineMath':
          case 'DisplayMath':
            hide(from, to, new FormulaWidget(texOf(state.sliceDoc(from, to)), false))
            return false
          case 'Tag':
            mark(from, to, 'md-tag')
            return
          case 'WikiEmbed':
          case 'Image':
            hide(from, to, new InlineEmbed(state.sliceDoc(from, to)))
            return false
          case 'WikiLink': {
            const parts = wikiParts(state.sliceDoc(from, to))
            const { status } = env.link(parts.target)
            mark(from + parts.shown, to - 2, 'md-link', { 'data-link': status })
            hide(from, from + parts.shown)
            hide(to - 2, to)
            return false
          }
          case 'Link': {
            const url = node.node.getChild('URL')
            const marks = node.node.getChildren('LinkMark')
            // `[así]` alone is a word in brackets.
            if (!url || marks.length < 2) return
            const [open, close] = [marks[0]!, marks[1]!]
            if (close.from === open.to) {
              mark(url.from, url.to, 'md-link')
              hide(from, url.from)
              hide(url.to, to)
              return false
            }
            mark(open.to, close.from, 'md-link')
            hide(from, open.to)
            hide(close.from, to)
            return
          }
          case 'URL':
            if (node.node.parent?.name !== 'Link') mark(from, to, 'md-link')
            return
          case 'HTMLTag':
          case 'HTMLBlock':
          case 'Comment':
          case 'CommentBlock':
            mark(from, to, 'md-raw')
        }
      },
    })
  }

  for (const [from, { classes, style, data }] of looks) {
    const css = Object.entries(style)
      .map(([name, value]) => `${name}:${value}`)
      .join(';')
    drawn.push(
      Decoration.line({
        class: [...classes].join(' '),
        attributes: { ...data, ...(css ? { style: css } : {}) },
      }).range(from),
    )
  }
  return { all: Decoration.set(drawn, true), skipped: Decoration.set(skipped, true) }
}

const drawing = ViewPlugin.fromClass(
  class {
    all: DecorationSet
    skipped: DecorationSet
    constructor(view: EditorView) {
      ;({ all: this.all, skipped: this.skipped } = draw(view))
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.startState.facet(noteEnv) !== update.state.facet(noteEnv) ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      )
        ({ all: this.all, skipped: this.skipped } = draw(update.view))
    }
  },
  {
    decorations: (plugin) => plugin.all,
    provide: (plugin) =>
      EditorView.atomicRanges.of((view) => view.plugin(plugin)?.skipped ?? Decoration.none),
  },
)

/** Where the words of a line start, as it is drawn. In code everything is words. */
export function textFrom(state: EditorState, line: Line): number {
  const code = nodeOver(state, line.from, 'FencedCode')
  return code && line.from >= code.from ? line.from : wordsFrom(line)
}

/** Before the words of a line there is nothing to be at: the cursor goes on to where it was going. */
const besideTheWords = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || !tr.isUserEvent('select')) return tr
  const { state } = tr
  const { main } = tr.newSelection
  if (!main.empty || tr.newSelection.ranges.length > 1) return tr
  const line = state.doc.lineAt(main.head)
  const start = textFrom(state, line)
  if (main.head >= start) return tr
  const was = tr.startState.selection.main.head
  // One step back from the first letter is the end of the line above.
  const back = was === start && line.number > 1
  const at = back ? line.from - 1 : start
  return [tr, { selection: EditorSelection.cursor(at), sequential: true }]
})

export const liveView = [drawing, besideTheWords]
