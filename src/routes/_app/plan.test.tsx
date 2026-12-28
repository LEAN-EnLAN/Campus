import { screen, within } from '@testing-library/react'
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
import { Route as PlanRoute } from './plan'

const Plan = PlanRoute.options.component!

const twice = (from: string, requires: string): PrerequisiteEdge[] => [
  edge(from, requires, 'to_take'),
  edge(from, requires, 'to_pass'),
]

/** The academic fake plus an in-memory items table, with every write spied on. */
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
  const setSubjectStatus = vi.spyOn(base.academic, 'setSubjectStatus')
  const setSubjectStatuses = vi.spyOn(base.academic, 'setSubjectStatuses')
  const backend = {
    ...base,
    items: { list: async () => [...items], create },
  } as unknown as CampusBackend
  return { backend, create, setSubjectStatus, setSubjectStatuses }
}

describe('Plan: simulador', () => {
  // Year 1 holds a subject in progress, so its disclosure opens on its own.
  const store = () =>
    emptyStore({
      subjects: [
        subject('am1', 'Análisis Matemático I', { displayOrder: 1, term: '1c' }),
        subject('alg', 'Álgebra', { displayOrder: 2, term: '1c' }),
        subject('fis1', 'Física I', { displayOrder: 3, term: '2c' }),
        subject('am2', 'Análisis Matemático II', { displayOrder: 4, term: '2c' }),
        subject('fis2', 'Física II', { displayOrder: 5, term: 'anual' }),
      ],
      prerequisites: [...twice('am2', 'am1'), ...twice('am2', 'alg'), ...twice('fis2', 'fis1')],
      states: [state('am1', 'regularized'), state('fis1', 'in_progress')],
    })

  const node = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) })

  it('shows what a hypothesis opens, and never writes', async () => {
    const s = store()
    const spies = backendFor(s)
    await renderScreen(<Plan />, spies.backend)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Simular' }))
    expect(screen.getByRole('heading', { name: 'Simulación: nada se guarda' })).toHaveFocus()
    expect(node('Análisis Matemático II')).toHaveAccessibleName(/Bloqueada/)

    await user.click(node('Álgebra'))
    await user.click(node('Física I'))

    // On the tree itself, and as the score.
    expect(node('Análisis Matemático II')).toHaveAccessibleName(/Disponible/)
    const bar = screen.getByRole('region', { name: /^Simulación/ })
    expect(bar).toHaveTextContent('2 para cursar: Análisis Matemático II, Física II.')

    // Filter by cuatrimestre: Física II is anual, Análisis Matemático II is 2° cuatr.
    await user.click(within(bar).getByRole('button', { name: '2° cuatr.' }))
    expect(bar).toHaveTextContent('1 para cursar: Análisis Matemático II.')

    expect(s.writes).toEqual([])
    expect(s.states.map((x) => [x.curriculumSubjectId, x.status])).toEqual([
      ['am1', 'regularized'],
      ['fis1', 'in_progress'],
    ])
    expect(spies.setSubjectStatus).not.toHaveBeenCalled()
    expect(spies.setSubjectStatuses).not.toHaveBeenCalled()
    expect(spies.create).not.toHaveBeenCalled()
  })

  it('says by name what losing one would close, and a tap brings it back', async () => {
    const s = emptyStore({
      subjects: [
        subject('am1', 'Análisis Matemático I', { displayOrder: 1, term: '1c' }),
        subject('am2', 'Análisis Matemático II', { displayOrder: 2, term: '2c' }),
      ],
      prerequisites: twice('am2', 'am1'),
      states: [state('am1', 'regularized')],
    })
    await renderScreen(<Plan />, backendFor(s).backend)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Simular' }))
    const bar = screen.getByRole('region', { name: /^Simulación/ })

    // Regularizada: passed, then lost, then as it is.
    await user.click(node('Análisis Matemático I'))
    expect(bar).toHaveTextContent('No cambia nada más')
    await user.click(node('Análisis Matemático I'))
    expect(bar).toHaveTextContent('1 se cierra: Análisis Matemático II.')
    expect(node('Análisis Matemático II')).toHaveAccessibleName(/Bloqueada/)
    await user.click(within(bar).getByRole('button', { name: 'Análisis Matemático II' }))
    expect(node('Análisis Matemático II')).toHaveFocus()

    await user.click(node('Análisis Matemático I'))
    expect(bar).toHaveTextContent('Tocá lo que vas a meter')
    expect(s.writes).toEqual([])
  })

  it('the total counts what is imagined, and goes back with it', async () => {
    await renderScreen(<Plan />, backendFor(store()).backend)
    const user = userEvent.setup()
    const toggle = await screen.findByRole('button', { name: 'Simular' })
    const total = () => screen.getByRole('progressbar', { name: /materias aprobadas/ })
    expect(total()).toHaveAttribute('aria-valuenow', '0')

    await user.click(toggle)
    await user.click(node('Álgebra'))
    await user.click(node('Álgebra'))
    expect(total()).toHaveAttribute('aria-valuenow', '1')

    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(total()).toHaveAttribute('aria-valuenow', '0')
  })

  it('leaving the simulation brings the real plan back', async () => {
    const s = store()
    await renderScreen(<Plan />, backendFor(s).backend)
    const user = userEvent.setup()

    const toggle = await screen.findByRole('button', { name: 'Simular' })
    await user.click(toggle)
    // One tap regularizes, the next one passes it.
    await user.click(node('Álgebra'))
    expect(node('Álgebra')).toHaveAccessibleName(/Regularizada/)
    await user.click(node('Álgebra'))
    expect(node('Álgebra')).toHaveAccessibleName(/Aprobada/)

    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(screen.queryByRole('region', { name: /^Simulación/ })).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(toggle).toHaveFocus()
    expect(node('Álgebra')).toHaveAccessibleName(/Disponible/)

    // Back in: nothing imagined survived.
    await user.click(toggle)
    expect(node('Álgebra')).toHaveAccessibleName(/Disponible/)
    expect(s.writes).toEqual([])
  })

  it('is not offered when the plan has no published correlativas', async () => {
    const s = store()
    const base = backendFor(s).backend
    const backend = {
      ...base,
      catalog: {
        curriculumBundle: async () => ({
          ...(await base.catalog.curriculumBundle('plan-1')),
          prerequisites: [],
          prerequisitesKnown: false,
        }),
      },
    } as unknown as CampusBackend
    await renderScreen(<Plan />, backend)
    expect(
      await screen.findByText(/no publicó las correlatividades de este plan/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument()
  })
})

describe('Plan: lo que no cargó', () => {
  it('asks again for what failed, and shows the plan once it answers', async () => {
    const { backend } = backendFor(emptyStore({ subjects: [subject('am1', 'Análisis I')] }))
    const states = vi
      .spyOn(backend.academic, 'subjectStates')
      .mockRejectedValueOnce(new Error('Sin respuesta'))
    const context = vi.spyOn(backend.academic, 'context')
    await renderScreen(<Plan />, backend)

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: 'Simular' })).toBeInTheDocument()
    expect(states).toHaveBeenCalledTimes(2)
    expect(context).toHaveBeenCalledTimes(1)
  })
})
