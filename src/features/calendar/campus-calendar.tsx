import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { QuickCapture, type QuickCaptureValues } from '@/components/quick-capture'
import { useToast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { AcademicItem } from '@/domain/types'
import { studyBandsOn, without } from '@/domain/study-hours'
import type { Weekday } from '@/domain/study-plan'
import { toMinutes } from '@/domain/study-week'
import { useAcademicPlan } from '@/features/academic/queries'
import { dateOnlyDueAt } from '@/features/items/due'
import { useAcademicItems, useCreateAcademicItem } from '@/features/items/queries'
import { useCompleteItem } from '@/features/items/use-complete-item'
import { useItemActions } from '@/features/items/use-item-actions'
import { useRadarClock } from '@/features/radar/use-radar'
import { useStudy } from '@/features/study/use-study'
import { useMedia } from '@/lib/hooks/use-media'
import { useTheme } from '@/lib/theme/theme-context'

import { addDays, projectAcademicItems, weekOf } from './academic-events'
import { AgendaList } from './agenda-list'
import {
  calendarDayParam,
  parseCalendarDay,
  type CalendarSearch,
  type CalendarView,
} from './calendar-search'
import { DayCard, DayEntries } from './day-list'
import { EventCard } from './event-card'
import type { EventHandlers } from './event-chip'
import { eventPaint, hueForSubject } from './event-paint'
import { EventPeek } from './event-peek'
import { MonthGrid } from './month-grid'
import { undatedNote } from './undated-note'
import { WeekGrid, type WeekBand } from './week-grid'

/**
 * The calendar: a month of tiles, a week by its hours, or the list of what is coming.
 *
 * Hue says which subject, shade how much it matters (`event-paint.ts`). An event opens
 * in a card that grows out of its chip. There is no day view: a month already shows its
 * days, and one that does not fit opens in place.
 */
type Mode = 'month' | 'week' | 'agenda'

const MODES: { value: Mode; label: string }[] = [
  { value: 'month', label: 'Mes' },
  { value: 'week', label: 'Semana' },
  { value: 'agenda', label: 'Agenda' },
]

const MODE_OF: Record<CalendarView, Mode> = { semana: 'week', agenda: 'agenda' }
const VIEW_OF: Partial<Record<Mode, CalendarView>> = { week: 'semana', agenda: 'agenda' }

const MONTH = new Intl.DateTimeFormat('es-AR', { month: 'long' })
const SHORT_MONTH = new Intl.DateTimeFormat('es-AR', { month: 'short' })
const BAND_LABEL = { class: 'Cursada', work: 'Trabajo' } as const

const monthOf = (day: Date) => day.getFullYear() * 12 + day.getMonth()

/** "Diciembre", or "Diciembre y enero" for a week that has both ("Dic y ene" on a phone). */
function monthTitle(cursor: Date, mode: Mode, narrow: boolean): string {
  if (mode !== 'week') return MONTH.format(cursor)
  const [from, to] = [weekOf(cursor)[0]!, weekOf(cursor)[6]!]
  if (from.getMonth() === to.getMonth()) return MONTH.format(from)
  const name = narrow ? SHORT_MONTH : MONTH
  return `${name.format(from)} y ${name.format(to)}`
}

export function CampusCalendar({
  focusDate,
  view: startsOn,
  day: startsAt,
  onPlace,
}: {
  /** `YYYY-MM-DD` from the URL: open on that day (search deep-links here). */
  focusDate?: string
  /** Where the student had left it, from the URL too. */
  view?: CalendarView
  day?: string
  /** They moved: what the URL has to say to find this again. */
  onPlace?: (place: CalendarSearch) => void
} = {}) {
  // The line of the week moves, and midnight (or a Mac that slept through it) changes the day.
  const now = useRadarClock()
  const plan = useAcademicPlan()
  const itemsQuery = useAcademicItems()
  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data])
  const { data: study } = useStudy()
  const { theme } = useTheme()
  const toast = useToast()
  const createItem = useCreateAcademicItem()
  const narrow = useMedia('(max-width: 639px)')

  const [mode, setMode] = useState<Mode>(focusDate || !startsOn ? 'month' : MODE_OF[startsOn])
  const [view, setView] = useState(() => ({
    cursor: parseCalendarDay(focusDate) ?? parseCalendarDay(startsAt) ?? new Date(),
    direction: 0,
  }))
  const [selected, setSelected] = useState<string | null>(focusDate ?? null)
  // `open: false` keeps the card where it was while it leaves.
  const [card, setCard] = useState<{ id: string; anchor: DOMRect; open: boolean } | null>(null)
  const [more, setMore] = useState<{ day: Date; anchor: DOMRect; open: boolean } | null>(null)
  const closeMore = () => setMore((now) => now && { ...now, open: false })
  const [peek, setPeek] = useState<{ item: AcademicItem; chip: HTMLElement } | null>(null)
  const [adding, setAdding] = useState<{ dueAt: string } | null>(null)

  // A NEW date in the URL while the calendar is already open (a second search from the
  // palette) moves it there; the same one never drags the student back.
  const [appliedFocus, setAppliedFocus] = useState(focusDate)
  if (focusDate !== appliedFocus) {
    setAppliedFocus(focusDate)
    const day = parseCalendarDay(focusDate)
    if (day) {
      setMode('month')
      setSelected(focusDate!)
      setView({ cursor: day, direction: 0 })
    }
  }

  // A link to a day stays in the address while that is what is on screen. Today's month
  // or week is where it opens anyway, and an address that says nothing says that.
  const place = ((): CalendarSearch => {
    const vista = VIEW_OF[mode]
    const at = calendarDayParam(view.cursor)
    if (!vista && focusDate === at) return { date: focusDate }
    const first = (day: Date) => (mode === 'week' ? +weekOf(day)[0]! : monthOf(day))
    const away = mode !== 'agenda' && first(view.cursor) !== first(now)
    return { ...(vista ? { vista } : {}), ...(away ? { dia: at } : {}) }
  })()
  const kept = `${place.date}/${place.vista}/${place.dia}`
  const inUrl = `${focusDate}/${startsOn}/${startsAt}`
  useEffect(() => {
    if (kept !== inUrl) onPlace?.(place)
    // `place` is `kept`, taken apart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, inUrl, onPlace])

  // The ORDER is the colour assignment, so it has to be the plan's own: stable across
  // reloads, and the same one the student sees everywhere else.
  const subjectIds = useMemo(() => plan.views.map((v) => v.id), [plan.views])
  const names = useMemo(() => new Map(plan.views.map((v) => [v.id, v.name])), [plan.views])
  const nameOf = useCallback((id: string | null) => (id && names.get(id)) || null, [names])
  const { byDay, undated } = useMemo(() => projectAcademicItems(items, nameOf), [items, nameOf])

  const { complete, isPending, dialog } = useCompleteItem(nameOf)
  const actions = useItemActions({ subjects: plan.views, items })

  // The peek waits a moment for the first chip and follows at once after that.
  const waiting = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(waiting.current), [])
  const showPeek = (next: typeof peek, wait: number) => {
    window.clearTimeout(waiting.current)
    waiting.current = window.setTimeout(() => setPeek(next), wait)
  }
  const events: EventHandlers = {
    subjectOf: (item) => nameOf(item.curriculumSubjectId),
    paintOf: (item) =>
      eventPaint(
        hueForSubject(item.curriculumSubjectId, subjectIds),
        item.kind,
        theme,
        item.status === 'done',
      ),
    markOf: (item) =>
      eventPaint(hueForSubject(item.curriculumSubjectId, subjectIds), 'task', theme, false)
        .line,
    onOpen: (item, chip) => {
      showPeek(null, 0)
      closeMore()
      setCard({ id: item.id, anchor: chip.getBoundingClientRect(), open: true })
    },
    onPeek: (item, chip) =>
      item && chip ? showPeek({ item, chip }, peek ? 0 : 180) : showPeek(null, 90),
  }

  const move = (direction: number) => {
    showPeek(null, 0)
    setView(({ cursor }) => ({
      direction,
      cursor:
        mode === 'week'
          ? addDays(cursor, 7 * direction)
          : new Date(cursor.getFullYear(), cursor.getMonth() + direction, 1),
    }))
  }
  const goTo = (day: Date) =>
    setView(({ cursor }) => ({ cursor: day, direction: Math.sign(+day - +cursor) }))
  const goToday = () => {
    setSelected(null)
    goTo(now)
  }
  const add = (day: Date, minutes?: number) =>
    setAdding({
      dueAt:
        minutes === undefined
          ? dateOnlyDueAt(day.getFullYear(), day.getMonth() + 1, day.getDate())
          : new Date(
              day.getFullYear(),
              day.getMonth(),
              day.getDate(),
              0,
              minutes,
            ).toISOString(),
    })

  async function handleCapture(values: QuickCaptureValues) {
    try {
      await createItem.mutateAsync(values)
      setAdding(null)
      toast.show({ message: `Guardado: ${values.title}` })
    } catch {
      /* surfaced through createItem.error, inside the dialog */
    }
  }

  const { week, hours, travel } = study.preferences
  const bandsOf = (day: Date): WeekBand[] => {
    const taken = week
      .filter((slot) => slot.day === day.getDay())
      .map((slot) => ({
        key: slot.id,
        kind: slot.kind,
        label: BAND_LABEL[slot.kind],
        from: toMinutes(slot.from),
        to: toMinutes(slot.to),
      }))
    // The way there is not time to study either: the same rule as in Ajustes.
    const busy = taken.map(({ from, to }) => ({ from: from - travel, to }))
    const free = (hours ? studyBandsOn(day.getDay() as Weekday, hours) : []).flatMap((band) =>
      without(band, busy),
    )
    return [
      ...free.map((band) => ({
        key: `estudio-${band.from}`,
        kind: 'study' as const,
        label: 'Estudio',
        ...band,
      })),
      ...taken,
    ]
  }

  const current = card ? (items.find((item) => item.id === card.id) ?? null) : null
  const { cursor, direction } = view
  // Only another year is said, and a week with two in it may have this one second.
  const years = (mode === 'week' ? weekOf(cursor) : [cursor]).map((day) => day.getFullYear())
  const otherYear = years.includes(now.getFullYear()) ? null : years[0]
  // On a phone one day of the month is always open under it: the chosen one, today, or
  // the first of a month that has neither.
  const inMonth = (key: string | null) => key?.startsWith(calendarDayParam(cursor).slice(0, 7))
  const today = calendarDayParam(now)
  const shownDay = inMonth(selected)
    ? selected!
    : inMonth(today)
      ? today
      : `${calendarDayParam(cursor).slice(0, 7)}-01`
  const shownDate = parseCalendarDay(shownDay)!
  const title = monthTitle(cursor, mode, narrow)
  const grid = {
    byDay,
    events,
    direction,
    selected: mode === 'month' && narrow ? shownDay : selected,
    onGo: goTo,
    onAdd: add,
    onMore: (day: Date, from: HTMLElement) => {
      showPeek(null, 0)
      setMore({ day, anchor: from.getBoundingClientRect(), open: true })
    },
  }

  return (
    <div className="calendar">
      <header className="calendar-head">
        {mode === 'agenda' ? (
          <h1 className="calendar-title">Agenda</h1>
        ) : (
          <>
            <h1 className="calendar-title" aria-live="polite">
              {/* A new month is a new word, not the same one with other letters. */}
              <span key={`${mode}-${title}`}>{title}</span>
              {otherYear ? <small>{otherYear}</small> : null}
            </h1>
            <div className="calendar-move">
              <Button
                variant="ghost"
                size="icon"
                aria-label={mode === 'week' ? 'Semana anterior' : 'Mes anterior'}
                onClick={() => move(-1)}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="sm" onClick={goToday}>
                Hoy
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={mode === 'week' ? 'Semana siguiente' : 'Mes siguiente'}
                onClick={() => move(1)}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </>
        )}
        <SegmentedControl
          label="Vista del calendario"
          className="ml-auto"
          options={MODES}
          value={mode}
          onChange={(next) => {
            setMode(next)
            setView({ cursor, direction: 0 })
          }}
        />
      </header>

      {mode === 'agenda' ? (
        <AgendaList
          items={items}
          now={now}
          subjectName={events.subjectOf}
          onToggle={complete}
          onShare={(item) => void actions.share(item)}
          onDownloadIcs={actions.downloadIcs}
          isToggling={isPending}
          onEdit={actions.edit}
          onDelete={actions.remove}
        />
      ) : (
        <div data-testid="calendar-grid" className="calendar-grid">
          {mode === 'month' ? (
            <MonthGrid
              {...grid}
              month={cursor}
              today={now}
              onSelect={(day) => setSelected(calendarDayParam(day))}
            />
          ) : (
            <WeekGrid {...grid} week={cursor} now={now} bandsOf={bandsOf} />
          )}
          {mode === 'month' && narrow ? (
            <section className="day-below" aria-labelledby="day-below">
              <header>
                <h2 id="day-below" className="first-letter:uppercase">
                  {new Intl.DateTimeFormat('es-AR', {
                    weekday: 'long',
                    day: 'numeric',
                  }).format(shownDate)}
                </h2>
                <Button size="sm" onClick={() => add(shownDate)}>
                  Agregar
                </Button>
              </header>
              <DayEntries entries={byDay.get(shownDay) ?? []} events={events} />
            </section>
          ) : null}
        </div>
      )}

      {undated.length > 0 ? (
        <p className="calendar-note">{undatedNote(undated.length)}</p>
      ) : null}

      {peek && !card?.open ? (
        <EventPeek
          item={peek.item}
          chip={peek.chip}
          subject={events.subjectOf(peek.item)}
          mark={events.markOf(peek.item)}
          now={now}
        />
      ) : null}
      {more ? (
        <DayCard
          {...more}
          entries={byDay.get(calendarDayParam(more.day)) ?? []}
          events={events}
          onClose={closeMore}
        />
      ) : null}
      <EventCard
        item={current}
        subject={current ? events.subjectOf(current) : null}
        mark={current ? events.markOf(current) : undefined}
        now={now}
        anchor={card?.anchor}
        open={card?.open}
        onClose={() => setCard((now) => now && { ...now, open: false })}
        onToggle={complete}
        onShare={(item) => void actions.share(item)}
        onDownloadIcs={actions.downloadIcs}
        onEdit={actions.edit}
        onDelete={actions.remove}
      />
      <QuickCapture
        open={adding !== null}
        onOpenChange={(isOpen) => {
          if (isOpen) return
          createItem.reset()
          setAdding(null)
        }}
        subjects={plan.views}
        items={items}
        initialValues={adding}
        onSubmit={handleCapture}
        isPending={createItem.isPending}
        error={createItem.error instanceof Error ? createItem.error.message : null}
      />
      {dialog}
      {actions.dialogs}
    </div>
  )
}
