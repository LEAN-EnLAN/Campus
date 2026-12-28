import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { EMPTY_STUDY, type StudyData } from '@/domain/study-data'
import { addDays, studyDayOf, type StudyGoal } from '@/domain/study-plan'

import { useAsked } from '@/features/assistant/ask'
import { saveProviderKey } from '@/features/assistant/storage'
import { bringPlan, broughtPlan } from '@/lib/demo/brought-plan'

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

function mount(data: StudyData, refuse = false) {
  const { store, backend } = studyStore(data)
  if (refuse) backend.study!.update = () => Promise.reject(new Error('disk'))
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

  it('starts with the plan made on the public page, once', async () => {
    const { title, unit, total, studyDays, startsOn, dueOn } = goal
    bringPlan({ title, unit, total, studyDays, startsOn, dueOn })
    const store = mount(EMPTY_STUDY)
    await userEvent.click(await screen.findByRole('button', { name: 'Empezar' }))

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      /^33 ejercicios de Análisis II/,
    )
    await waitFor(() =>
      expect(store.data.goals).toMatchObject([{ title, total, dueOn, subjectId: null }]),
    )
    expect(broughtPlan(today)).toBeNull()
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

    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(store.data.sessions).toEqual([]))
  })

  it('with one plan done for today, the next one comes', async () => {
    mount({ ...ready, goals: [goal, { ...goal, id: 'h', title: 'Química' }] })
    fireEvent.click(await screen.findByRole('button', { name: /^Empezar: / }))
    const first = screen.getByRole('heading', { level: 1 }).textContent!
    const other = first.includes('Química') ? 'Análisis II' : 'Química'
    fireEvent.click(await screen.findByRole('button', { name: /^Terminar/ }))
    fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /^Justo/ }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(other),
    )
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

describe('a block found on coming back', () => {
  const HOUR = 3_600_000
  const left = (change: object) =>
    localStorage.setItem(
      'campus.block.v1',
      JSON.stringify({
        phase: 'running',
        goalId: 'g',
        startedAt: new Date(Date.now() - HOUR).toISOString(),
        plannedMs: 1_500_000,
        doneMs: 0,
        since: Date.now() - HOUR,
        ...change,
      }),
    )
  const chimes = vi.fn()
  beforeEach(() => {
    chimes.mockClear()
    vi.stubGlobal('AudioContext', chimes)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('asks how much, without ringing for an end of an hour ago', async () => {
    left({})
    mount({ ...ready, goals: [goal] })
    expect(await screen.findByRole('heading', { name: /^25 minutos/ })).toBeInTheDocument()
    expect(chimes).not.toHaveBeenCalled()
  })

  it('rings for one that just ended', async () => {
    left({ since: Date.now() - 1_502_000 })
    mount({ ...ready, goals: [goal] })
    expect(await screen.findByRole('heading', { name: /^25 minutos/ })).toBeInTheDocument()
    expect(chimes).toHaveBeenCalledOnce()
  })

  it('the next day, what was measured is still asked for; what was left on is not', async () => {
    const yesterday = new Date(Date.now() - 20 * HOUR).toISOString()
    left({ phase: 'paused', startedAt: yesterday, doneMs: 1_200_000, since: null })
    mount({ ...ready, goals: [goal] })
    expect(await screen.findByRole('heading', { name: /^20 minutos/ })).toBeInTheDocument()
    cleanup()
    left({ startedAt: yesterday, since: Date.now() - 20 * HOUR })
    mount({ ...ready, goals: [goal] })
    expect(await screen.findByRole('button', { name: /^Empezar:/ })).toBeInTheDocument()
  })

  it('of a plan of another folder leaves this one free to use', async () => {
    left({ goalId: 'elsewhere', since: Date.now() })
    mount(ready)
    expect(await screen.findByRole('textbox')).toBeInTheDocument()
    // And it is still there for the folder it belongs to.
    expect(localStorage.getItem('campus.block.v1')).toContain('elsewhere')
  })

  it('that could not be written down asks again', async () => {
    left({ phase: 'asking', doneMs: 1_500_000, since: null })
    mount({ ...ready, goals: [goal] }, true)
    fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '21' } })
    fireEvent.click(screen.getByRole('button', { name: 'Justo' }))
    expect(await screen.findByText(/No pudimos guardarlo/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: /^25 minutos/ })).toBeInTheDocument()
    // With what they had said, to try again.
    expect(screen.getByRole('spinbutton')).toHaveValue(21)
    expect(screen.queryByText(/^Anotado/)).toBeNull()
  })
})

