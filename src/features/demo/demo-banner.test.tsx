import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { DemoBanner } from './demo-banner'

const steps: string[] = []
const demo = vi.hoisted(() => ({
  active: true,
  start: vi.fn(),
  leave: vi.fn(),
  toCloud: vi.fn(),
}))
vi.mock('@/lib/runtime/demo', () => ({ useDemo: () => demo }))

const toSignUp = async () => void steps.push('form')
beforeEach(() => {
  steps.length = 0
  sessionStorage.clear()
  demo.leave.mockReset()
  demo.toCloud.mockReset().mockImplementation(async () => void steps.push('cloud'))
})

it('"Crear cuenta gratis" is on the form for a new account before the demo closes', async () => {
  render(<DemoBanner toSignUp={toSignUp} />)
  await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta gratis' }))
  await waitFor(() => expect(steps).toEqual(['form', 'cloud']))
  expect(demo.leave).not.toHaveBeenCalled()
})

it('a build without accounts leaves the demo instead', async () => {
  demo.toCloud.mockRejectedValue(new Error('no cloud'))
  render(<DemoBanner toSignUp={toSignUp} />)
  await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta gratis' }))
  await waitFor(() => expect(demo.leave).toHaveBeenCalled())
})
