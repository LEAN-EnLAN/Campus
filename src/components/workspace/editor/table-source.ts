/** A table of a note as rows of cells. Pure: from Markdown and back to it. */

export type Align = 'left' | 'center' | 'right' | null

export interface TableData {
  /** The first one is its header. Every row is as long as it. */
  rows: string[][]
  align: Align[]
}

function cellsOf(line: string): string[] {
  const text = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
  return text.split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'))
}

export function readTable(source: string): TableData {
  const [head = '', rule = '', ...body] = source.split('\n')
  const header = cellsOf(head)
  const marks = cellsOf(rule)
  const fit = (cells: string[]) => header.map((_, i) => cells[i] ?? '')
  return {
    rows: [
      header,
      ...body.filter((line) => line.trim() !== '').map((line) => fit(cellsOf(line))),
    ],
    align: header.map((_, i) => {
      const mark = marks[i] ?? ''
      const [left, right] = [mark.startsWith(':'), mark.endsWith(':')]
      return left && right ? 'center' : right ? 'right' : left ? 'left' : null
    }),
  }
}

/** With its columns lined up, so it is also a table for whoever opens the file as text. */
export function writeTable({ rows, align }: TableData): string {
  const text = rows.map((row) =>
    row.map((cell) =>
      cell
        .replace(/\s*\n\s*/g, ' ')
        .trim()
        .replaceAll('|', '\\|'),
    ),
  )
  const width = align.map((_, i) => Math.max(3, ...text.map((row) => row[i]!.length)))
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`
  const pad = (cell: string, i: number) =>
    align[i] === 'right' ? cell.padStart(width[i]!) : cell.padEnd(width[i]!)
  const rule = align.map((mark, i) => {
    const dashes = '-'.repeat(width[i]! - (mark === 'center' ? 2 : mark ? 1 : 0))
    if (mark === 'center') return `:${dashes}:`
    return mark === 'right' ? `${dashes}:` : mark === 'left' ? `:${dashes}` : dashes
  })
  const [head, ...body] = text.map((row) => line(row.map(pad)))
  return [head, line(rule), ...body].join('\n')
}

const at = <T>(list: readonly T[], index: number, value: T) => [
  ...list.slice(0, index),
  value,
  ...list.slice(index),
]
const without = <T>(list: readonly T[], index: number) => list.filter((_, i) => i !== index)

export const addRow = (table: TableData, index: number): TableData => ({
  ...table,
  // Nothing goes above the header.
  rows: at(
    table.rows,
    Math.max(1, index),
    table.align.map(() => ''),
  ),
})
export const addColumn = (table: TableData, index: number): TableData => ({
  rows: table.rows.map((row) => at(row, index, '')),
  align: at(table.align, index, null),
})
/** Null when nothing is left of it. */
export const dropRow = (table: TableData, index: number): TableData | null =>
  table.rows.length <= 1 ? null : { ...table, rows: without(table.rows, index) }
export const dropColumn = (table: TableData, index: number): TableData | null =>
  table.align.length <= 1
    ? null
    : { rows: table.rows.map((row) => without(row, index)), align: without(table.align, index) }
export const setAlign = (table: TableData, index: number, align: Align): TableData => ({
  ...table,
  align: table.align.map((was, i) => (i === index ? align : was)),
})
export const setCell = (table: TableData, row: number, column: number, text: string) => ({
  ...table,
  rows: table.rows.map((cells, r) =>
    r === row ? cells.map((cell, c) => (c === column ? text : cell)) : cells,
  ),
})
