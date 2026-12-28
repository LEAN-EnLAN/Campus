import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useBlock } from './use-block'

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ now: new Date(2026, 11, 27, 18) })
})
afterEach(() => vi.useRealTimers())

it('starting one here keeps the one another folder has not answered for', () => {
  const { result } = renderHook(() => useBlock())
  act(() => result.current.start('there', 25))
  act(() => vi.advanceTimersByTime(10 * 60_000))
  act(() => result.current.start('here', 25))
  expect(result.current.block?.goalId).toBe('here')

  // While this one is there, and in a folder that is not its own, it waits.
  act(() => result.current.bringBack(['there']))
  expect(result.current.block?.goalId).toBe('here')
  act(() => result.current.clear())
  act(() => result.current.bringBack(['here']))
  expect(result.current.block).toBeNull()

  act(() => result.current.bringBack(['there']))
  expect(result.current.block).toMatchObject({
    goalId: 'there',
    phase: 'asking',
    doneMs: 10 * 60_000,
  })
  act(() => result.current.clear())
  act(() => result.current.bringBack(['there']))
  expect(result.current.block).toBeNull()
})
