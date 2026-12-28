import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { EMPTY_STUDY } from '@/domain/study-data'
import type { StudyGoal } from '@/domain/study-plan'

import { renderRoute } from '../../../tests/unit/helpers/render-route'
import { studyStore, TodayProviders } from '../../../tests/support/today-providers'
import { BlockWatch, useBlockMark } from './block-watch'

const goal: StudyGoal = {
  id: 'g',
  title: 'Análisis II',
  subjectId: null,
  unit: 'ejercicios',
  total: 500,
  studyDays: 15,
  startsOn: '2026-12-20',
  dueOn: '2027-01-20',
  createdAt: '2026-12-20T12:00:00.000Z',
}
const rings = vi.fn()

function Frame() {
  return (
    <>
      <BlockWatch />
      <output>{useBlockMark()?.short ?? 'nada'}</output>
    </>
  )
}
function mount(path: string, goalId = 'g', leftMs = 1000) {
  localStorage.setItem(
    'campus.block.v1',
    JSON.stringify({
      phase: 'running',
      goalId,
      startedAt: new Date().toISOString(),
      plannedMs: 1_500_000,
      doneMs: 1_500_000 - leftMs,
      since: Date.now(),
    }),
  )
  const { backend } = studyStore({ ...EMPTY_STUDY, goals: [goal] })
  renderRoute(
    () => (
      <TodayProviders backend={backend}>
        <Frame />
      </TodayProviders>
    ),
    path,
  )
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  localStorage.clear()
  rings.mockClear()
  vi.useFakeTimers({ now: new Date(2026, 11, 27, 18), shouldAdvanceTime: true })
  vi.stubGlobal('AudioContext', rings)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('on another screen the minutes are said, and the end rings once and says so', async () => {
  mount('/courses')
  await wait(300)
  expect(screen.getByText('1 min')).toBeInTheDocument()
  expect(rings).not.toHaveBeenCalled()

  await wait(2000)
  expect(rings).toHaveBeenCalledOnce()
  expect(screen.getByText('Fin')).toBeInTheDocument()
  expect(screen.getByText('Terminó el bloque.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Anotar' })).toBeInTheDocument()
})

it('on Hoy it rings, and the screen itself is the notice', async () => {
  mount('/today')
  await wait(2300)
  expect(rings).toHaveBeenCalledOnce()
  expect(screen.queryByText('Terminó el bloque.')).toBeNull()
})

it('one of another folder is not talked about here', async () => {
  mount('/courses', 'elsewhere')
  await wait(2300)
  expect(screen.getByText('nada')).toBeInTheDocument()
  expect(screen.queryByText('Terminó el bloque.')).toBeNull()
})

it('the sound is got ready with a click, asleep, for a bell that rings long after it', async () => {
  const audio = {
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  }
  rings.mockImplementation(() => audio)
  mount('/courses', 'g', 60_000)
  await wait(300)
  act(() => document.body.click())
  await wait(10)
  expect(audio.suspend).toHaveBeenCalledOnce()
  await wait(61_000)
  expect(rings).toHaveBeenCalledOnce()
  expect(audio.resume).toHaveBeenCalledTimes(2)
})
