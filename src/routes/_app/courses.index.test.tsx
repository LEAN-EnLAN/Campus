import type * as Router from '@tanstack/react-router'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { state, subject } from '@/domain/test-fixtures'

import {
  emptyStore,
  fakeCampusBackend,
  renderScreen,
} from '../../../tests/support/fake-campus-backend'
import { Route } from './courses.index'

const navigate = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof Router>()),
  useNavigate: () => navigate,
}))

const Courses = Route.options.component!

beforeEach(() => {
  localStorage.clear()
  navigate.mockReset()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.spyOn(Route, 'useSearch').mockReturnValue({})
})

const render = () =>
  renderScreen(
    <Courses />,
    fakeCampusBackend(
      emptyStore({
        subjects: [subject('a', 'Álgebra'), subject('f', 'Física I')],
        states: [state('a', 'in_progress'), state('f', 'passed')],
      }),
    ),
  )

describe('Materias: a search', () => {
  it('with no hit in this group offers the whole career', async () => {
    await render()
    const user = userEvent.setup()
    await user.type(await screen.findByRole('searchbox', { name: /Buscar/ }), 'fisica')
    expect(screen.getByText('Ninguna se llama así')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Buscar en todas' }))
    expect(screen.getByRole('link', { name: /Física I/ })).toBeInTheDocument()
  })

  it('on the board an empty column speaks of the search, not of the career', async () => {
    await render()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Tablero' }))
    expect(screen.queryByText('Todavía no aprobaste ninguna.')).toBeNull()
    await user.type(screen.getByRole('searchbox', { name: /Buscar/ }), 'algebra')
    const board = screen.getByRole('region', { name: 'Tablero' })
    expect(within(board).queryByText('Todavía no aprobaste ninguna.')).toBeNull()
    expect(within(board).getAllByText('Ninguna se llama así.')).toHaveLength(3)
  })
})

describe('Materias: coming back', () => {
  it('writes the group and the search down in the address, with no step back of their own', async () => {
    await render()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Todas/ }))
    await user.type(screen.getByRole('searchbox', { name: /Buscar/ }), 'fis')
    expect(navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: { estado: 'todas', buscar: 'fis' }, replace: true }),
    )
  })

  it('opens on what the address says', async () => {
    vi.spyOn(Route, 'useSearch').mockReturnValue({ estado: 'todas', buscar: 'fis' })
    await render()
    expect(await screen.findByRole('searchbox', { name: /Buscar/ })).toHaveValue('fis')
    expect(screen.getByRole('link', { name: /Física I/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Álgebra/ })).toBeNull()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('drops from the address what is not a group', () => {
    const validate = Route.options.validateSearch as (s: Record<string, unknown>) => unknown
    expect(validate({ estado: 'inventado', buscar: 2, vista: 'x' })).toEqual({ buscar: '2' })
  })
})
