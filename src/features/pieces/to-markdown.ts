import './quiet'

import { createParser, type ElementNode } from '@openuidev/react-lang'

import { OPTION_LETTERS } from '@/domain/lesson'
import { piecesCode, splitPieces } from '@/domain/piece-code'

import { readable } from './charts'
import { wholeLibrary } from './library'
import { amount, show } from './numbers'
import {
  readBars,
  readCards,
  readFunction,
  readLines,
  readMap,
  readQuiz,
  readSides,
  readSteps,
  readTable,
  readTimeline,
  text,
  type Props,
} from './read'

/** On one line, which is all there is in a cell or in an item of a list. */
const line = (value: string) => value.replace(/\s*\n\s*/g, ' ').trim()
/** A bar closes a cell, even the ones of an absolute value. */
const cell = (value: string) =>
  line(value)
    .replace(/\$(?!\s)[^$]+?(?<!\s)\$(?!\d)/g, (tex) =>
      tex.replace(/\\\|/g, '\\Vert ').replace(/\|/g, '\\vert ').replace(/ \$$/, '$'),
    )
    .replace(/(?<!\\)\|/g, '\\|')
const row = (cells: readonly string[]) => `| ${cells.map(cell).join(' | ')} |`
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')
/** What goes on under an item of a list. */
const under = (value: string) => value.trim().replace(/^(?=.)/gm, '   ')
const given = (value: number | null) => (value === null ? '' : amount(value))

/** Each piece as something that can be read anywhere a note can. */
const WRITE: Record<string, (props: Props) => string | undefined> = {
  Texto: (p) => text(p.texto),
  Tabla: (p) => {
    const read = readTable(p)
    return read ? table(read.head, read.rows) : ''
  },
  Pasos: (p) =>
    readSteps(p)
      ?.map((one, i) => {
        const title = one.titulo ? `**${line(one.titulo)}**` : ''
        return `${i + 1}. ${title}${one.detalle ? `\n\n${under(one.detalle)}\n` : ''}`
      })
      .join('\n'),
  Comparacion: (p) =>
    readSides(p)
      ?.map(
        (one) =>
          `**${line(one.titulo)}**\n\n${one.puntos.map((x) => `- ${line(x)}`).join('\n')}`,
      )
      .join('\n\n'),
  Funcion: (p) => {
    const read = readFunction(p)
    if (!read) return ''
    const { formulas, perillas } = readable(read)
    const letters = perillas.map((knob) => `$${knob.nombre} = ${tex(knob.valor)}$`)
    const range = `$x$ de ${show(read.desde)} a ${show(read.hasta)}`
    return formulas.length > 0
      ? `${formulas.map((one) => `- $${one.formula.tex}$`).join('\n')}\n\nCon ${[...letters, range].join(', ')}.`
      : ''
  },
  Barras: (p) => {
    const read = readBars(p)
    if (!read) return ''
    return table(
      [read.titulo, read.unidad],
      read.filas.map((one) => [one.nombre, given(one.valor)]),
    )
  },
  Lineas: (p) => {
    const read = readLines(p)
    if (!read) return ''
    return table(
      [read.titulo, ...read.series.map((one) => one.nombre)],
      read.etiquetas.map((name, i) => [
        name,
        ...read.series.map((one) => given(one.valores[i] ?? null)),
      ]),
    )
  },
  LineaDeTiempo: (p) =>
    readTimeline(p)
      ?.map(({ cuando, que, detalle }) => {
        const what = line(que)
        const more = detalle ? `${/[.!?…]$/.test(what) ? '' : '.'} ${line(detalle)}` : ''
        return `- ${cuando ? `**${line(cuando)}**: ` : ''}${what}${more}`
      })
      .join('\n'),
  Mapa: (p) => {
    const read = readMap(p)
    if (!read) return ''
    return [
      `**${line(read.centro)}**`,
      '',
      ...read.ramas.flatMap((one) => [
        `- ${line(one.titulo)}`,
        ...one.hijos.map((child) => `  - ${line(child)}`),
      ]),
    ].join('\n')
  },
  Tarjetas: (p) => {
    const read = readCards(p)
    if (!read) return ''
    return table(
      ['Pregunta', 'Respuesta'],
      read.map((one) => [one.frente, one.dorso]),
    )
  },
  Prueba: (p) =>
    readQuiz(p)
      ?.map((one, i) => {
        const options = one.opciones.map((x, j) => `   ${OPTION_LETTERS[j]}) ${line(x)}`)
        const why = one.porque ? `: ${line(one.porque)}` : ''
        return `${i + 1}. ${line(one.texto)}\n\n${options.join('  \n')}\n\n   Es la ${OPTION_LETTERS[one.correcta]}${why}`
      })
      .join('\n\n'),
  // They are for the conversation, not for the note.
  Seguir: () => '',
}
const tex = (value: number) => String(value).replace('.', '{,}')

const isNode = (piece: unknown): piece is ElementNode =>
  piece !== null && typeof piece === 'object' && 'typeName' in piece

/** An answer as plain Markdown: what was drawn, written. */
export function toMarkdown(answer: string): string {
  const parser = createParser(wholeLibrary.toJSONSchema(), wholeLibrary.root)
  return splitPieces(answer)
    .map((part) => {
      if (!part.code) return part.text.replace(/^\n+|\n+$/g, '')
      const { root } = parser.parse(piecesCode(part.text))
      const pieces = root?.typeName === 'Hoja' ? root.props.piezas : [root]
      return (Array.isArray(pieces) ? (pieces as unknown[]) : [])
        .map((piece) => (isNode(piece) ? WRITE[piece.typeName]?.(piece.props) : text(piece)))
        .filter(Boolean)
        .join('\n\n')
    })
    .filter((part) => part.trim())
    .join('\n\n')
    .trimEnd()
}
