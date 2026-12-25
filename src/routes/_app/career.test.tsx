import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { state, subject } from '@/domain/test-fixtures'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
} from '../../../tests/support/fake-campus-backend'
import { Route as PlanRoute } from './plan'

const Plan = PlanRoute.options.component!

const store = () =>
  emptyStore({
    subjects: [
      subject('a', 'Álgebra'),
      subject('b', 'Física I'),
      subject('c', 'Química'),
      subject('d', 'Análisis I'),
    ],
    states: [state('a', 'passed'), state('b', 'in_progress'), state('c', 'regularized')],
  })

describe('Carrera', () => {
  it('says how far along the degree is, once', async () => {
    await renderScreen(<Plan />, fakeCampusBackend(store()))
    expect(await screen.findAllByText(/^\d+%$/)).toHaveLength(1)
    expect(screen.getByText('25%')).toBeInTheDocument()
  })

  it('shows one subject and what it asks for when picked', async () => {
    const user = userEvent.setup()
    await renderScreen(<Plan />, fakeCampusBackend(store()))
    const chip = await screen.findByRole('button', { name: /^Química/ })
    await user.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('complementary', { name: 'Química' })).toBeInTheDocument()
  })
})
