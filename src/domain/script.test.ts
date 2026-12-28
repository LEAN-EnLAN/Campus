import { expect, it } from 'vitest'

import { isByModel } from './citations'
import {
  clock,
  lineAt,
  readOutline,
  readScript,
  readTalk,
  spoken,
  talkNote,
  toSay,
} from './script'

it('reads a plan, and goes on without one', () => {
  expect(
    readOutline(
      '**TÍTULO:** "La derivada"\nPARTES: qué mide; cómo se calcula\nBUSCAR: derivada; recta tangente',
      'x',
    ),
  ).toEqual({
    title: 'La derivada',
    parts: ['qué mide', 'cómo se calcula'],
    searches: ['derivada', 'recta tangente'],
  })
  expect(readOutline('Dale, vamos.', 'La derivada')).toEqual({
    title: 'La derivada',
    parts: [],
    searches: ['La derivada'],
  })
})

it('reads who says what, however it was dressed', () => {
  expect(
    readScript(
      'Acá va:\n\nANA: Hoy vemos la derivada. [1]\n**LEO:** ¿Y eso?\n- Ana: Mide un cambio\nque pasa ahora.\n\nLEO: ...\nLEO: (se ríe) Claro.',
    ),
  ).toEqual([
    { who: 0, text: 'Hoy vemos la derivada. [1]' },
    { who: 1, text: '¿Y eso?' },
    { who: 0, text: 'Mide un cambio que pasa ahora.' },
    { who: 1, text: '(se ríe) Claro.' },
  ])
  // While it arrives, half a name is nobody.
  expect(readScript('ANA: Hola.\nLE')[0]!.who).toBe(0)
})

it('says signs as words, and never a citation', () => {
  expect(spoken('El **40%** aprueba [1, 3].')).toBe('El 40 por ciento aprueba.')
  expect(spoken('V = I × R, con x² + 1')).toBe('V es igual a I × R, con x al cuadrado más 1')
  expect(spoken('La derivada (o pendiente) — esa')).toBe('La derivada, o pendiente, esa')
})

it('cuts a long line where one breathes, and knows where each starts', () => {
  const long = `${'Esto es una frase de prueba. '.repeat(12)}Fin.`
  const { said, starts } = toSay([
    { who: 0, text: long },
    { who: 1, text: 'Claro.' },
  ])
  expect(said.every((line) => line.text.length <= 240)).toBe(true)
  expect(said.every((line) => line.text.endsWith('.'))).toBe(true)
  expect(said.map((line) => line.text).join(' ')).toBe(`${long} Claro.`)
  expect(starts).toEqual([0, said.length - 1])
  const wall = 'palabra '.repeat(80).trim()
  expect(
    toSay([{ who: 0, text: wall }])
      .said.map((l) => l.text)
      .join(' '),
  ).toBe(wall)
})

it('knows which line is being said', () => {
  expect([0, 1.9, 2, 100].map((at) => lineAt([0, 2, 5], at))).toEqual([0, 0, 1, 2])
  expect([0, 65.9, 3725].map(clock)).toEqual(['0:00', '1:05', '1:02:05'])
})

it('is kept as a note that reads back the same', () => {
  const talk = {
    title: 'La derivada',
    lines: [
      { who: 0 as const, text: 'Hoy vemos la derivada. [1]' },
      { who: 1 as const, text: 'Dale.' },
    ],
    marks: [0, 64],
  }
  const note = talkNote(talk, 'La derivada.m4a', '## Fuentes\n\n- [1] [[Límites]]\n')
  expect(note).toContain('![[La derivada.m4a]]')
  expect(readTalk(note)).toEqual(talk)
  expect(isByModel(note)).toBe(true)
  expect(readTalk('Una nota cualquiera')).toEqual({ title: '', lines: [], marks: [] })
})
