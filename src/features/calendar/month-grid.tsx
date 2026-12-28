import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { useMedia } from '@/lib/hooks/use-media'

import { monthDays, type CalendarEntry } from './academic-events'
import { calendarDayParam } from './calendar-search'
import { EventChip, type EventHandlers } from './event-chip'
import { useDayKeys } from './use-day-keys'

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const FULL_DAY = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const count = (n: number) => (n === 0 ? '' : n === 1 ? ', 1 fecha' : `, ${n} fechas`)

/** How many chips fit in a day, from the size it really has on this screen. */
function useRoom(month: string) {
  const ref = useRef<HTMLOListElement>(null)
  const [room, setRoom] = useState(3)
  useEffect(() => {
    const grid = ref.current
    if (!grid || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const list = grid.querySelector<HTMLElement>('.day-chips:not([data-roomy])')
      if (!list) return
      const { rowGap, gridAutoRows } = getComputedStyle(list)
      const gap = parseFloat(rowGap)
      const chip = parseFloat(gridAutoRows)
      if (chip) setRoom(Math.max(1, Math.floor((list.clientHeight + gap) / (chip + gap))))
    }
    const sizes = new ResizeObserver(measure)
    sizes.observe(grid)
    return () => sizes.disconnect()
    // The grid is a new element every month, so it is watched again.
  }, [month])
  return [ref, room] as const
}

/**
 * A month: a tile per day. What does not fit is said ("+2") and opens the day; on a
 * phone a day shows its marks and its dates are read under the month.
 */
export function MonthGrid({
  month,
  today,
  selected,
  direction,
  byDay,
  events,
  onSelect,
  onGo,
  onAdd,
  onMore,
}: {
  /** Any day of it. */
  month: Date
  today: Date
  selected: string | null
  /** Where the student is coming from: -1 back, 1 forwards, 0 just arrived. */
  direction: number
  byDay: ReadonlyMap<string, CalendarEntry[]>
  events: EventHandlers
  onSelect: (day: Date) => void
  /** To the month of a day that is not in this one. */
  onGo: (day: Date) => void
  onAdd: (day: Date) => void
  onMore: (day: Date, from: HTMLElement) => void
}) {
  const days = monthDays(month)
  const narrow = useMedia('(max-width: 639px)')
  const monthKey = calendarDayParam(month).slice(0, 7)
  const [ref, room] = useRoom(monthKey)
  const todayKey = calendarDayParam(today)
  const { root, onKeyDown, go } = useDayKeys('month', monthKey, onGo)

  // One day at a time is in the tab order; the arrows go to the rest.
  const [focused, setFocused] = useState<string | null>(null)
  const keys = days.map(calendarDayParam)
  const tabbed =
    [focused, selected, todayKey].find((key) => key !== null && keys.includes(key)) ??
    `${monthKey}-01`

  return (
    <div className="month" ref={root} onKeyDown={onKeyDown}>
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <ol
        ref={ref}
        // A new month is a new grid: its days arrive from the side it comes from.
        key={monthKey}
        className="month-days"
        style={{ '--from': direction } as CSSProperties}
      >
        {days.map((day, i) => {
          const key = keys[i]!
          const out = day.getMonth() !== month.getMonth()
          const entries = byDay.get(key) ?? []
          const shown = entries.length > room ? room - 1 : entries.length
          const label = FULL_DAY.format(day)
          return (
            <li
              key={key}
              data-day={key}
              className="day"
              aria-current={key === todayKey ? 'date' : undefined}
              data-past={key < todayKey || undefined}
              data-out={out || undefined}
              data-selected={key === selected || undefined}
              style={{ '--i': (i % 7) + Math.floor(i / 7) } as CSSProperties}
              onFocus={() => setFocused(key)}
              onClick={
                narrow
                  ? undefined
                  : (event) => {
                      if (event.target instanceof Element && !event.target.closest('button'))
                        onAdd(day)
                    }
              }
            >
              {narrow ? (
                <button
                  type="button"
                  className="day-tap"
                  data-day-focus
                  tabIndex={key === tabbed ? 0 : -1}
                  aria-pressed={key === selected}
                  aria-label={`${label}${count(entries.length)}`}
                  onClick={() => {
                    onSelect(day)
                    if (out) go(day)
                  }}
                >
                  <span className="day-number">{day.getDate()}</span>
                  <span className="day-marks">
                    {entries.slice(0, 3).map((entry) => (
                      <i
                        key={entry.item.id}
                        style={{ background: events.markOf(entry.item) }}
                      />
                    ))}
                  </span>
                </button>
              ) : (
                <>
                  <time className="day-number" dateTime={key} aria-label={label}>
                    {day.getDate()}
                  </time>
                  <button
                    type="button"
                    className="day-add"
                    data-day-focus
                    tabIndex={key === tabbed ? 0 : -1}
                    aria-label={`Agregar una fecha el ${label}`}
                    onClick={() => onAdd(day)}
                  >
                    <Plus aria-hidden="true" />
                  </button>
                  <div
                    className="day-chips"
                    // One or two with the place of four: the name gets a line of its own.
                    data-roomy={(shown > 0 && shown * 2 <= room) || undefined}
                  >
                    {entries.slice(0, shown).map((entry) => (
                      <EventChip key={entry.item.id} entry={entry} events={events} />
                    ))}
                    {shown < entries.length ? (
                      <button
                        type="button"
                        className="day-more"
                        aria-haspopup="dialog"
                        aria-label={`${entries.length - shown} más el ${label}`}
                        onClick={(event) => onMore(day, event.currentTarget)}
                      >
                        +{entries.length - shown}
                      </button>
                    ) : null}
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
