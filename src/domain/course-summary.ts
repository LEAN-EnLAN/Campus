import type { AcademicItem, SubjectStatus, SubjectView } from './types'

/**
 * The facts a materia page leads with, and the order its dates are read in.
 *
 * Pure: the page passes `now`, so "próxima" and "atrasada" are decided here and
 * a test can pin the clock.
 */

const DAY_MS = 86_400_000

function anchorOf(item: AcademicItem): Date | null {
  const raw = item.dueAt ?? item.startsAt
  if (!raw) return null
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Whole calendar days from `now` to `date` in local time: 0 today, 1 tomorrow. */
export function calendarDaysUntil(date: Date, now: Date): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY_MS)
}

export interface CourseTimeline {
  /** Open, dated before today. They still need doing, so they go first. */
  overdue: AcademicItem[]
  /** Open, dated today or later, soonest first. */
  upcoming: AcademicItem[]
  /** Open, with no date at all. */
  undated: AcademicItem[]
  /** Done or cancelled, whatever their date. */
  finished: AcademicItem[]
}

/** Split a subject's items by what the student still has to do. Each list keeps date order. */
export function courseTimeline(items: readonly AcademicItem[], now: Date): CourseTimeline {
  const today = startOfDay(now)
  const timeline: CourseTimeline = { overdue: [], upcoming: [], undated: [], finished: [] }
  const byDate = [...items].sort(
    (a, b) =>
      (anchorOf(a)?.getTime() ?? Number.POSITIVE_INFINITY) -
      (anchorOf(b)?.getTime() ?? Number.POSITIVE_INFINITY),
  )
  for (const item of byDate) {
    if (item.status !== 'open') {
      timeline.finished.push(item)
      continue
    }
    const at = anchorOf(item)
    if (!at) timeline.undated.push(item)
    else if (at.getTime() < today) timeline.overdue.push(item)
    else timeline.upcoming.push(item)
  }
  return timeline
}

/** The soonest parcial or final still ahead: what a materia is studied for. */
export function nextExam(items: readonly AcademicItem[], now: Date): AcademicItem | null {
  return (
    courseTimeline(items, now).upcoming.find(
      (item) => item.kind === 'midterm' || item.kind === 'final',
    ) ?? null
  )
}

export type CourseBlock = 'fechas' | 'material' | 'correlativas' | 'habilita'

/**
 * What a materia's page says first, which is what the student came for. Taking it: when
 * and with what. Owing the final: what it asks. Not taken yet: whether they can. Passed:
 * what it opened.
 */
export function courseOrder(status: SubjectStatus): {
  main: readonly CourseBlock[]
  side: readonly CourseBlock[]
} {
  switch (status) {
    case 'in_progress':
    case 'failed':
    case 'regularized':
      return { main: ['fechas', 'material'], side: ['correlativas', 'habilita'] }
    case 'passed':
    case 'equivalent':
      return { main: ['material', 'fechas'], side: ['habilita', 'correlativas'] }
    default:
      return { main: ['correlativas', 'fechas', 'material'], side: ['habilita'] }
  }
}

/**
 * Could the cursada of this materia be over? Only a reason to ASK: by the month, a term
 * that has ended somewhere in the country's usual calendar. The student answers.
 *
 * Returns the period asked about, so "todavía no" is not asked again until the next.
 */
export function cursadaToConfirm(
  subject: Pick<SubjectView, 'status' | 'term'>,
  now: Date,
): string | null {
  if (subject.status !== 'in_progress') return null
  const month = now.getMonth() + 1
  const year = now.getFullYear()
  // First term: March to July. Second, and the whole year: until December.
  const over =
    subject.term === '1c'
      ? month >= 7
      : subject.term === '2c'
        ? month === 12 || month <= 7
        : month === 12 || month <= 2
  if (!over) return null
  return subject.term === '1c' || month === 12 ? `${year}` : `${year - 1}`
}

/** What is kept once the student answers "todavía no" for that period. */
export const cursadaKey = (subjectId: string, period: string) =>
  `cursada:${subjectId}:${period}`

/** "Hoy", "Mañana", "En 3 días". */
export function relativeDayLabel(days: number): string {
  if (days <= 0) return 'Hoy'
  if (days === 1) return 'Mañana'
  return `En ${days} días`
}
