import type { SubjectView } from './types'

/**
 * The rules a final lives under after the cursada, for the universities whose
 * reglamento we actually read. No rule is ever assumed for the others: with
 * `studyRulesFor(...) === null` the screens say nothing about windows or
 * aplazos, because a reglamento we did not read is a gap, not a default (P-05).
 */
export interface StudyRules {
  /** The reglamento, as the student would look it up. */
  name: string
  sourceUrl: string
  /** The faculty's own clarification, with the worked example the dates come from. */
  clarificationUrl: string
  /** When we read both. */
  readAt: string
  /**
   * Ciclos lectivos after the one of the cursada during which the final asks for
   * no correlativas. UTN, 7.2.2: one.
   */
  cyclesWithoutPrerequisites: number
  /** Failed finals after which the subject has to be taken again. UTN, 8.2.6. */
  maxFailedFinals: number
}

/**
 * UTN, Ordenanza CSU 1549 (Reglamento de Estudios).
 *
 * Read in the consolidated text INSPT publishes and in FRBB's clarification,
 * whose example fixes the arithmetic: a subject taken in 2017 can be sat without
 * correlativas until the February–March mesas of 2019.
 */
export const UTN_RULES: StudyRules = {
  name: 'Ordenanza CSU 1549',
  sourceUrl:
    'https://inspt.utn.edu.ar/wp-content/uploads/2025/02/Reglamento_Carreras-de-Grado.pdf',
  clarificationUrl: 'http://www.frbb.utn.edu.ar/sysacad/local/ORD1549/Aclaratoriay1549.pdf',
  readAt: '2026-12-24',
  cyclesWithoutPrerequisites: 1,
  maxFailedFinals: 4,
}

export function studyRulesFor(institutionSlug: string | null | undefined): StudyRules | null {
  return institutionSlug === 'utn' ? UTN_RULES : null
}

/** `2026-03-01` for the ciclo lectivo 2026. Only its year is ever read back. */
export function cursadaDate(year: number): string {
  return `${year}-03-01`
}

/** The ciclo lectivo a stored `startedAt` belongs to. Null when there is none. */
export function cursadaYearOf(startedAt: string | null | undefined): number | null {
  const year = Number(/^(\d{4})-/.exec(startedAt ?? '')?.[1])
  return Number.isInteger(year) && year > 1950 ? year : null
}

/**
 * The year whose February–March mesas are the last ones without correlativas.
 * A ciclo lectivo ends with the mesas of the following calendar year.
 */
export function freeFinalUntilYear(cursadaYear: number, rules: StudyRules): number {
  return cursadaYear + rules.cyclesWithoutPrerequisites + 1
}

/**
 * Are the final's correlativas waived on `on`? The exact last day is each
 * regional's calendar, so the window is read by month: through March.
 */
export function prerequisitesWaived(
  view: Pick<SubjectView, 'freeFinalUntil'>,
  on: Date,
): boolean {
  const until = view.freeFinalUntil ?? null
  return until !== null && on.getTime() < new Date(until, 3, 1).getTime()
}

export type FinalWindow =
  /** The student has not said when they took it. */
  | { kind: 'unknown' }
  /** `last`: these are the closing mesas, or the year that leads to them. */
  | { kind: 'open'; untilYear: number; last: boolean }
  | { kind: 'closed'; untilYear: number }

export function finalWindow(view: Pick<SubjectView, 'freeFinalUntil'>, now: Date): FinalWindow {
  const untilYear = view.freeFinalUntil ?? null
  if (untilYear === null) return { kind: 'unknown' }
  if (!prerequisitesWaived(view, now)) return { kind: 'closed', untilYear }
  // December counts: the February mesas are the next ones.
  const monthsLeft = (untilYear - now.getFullYear()) * 12 + (2 - now.getMonth())
  return { kind: 'open', untilYear, last: monthsLeft <= 3 }
}

export interface FailedFinalOutcome {
  failedFinals: number
  /** The cursada is lost: the subject has to be taken again. */
  mustRetake: boolean
}

/** One more aplazo on top of `previous`. */
export function afterFailedFinal(previous: number, rules: StudyRules): FailedFinalOutcome {
  const failedFinals = Math.min(previous + 1, rules.maxFailedFinals)
  return { failedFinals, mustRetake: failedFinals >= rules.maxFailedFinals }
}

/** The ciclos a regularizada can plausibly be from, newest first. */
export function cursadaYearOptions(now: Date, stored: number | null, count = 8): number[] {
  const years = Array.from({ length: count }, (_, i) => now.getFullYear() - i)
  if (stored !== null && !years.includes(stored)) years.push(stored)
  return years
}
