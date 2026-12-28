import { describe, expect, it } from 'vitest'

import {
  answerNote,
  BY_MODEL,
  citedIn,
  isByModel,
  mayBeSearch,
  searchesAsked,
  sourceName,
  splitCitations,
} from './citations'

describe('citations', () => {
  it('cuts a line at its sources and keeps the words', () => {
    expect(splitCitations('Es la pendiente [1], y un límite [2, 3].', 3)).toEqual([
      'Es la pendiente',
      { sources: [1] },
      ', y un límite',
      { sources: [2, 3] },
      '.',
    ])
  })

  it('reads two written one after the other', () => {
    expect(splitCitations('Es la pendiente [1][2].', 3)).toEqual([
      'Es la pendiente',
      { sources: [1] },
      { sources: [2] },
      '.',
    ])
  })

  it('does not take for a source what is not one', () => {
    // An interval, an index, and a passage it was never given.
    for (const text of ['en [0, 0] vale', 'el valor a[1] cambia', 'según [9] es así'])
      expect(splitCitations(text, 3)).toEqual([text])
  })

  it('lists each source once, in the order it is named', () => {
    expect(citedIn('Uno [2]. Otro [1] y de nuevo [2].', 2)).toEqual([2, 1])
  })

  it('reads the searches a model asks for, and nothing else', () => {
    expect(searchesAsked('BUSCAR: ley de Ohm; "resistencia eléctrica"')).toEqual([
      'ley de Ohm',
      'resistencia eléctrica',
    ])
    expect(searchesAsked('La tensión es proporcional a la corriente [1].')).toBeNull()
    expect(searchesAsked('Para buscar: usá el índice.\n\nUno\n\nDos')).toBeNull()
    expect(mayBeSearch('BUS')).toBe(true)
    expect(mayBeSearch('La tensión')).toBe(false)
  })

  it('names a file the way the student does', () => {
    expect(sourceName('Análisis 1/Unidad 3.pdf')).toBe('Unidad 3')
    expect(sourceName('Guía 2.1')).toBe('Guía 2.1')
  })
})

it('keeps the answers as a note with its sources linked', () => {
  const note = answerNote(
    [
      { question: '¿Qué dice Ohm?', text: 'Es proporcional [2].' },
      { question: '¿Siempre?', text: 'No.' },
    ],
    [
      { path: 'a.pdf', page: 1 },
      { path: 'Física/Ley de Ohm.md', page: null },
    ],
  )
  expect(note).toContain('# ¿Qué dice Ohm?\n\nEs proporcional [2].')
  expect(note).toContain('## ¿Siempre?\n\nNo.')
  expect(note).toContain('## Fuentes\n\n- [2] [[Ley de Ohm]]')
  expect(note).not.toContain('a.pdf')
})

describe('who wrote a note', () => {
  // The same ones, in `sources/text.rs`.
  it.each([
    `${BY_MODEL}# Ohm`,
    '---\nautor: IA\n---\n# Ohm',
    '---\r\nmateria: Física\r\nAutor: "ia"\r\n---\r\n',
    '---\nautor: [IA]\n---',
    '---\nautor:\n  - IA\nmateria: Física\n---\n',
    '---\nautor: IA # la guardó Campus\n---\n',
  ])('a model: %j', (note) => expect(isByModel(note)).toBe(true))
  it.each([
    '# Ohm\n\nautor: IA',
    '---\nmateria: IA\n---\n',
    '---\nautor: Ana\n---\nautor: IA',
    '---\nautor: IA, Ana\n---\n',
    '---\nautor:\n  - IA\n  - Ana\n---\n',
    '---\nautor:\n---\n',
    '---\nautor: IA\n\nUna línea que nadie cerró.',
    '',
  ])('a person: %j', (note) => expect(isByModel(note)).toBe(false))
})

it('an answer that is kept says that a model wrote it', () => {
  expect(isByModel(answerNote([{ question: '¿Qué dice Ohm?', text: 'x' }], []))).toBe(true)
})
