import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { state, subject } from '@/domain/test-fixtures'
import { useAcademicPlan } from '@/features/academic/queries'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
} from '../../../tests/support/fake-campus-backend'
import { CursadaReview } from './cursada-review'

function Screen() {
  return <CursadaReview subjects={useAcademicPlan().views} />
}
const setup = () => {
  const store = emptyStore({
    subjects: [subject('am1', 'Análisis Matemático I'), subject('ag', 'Álgebra')],
    states: [state('am1', 'in_progress'), state('ag', 'passed')],
  })
  return { store, backend: fakeCampusBackend(store) }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T12:00:00'))
})
afterEach(() => vi.useRealTimers())

describe('¿Terminó la cursada?', () => {
  it('asks only about what is being taken, and one tap answers', async () => {
    const { store, backend } = setup()
    await renderScreen(<Screen />, backend)
    const user = userEvent.setup()

    const review = (await screen.findByText('¿Terminó la cursada?')).closest('details')!
    expect(within(review).getAllByRole('listitem')).toHaveLength(1)
    expect(store.writes).toEqual([])

    await user.click(screen.getByText('¿Terminó la cursada?'))
    await user.click(
      screen.getByRole('button', { name: 'Análisis Matemático I: regularizada' }),
    )
    await waitFor(() =>
      expect(store.writes.at(-1)).toEqual([
        { curriculumSubjectId: 'am1', status: 'regularized' },
      ]),
    )
    await waitFor(() => expect(screen.queryByText('¿Terminó la cursada?')).toBeNull())
  })

  it('"La sigo" changes nothing and stops asking', async () => {
    const { store, backend } = setup()
    await renderScreen(<Screen />, backend)
    const user = userEvent.setup()
    await user.click(await screen.findByText('¿Terminó la cursada?'))
    await user.click(
      screen.getByRole('button', { name: 'Análisis Matemático I: la sigo cursando' }),
    )
    expect(screen.queryByText('¿Terminó la cursada?')).toBeNull()
    expect(store.writes).toEqual([])
  })

  it('says nothing in the middle of the year', async () => {
    vi.setSystemTime(new Date('2026-09-10T12:00:00'))
    const { backend } = setup()
    await renderScreen(<Screen />, backend)
    expect(screen.queryByText('¿Terminó la cursada?')).toBeNull()
  })
})
