/**
 * "Tengo que hacer 500 cosas": the same number every study day, and a cushion.
 *
 * The promise is that the number does not change. 500 things over 15 study days
 * out of 20 is 33,3 a day, today and on the last one. A day without studying does
 * not make tomorrow heavier: it spends one day of the cushion. Only when the
 * cushion is gone does the plan stop fitting, and then the student decides what
 * gives (the number, the date or the amount). Campus never raises it on its own.
 *
 * Pure: dates are local `YYYY-MM-DD` strings, `today` always comes from outside.
 */

/** 0 = domingo … 6 = sábado, as `Date.getDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** People study on weekends too: unless told otherwise, every day counts. */
export const EVERY_DAY: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6]

export interface StudyGoal {
  id: string
  title: string
  subjectId: string | null
  /** What is counted, in plural: "ejercicios", "páginas". */
  unit: string
  total: number
  /** How many study days the work is spread over. The rest is cushion. */
  studyDays: number
  startsOn: string
  /** The day it is due or examined. Not a study day. */
  dueOn: string
  createdAt: string
  /** Set aside by the student. Its sessions stay. */
  archived?: boolean
}

export type BlockFeeling = 'more' | 'right' | 'lost'

/** One sitting: what was done, for how long, and how it felt. */
export interface StudySession {
  id: string
  goalId: string | null
  /** The study day it counts for; past midnight still belongs to the night before. */
  day: string
  startedAt: string
  minutes: number
  amount: number
  /** How the block ended. Null when only the amount was written down. */
  feeling: BlockFeeling | null
}

const DAY_MS = 86_400_000

export function toDayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return Math.round(Date.UTC(y!, m! - 1, d!) / DAY_MS)
}

export function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10)
}

export function addDays(day: string, count: number): string {
  return fromDayNumber(toDayNumber(day) + count)
}

function weekdayOf(dayNumber: number): Weekday {
  // Day 0 (1970-01-01) was a Thursday.
  return ((((dayNumber + 4) % 7) + 7) % 7) as Weekday
}

/** Someone studying at 01:30 is still in last night: the day turns at 05:00. */
export const DAY_STARTS_AT_HOUR = 5

export function studyDayOf(now: Date): string {
  const shifted = new Date(now.getTime() - DAY_STARTS_AT_HOUR * 3_600_000)
  const mm = String(shifted.getMonth() + 1).padStart(2, '0')
  const dd = String(shifted.getDate()).padStart(2, '0')
  return `${shifted.getFullYear()}-${mm}-${dd}`
}

/** Study days in `[from, until)`: the due day itself is for the exam, not for studying. */
export function studyDaysBetween(
  from: string,
  until: string,
  weekdays: readonly Weekday[] = EVERY_DAY,
): number {
  const allowed = new Set(weekdays)
  let count = 0
  for (let n = toDayNumber(from), end = toDayNumber(until); n < end; n++) {
    if (allowed.has(weekdayOf(n))) count++
  }
  return count
}

/** 15 of 20: three quarters to study, one quarter of cushion. */
export const STUDY_SHARE = 0.75

/** How many of the available days to use, leaving a cushion whenever one fits. */
export function suggestStudyDays(available: number): number {
  if (available <= 1) return 1
  return Math.max(1, Math.round(available * STUDY_SHARE))
}

/** The number. Constant for the life of the plan. */
export function quotaOf(goal: Pick<StudyGoal, 'total' | 'studyDays'>): number {
  return goal.total / Math.max(1, goal.studyDays)
}

/** "33,3": one decimal at most, only when there is one. */
export function formatQuota(quota: number): string {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(quota)
}

/**
 * The whole things to do on the study day number `index` (0-based). They differ
 * by at most one between days and add up exactly to the total: 33, 34, 33, …
 */
export function amountOnDay(
  goal: Pick<StudyGoal, 'total' | 'studyDays'>,
  index: number,
): number {
  const quota = quotaOf(goal)
  const upTo = (n: number) => Math.min(goal.total, Math.round(quota * n + 1e-9))
  return upTo(index + 1) - upTo(index)
}

/**
 * What a study day asks for with `done` things behind it. How many days in goes by what
 * is done, so a skipped day repeats its amount.
 */
export function amountAfter(
  goal: Pick<StudyGoal, 'total' | 'studyDays'>,
  done: number,
): number {
  const quota = quotaOf(goal)
  const index = Math.floor(done / quota + 1e-6)
  return Math.min(Math.max(0, goal.total - done), amountOnDay(goal, index) || Math.ceil(quota))
}

export type GoalState =
  /** Not started yet. */
  | 'upcoming'
  | 'on-track'
  /** It still fits, with no day to spare. */
  | 'no-cushion'
  /** At this number it does not fit any more: the student has to choose. */
  | 'does-not-fit'
  | 'finished'
  /** The due date passed with something left. */
  | 'past-due'

