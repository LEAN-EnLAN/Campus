import curriculum from '../../../public/academic-catalog/curricula/utn-frro-isi.json'

import { computeSubjectViews, type AvailabilityInput } from '@/domain/availability'
import { pendingFinals, type PendingFinal } from '@/domain/pending-finals'
import type { CurriculumSubject, PrerequisiteEdge, StoredSubjectStatus } from '@/domain/types'

const subjects = curriculum.subjects.map((s) => ({
  ...s,
  curriculumId: curriculum.id,
  subjectId: s.id,
})) as CurriculumSubject[]

const prerequisites = curriculum.subjects.flatMap((s) =>
  s.prerequisites.map((p) => ({
    curriculumSubjectId: s.id,
    requiredCurriculumSubjectId: p.subjectId,
    kind: p.kind,
    requires: p.requires,
  })),
) as PrerequisiteEdge[]

const resolve = (passed: Iterable<string>, regularized: Iterable<string> = []) =>
  computeSubjectViews({
    subjects,
    prerequisites,
    states: [
      ...[...passed].map((id) => [id, 'passed'] as const),
      ...[...regularized].map((id) => [id, 'regularized'] as const),
    ].map(([curriculumSubjectId, status]: readonly [string, StoredSubjectStatus]) => ({
      curriculumSubjectId,
      status,
      grade: null,
      startedAt: null,
      completedAt: null,
      notes: null,
    })),
  } satisfies AvailabilityInput)

/**
 * Second year taken and not one of its finals sat: a plan to touch on the landing, read
 * from the bundled catalog and put in order by the app's own rule. Nothing here is typed
 * by hand.
 */
const year = (level: number) => subjects.filter((s) => s.yearLevel === level).map((s) => s.id)
const FIRST_YEAR = year(1)
const SECOND_YEAR = year(2)

/** The finales left once `sat` are passed, first the one that opens the most. */
export const finalsLeft = (sat: ReadonlySet<string>): PendingFinal[] =>
  pendingFinals(
    resolve(
      [...FIRST_YEAR, ...sat],
      SECOND_YEAR.filter((id) => !sat.has(id)),
    ),
  )

/** The four that hang from the line. */
export const HUNG = finalsLeft(new Set()).slice(0, 4)
