import { expect, it } from 'vitest'

import { readScene, readScenes } from './scenes'

it('reads each kind of scene', () => {
  expect(readScene('ESCENA: TÍTULO | La pila | Física II')).toEqual({
    kind: 'title',
    title: 'La pila',
    items: ['Física II'],
  })
  expect(readScene('**ESCENA:** idea | "La tensión empuja" [2]')).toEqual({
    kind: 'idea',
    title: 'La tensión empuja',
  })
  expect(readScene('ESCENA: LISTA | Partes | una ; dos;')).toEqual({
    kind: 'list',
    title: 'Partes',
    items: ['una', 'dos'],
  })
  expect(readScene('ESCENA: COMPARA | Serie | a ; b | Paralelo | c')).toEqual({
    kind: 'compare',
    title: 'Serie',
    items: ['a', 'b'],
    otherTitle: 'Paralelo',
    others: ['c'],
  })
  expect(readScene('ESCENA: CUENTA | V = I · R ; 12 = I · 4')).toEqual({
    kind: 'steps',
    title: '',
    items: ['V = I · R', '12 = I · 4'],
  })
  expect(readScene('ESCENA: BARRAS | Gente | Rosario = 1.250.000 ; Funes: 3,5 mil')).toEqual({
    kind: 'bars',
    title: 'Gente',
    items: ['Rosario', 'Funes'],
    values: [1250000, 3.5],
  })
  expect(readScene('ESCENA: IMAGEN | voltaic pile | La pila de Volta')).toEqual({
    kind: 'image',
    title: 'La pila de Volta',
    find: 'voltaic pile',
  })
})

it('draws nothing out of a row that says nothing', () => {
  for (const row of [
    'ANA: Hola',
    'ESCENA: BAILE | x',
    'ESCENA: IDEA |',
    'ESCENA: COMPARA | Una | a',
    'ESCENA: BARRAS | Una sola | a = 1',
    'ESCENA: BARRAS | Sin números | a ; b',
    'ESCENA: TIEMPO | Sin fechas | a ; b',
  ])
    expect(readScene(row)).toBeNull()
})

const SCRIPT = `ESCENA: IDEA | Todo empuja
ANA: Hola.
LEO: Dale.
ESCENA: BARRAS | Metales | Plata = 1,59 ; Cobre = 1,68
ANA: Mirá los metales. [1]
ESCENA: TIEMPO | Fechas | 1800: Volta ; 1999: nadie
LEO: ¿Y después?`

it('puts each one with the line it comes before, after a title', () => {
  const scenes = readScenes(SCRIPT, 'La pila', 'Física II', 'Plata 1,59 y cobre 1,68. En 1800.')
  expect(scenes.map(({ line, kind }) => [line, kind])).toEqual([
    [0, 'title'],
    [1, 'idea'],
    [2, 'bars'],
  ])
  expect(scenes[0]).toMatchObject({ title: 'La pila', items: ['Física II'] })
})

it('never draws a number that is not in the material', () => {
  const kinds = (material: string) =>
    readScenes(SCRIPT, 'x', null, material).map((scene) => scene.kind)
  expect(kinds('')).toEqual(['title', 'idea'])
  expect(kinds('1800 y 1999')).toEqual(['title', 'idea', 'time'])
})
