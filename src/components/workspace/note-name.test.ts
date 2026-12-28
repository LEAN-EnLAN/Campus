import { expect, it } from 'vitest'

import { dayName, fileNameFor, freshName, isUnnamed, shownName } from './note-name'

it('a title becomes a name every computer takes', () => {
  expect(fileNameFor('¿Qué es un límite?')).toBe('¿Qué es un límite')
  expect(fileNameFor('Clase 3: f(x) / g(x)')).toBe('Clase 3 f(x) g(x)')
  expect(fileNameFor('...')).toBe('')
})
it('a new one takes the first free number', () => {
  const taken = new Set(['Sin título', 'Sin título 2'])
  expect(freshName((name) => taken.has(name))).toBe('Sin título 3')
  expect(isUnnamed('Sin título 3')).toBe(true)
  expect(isUnnamed('Sin títulos')).toBe(false)
})
it('a day says which day it is', () => {
  const now = new Date(2026, 11, 27)
  expect(dayName('2026-12-27', now)).toBe('Domingo 27 de diciembre')
  expect(dayName('2025-01-03', now)).toBe('Viernes 3 de enero de 2025')
  expect(dayName('2026-13-41', now)).toBeNull()
  expect(shownName('Mat/clase 1.md', 'Límites')).toBe('Límites')
})
