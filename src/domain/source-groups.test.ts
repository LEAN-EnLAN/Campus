import { expect, it } from 'vitest'

import { sourceGroups } from './source-groups'

const file = (path: string, passages = 1) => ({ path, passages })

it('names the folders that hold something, and skips the ones that only hold folders', () => {
  expect(
    sourceGroups([
      file('Materias/Física 1/guia.pdf'),
      file('Materias/Física 1/Parciales/2024.pdf'),
      file('Materias/Álgebra/unidad 1.md'),
      file('horarios.md'),
      file('Notas/vacía.md', 0),
    ]),
  ).toEqual([
    { name: 'Álgebra', paths: ['Materias/Álgebra'], files: 1 },
    { name: 'Física 1', paths: ['Materias/Física 1'], files: 2 },
    { name: 'Sueltos', paths: ['horarios.md'], files: 1 },
  ])
})

it('counts the way people do', () => {
  const files = ['Unidad 10/a.md', 'Unidad 2/a.md'].map((path) => ({ path, passages: 1 }))
  expect(sourceGroups(files).map((group) => group.name)).toEqual(['Unidad 2', 'Unidad 10'])
})
