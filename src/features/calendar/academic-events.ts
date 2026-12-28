import type { AcademicItem } from '@/domain/types'
import { dueTimeLabel, isDateOnly } from '@/features/items/due'

import { calendarDayParam } from './calendar-search'

/**
 * Academic items, by the day they fall on.
 *
 * Pure: every decision a grid needs is made here, where a test can pin it. The rules
 * mirror `itemsInRange` (cancelled items are gone, done items stay) with one addition:
 * an item with no date cannot sit on a grid, so it is RETURNED rather than dropped. A
 * calendar that silently swallows three deadlines is worse than one that admits it.
 */
export interface CalendarEntry {
  item: AcademicItem
  /** What the chip says. */
  title: string
  /** `HH:MM`, only when the student typed one. */
  time: string | null
  /** Minutes from midnight it starts and ends at on this day. Null without a time, and
      on a day it takes whole. */
  from: number | null
  /** Equal to `from` for a deadline, which is an instant. */
  to: number | null
}

export interface CalendarProjection {
  /** By `YYYY-MM-DD`: what has a time by the clock, then the rest by name. */
  byDay: Map<string, CalendarEntry[]>
  /** Items that carry no usable date. Shown as a named list, never hidden. */
  undated: AcademicItem[]
}

/** A range typed by hand can be a mistake of years: past this, its first days and its last. */
const LONGEST_SPAN_DAYS = 62
const DAY_END = 24 * 60

function parseDate(value: string | null): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
export const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
const minuteOf = (date: Date) => date.getHours() * 60 + date.getMinutes()
const isMidnight = (date: Date) => +date === +startOfDay(date)
const isRange = (starts: Date | null, due: Date): starts is Date =>
  starts !== null && +starts < +due
/** "Until 00:00" is the end of that night, not a sliver of the next day. */
const endsAtMidnight = (starts: Date, due: Date) =>
  !isDateOnly(starts) && isMidnight(due) && +due - +starts <= DAY_END * 60_000

const WEEKDAY = new Intl.DateTimeFormat('es-AR', { weekday: 'short' })
// On its own: with the weekday in it, es-AR writes "14-9".
const SHORT_DAY = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric' })

/**
 * From when to when, for what lasts ("10:00 a 12:00", "lun 28/12, 09:00 al vie 1/1").
 * Null for what is due at one instant, which is almost everything.
 */
export function rangeLabel(item: Pick<AcademicItem, 'dueAt' | 'startsAt'>): string | null {
  const due = parseDate(item.dueAt)
  const starts = parseDate(item.startsAt)
  if (!due || !isRange(starts, due)) return null
  const from = dueTimeLabel({ dueAt: null, startsAt: item.startsAt })
  if (endsAtMidnight(starts, due)) return `${from} a 00:00`
  const to = dueTimeLabel({ dueAt: item.dueAt, startsAt: null })
  if (+startOfDay(starts) === +startOfDay(due)) return from && to ? `${from} a ${to}` : from
  const end = (date: Date, time: string | null) =>
    [`${WEEKDAY.format(date)} ${SHORT_DAY.format(date)}`, time].filter(Boolean).join(', ')
  return `${end(starts, from)} al ${end(due, to)}`
}

/**
 * What a chip says. A Final names its subject: four chips that all read "Final"
 * in one turno tell the student nothing until they open each one.
 */
export function chipTitle(
  item: Pick<AcademicItem, 'kind' | 'title'>,
  subject: string | null,
): string {
  if (item.kind !== 'final' || !subject) return item.title
  if (item.title.toLocaleLowerCase('es').includes(subject.toLocaleLowerCase('es')))
    return item.title
  return `${item.title} · ${subject}`
}

