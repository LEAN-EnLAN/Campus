import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { firstHour, placeEntries, weekOf, type CalendarEntry } from './academic-events'
import { calendarDayParam } from './calendar-search'
import { EventChip, type EventHandlers } from './event-chip'
import { useDayKeys } from './use-day-keys'

/** Minutes from midnight. */
export interface WeekBand {
  key: string
  label: string
  kind: 'class' | 'work' | 'study'
  from: number
  to: number
}

const DAY = 24 * 60
/** A student's day starts in the morning, unless this week has something earlier. */
const OPENS_AT = 7
/** What a deadline takes on screen: a line for its time and one for its name. */
const DEADLINE_PX = 38
/** What has no hour goes over the day: past this, "+2" opens the rest. */
const MOST_WHOLE = 4

const SHORT = new Intl.DateTimeFormat('es-AR', { weekday: 'short' })
const FULL_DAY = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** Seven days by their hours, whole on the screen: nothing starts out of sight. */
export function WeekGrid({
  week,
  now,
  selected,
  direction,
  byDay,
  bandsOf,
  events,
  onGo,
  onAdd,
  onMore,
}: {
  /** Any day of it. */
  week: Date
  now: Date
  selected: string | null
  direction: number
  byDay: ReadonlyMap<string, CalendarEntry[]>
  /** What the week already has in it: cursada, trabajo, the hours of study. */
  bandsOf: (day: Date) => readonly WeekBand[]
  events: EventHandlers
  /** To the week of a day that is not in this one. */
  onGo: (day: Date) => void
  /** `minutes` when the student pointed at an hour. */
  onAdd: (day: Date, minutes?: number) => void
  onMore: (day: Date, from: HTMLElement) => void
}) {
  const todayKey = calendarDayParam(now)
  const days = weekOf(week).map((date) => {
    const key = calendarDayParam(date)
    const entries = byDay.get(key) ?? []
    const whole = entries.filter((e) => e.from === null)
    return {
      date,
      key,
      whole: whole.length > MOST_WHOLE ? whole.slice(0, MOST_WHOLE - 1) : whole,
      more: whole.length > MOST_WHOLE ? whole.length - MOST_WHOLE + 1 : 0,
      timed: entries.filter((e) => e.from !== null),
      bands: bandsOf(date),
    }
  })
  const first = Math.min(
    firstHour(
      days.flatMap((d) => d.timed),
      OPENS_AT,
    ),
    ...days.flatMap((d) =>
      d.bands.filter((b) => b.kind !== 'study').map((b) => Math.floor(b.from / 60)),
    ),
  )
  const hours = Array.from({ length: 24 - first }, (_, i) => first + i)
  const span = DAY - first * 60
  const y = (minutes: number) => `${((minutes - first * 60) / span) * 100}%`

  const weekKey = days[0]!.key
  const bodyRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(720)
  useEffect(() => {
    const body = bodyRef.current
    if (!body || typeof ResizeObserver === 'undefined') return
    // A new week is a new grid, and the old one says 0 as it goes: that is not a height.
    const sizes = new ResizeObserver(() => {
      if (body.clientHeight > 0) setHeight(body.clientHeight)
    })
    sizes.observe(body)
    return () => sizes.disconnect()
  }, [weekKey])
  const deadline = Math.ceil((DEADLINE_PX / Math.max(height, 1)) * span)

  const { root: scrollRef, onKeyDown } = useDayKeys('week', weekKey, onGo)
  // A phone shows three days of the seven: from today, or from Monday in another week.
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    const today = root.querySelector<HTMLElement>('[aria-current="date"]')
    root.scrollLeft = today ? today.offsetLeft - 48 : 0
  }, [weekKey])

  return (
    <div className="hours" ref={scrollRef} onKeyDown={onKeyDown}>
      <div
        className="hours-inner"
        key={weekKey}
        style={{ '--from': direction } as CSSProperties}
      >
        <ol className="hours-days">
          {days.map(({ date, key, whole, more }, i) => (
            <li
              key={key}
              data-day={key}
              aria-current={key === todayKey ? 'date' : undefined}
              data-selected={key === selected || undefined}
              style={{ '--i': i } as CSSProperties}
            >
              <time className="hours-day" dateTime={key} aria-label={FULL_DAY.format(date)}>
                <span>{SHORT.format(date)}</span>
                <span className="day-number">{date.getDate()}</span>
              </time>
              <button
                type="button"
                className="day-add"
                data-day-focus
                aria-label={`Agregar una fecha el ${FULL_DAY.format(date)}`}
                onClick={() => onAdd(date)}
              >
                <Plus aria-hidden="true" />
              </button>
              {whole.map((entry) => (
                <EventChip key={entry.item.id} entry={entry} events={events} />
              ))}
              {more > 0 ? (
                <button
                  type="button"
                  className="day-more"
                  aria-haspopup="dialog"
                  aria-label={`${more} más el ${FULL_DAY.format(date)}`}
                  onClick={(event) => onMore(date, event.currentTarget)}
                >
                  +{more}
                </button>
              ) : null}
            </li>
          ))}
        </ol>

        <div className="hours-scroll">
          <div
            className="hours-body"
            ref={bodyRef}
            style={{ '--hours': hours.length } as CSSProperties}
          >
            <div className="hours-hours" aria-hidden="true">
              {hours.map((hour) => (
                <span key={hour}>{hour}</span>
              ))}
            </div>
            {days.map(({ date, key, timed, bands }, i) => (
              <div
                key={key}
                role="group"
                aria-label={FULL_DAY.format(date)}
                className="hours-column"
                data-today={key === todayKey || undefined}
                style={{ '--i': i } as CSSProperties}
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  const at = first * 60 + ((event.clientY - box.top) / box.height) * span
                  onAdd(date, Math.floor(at / 30) * 30)
                }}
              >
                {/* What ends before the first hour on screen is not on screen. */}
                {bands
                  .filter((band) => band.to > first * 60)
                  .map((band) => (
                    <div
                      key={band.key}
                      className="hours-band"
                      data-kind={band.kind}
                      style={{
                        top: y(Math.max(band.from, first * 60)),
                        height: `${((band.to - Math.max(band.from, first * 60)) / span) * 100}%`,
                      }}
                    >
                      <span>{band.label}</span>
                    </div>
                  ))}
                {placeEntries(timed, deadline, first * 60).map(
                  ({ entry, top, bottom, lane, lanes }) => (
                    <EventChip
                      key={entry.item.id}
                      entry={entry}
                      events={events}
                      block
                      style={{
                        top: y(top),
                        height: `calc(${((bottom - top) / span) * 100}% - 2px)`,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                      }}
                    />
                  ),
                )}
                {key === todayKey && now.getHours() >= first ? (
                  <span
                    className="hours-now"
                    aria-hidden="true"
                    style={{ top: y(now.getHours() * 60 + now.getMinutes()) }}
                  />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
