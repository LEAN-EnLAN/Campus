import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { edge, state, subject } from '@/domain/test-fixtures'
import type { AcademicItem, Resource } from '@/domain/types'
import type { CampusBackend } from '@/lib/backends/types'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
  type FakeStore,
} from '../../../tests/support/fake-campus-backend'
import { CourseDetailScreen } from './course-detail-screen'

const inDays = (days: number) => {
  const at = new Date()
  at.setDate(at.getDate() + days)
  at.setHours(9, 0, 0, 0)
  return at.toISOString()
}

const item = (id: string, title: string, dueAt: string | null): AcademicItem => ({
  id,
  curriculumSubjectId: 'am2',
  kind: 'midterm',
  title,
  startsAt: null,
  dueAt,
  status: 'open',
  notes: null,
})

/** Análisis II needs AM I and Álgebra; it unlocks Análisis Numérico. */
function setup({
  items = [],
  resources = [],
  over = {},
}: { items?: AcademicItem[]; resources?: Resource[]; over?: Partial<FakeStore> } = {}) {
  const store = emptyStore({
    subjects: [
      subject('am1', 'Análisis Matemático I'),
      subject('ag', 'Álgebra'),
      subject('am2', 'Análisis Matemático II', { yearLevel: 2 }),
      subject('an', 'Análisis Numérico', { yearLevel: 3 }),
    ],
    prerequisites: [
      edge('am2', 'am1', 'to_take'),
      edge('am2', 'ag', 'to_take'),
      edge('am2', 'am1', 'to_pass'),
      edge('an', 'am2', 'to_take'),
    ],
    states: [state('am1', 'passed'), state('ag', 'passed'), state('am2', 'in_progress')],
    ...over,
  })
  const backend: CampusBackend = {
    ...fakeCampusBackend(store),
    items: { list: async () => items } as unknown as CampusBackend['items'],
    resources: {
      list: async () => resources,
      create: async () => {
        throw new Error('not used')
      },
      remove: async () => {},
    },
  }
  return { store, backend }
}

const trigger = () =>
  screen.findByRole('button', { name: /^Estado de Análisis Matemático II:/ })
async function openStatus(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await trigger())
  return screen.findByRole('group', { name: 'Elegir estado de Análisis Matemático II' })
}

describe('the materia header', () => {
  it('shows the status once, folded, and changes it from there', async () => {
    const { store, backend } = setup()
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)
    const user = userEvent.setup()

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Análisis Matemático II' }),
    ).toBeInTheDocument()
    expect(await trigger()).toHaveTextContent('Cursando')
    expect(await trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Aprobada' })).toBeNull()

    const menu = await openStatus(user)
    expect(within(menu).getAllByRole('button', { pressed: true })).toHaveLength(1)
    await user.click(within(menu).getByRole('button', { name: 'Aprobada' }))

    await waitFor(() =>
      expect(store.writes.at(-1)).toEqual([{ curriculumSubjectId: 'am2', status: 'passed' }]),
    )
    await waitFor(async () => expect(await trigger()).toHaveTextContent('Aprobada'))
  })

  it('clears the stored status with Sin marcar and says what the plan derives', async () => {
    const { store, backend } = setup()
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)
    const user = userEvent.setup()

    const menu = await openStatus(user)
    await user.click(within(menu).getByRole('button', { name: 'Sin marcar' }))
    await waitFor(() =>
      expect(store.writes.at(-1)).toEqual([{ curriculumSubjectId: 'am2', status: null }]),
    )
    await waitFor(async () => expect(await trigger()).toHaveTextContent('Disponible'))
    expect(screen.getByText('2° año · Anual')).toBeInTheDocument()
  })

  it('offers one Agregar fecha, which opens the capture for this materia', async () => {
    const { backend } = setup()
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)
    const user = userEvent.setup()

    const add = await screen.findAllByRole('button', { name: 'Agregar fecha' })
    expect(add).toHaveLength(1)
    await user.click(add[0]!)
    expect(await screen.findByRole('dialog', { name: 'Agregar entrega' })).toBeInTheDocument()
  })

  it('with the final owed, that button schedules it', async () => {
    const { backend } = setup({
      over: { states: [state('am1', 'passed'), state('am2', 'regularized')] },
    })
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)
    expect(await screen.findByRole('button', { name: 'Agendar final' })).toBeInTheDocument()
  })
})

