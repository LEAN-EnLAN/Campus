import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { PlanCard, type PlanDraft } from './plan-card'

const draft: PlanDraft = {
  title: 'Análisis',
  unit: 'ejercicios',
  subjectId: null,
  total: 500,
  dueOn: '2027-01-16',
}
function show(change: Partial<PlanDraft>) {
  const onSubmit = vi.fn()
  render(
    <PlanCard
      draft={{ ...draft, ...change }}
      startsOn="2026-12-27"
      night
      subjectName={null}
      submitLabel="Guardar"
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  return onSubmit
}

it('a plan that was raised keeps its exact number when only its name changes', async () => {
  const user = userEvent.setup()
  // 500 over 17,4 days: what `replanOptions` leaves after raising it.
  const onSubmit = show({ studyDays: 17.4 })
  expect(screen.getByText('17 noches')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Qué'), ' II')
  await user.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'Análisis II', studyDays: 17.4 }),
  )
})

it('does not take half an exercise, or more than fit', async () => {
  const user = userEvent.setup()
  show({})
  const total = screen.getByRole('spinbutton', { name: 'Cuánto' })
  for (const wrong of ['1.5', '100000', '-3']) {
    await user.clear(total)
    await user.type(total, wrong)
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  }
})
