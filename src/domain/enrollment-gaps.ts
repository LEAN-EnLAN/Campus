import type { AcademicItem } from './types'

/**
 * Finals the student booked without writing down when the enrolment closes.
 *
 * What makes someone lose a mesa is not forgetting the exam: it is learning
 * about the enrolment once it closed (docs/research/dolores/01-argentina.md).
 * Campus does not know any faculty's enrolment calendar and never guesses one;
 * it only notices that the student has not written the date.
 */
export interface EnrollmentGap {
  final: AcademicItem
  subjectId: string | null
}

function dateOf(item: AcademicItem): number | null {
  const raw = item.dueAt ?? item.startsAt
  const time = raw ? new Date(raw).getTime() : Number.NaN
  return Number.isNaN(time) ? null : time
}

/** Upcoming open finals with no enrolment for the same subject on or before them, soonest first. */
export function enrollmentGaps(items: readonly AcademicItem[], now: Date): EnrollmentGap[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const enrollments = items.filter((i) => i.kind === 'registration' && i.status !== 'cancelled')

  return items
    .flatMap((final) => {
      const at = dateOf(final)
      if (final.kind !== 'final' || final.status !== 'open' || at === null || at < today)
        return []
      const covered = enrollments.some((enrollment) => {
        const when = dateOf(enrollment)
        // An undated one, or one for the whole turno, still means they have it in mind.
        const sameSubject =
          enrollment.curriculumSubjectId === null ||
          enrollment.curriculumSubjectId === final.curriculumSubjectId
        return sameSubject && (when === null || when <= at)
      })
      return covered ? [] : [{ final, subjectId: final.curriculumSubjectId, at }]
    })
    .sort((a, b) => a.at - b.at)
    .map(({ final, subjectId }) => ({ final, subjectId }))
}
