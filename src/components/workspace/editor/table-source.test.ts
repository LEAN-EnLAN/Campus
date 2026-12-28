import { expect, it } from 'vitest'

import {
  addColumn,
  addRow,
  dropColumn,
  dropRow,
  readTable,
  setAlign,
  setCell,
  writeTable,
} from './table-source'

const SOURCE = `| Función | Derivada |
| :------ | -------: |
| x^2     |       2x |
| sen x   |    cos x |`

it('comes back as it was', () => {
  expect(writeTable(readTable(SOURCE))).toBe(SOURCE)
})

it('reads one written any other way, and a bar inside a cell', () => {
  const table = readTable('a|b\n-|:-:\n1 \\| 2|3|sobra\n4')
  expect(table).toEqual({
    rows: [
      ['a', 'b'],
      ['1 | 2', '3'],
      ['4', ''],
    ],
    align: [null, 'center'],
  })
  expect(readTable(writeTable(table))).toEqual(table)
})

it('grows and shrinks', () => {
  const table = readTable(SOURCE)
  expect(addRow(table, 0).rows[1]).toEqual(['', ''])
  expect(addColumn(table, 1).rows[0]).toEqual(['Función', '', 'Derivada'])
  expect(addColumn(table, 1).align).toEqual(['left', null, 'right'])
  expect(dropRow(table, 1)!.rows).toHaveLength(2)
  expect(dropColumn(table, 0)!.rows[1]).toEqual(['2x'])
  expect(dropColumn(dropColumn(table, 0)!, 0)).toBeNull()
  expect(setAlign(table, 0, 'center').align).toEqual(['center', 'right'])
  expect(writeTable(setCell(table, 1, 1, 'dos\nequis'))).toContain('| dos equis |')
})
