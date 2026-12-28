import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { forgetLesson, keepLesson, useKeptLesson, type KeptLesson } from './kept-lesson'

const lesson = (id: string, raw = 'PREGUNTA: ¿Qué es?'): KeptLesson => ({
  id,
  topic: id,
  subjectId: null,
  subject: null,
  sample: false,
  folder: false,
  opening: 'Tema',
  steps: [{ raw, answer: null, option: null }],
})
const kept = (where: string) => renderHook(() => useKeptLesson(where)).result.current?.id
const size = () => (localStorage.getItem('campus.class.v1') ?? '').length

beforeEach(() => localStorage.clear())
afterEach(() => vi.useRealTimers())

it('one per folder, and only of the last folders', () => {
  for (const where of ['a', 'b', 'c', 'd']) keepLesson(where, lesson(`de ${where}`))
  keepLesson('d', lesson('otra de d'))
  expect(['a', 'b', 'c', 'd'].map(kept)).toEqual([undefined, 'de b', 'de c', 'otra de d'])
})

it('one that got too long stays as it was', () => {
  keepLesson('a', lesson('corta'))
  const before = size()
  keepLesson('a', lesson('larga', 'x'.repeat(200_000)))
  expect(kept('a')).toBe('corta')
  expect(size()).toBe(before)
})

it('ending one does not take away another that is in its place', () => {
  keepLesson('a', lesson('nueva'))
  forgetLesson('a', 'vieja')
  expect(kept('a')).toBe('nueva')
  forgetLesson('a', 'nueva')
  expect(size()).toBe(0)
})

it('what is old or broken is not offered', () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-08-01T12:00:00') })
  keepLesson('a', lesson('vieja'))
  vi.setSystemTime(new Date('2026-08-09T12:00:00'))
  expect(kept('a')).toBeUndefined()
  for (const text of ['{', '{}', '[null]', '[{"where":"a","at":9e15,"lesson":{}}]']) {
    localStorage.setItem('campus.class.v1', text)
    expect(kept('a')).toBeUndefined()
  }
})
