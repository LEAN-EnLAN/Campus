import { expect, it } from 'vitest'

import {
  keepFormulas,
  piecesCode,
  readable,
  settled,
  splitPieces,
  withoutHalfFence,
} from './piece-code'

it('keeps the bars of a formula, written once or twice', () => {
  expect(keepFormulas(String.raw`"$\frac{1}{2}$"`)).toBe(String.raw`"$\\frac{1}{2}$"`)
  expect(keepFormulas(String.raw`"$\\frac{1}{2}$"`)).toBe(String.raw`"$\\frac{1}{2}$"`)
  expect(keepFormulas(String.raw`"$\theta \cdot \nabla f \neq 0$"`)).toBe(
    String.raw`"$\\theta \\cdot \\nabla f \\neq 0$"`,
  )
  expect(keepFormulas(String.raw`"uno\nDos \"tres\" $a\,b$\nada"`)).toBe(
    String.raw`"uno\nDos \"tres\" $a\\,b$\nada"`,
  )
})

it('tells the pieces from the words around them', () => {
  expect(splitPieces('Mirá:\n```piezas\nroot = Hoja([])\n```\nListo.\n```js\nx\n```')).toEqual([
    { text: 'Mirá:', code: false },
    { text: 'root = Hoja([])', code: true },
    { text: 'Listo.\n```js\nx\n```', code: false },
  ])
})

it('does not take a list of numbers for a source', () => {
  const text = 'Mirá [2].\n```piezas\ns = Serie("a [1]", [3, 4])\n```'
  expect(readable(text)).toBe('Mirá [2].\n"a [1]"')
})

it('keeps the rows of a matrix', () => {
  const twice = String.raw`"$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$"`
  expect(keepFormulas(String.raw`"$\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$"`)).toBe(twice)
  expect(keepFormulas(twice)).toBe(twice)
})

it('leaves the letters somebody wrote as codes', () => {
  expect(keepFormulas(String.raw`"\u00f3 \underline{x} p \neg q"`)).toBe(
    String.raw`"\u00f3 \\underline{x} p \\neg q"`,
  )
})

it('does not lose the words after a fence nobody closed, or closed with words', () => {
  const words = { text: 'Y eso es todo.', code: false }
  const piece = { text: 'root = Hoja([\n  Texto("a")\n])', code: true }
  expect(splitPieces(`\`\`\`piezas\n${piece.text}\n\nY eso es todo.`)).toEqual([piece, words])
  expect(splitPieces(`\`\`\`piezas\n${piece.text}\n\`\`\` Y eso es todo.`)).toEqual([
    piece,
    words,
  ])
})

it('shows what has no root', () => {
  expect(piecesCode('a = Paso("Uno")\nb = Pasos([a])')).toBe(
    'root = Hoja([b])\na = Paso("Uno")\nb = Pasos([a])',
  )
})

it('keeps the place of what is not a number, and its sign', () => {
  expect(piecesCode('root = Hoja([1, NaN, −3])')).toBe('root = Hoja([1, null, -3])')
})

it('always writes a string that can be read', () => {
  expect(piecesCode('root = "f\\\'(x)\n\\frac{1}{2}"')).toBe(
    String.raw`root = "f'(x)\n\\frac{1}{2}"`,
  )
})

it('waits for the end of a number', () => {
  expect(piecesCode('a = B([12, 2', true)).toBe('a = B([12, ')
  expect(piecesCode('a = B([12, 2')).toBe('root = Hoja([a])\na = B([12, 2')
  expect(piecesCode(String.raw`a = T("Da $\frac{1}`, true)).toBe('a = T("Da ')
})

it.each([
  ['Vale $x^', 'Vale '],
  ['Vale $x^2$ y $', 'Vale $x^2$ y '],
  ['Sale $500', 'Sale $500'],
  ['Sale poco ($500) y es', 'Sale poco ($500) y es'],
  ['Son $500; más «$20» de envío', 'Son $500; más «$20» de envío'],
  ['Vale $2x', 'Vale '],
  ['Vale $2)', 'Vale $2)'],
  ['Da:\n$$\n\\frac{1', 'Da:\n'],
  ['Es **muy', 'Es **muy**'],
  ['Es **', 'Es '],
  ['Mirá:\n```pie', 'Mirá:\n'],
  ['Listo.', 'Listo.'],
  ['Da:\n| a | b', 'Da:'],
  ['Da:\n| a | b |\n|--', 'Da:'],
  ['Da:\n| a |\n|---|\n', 'Da:\n| a |\n|---|\n'],
  ['| a |\n|---|\n| **1', '| a |\n|---|\n| **1**'],
  ['Mirá [la guía](https://ejem', 'Mirá la guía'],
  ['Es así [2](https://ejem', 'Es así [2]'],
])('does not show %j half written', (text, shown) =>
  expect(settled(withoutHalfFence(text))).toBe(shown),
)
