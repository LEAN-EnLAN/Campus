import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { EMPTY_STUDY, type StudyData } from '@/domain/study-data'
import { addDays, studyDayOf, type StudyGoal } from '@/domain/study-plan'

import { renderRoute } from '../../../tests/unit/helpers/render-route'
import { studyStore, TodayProviders } from '../../../tests/support/today-providers'
import { TodayScreen } from './today-screen'

vi.mock('@/features/items/queries', () => {
  const mutation = { mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null }
  return {
    useAcademicItems: () => ({ data: [], isLoading: false, error: null, refetch: vi.fn() }),
    useToggleAcademicItem: () => mutation,
    useCreateAcademicItem: () => mutation,
    useUpdateAcademicItem: () => mutation,
    useDeleteAcademicItem: () => mutation,
  }
})
vi.mock('@/features/academic/queries', () => ({
  useSetSubjectStatus: () => ({ mutateAsync: vi.fn() }),
  useAcademicPlan: () => ({
    views: [],
    subjectById: new Map(),
    hasContext: false,
    isLoading: false,
    error: null,
    progress: { total: 0, passed: 0, equivalent: 0 },
  }),
}))

const today = studyDayOf(new Date())
const goal: StudyGoal = {
  id: 'g',
  title: 'Análisis II',
  subjectId: null,
  unit: 'ejercicios',
  total: 500,
  studyDays: 15,
  startsOn: today,
  dueOn: addDays(today, 20),
  createdAt: new Date().toISOString(),
}
const ready: StudyData = {
  ...EMPTY_STUDY,
  preferences: { ...EMPTY_STUDY.preferences, ready: true },
}

function mount(data: StudyData) {
  const { store, backend } = studyStore(data)
  renderRoute(() => (
    <TodayProviders backend={backend}>
      <TodayScreen />
    </TodayProviders>
  ))
  return store
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.useRealTimers())

describe('the first minutes', () => {
  it('goes from nothing to a number in three steps, and keeps it', async () => {
    const user = userEvent.setup()
    const store = mount(EMPTY_STUDY)

    await user.click(await screen.findByRole('button', { name: /^De noche/ }))
    await user.click(screen.getByRole('button', { name: 'Empezar' }))

    const box = await screen.findByRole('textbox')
    const [, month, day] = goal.dueOn.split('-').map(Number)
    await user.type(box, `500 ejercicios de Análisis II para el ${day}/${month}{Enter}`)

    // 500 over 15 of the 20 days: the number the whole app is about.
    expect(await screen.findByText('33,3')).toBeInTheDocument()
    const create = screen.getByRole('button', { name: 'Crear plan' })
    expect(create).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      /^33 ejercicios de Análisis II/,
    )
    await waitFor(() =>
      expect(store.data.goals).toMatchObject([
        { total: 500, studyDays: 15, unit: 'ejercicios' },
      ]),
    )
    expect(store.data.preferences).toMatchObject({ part: 'night', ready: true })
  })

  it('says what to write when it is not a plan', async () => {
    const user = userEvent.setup()
    mount(ready)
    await user.type(await screen.findByRole('textbox'), 'hola{Enter}')
    expect(screen.getByText(/^Así: "120 páginas/)).toBeInTheDocument()
  })
})

describe('a block', () => {
  it('runs, asks how much, saves in one tap, and can be undone', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const store = mount({ ...ready, goals: [goal] })

    fireEvent.click(await screen.findByRole('button', { name: 'Empezar: 25 min' }))
    expect(await screen.findByRole('button', { name: /^Pausar:/ })).toBeInTheDocument()
    // Nothing else competes while it runs.
    expect(screen.queryByRole('heading', { name: 'Tus planes' })).toBeNull()

    act(() => vi.setSystemTime(Date.now() + 25 * 60_000))
    act(() => vi.advanceTimersByTime(1000))

    expect(
      await screen.findByRole('heading', { name: '25 minutos. ¿Cuánto hiciste?' }),
    ).toHaveFocus()
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: /^Justo/ }))

    await waitFor(() =>
      expect(store.data.sessions).toMatchObject([
        { goalId: 'g', amount: 12, minutes: 25, feeling: 'right' },
      ]),
    )
    // The rest of today, and a break.
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('21')
    expect(screen.getByRole('button', { name: /^Seguir ya:/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(store.data.sessions).toEqual([]))
  })

  it('is still there after closing the app', async () => {
    localStorage.setItem(
      'campus.block.v1',
      JSON.stringify({
        phase: 'running',
        goalId: 'g',
        startedAt: new Date(Date.now() - 600_000).toISOString(),
        plannedMs: 1_500_000,
        doneMs: 0,
        since: Date.now() - 600_000,
      }),
    )
    mount({ ...ready, goals: [goal] })
    expect(await screen.findByRole('button', { name: /^Pausar: 1[45]:/ })).toBeInTheDocument()
  })
})

describe('when it does not go as planned', () => {
  it('never raises the number alone: it says it no longer fits and asks', async () => {
    const user = userEvent.setup()
    const late = { ...goal, startsOn: addDays(today, -12), dueOn: addDays(today, 8) }
    const store = mount({ ...ready, goals: [late] })

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^33/)
    expect(
      screen.getByRole('heading', { name: 'A 33,3 por noche ya no entra' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Correr la fecha al/ }))
    await waitFor(() =>
      expect(store.data.goals[0]!.dueOn.localeCompare(late.dueOn)).toBeGreaterThan(0),
    )
  })
})

it('simple mode leaves one thing on the screen, and remembers it', async () => {
  const user = userEvent.setup()
  const store = mount({ ...ready, goals: [goal] })
  await user.click(await screen.findByRole('button', { name: 'Modo simple' }))
  expect(screen.queryByRole('heading', { name: 'Tus planes' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Fechas' })).toBeNull()
  await waitFor(() => expect(store.data.preferences.simple).toBe(true))
})
