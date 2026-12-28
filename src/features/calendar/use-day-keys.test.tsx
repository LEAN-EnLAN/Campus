import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { monthDays, weekOf } from './academic-events'
import { calendarDayParam } from './calendar-search'
import { dayFromKey, useDayKeys } from './use-day-keys'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)
const to = (from: Date, key: string, page: 'month' | 'week' = 'month') => {
  const next = dayFromKey(from, key, page)
  return next && calendarDayParam(next)
}

describe('dayFromKey', () => {
  it('arrows move by a day and by a week, across the end of the year', () => {
    expect(to(day(2026, 12, 31), 'ArrowRight')).toBe('2027-01-01')
    expect(to(day(2026, 12, 28), 'ArrowDown')).toBe('2027-01-04')
    expect(to(day(2027, 1, 1), 'ArrowUp')).toBe('2026-12-25')
  })

  it('Home and End are the Monday and the Sunday, also from a Sunday', () => {
    expect(to(day(2026, 12, 27), 'Home')).toBe('2026-12-21')
    expect(to(day(2026, 12, 27), 'End')).toBe('2026-12-27')
  })

  it('a page is a month, or its last day when that one is shorter', () => {
    expect(to(day(2027, 1, 31), 'PageDown')).toBe('2027-02-28')
    expect(to(day(2027, 3, 31), 'PageUp')).toBe('2027-02-28')
    expect(to(day(2026, 12, 28), 'PageDown', 'week')).toBe('2027-01-04')
  })

  it('leaves the rest alone, and up and down to the hours of the week', () => {
    expect(to(day(2026, 12, 28), 'a')).toBeNull()
    expect(to(day(2026, 12, 28), 'ArrowDown', 'week')).toBeNull()
  })
})

function Week() {
  const [monday, setMonday] = useState(day(2026, 12, 21))
  const keys = useDayKeys('week', calendarDayParam(monday), (next) =>
    setMonday(weekOf(next)[0]!),
  )
  return (
    <div ref={keys.root} onKeyDown={keys.onKeyDown}>
      {weekOf(monday).map((d) => (
        <div key={+d} data-day={calendarDayParam(d)}>
          <button data-day-focus>{calendarDayParam(d)}</button>
        </div>
      ))}
    </div>
  )
}

it('past the edge the days change and the focus lands on the one it was going to', async () => {
  render(<Week />)
  screen.getByRole('button', { name: '2026-12-27' }).focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByRole('button', { name: '2026-12-28' })).toHaveFocus()
  await userEvent.keyboard('{ArrowLeft}')
  expect(screen.getByRole('button', { name: '2026-12-27' })).toHaveFocus()
})

function Month() {
  const [month, setMonth] = useState(day(2027, 1, 1))
  const shown = calendarDayParam(month).slice(0, 7)
  const keys = useDayKeys('month', shown, setMonth)
  return (
    <div ref={keys.root} onKeyDown={keys.onKeyDown} aria-label={shown} role="group">
      {monthDays(month).map((d) => (
        <div key={+d} data-day={calendarDayParam(d)}>
          <button data-day-focus>{calendarDayParam(d)}</button>
        </div>
      ))}
    </div>
  )
}

it('a page changes the month even when the day already shows at the edge of this one', async () => {
  render(<Month />)
  screen.getByRole('button', { name: '2027-01-28' }).focus()
  await userEvent.keyboard('{PageUp}')
  expect(screen.getByRole('group', { name: '2026-12' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '2026-12-28' })).toHaveFocus()
})
