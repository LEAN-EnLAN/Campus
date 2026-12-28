import { redo, undo } from '@codemirror/commands'
import { type EditorView, WidgetType } from '@codemirror/view'
import { AlignCenter, AlignLeft, AlignRight, Columns3, Plus, Rows3, Trash2 } from 'lucide-react'

import { button, iconOf } from './icons'
import { writeInline } from './inline-html'
import {
  addColumn,
  addRow,
  dropColumn,
  dropRow,
  readTable,
  setAlign,
  setCell,
  writeTable,
  type Align,
  type TableData,
} from './table-source'

/**
 * A table written where it is seen. Each cell is a small text of its own; what is typed in
 * one is a change to the Markdown at once, so saving and undoing are the note's.
 */
export class TableWidget extends WidgetType {
  readonly source: string
  readonly fixed: boolean
  constructor(source: string, fixed: boolean) {
    super()
    this.source = source
    this.fixed = fixed
  }
  override eq(other: TableWidget) {
    return other.source === this.source && other.fixed === this.fixed
  }
  override get estimatedHeight() {
    return (this.source.split('\n').length - 1) * 40 + 24
  }
  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'md-table'
    draw(el, view, this)
    return el
  }
  override updateDOM(dom: HTMLElement, view: EditorView) {
    if (!dom.classList.contains('md-table') || dom.hasAttribute('data-fixed') !== this.fixed)
      return false
    const was = readTable(dom.dataset.source!)
    const now = readTable(this.source)
    if (was.rows.length !== now.rows.length || was.align.length !== now.align.length) {
      draw(dom, view, this)
      return true
    }
    dom.dataset.source = this.source
    for (const cell of dom.querySelectorAll<HTMLElement>('[data-row]')) {
      const [r, c] = placeOf(cell)
      cell.style.textAlign = now.align[c] ?? ''
      const text = now.rows[r]![c]!
      // The one being written already says it, and has the cursor in it.
      if (cell === document.activeElement ? clean(cell) !== text : cell.dataset.text !== text)
        fill(cell, text, view)
    }
    return true
  }
  override ignoreEvent() {
    return true
  }
}

const placeOf = (cell: HTMLElement): [number, number] => [
  Number(cell.dataset.row),
  Number(cell.dataset.column),
]
const clean = (cell: HTMLElement) => cell.textContent.replace(/\s+/g, ' ').trim()
const cellAt = (el: HTMLElement, row: number, column: number) =>
  el.querySelector<HTMLElement>(`[data-row="${row}"][data-column="${column}"]`)

function fill(cell: HTMLElement, text: string, view: EditorView) {
  cell.dataset.text = text
  // As it is written while it is being written, and as it reads after.
  if (cell === document.activeElement) cell.textContent = text
  else
    writeInline(cell, text, () => {
      if (cell.dataset.text === text && cell !== document.activeElement) fill(cell, text, view)
      view.requestMeasure()
    })
}

function range(view: EditorView, el: HTMLElement) {
  const from = view.posAtDOM(el)
  return { from, to: from + el.dataset.source!.length }
}

function write(view: EditorView, el: HTMLElement, table: TableData | null) {
  const { from, to } = range(view, el)
  if (view.state.sliceDoc(from, to) !== el.dataset.source) return
  view.dispatch(
    table
      ? { changes: { from, to, insert: writeTable(table) }, userEvent: 'input.table' }
      : {
          changes: { from, to: Math.min(to + 1, view.state.doc.length) },
          selection: { anchor: from },
          userEvent: 'delete.table',
        },
  )
  if (!table) view.focus()
}

/** Put the cursor in a cell, at its end. */
export function enterCell(el: HTMLElement, row: number, column: number) {
  const cell = cellAt(el, row, column)
  if (!cell) return false
  cell.focus()
  const all = document.createRange()
  all.selectNodeContents(cell)
  const selection = getSelection()
  selection?.removeAllRanges()
  selection?.addRange(all)
  return true
}

/** Out of the table, to the line after it or the one before. */
function leave(view: EditorView, el: HTMLElement, way: 1 | -1) {
  const { from, to } = range(view, el)
  const { doc } = view.state
  if (way === -1) view.dispatch({ selection: { anchor: Math.max(0, from - 1) } })
  else if (to < doc.length) view.dispatch({ selection: { anchor: to + 1 } })
  else
    view.dispatch({
      changes: { from: to, insert: '\n' },
      selection: { anchor: to + 1 },
      userEvent: 'input',
    })
  view.focus()
}

