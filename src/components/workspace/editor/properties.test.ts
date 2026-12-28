import { Text } from '@codemirror/state'
import { expect, it } from 'vitest'

import { readProperties, setProperty } from './properties'

const NOTE = `---
# lo mío
subject: Análisis II  # la de 2026
tags: [parcial, "a, b"]
autor:
  nombre: Ana
fuentes:
  - uno
  - dos
date: 2026-12-27
---

hola
`
const set = (text: string, key: string, value: string | string[] | null) => {
  const change = setProperty(Text.of(text.split('\n')), key, value)
  return change ? text.slice(0, change.from) + change.insert + text.slice(change.to) : null
}

it('reads what it knows and says what it does not', () => {
  expect(readProperties(Text.of(NOTE.split('\n')))).toEqual([
    { key: 'subject', kind: 'text', value: 'Análisis II' },
    { key: 'tags', kind: 'list', value: ['parcial', 'a, b'] },
    { key: 'autor', kind: 'raw', value: '' },
    { key: 'fuentes', kind: 'list', value: ['uno', 'dos'] },
    { key: 'date', kind: 'date', value: '2026-12-27' },
  ])
  expect(readProperties(Text.of(['---', 'hola']))).toEqual([])
})

it('changes its own line and no other', () => {
  expect(set(NOTE, 'subject', 'Física')).toBe(
    NOTE.replace('Análisis II  # la de 2026', 'Física  # la de 2026'),
  )
  expect(set(NOTE, 'tags', ['parcial'])).toBe(NOTE.replace('[parcial, "a, b"]', '[parcial]'))
  expect(set(NOTE, 'fuentes', ['uno', 'tres'])).toBe(NOTE.replace('- dos', '- tres'))
  expect(set(NOTE, 'date', null)).toBe(NOTE.replace('date: 2026-12-27\n', ''))
  expect(set(NOTE, 'title', '¿Qué es: un límite?')).toBe(
    NOTE.replace('2026-12-27\n', '2026-12-27\ntitle: "¿Qué es: un límite?"\n'),
  )
  // A map is for whoever wrote it.
  expect(set(NOTE, 'autor', 'Ana')).toBeNull()
})

it('starts them, and takes the lines away with the last one', () => {
  expect(set('hola', 'tags', ['uno'])).toBe('---\ntags: [uno]\n---\n\nhola')
  expect(set('---\ntags: [uno]\n---\n\nhola', 'tags', [])).toBe('hola')
  expect(set('hola', 'tags', [])).toBeNull()
})