export function projectAcademicItems(
  items: readonly AcademicItem[],
  subjectName: (subjectId: string) => string | null = () => null,
): CalendarProjection {
  const byDay = new Map<string, CalendarEntry[]>()
  const undated: AcademicItem[] = []
  const put = (day: Date, entry: CalendarEntry) => {
    const key = calendarDayParam(day)
    const list = byDay.get(key)
    if (list) list.push(entry)
    else byDay.set(key, [entry])
  }

  for (const item of items) {
    // Cancelled is not "done differently": it did not happen and will not.
    if (item.status === 'cancelled') continue

    const due = parseDate(item.dueAt)
    const starts = parseDate(item.startsAt)
    const anchor = due ?? starts
    if (!anchor) {
      undated.push(item)
      continue
    }
    const title = chipTitle(
      item,
      item.curriculumSubjectId ? subjectName(item.curriculumSubjectId) : null,
    )

    // A range only exists when both ends do AND they point forwards. Vault data is
    // hand-edited; a backwards one falls back to its due date.
    if (due && isRange(starts, due)) {
      const untimed = isDateOnly(starts)
      const midnight = endsAtMidnight(starts, due)
      const last = startOfDay(midnight ? addDays(due, -1) : due)
      const days: Date[] = []
      for (let day = startOfDay(starts); day <= last; day = addDays(day, 1)) {
        if (days.length < LONGEST_SPAN_DAYS) days.push(day)
        else {
          days.push(last)
          break
        }
      }
      days.forEach((day, n) => {
        const from = n === 0 && !untimed ? minuteOf(starts) : 0
        const to = +day === +last && !midnight && !isDateOnly(due) ? minuteOf(due) : DAY_END
        const whole = from === 0 && to === DAY_END
        put(day, {
          item,
          title,
          time: n === 0 ? dueTimeLabel({ dueAt: null, startsAt: item.startsAt }) : null,
          from: whole ? null : from,
          to: whole ? null : to,
        })
      })
      continue
    }

    // A date with no time is a day and nothing finer (see `due.ts`).
    const minute = isDateOnly(anchor) ? null : minuteOf(anchor)
    put(anchor, { item, title, time: dueTimeLabel(item), from: minute, to: minute })
  }

  for (const list of byDay.values())
    list.sort(
      (a, b) =>
        (a.from ?? DAY_END) - (b.from ?? DAY_END) || a.title.localeCompare(b.title, 'es'),
    )
  return { byDay, undated }
}

/** The Monday on or before a day. */
export const mondayOf = (date: Date) => addDays(date, -((date.getDay() + 6) % 7))

/** The seven days of a week, Monday first. */
export function weekOf(date: Date): Date[] {
  const monday = mondayOf(date)
  return Array.from({ length: 7 }, (_, n) => addDays(monday, n))
}

/** The whole weeks a month touches: four to six rows of seven. */
export function monthDays(date: Date): Date[] {
  const first = mondayOf(new Date(date.getFullYear(), date.getMonth(), 1))
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0)
  const days: Date[] = []
  for (let day = first; day <= last || days.length % 7 !== 0; day = addDays(day, 1))
    days.push(day)
  return days
}

/** An entry with a time: where it is drawn, and its lane beside the ones it would cover. */
export interface PlacedEntry {
  entry: CalendarEntry
  /** Minutes from midnight. */
  top: number
  bottom: number
  lane: number
  lanes: number
}

/**
 * Two things at the same hour sit side by side, never one over the other. `height` is
 * how many minutes of the grid a deadline's box covers: it has no length of its own.
 * `opens` is the first minute on screen: what comes from before starts there.
 */
export function placeEntries(
  entries: readonly CalendarEntry[],
  height: number,
  opens = 0,
): PlacedEntry[] {
  const placed: PlacedEntry[] = []
  let group: PlacedEntry[] = []
  let ends: number[] = []
  let until = -1
  const close = () => {
    for (const p of group) p.lanes = ends.length
    group = []
    ends = []
  }
  for (const entry of entries) {
    if (entry.from === null) continue
    // A box near midnight is pushed up to fit, so it starts where it is drawn.
    const top = Math.max(opens, Math.min(entry.from, DAY_END - height))
    const bottom = Math.max(entry.to ?? 0, top + height)
    if (top >= until) close()
    let lane = ends.findIndex((end) => end <= top)
    if (lane < 0) lane = ends.length
    ends[lane] = bottom
    until = Math.max(until, bottom)
    const p = { entry, top, bottom, lane, lanes: 1 }
    group.push(p)
    placed.push(p)
  }
  close()
  return placed
}

/** The first hour a week has to show: `usual`, or earlier when something starts earlier. */
export function firstHour(entries: readonly CalendarEntry[], usual: number): number {
  const starts = entries.map(({ from, to, time }) => {
    // It came from the night before and is still going: it does not open the day.
    const goesOn = from === 0 && time === null && (to ?? 0) > usual * 60
    return from === null || goesOn ? usual * 60 : from
  })
  return Math.min(usual, Math.floor(Math.min(...starts, usual * 60) / 60))
}
