import { useEffect, useRef, type KeyboardEvent } from 'react'

import { addDays } from './academic-events'
import { calendarDayParam, parseCalendarDay } from './calendar-search'

const STEP: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

/** The same day of the next month, or its last one: 31 January goes to 28 February. */
function sameDayOf(day: Date, months: number): Date {
  const last = new Date(day.getFullYear(), day.getMonth() + months + 1, 0)
  return new Date(last.getFullYear(), last.getMonth(), Math.min(day.getDate(), last.getDate()))
}

/** Where a key takes the student from a day. Null when it is not one of ours. */
export function dayFromKey(day: Date, key: string, page: 'month' | 'week'): Date | null {
  const step = STEP[key]
  // In the week, up and down scroll its hours.
  if (step !== undefined) return page === 'week' && step % 7 === 0 ? null : addDays(day, step)
  if (key === 'Home') return addDays(day, -((day.getDay() + 6) % 7))
  if (key === 'End') return addDays(day, 6 - ((day.getDay() + 6) % 7))
  const by = key === 'PageUp' ? -1 : key === 'PageDown' ? 1 : 0
  if (by === 0) return null
  return page === 'week' ? addDays(day, 7 * by) : sameDayOf(day, by)
}

/**
 * The arrows go from day to day, and past the edge to the next month or week. A day
 * says which one it is in `data-day`; what takes its focus says `data-day-focus`.
 */
export function useDayKeys(
  page: 'month' | 'week',
  /** Changes when the days on screen do. */
  shown: string,
  onGo: (day: Date) => void,
) {
  const root = useRef<HTMLDivElement>(null)
  const pending = useRef<string | null>(null)
  const focusDay = (key: string) => {
    const day = root.current?.querySelector<HTMLElement>(`[data-day="${key}"] [data-day-focus]`)
    day?.focus()
    return Boolean(day)
  }
  useEffect(() => {
    if (pending.current) focusDay(pending.current)
    pending.current = null
  }, [shown])

  /** Another page of days, with the focus on one of them. */
  const go = (day: Date) => {
    pending.current = calendarDayParam(day)
    onGo(day)
  }
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const at = (event.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day
    const day = parseCalendarDay(at)
    const next = day && dayFromKey(day, event.key, page)
    if (!next) return
    event.preventDefault()
    // A page is a page, even when that day already shows at the edge of this one.
    if (event.key.startsWith('Page') || !focusDay(calendarDayParam(next))) go(next)
  }
  return { root, onKeyDown, go }
}
