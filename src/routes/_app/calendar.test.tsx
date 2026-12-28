import type * as Router from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CalendarSearch } from '@/features/calendar/calendar-search'

import { Route } from './calendar'

const state = vi.hoisted(() => ({ isLoading: false }))
const navigate = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof Router>()),
  useNavigate: () => navigate,
}))
vi.mock('@/features/items/queries', () => ({
  useAcademicItems: () => ({
    data: state.isLoading ? undefined : [],
    isLoading: state.isLoading,
    error: null,
    refetch: vi.fn(),
  }),
}))
// The grid itself is not what is under test: only what the route decides and hands it.
vi.mock('@/features/calendar/campus-calendar', () => ({
  CampusCalendar: ({
    focusDate,
    view = 'mes',
    day,
    onPlace,
  }: {
    focusDate?: string
    view?: string
    day?: string
    onPlace: (place: CalendarSearch) => void
  }) => (
    <button onClick={() => onPlace({ vista: 'semana', dia: '2026-12-28' })}>
      calendario {focusDate ?? 'sin fecha'} {view} {day}
    </button>
  ),
}))

const Calendar = Route.options.component as () => ReactNode
const search = vi.spyOn(Route, 'useSearch')

beforeEach(() => {
  state.isLoading = false
  navigate.mockReset()
  search.mockReturnValue({})
})

describe('Calendario', () => {
  it('shows a skeleton while loading, never an empty month', () => {
    state.isLoading = true
    render(<Calendar />)

    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(screen.queryByText(/calendario/)).toBeNull()
  })

  it('is there with no dates at all', () => {
    render(<Calendar />)

    expect(screen.getByText(/calendario sin fecha/)).toBeInTheDocument()
    expect(screen.queryByText('Cargando…')).toBeNull()
  })

  it('hands a ?date= deep link to the grid', () => {
    search.mockReturnValue({ date: '2026-11-12' })
    render(<Calendar />)

    expect(screen.getByText(/calendario 2026-11-12/)).toBeInTheDocument()
  })

  it('opens where it was left, and writes down where it goes without one more step back', async () => {
    search.mockReturnValue({ vista: 'agenda', dia: '2027-02-01' })
    render(<Calendar />)
    await userEvent.click(screen.getByText(/sin fecha agenda 2027-02-01/))

    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        search: { vista: 'semana', dia: '2026-12-28' },
        replace: true,
      }),
    )
  })
})

describe('Calendario search params', () => {
  const validate = Route.options.validateSearch as (s: Record<string, unknown>) => unknown

  it('keeps a real day and drops anything else', () => {
    expect(validate({ date: '2026-11-12' })).toEqual({ date: '2026-11-12' })
    expect(validate({ date: '2026-02-30' })).toEqual({})
    expect(validate({ vista: 'semana', dia: '2026-12-28' })).toEqual({
      vista: 'semana',
      dia: '2026-12-28',
    })
    expect(validate({ vista: 'año', dia: 'hoy' })).toEqual({})
    expect(validate({})).toEqual({})
  })
})
