import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { edge, state, subject } from '@/domain/test-fixtures'
import type { AcademicItem, PrerequisiteEdge } from '@/domain/types'
import type { CampusBackend, CreateItemInput } from '@/lib/backends/types'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
  type FakeStore,
} from '../../../tests/support/fake-campus-backend'
import { FinalsScreen } from './finals-screen'

const twice = (from: string, requires: string): PrerequisiteEdge[] => [
  edge(from, requires, 'to_take'),
  edge(from, requires, 'to_pass'),
]

/** The academic fake plus an in-memory items table. */
function backendFor(store: FakeStore, items: AcademicItem[] = []) {
  const base = fakeCampusBackend(store)
  const create = vi.fn(async (input: CreateItemInput) => {
    const created: AcademicItem = {
      id: `i${items.length + 1}`,
      curriculumSubjectId: input.curriculumSubjectId,
      kind: input.kind,
      title: input.title,
      startsAt: null,
      dueAt: input.dueAt,
      status: 'open',
      notes: null,
    }
    items.push(created)
    return created
  })
  const backend = {
    ...base,
    items: { list: async () => [...items], create },
  } as unknown as CampusBackend
  return { backend, create }
}

describe('Finales', () => {
  /**
   *   am1 ─┬─> am2 ──> sup        (sup also needs alg aprobada to rendir)
   *   alg ─┘
   *   fis1 ──> fis2
   */
  const store = () =>
    emptyStore({
      subjects: [
        subject('am1', 'Análisis Matemático I', { yearLevel: 1, displayOrder: 1 }),
        subject('alg', 'Álgebra', { yearLevel: 1, displayOrder: 2 }),
        subject('fis1', 'Física I', { yearLevel: 1, displayOrder: 3 }),
        subject('am2', 'Análisis Matemático II', { yearLevel: 2, displayOrder: 4 }),
        subject('fis2', 'Física II', { yearLevel: 2, displayOrder: 5 }),
        subject('sup', 'Matemática Superior', { yearLevel: 3, displayOrder: 6 }),
      ],
      prerequisites: [
        ...twice('am2', 'am1'),
        ...twice('am2', 'alg'),
        ...twice('fis2', 'fis1'),
        ...twice('sup', 'am2'),
        edge('sup', 'alg', 'to_pass'),
      ],
      states: [
        state('am1', 'regularized'),
        state('alg', 'regularized'),
        state('fis1', 'regularized'),
        state('am2', 'regularized'),
      ],
    })

  const bookedFinal: AcademicItem = {
    id: 'f1',
    curriculumSubjectId: 'alg',
    kind: 'final',
    title: 'Final de Álgebra',
    startsAt: null,
    dueAt: '2099-03-02T13:00:00.000Z',
    status: 'open',
    notes: null,
  }

  it('orders regularizadas by what their final habilita, ties in plan order', async () => {
    await renderScreen(<FinalsScreen />, backendFor(store(), [bookedFinal]).backend)
    const section = await screen.findByRole('list', { name: /^Finales pendientes/ })

    const order = within(section)
      .getAllByRole('heading', { level: 2 })
      .map((h) => within(h).getByRole('link').textContent)
    expect(order).toEqual([
      'Álgebra',
      'Análisis Matemático I',
      'Física I',
      'Análisis Matemático II',
    ])
    expect(within(section).getByText('Habilita el final de 2 materias')).toBeInTheDocument()
    expect(within(section).getAllByText('Habilita el final de 1 materia')).toHaveLength(3)

    // The booked one shows its date instead of offering to book it again.
    expect(await within(section).findByText(/^Rendís /)).toBeInTheDocument()
    expect(
      within(section).queryByRole('button', { name: 'Agendar final de Álgebra' }),
    ).toBeNull()
    // Nobody wrote when that enrolment closes: that is how a mesa is lost.
    expect(
      within(section).getByRole('button', {
        name: 'Anotar cuándo cierra la inscripción de Álgebra',
      }),
    ).toBeInTheDocument()
    // am2's final warns that am1 and alg are not aprobadas.
    expect(within(section).getAllByText('Correlativas')).toHaveLength(1)
  })

  it('names what a final habilita, and what else each one asks for', async () => {
    await renderScreen(<FinalsScreen />, backendFor(store()).backend)
    const list = (await screen.findByText('Habilita el final de 2 materias')).closest(
      'details',
    )!
    expect(list.open).toBe(false)
    expect(
      within(list)
        .getAllByRole('listitem', { hidden: true })
        .map((li) => li.textContent),
    ).toEqual([
      'Análisis Matemático II (también pide Análisis Matemático I)',
      'Matemática Superior (también pide Análisis Matemático II)',
    ])
  })

  it('"Agendar final" opens quick capture on a Final for that subject', async () => {
    const spies = backendFor(store())
    await renderScreen(<FinalsScreen />, spies.backend)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Agendar final de Física I' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Agregar final' })).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: 'Tipo' })).toHaveValue('final')
    expect(within(dialog).getByRole('combobox', { name: 'Materia' })).toHaveValue('fis1')

    await user.click(within(dialog).getByRole('button', { name: /Guardar/ }))
    await waitFor(() =>
      expect(spies.create).toHaveBeenCalledWith({
        title: 'Final de Física I',
        kind: 'final',
        curriculumSubjectId: 'fis1',
        dueAt: null,
      }),
    )
  })

  it('does not call a final unbooked when the dates could not be read', async () => {
    const { backend } = backendFor(store())
    backend.items.list = () => Promise.reject(new Error('sin red'))
    await renderScreen(<FinalsScreen />, backend)
    expect(await screen.findByRole('button', { name: /Reintentar|Probar/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Agendar final/ })).toBeNull()
  })

  it('explains itself when there are no regularizadas', async () => {
    const s = store()
    s.states = [state('am1', 'passed'), state('alg', 'in_progress')]
    await renderScreen(<FinalsScreen />, backendFor(s).backend)
    expect(await screen.findByText('No tenés finales pendientes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Agendar final/ })).not.toBeInTheDocument()
  })
})
