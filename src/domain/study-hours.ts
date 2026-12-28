import { shortTime, type WeekSlot } from './day-message'
import type { StudyPart } from './study-data'
import type { Weekday } from './study-plan'
import { toMinutes, toTime } from './study-week'

/**
 * The hours the student studies in, when they said them. `to` may be earlier than
 * `from`: "21 a 0:30" ends the next day, which is where most people study.
 */
export interface StudyHours {
  /** `HH:MM`. */
  from: string
  to: string
}

const DAY = 24 * 60
/** The day they are shown on goes from 6 to 6, so that a night is one piece. */
export const HOURS_OPEN = 6 * 60
export const HOURS_CLOSE = HOURS_OPEN + DAY
export const HOURS_STEP = 30
const SHORTEST = 60
const LONGEST = 16 * 60

/** Minutes on that long day: 21:00 is 1260, and half past midnight 1470. */
export interface Stretch {
  from: number
  to: number
}

export function stretchOf(hours: StudyHours): Stretch {
  const from = toMinutes(hours.from)
  const start = from < HOURS_OPEN ? from + DAY : from
  let end = toMinutes(hours.to)
  while (end <= start) end += DAY
  return { from: start, to: Math.min(end, HOURS_CLOSE) }
}
export const hoursOf = ({ from, to }: Stretch): StudyHours => ({
  from: toTime(from % DAY),
  to: toTime(to % DAY),
})

/** Where each of the three starts when the student goes into the detail. */
export const USUAL_HOURS: Record<StudyPart, StudyHours> = {
  day: { from: '09:00', to: '13:00' },
  dusk: { from: '16:30', to: '20:00' },
  night: { from: '21:00', to: '00:30' },
}

const snap = (minutes: number) => Math.round(minutes / HOURS_STEP) * HOURS_STEP
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

/** The whole stretch moved, or one of its ends; always inside the day, never inside out. */
export function dragStretch(
  { from, to }: Stretch,
  grip: 'whole' | 'from' | 'to',
  by: number,
): Stretch {
  if (grip === 'whole') {
    const start = clamp(snap(from + by), HOURS_OPEN, HOURS_CLOSE - (to - from))
    return { from: start, to: start + to - from }
  }
  return grip === 'from'
    ? { from: clamp(snap(from + by), Math.max(HOURS_OPEN, to - LONGEST), to - SHORTEST), to }
    : { from, to: clamp(snap(to + by), from + SHORTEST, Math.min(HOURS_CLOSE, from + LONGEST)) }
}

/** Which of the three it is, by its middle. */
export function partOfStretch({ from, to }: Stretch): StudyPart {
  const middle = (from + to) / 2
  if (middle >= HOURS_CLOSE - 60 || middle < 16.5 * 60) return 'day'
  return middle < 20 * 60 ? 'dusk' : 'night'
}

/** How much of each sky there is at a minute of the long day. They add up to one. */
export function skyAt(minute: number): Record<StudyPart, number> {
  const ease = (a: number, b: number) => {
    const t = clamp((minute - a * 60) / ((b - a) * 60), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const evening = ease(16, 18.5)
  const night = ease(18.5, 21.5) * (1 - ease(28, 29.5))
  const dawn = ease(28, 29.5)
  const dusk = Math.max(0, evening - ease(18.5, 21.5)) + dawn
  return { day: Math.max(0, 1 - night - dusk), dusk, night }
}

/** The pieces that fall on one calendar day, in minutes from its midnight. */
export function studyBands(hours: StudyHours): Stretch[] {
  const from = toMinutes(hours.from)
  const to = toMinutes(hours.to)
  if (to > from) return [{ from, to }]
  const late = { from, to: DAY }
  return to === 0 ? [late] : [{ from: 0, to }, late]
}

const isStudyDay = (day: number) => day !== 0 && day !== 6

/**
 * Those pieces on one day of the week. The usual hours are from Monday to Friday, as
 * Ajustes says them; what is past midnight belongs to the night before.
 */
export function studyBandsOn(day: Weekday, hours: StudyHours): Stretch[] {
  const wraps = toMinutes(hours.to) <= toMinutes(hours.from)
  return studyBands(hours).filter(({ from }) =>
    isStudyDay(wraps && from === 0 ? (day + 6) % 7 : day),
  )
}

/**
 * A same-day stretch on the day that goes from 6 to 6. What happens before six in the
 * morning belongs to the night before: `early` is that part, for the previous row.
 */
export function onLongDay(
  from: number,
  to: number,
): { own: Stretch | null; early: Stretch | null } {
  return {
    own: to > HOURS_OPEN ? { from: Math.max(from, HOURS_OPEN), to } : null,
    early: from < HOURS_OPEN ? { from: from + DAY, to: Math.min(to, HOURS_OPEN) + DAY } : null,
  }
}

/**
 * The other way round: what was painted on the long day, from where it was touched to
 * where the finger is, as minutes of one calendar day. Past midnight it is of the day
 * after (`next`). Nothing crosses midnight: on either side, it ends there.
 */
export function paintedOn(touched: number, now: number): Stretch & { next: boolean } {
  const next = touched >= DAY
  const [open, close] = next ? [DAY, HOURS_CLOSE] : [HOURS_OPEN, DAY]
  const half = (minute: number, round: (n: number) => number) =>
    round(minute / HOURS_STEP) * HOURS_STEP
  const from = clamp(half(Math.min(touched, now), Math.floor), open, close - HOURS_STEP)
  const to = clamp(half(Math.max(touched, now), Math.ceil), from + HOURS_STEP, close)
  const back = next ? DAY : 0
  return { from: from - back, to: to - back, next }
}

/** A stretch without what is already taken in it (nobody studies while in class). */
export function without(stretch: Stretch, taken: readonly Stretch[]): Stretch[] {
  return taken.reduce<Stretch[]>(
    (left, busy) =>
      left.flatMap((piece) =>
        [
          { from: piece.from, to: Math.min(piece.to, busy.from) },
          { from: Math.max(piece.from, busy.to), to: piece.to },
        ].filter((part) => part.to > part.from),
      ),
    [stretch],
  )
}

/**
 * What is left of the study hours on one day of the week: without its work and its
 * classes, nor the way to them (`travel` minutes before each).
 */
export function freeOn(
  day: Weekday,
  stretch: Stretch,
  week: readonly WeekSlot[],
  travel: number,
): Stretch[] {
  const next = (day + 1) % 7
  const taken = week.flatMap((slot) => {
    const { own, early } = onLongDay(toMinutes(slot.from), toMinutes(slot.to))
    return slot.day === day ? (own ?? []) : slot.day === next ? (early ?? []) : []
  })
  return without(
    stretch,
    taken.map(({ from, to }) => ({ from: from - travel, to })),
  )
}
export const minutesIn = (pieces: readonly Stretch[]) =>
  pieces.reduce((sum, { from, to }) => sum + to - from, 0)

/** "21 a 0:30". */
export const hoursLabel = ({ from, to }: StudyHours) => `${shortTime(from)} a ${shortTime(to)}`