export interface GoalToday {
  goal: StudyGoal
  state: GoalState
  quota: number
  /** What was done on earlier days, today, and in all. */
  doneBefore: number
  doneToday: number
  done: number
  remaining: number
  /** Today's whole amount, and how much of it is left. */
  target: number
  left: number
  /** Study days in the calendar from today until the due date. */
  daysLeft: number
  /** Study days this still needs at the constant number, today included. */
  daysNeeded: number
  /** Days that can be skipped without the number changing. Negative: does not fit. */
  cushion: number
}

export function goalToday(
  goal: StudyGoal,
  sessions: readonly StudySession[],
  today: string,
  weekdays: readonly Weekday[] = EVERY_DAY,
): GoalToday {
  const own = sessions.filter((s) => s.goalId === goal.id && s.amount > 0)
  const doneToday = sum(own.filter((s) => s.day === today))
  const doneBefore = sum(own.filter((s) => s.day < today))
  const done = doneBefore + doneToday
  const quota = quotaOf(goal)

  const from = today < goal.startsOn ? goal.startsOn : today
  const daysLeft = studyDaysBetween(from, goal.dueOn, weekdays)
  const remainingAtDawn = Math.max(0, goal.total - doneBefore)
  const target = today < goal.startsOn ? 0 : amountAfter(goal, doneBefore)
  // Tolerates the rounding of one unit spread over the days.
  const daysNeeded = Math.ceil(remainingAtDawn / quota - 0.05)
  const cushion = daysLeft - daysNeeded
  const remaining = Math.max(0, goal.total - done)

  const state: GoalState =
    remaining === 0
      ? 'finished'
      : today >= goal.dueOn
        ? 'past-due'
        : today < goal.startsOn
          ? 'upcoming'
          : cushion < 0
            ? 'does-not-fit'
            : cushion === 0
              ? 'no-cushion'
              : 'on-track'

  return {
    goal,
    state,
    quota,
    doneBefore,
    doneToday,
    done,
    remaining,
    target,
    left: Math.max(0, target - doneToday),
    daysLeft,
    daysNeeded,
    cushion,
  }
}

function sum(sessions: readonly StudySession[]): number {
  return sessions.reduce((total, s) => total + s.amount, 0)
}

export interface Replan {
  kind: 'raise' | 'extend' | 'trim'
  /** The change to store on the goal. */
  change: Partial<Pick<StudyGoal, 'studyDays' | 'dueOn' | 'total' | 'startsOn'>>
  /** The number after the change. */
  quota: number
}

/**
 * The three honest ways out when it no longer fits. Each keeps what is done.
 * `raise` uses every day left; the others keep today's number.
 */
export function replanOptions(
  today: GoalToday,
  weekdays: readonly Weekday[] = EVERY_DAY,
): Replan[] {
  const { goal, quota, doneBefore, daysLeft, daysNeeded } = today
  const options: Replan[] = []
  const left = goal.total - doneBefore

  if (daysLeft > 0) {
    const raised = left / daysLeft
    options.push({ kind: 'raise', change: { studyDays: goal.total / raised }, quota: raised })
    const reachable = Math.max(1, Math.floor(doneBefore + quota * daysLeft))
    options.push({
      kind: 'trim',
      change: { total: reachable, studyDays: reachable / quota },
      quota,
    })
  }
  if (weekdays.length > 0) {
    let dueOn = goal.dueOn
    while (studyDaysBetween(today.goal.startsOn, dueOn, weekdays) < 1) dueOn = addDays(dueOn, 1)
    let missing = daysNeeded - daysLeft
    while (missing > 0) {
      if (weekdays.includes(weekdayOf(toDayNumber(dueOn)))) missing--
      dueOn = addDays(dueOn, 1)
    }
    options.push({ kind: 'extend', change: { dueOn }, quota })
  }
  return options
}

/** Which goal goes first: the one with the least cushion, then the nearest date. */
export function orderGoals(list: readonly GoalToday[]): GoalToday[] {
  const active = (g: GoalToday) => (g.left > 0 ? 0 : 1)
  return [...list].sort(
    (a, b) =>
      active(a) - active(b) ||
      a.cushion - b.cushion ||
      a.goal.dueOn.localeCompare(b.goal.dueOn) ||
      a.goal.createdAt.localeCompare(b.goal.createdAt),
  )
}

export interface Night {
  day: string
  minutes: number
  studied: boolean
}

/** The last `count` days, oldest first, for the consistency strip. */
export function recentNights(
  sessions: readonly StudySession[],
  today: string,
  count = 14,
): Night[] {
  const last = toDayNumber(today)
  return Array.from({ length: count }, (_, i) => {
    const day = fromDayNumber(last - count + 1 + i)
    const own = sessions.filter((s) => s.day === day)
    return {
      day,
      minutes: own.reduce((total, s) => total + s.minutes, 0),
      studied: own.length > 0,
    }
  })
}
