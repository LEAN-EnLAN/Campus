import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback } from 'react'

import { ErrorState, LoadingRows } from '@/components/empty-state'
import {
  validateCalendarSearch,
  type CalendarSearch,
} from '@/features/calendar/calendar-search'
import { CampusCalendar } from '@/features/calendar/campus-calendar'
import { useAcademicItems } from '@/features/items/queries'

export const Route = createFileRoute('/_app/calendar')({
  // `?date=YYYY-MM-DD` opens the month with that day chosen; anything else is dropped.
  validateSearch: validateCalendarSearch,
  component: CalendarScreen,
})

/**
 * CAP-CALENDAR-001 — everything captured anywhere shows up here.
 *
 * This used to be Today with a different grouping: a stack of day sections, no
 * grid, no time axis, no month. It is now a real calendar, and the route's only
 * job is the question a route may ask — did the dates load? With none, the month is
 * still there to write the first one on.
 */
function CalendarScreen() {
  const itemsQuery = useAcademicItems()
  const { date, vista, dia } = Route.useSearch()
  const navigate = useNavigate()
  const keepPlace = useCallback(
    (place: CalendarSearch) =>
      void navigate({
        to: '/calendar',
        search: place,
        replace: true,
        resetScroll: false,
        viewTransition: false,
      }),
    [navigate],
  )

  // A refresh that fails does not take away the dates that are already here.
  if (itemsQuery.error && !itemsQuery.data) {
    return (
      <div className="p-4 sm:p-6">
        <ErrorState
          error={itemsQuery.error as Error}
          onRetry={() => void itemsQuery.refetch()}
        />
      </div>
    )
  }

  if (itemsQuery.isLoading) {
    return (
      <div className="p-4 sm:p-6">
        <LoadingRows rows={6} />
      </div>
    )
  }

  return <CampusCalendar focusDate={date} view={vista} day={dia} onPlace={keepPlace} />
}
