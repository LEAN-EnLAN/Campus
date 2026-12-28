import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import type * as Client from '@/lib/agent/client'
import type { Dictation, DictationEvent } from '@/lib/agent/client'

import { DictateButton } from './dictate-button'

const mic = { stop: vi.fn(async () => {}), cancel: vi.fn(async () => {}) }
let open: (dictation: Dictation | null) => void
let tell: (event: DictationEvent) => void
vi.mock('@/lib/agent/client', async (original) => ({
  ...(await original<typeof Client>()),
  startDictation: ({ onEvent }: { onEvent: (event: DictationEvent) => void }) => {
    tell = onEvent
    return new Promise((resolve) => (open = resolve))
  },
}))

const onText = vi.fn()
const show = () =>
  render(<DictateButton engine="local" onStart={vi.fn()} onText={onText} onError={vi.fn()} />)
beforeEach(() => vi.clearAllMocks())

it('stopped while the microphone was still opening, it does stop', async () => {
  const user = userEvent.setup()
  show()
  await user.click(screen.getByRole('button', { name: 'Dictar' }))
  await user.click(screen.getByRole('button', { name: 'Terminar de dictar' }))
  expect(mic.stop).not.toHaveBeenCalled()
  await act(async () => open(mic))
  expect(mic.stop).toHaveBeenCalledOnce()
  act(() => tell({ seq: 1, type: 'done', ok: true, reason: 'completed' }))
  expect(screen.getByRole('button', { name: 'Dictar' })).toBeEnabled()
})

it('leaving the screen lets go of a microphone that was still opening', async () => {
  const user = userEvent.setup()
  const { unmount } = show()
  await user.click(screen.getByRole('button', { name: 'Dictar' }))
  unmount()
  await act(async () => open(mic))
  expect(mic.cancel).toHaveBeenCalledOnce()
  tell({ seq: 1, type: 'partial', text: 'algo' })
  expect(onText).not.toHaveBeenCalled()
})
