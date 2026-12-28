import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { state, subject } from '@/domain/test-fixtures'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
} from '../../../tests/support/fake-campus-backend'
import { useAcademicPlan } from './queries'
import { SubjectStatusControl } from './subject-status-control'

function Screen() {
  return useAcademicPlan().views.map((s) => <SubjectStatusControl key={s.id} subject={s} />)
}
async function choose(label: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /^Estado de Álgebra/ }))
  const menu = screen.getByRole('group', { name: 'Elegir estado de Álgebra' })
  await user.click(within(menu).getByRole('button', { name: label }))
  return user
}
const setup = async (over: Partial<ReturnType<typeof state>>) => {
  const store = emptyStore({
    subjects: [subject('alg', 'Álgebra')],
    states: [{ ...state('alg', 'regularized'), ...over }],
  })
  await renderScreen(<Screen />, fakeCampusBackend(store))
  return store
}

describe('SubjectStatusControl', () => {
  it('a slip that erases the cursada can be undone, with its year and its aplazos', async () => {
    const store = await setup({ startedAt: '2024-03-01T12:00:00.000Z', failedFinals: 2 })
    const user = await choose('Sin marcar')
    await waitFor(() => expect(store.states).toEqual([]))

    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(store.states).toHaveLength(1))
    expect(store.states[0]).toMatchObject({ status: 'regularized', failedFinals: 2 })
    expect(new Date(store.states[0]!.startedAt!).getFullYear()).toBe(2024)
  })

  it('says nothing more when nothing is lost', async () => {
    const store = await setup({ startedAt: null, failedFinals: 0 })
    await choose('Aprobada')
    await waitFor(() => expect(store.states[0]).toMatchObject({ status: 'passed' }))
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull()
  })
})