describe('where the focus goes', () => {
  it('to the number when the card or the question that had it is gone', async () => {
    const user = userEvent.setup()
    mount({ ...ready, goals: [goal] })
    const box = await screen.findByRole('textbox')
    await user.type(box, '60 temas de Historia para dentro de 30 días{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('and an amount can be typed over from empty', async () => {
    const user = userEvent.setup()
    localStorage.setItem(
      'campus.block.v1',
      JSON.stringify({
        phase: 'asking',
        goalId: 'g',
        startedAt: new Date().toISOString(),
        plannedMs: 1_500_000,
        doneMs: 1_500_000,
        since: null,
      }),
    )
    mount({ ...ready, goals: [goal] })
    const amount = await screen.findByRole('spinbutton')
    await user.clear(amount)
    await user.type(amount, '12')
    expect((amount as HTMLInputElement).value).toBe('12')
  })
})

it('the day of the exam is not a date that already passed', async () => {
  mount({ ...ready, goals: [{ ...goal, startsOn: addDays(today, -9), dueOn: today }] })
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
    'Hoy es Análisis II',
  )
  expect(screen.queryByRole('heading', { name: /ya no entra/ })).toBeNull()
})

it('one night to spare is one', async () => {
  const one = { ...goal, total: 10, studyDays: 10, dueOn: addDays(today, 11) }
  mount({ ...ready, goals: [one] })
  expect(await screen.findByText(/te sobra 1 (noche|día)/i)).toBeInTheDocument()
})

it('a date said in the box is asked about, never saved by itself nor taken for a plan', async () => {
  const user = userEvent.setup()
  const store = mount({ ...ready, goals: [goal] })
  const box = await screen.findByRole('textbox')
  await user.type(box, 'Parcial el viernes a las 9{Enter}')
  expect(await screen.findByRole('button', { name: 'Agregar' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'No' }))
  expect(box).toHaveFocus()
  expect(box).toHaveValue('Parcial el viernes a las 9')
  expect(store.data.goals).toHaveLength(1)
})

it('during a break another plan can be chosen', async () => {
  const user = userEvent.setup()
  localStorage.setItem(
    'campus.block.v1',
    JSON.stringify({
      phase: 'break',
      goalId: 'g',
      until: Date.now() + 200_000,
      totalMs: 300_000,
    }),
  )
  mount({ ...ready, goals: [goal, { ...goal, id: 'h', title: 'Historia' }] })
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Análisis II')
  await user.click(screen.getByRole('button', { name: /^33,3 ?Historia/ }))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Historia')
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

describe('the day in one tap', () => {
  const key = { apiKey: 'k', model: 'm', name: 'Un modelo', low: false }
  /** Whoever answers with the student's key, listening. */
  function mountHeard(data: StudyData, asked: (question: string) => void) {
    const { backend } = studyStore(data)
    const Listening = () => {
      useAsked(asked)
      return null
    }
    renderRoute(() => (
      <TodayProviders backend={backend}>
        <TodayScreen />
        <Listening />
      </TodayProviders>
    ))
  }

  it('is asked of whoever answers', async () => {
    const asked = vi.fn()
    saveProviderKey('anthropic', key)
    mountHeard({ ...ready, goals: [goal] }, asked)
    await userEvent.click(await screen.findByRole('button', { name: 'Resumime el día' }))
    expect(asked).toHaveBeenCalledWith(expect.stringMatching(/^Resumime el día/))
  })

  it('is not offered with nobody to answer, nor with nothing written down', async () => {
    mountHeard({ ...ready, goals: [goal] }, vi.fn())
    await screen.findByRole('textbox')
    expect(screen.queryByRole('button', { name: 'Resumime el día' })).toBeNull()
    cleanup()
    saveProviderKey('anthropic', key)
    mountHeard(ready, vi.fn())
    await screen.findByRole('textbox')
    expect(screen.queryByRole('button', { name: 'Resumime el día' })).toBeNull()
  })
})