function onKey(event: KeyboardEvent, view: EditorView, el: HTMLElement) {
  const cell = event.target as HTMLElement
  const [row, column] = placeOf(cell)
  const table = readTable(el.dataset.source!)
  const go = (r: number, c: number) => {
    event.preventDefault()
    enterCell(el, r, c)
  }
  const mod = event.metaKey || event.ctrlKey
  if (mod && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    ;(event.shiftKey ? redo : undo)(view)
  } else if (event.key === 'Tab') {
    const next = row * table.align.length + column + (event.shiftKey ? -1 : 1)
    if (next < 0) return leave(view, el, -1)
    const [r, c] = [Math.floor(next / table.align.length), next % table.align.length]
    if (r === table.rows.length) write(view, el, addRow(table, r))
    go(r, c)
  } else if (event.key === 'Enter' && !event.isComposing) {
    if (row + 1 < table.rows.length) return go(row + 1, column)
    event.preventDefault()
    // Enter on an empty last row was one too many.
    const empty = row > 0 && table.rows[row]!.every((text) => text === '')
    if (empty) write(view, el, dropRow(table, row))
    else write(view, el, addRow(table, row + 1))
    if (empty) leave(view, el, 1)
    else enterCell(el, row + 1, 0)
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const to = row + (event.key === 'ArrowDown' ? 1 : -1)
    if (to >= 0 && to < table.rows.length) go(to, column)
    else {
      event.preventDefault()
      leave(view, el, to < 0 ? -1 : 1)
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    leave(view, el, 1)
  }
}

function draw(el: HTMLElement, view: EditorView, { source, fixed }: TableWidget) {
  const data = readTable(source)
  el.dataset.source = source
  el.toggleAttribute('data-fixed', fixed)
  const table = document.createElement('table')
  data.rows.forEach((row, r) => {
    const line = table.insertRow()
    row.forEach((text, c) => {
      const cell = document.createElement(r === 0 ? 'th' : 'td')
      const words = document.createElement('div')
      words.dataset.row = String(r)
      words.dataset.column = String(c)
      words.style.textAlign = data.align[c] ?? ''
      if (!fixed) {
        words.contentEditable = 'plaintext-only'
        words.setAttribute('role', 'textbox')
        words.setAttribute('aria-label', `Fila ${r + 1}, columna ${c + 1}`)
      }
      fill(words, text, view)
      cell.append(words)
      line.append(cell)
    })
  })
  const scroll = document.createElement('div')
  scroll.className = 'md-table-scroll'
  scroll.append(table)
  if (fixed) return el.replaceChildren(scroll)

  // Where the tools act: the last cell that was written in.
  let at: [number, number] = [data.rows.length - 1, data.align.length - 1]
  table.addEventListener('focusin', (event) => {
    const cell = event.target as HTMLElement
    if (!cell.dataset.row) return
    at = placeOf(cell)
    if (cell.childElementCount) cell.textContent = cell.dataset.text ?? ''
    sayAlign()
  })
  table.addEventListener('focusout', (event) => {
    const cell = event.target as HTMLElement
    if (cell.dataset.row) queueMicrotask(() => fill(cell, cell.dataset.text ?? '', view))
  })
  table.addEventListener('input', (event) => {
    const cell = event.target as HTMLElement
    const text = clean(cell)
    cell.dataset.text = text
    write(view, el, setCell(readTable(el.dataset.source!), ...placeOf(cell), text))
  })
  table.addEventListener('keydown', (event) => onKey(event, view, el))

  const change =
    (make: (table: TableData) => TableData | null, focus?: () => [number, number]) => () => {
      write(view, el, make(readTable(el.dataset.source!)))
      const [r, c] = focus?.() ?? at
      if (el.isConnected)
        enterCell(
          el,
          Math.min(r, readTable(el.dataset.source!).rows.length - 1),
          Math.max(0, c),
        )
    }
  const NEXT: Record<string, Align> = {
    left: 'center',
    center: 'right',
    right: null,
    none: 'center',
  }
  const align = button(AlignLeft, 'Alinear la columna', () => {
    const now = readTable(el.dataset.source!).align[at[1]] ?? 'none'
    change((table) => setAlign(table, at[1], NEXT[now]!))()
    sayAlign()
  })
  const sayAlign = () => {
    const now = readTable(el.dataset.source!).align[at[1]]
    align.replaceChildren(
      iconOf(now === 'center' ? AlignCenter : now === 'right' ? AlignRight : AlignLeft),
    )
  }
  const tools = document.createElement('div')
  tools.className = 'md-table-tools'
  tools.append(
    align,
    button(
      Rows3,
      'Eliminar la fila',
      change((table) => dropRow(table, at[0])),
    ),
    button(
      Columns3,
      'Eliminar la columna',
      change(
        (table) => dropColumn(table, at[1]),
        () => [at[0], at[1] - 1],
      ),
    ),
    button(
      Trash2,
      'Eliminar la tabla',
      change(() => null),
    ),
  )
  const addTo = (side: 'row' | 'column', name: string, press: () => void) => {
    const add = button(Plus, name, press)
    add.className = 'md-table-add'
    add.dataset.side = side
    return add
  }
  el.replaceChildren(
    scroll,
    tools,
    addTo(
      'row',
      'Agregar una fila',
      change(
        (table) => addRow(table, table.rows.length),
        () => [readTable(el.dataset.source!).rows.length - 1, 0],
      ),
    ),
    addTo(
      'column',
      'Agregar una columna',
      change(
        (table) => addColumn(table, table.align.length),
        () => [0, readTable(el.dataset.source!).align.length - 1],
      ),
    ),
  )
}
