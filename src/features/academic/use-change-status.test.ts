import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { cursadaKey } from '@/domain/course-summary'

import { DISMISSED_NOTES_KEY } from './dismissed-notes'
import { startsNow } from './use-change-status'

const kept = () => JSON.parse(localStorage.getItem(DISMISSED_NOTES_KEY) ?? '[]') as string[]

beforeEach(() => localStorage.clear())
afterEach(() => vi.useRealTimers())

it('who starts a cursada once the term is over is asked about it at the end of the next', () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 27) })
  startsNow({ id: 'a', term: 'anual' })
  expect(kept()).toEqual([cursadaKey('a', '2026')])
})

it('in the middle of the term there is nothing to put off', () => {
  vi.useFakeTimers({ now: new Date(2026, 4, 10) })
  startsNow({ id: 'a', term: 'anual' })
  expect(kept()).toEqual([])
})
