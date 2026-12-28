import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { CampusBackend } from '@/lib/backends/types'
import { ThemeProvider } from '@/lib/theme/theme-context'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
} from '../../../tests/support/fake-campus-backend'
import { CampusCalendar } from './campus-calendar'

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 2, 12) }))
afterEach(() => vi.useRealTimers())

it('says no year in a week that has this one in it, and says it in the one before', async () => {
  const backend = {
    ...fakeCampusBackend(emptyStore()),
    items: { list: async () => [] },
  } as unknown as CampusBackend
  await renderScreen(
    <ThemeProvider>
      <CampusCalendar />
    </ThemeProvider>,
    backend,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Semana' }))
  const title = screen.getByRole('heading', { level: 1 })
  expect(title).toHaveTextContent('diciembre y enero')
  expect(title).not.toHaveTextContent('2026')

  await userEvent.click(screen.getByRole('button', { name: 'Semana anterior' }))
  expect(title).toHaveTextContent('2026')
})