describe('what it opens with', () => {
  it('counts the days to the next exam', async () => {
    const { backend } = setup({
      items: [
        item('a', 'Segundo parcial', inDays(8)),
        { ...item('b', 'TP 1', inDays(3)), kind: 'assignment' },
      ],
    })
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)

    const tile = await screen.findByRole('region', { name: 'Parcial' })
    expect(tile).toHaveTextContent('8 días')
    expect(tile).toHaveTextContent('Segundo parcial')
  })

  it('never says nothing is missing for a plan that did not publish its correlativas', async () => {
    const { backend } = setup()
    const unknown: CampusBackend = {
      ...backend,
      catalog: {
        curriculumBundle: async () => ({
          ...(await backend.catalog.curriculumBundle(null as never)),
          prerequisites: [],
          prerequisitesKnown: false,
        }),
      } as unknown as CampusBackend['catalog'],
    }
    await renderScreen(<CourseDetailScreen courseId="am1" />, unknown)

    expect(await screen.findByText('Tu facultad todavía no las publicó.')).toBeInTheDocument()
    expect(screen.queryByText('No te falta ninguna.')).toBeNull()
  })
})

describe('the sections', () => {
  it('lists Material in one place, with its add action inside', async () => {
    const { backend } = setup()
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)

    const material = (await screen.findByRole('heading', { name: 'Material' })).closest(
      'section',
    )!
    expect(screen.getAllByRole('heading', { name: 'Material' })).toHaveLength(1)
    expect(
      within(material).getByRole('button', { name: 'Agregar material' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Agregar material' })).toHaveLength(1)
  })

  it('calls out what a blocked materia is missing and links what it unlocks', async () => {
    const { backend } = setup({ over: { states: [state('am1', 'passed')] } })
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)

    const correlativas = (await screen.findByRole('heading', { name: 'Correlativas' })).closest(
      'section',
    )!
    const cursar = within(correlativas).getByRole('list', { name: /Para cursar/ })
    expect(within(cursar).getByText('Te falta cursarla')).toBeInTheDocument()
    // What is met is folded, not in the list of what is missing.
    expect(within(cursar).queryByText('Análisis Matemático I')).toBeNull()
    expect(within(correlativas).getAllByText('1 cumplida').length).toBeGreaterThan(0)
    const unlocks = screen.getByRole('list', { name: /Habilita/ })
    expect(within(unlocks).getByRole('link', { name: /Análisis Numérico/ })).toHaveAttribute(
      'href',
      '/courses/an',
    )
  })

  it('orders dates by what is still to do and folds the done ones away', async () => {
    const { backend } = setup({
      items: [
        item('a', 'Segundo parcial', inDays(8)),
        item('b', 'Primer parcial', inDays(-10)),
        { ...item('c', 'TP 0', inDays(-20)), status: 'done' },
      ],
    })
    await renderScreen(<CourseDetailScreen courseId="am2" />, backend)

    const fechas = (await screen.findByRole('heading', { name: 'Fechas' })).closest('section')!
    const [first, second] = within(fechas).getAllByRole('listitem')
    expect(first).toHaveTextContent('Primer parcial')
    expect(first).toHaveTextContent('Atrasada')
    expect(second).toHaveTextContent('Segundo parcial')
    expect(second).toHaveTextContent('En 8 días')
    expect(within(fechas).getByText('1 fecha hecha')).toBeInTheDocument()
  })
})
