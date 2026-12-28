import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { computeSubjectViews } from '@/domain/availability'
import { parseTaking } from '@/domain/taking-intake'
import { state, subject } from '@/domain/test-fixtures'
import { heardItem } from '@/features/items/heard-item'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
} from '../../../tests/support/fake-campus-backend'
import { HeardDate, HeardTaking } from './heard'

const subjects = [
  subject('am1', 'Análisis Matemático I'),
  subject('am2', 'Análisis Matemático II'),
  subject('fis2', 'Física II'),
  subject('sin', 'Sintaxis y Semántica de los Lenguajes'),
]
const states = [state('am1', 'passed')]
const views = computeSubjectViews({ subjects, prerequisites: [], states })
const way = { ask: vi.fn<() => void>() as (() => void) | null, close: vi.fn(), done: vi.fn() }

beforeEach(() => {
  localStorage.clear()
  way.ask = vi.fn()
  way.close.mockReset()
  way.done.mockReset()
})

const mountDate = async (saves: boolean) => {
  const onAdd = vi.fn(async () => saves)
  // A Sunday.
  const { heard, values } = heardItem(
    'Parcial de Sintaxis el viernes a las 9',
    new Date(2026, 11, 27, 12),
    views,
  )
  await renderScreen(
    <HeardDate heard={heard} title={values.title} onAdd={onAdd} onEdit={vi.fn()} way={way} />,
    fakeCampusBackend(emptyStore({ subjects })),
  )
  return onAdd
}

it('a date is shown first, and Enter saves it', async () => {
  const onAdd = await mountDate(true)
  expect(
    screen.getByText(
      'Parcial · viernes, 1 de enero · 09:00 · Sintaxis y Semántica de los Lenguajes',
    ),
  ).toBeInTheDocument()
  expect(onAdd).not.toHaveBeenCalled()
  await userEvent.keyboard('{Enter}')
  expect(onAdd).toHaveBeenCalledOnce()
  await waitFor(() => expect(way.done).toHaveBeenCalledOnce())
})

it('one that could not be saved stays there to try again', async () => {
  await mountDate(false)
  await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar' })).toBeEnabled())
  expect(way.done).not.toHaveBeenCalled()
})

it('it can always be a question instead', async () => {
  const onAdd = await mountDate(true)
  await userEvent.click(screen.getByRole('button', { name: 'Preguntar' }))
  expect(way.ask).toHaveBeenCalledOnce()
  expect(onAdd).not.toHaveBeenCalled()
})

it('marks what they are taking, all in one, and can be undone', async () => {
  const store = emptyStore({ subjects, states })
  const taking = parseTaking('Curso Análisis 2, Física 2 y Sintaxis', views)!
  await renderScreen(<HeardTaking taking={taking} way={way} />, fakeCampusBackend(store))
  expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(3)
  expect(store.writes).toEqual([])

  await userEvent.click(screen.getByRole('button', { name: 'Marcar' }))
  await waitFor(() => expect(store.states).toHaveLength(4))
  expect(store.writes).toHaveLength(1)
  expect(way.done).toHaveBeenCalledOnce()

  await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
  await waitFor(() => expect(store.states.map((s) => s.curriculumSubjectId)).toEqual(['am1']))
})

it('asks which one when it could be several, and marks none by itself', async () => {
  // With neither of them passed, "análisis" is one or the other.
  const open = computeSubjectViews({ subjects, prerequisites: [], states: [] })
  const taking = parseTaking('curso análisis', open)!
  way.ask = null
  await renderScreen(
    <HeardTaking taking={taking} way={way} />,
    fakeCampusBackend(emptyStore({ subjects })),
  )
  expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0)
  expect(screen.getByRole('button', { name: 'Marcar' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'No' }))
  expect(way.close).toHaveBeenCalledOnce()
})
