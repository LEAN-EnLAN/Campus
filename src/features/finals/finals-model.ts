import { pendingFinals, type PendingFinal } from '@/domain/pending-finals'
import { finalWindow, type FinalWindow } from '@/domain/study-rules'
import { enrollmentGaps } from '@/domain/enrollment-gaps'
import type { AcademicItem, SubjectView } from '@/domain/types'
import { anchorOf } from '@/features/items/due'
import { finalNoteSentence, finalPrerequisiteNote } from '@/features/items/final-check'

/**
 * One row of Finales: the domain ordering plus what the student
 * already booked and the one soft correlativas note from `final-check.ts`.
 */
export interface PendingFinalRow extends PendingFinal {
  /** The next final booked for this subject, if any. */
  scheduled: AcademicItem | null
  /** Non-blocking: why sitting this final now (or on its date) breaks correlativas. */
  warning: string | null
  /** Until when the reglamento asks for no correlativas. */
  window: FinalWindow
  /** The final is booked and the student has not written when the enrolment closes. */
  missingEnrollment: boolean
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** The earliest open final for `subjectId` dated today or later. Past ones are history. */
export function nextScheduledFinal(
  subjectId: string,
  items: readonly AcademicItem[],
  now: Date,
): AcademicItem | null {
  const today = startOfDay(now)
  let next: { item: AcademicItem; at: number } | null = null
  for (const item of items) {
    if (item.kind !== 'final' || item.status !== 'open') continue
    if (item.curriculumSubjectId !== subjectId) continue
    const raw = anchorOf(item)
    const at = raw ? new Date(raw).getTime() : Number.NaN
    if (Number.isNaN(at) || at < today) continue
    if (!next || at < next.at) next = { item, at }
  }
  return next?.item ?? null
}

/**
 * What the window means for this student, in one sentence. Null when there is nothing to
 * say. `met`: we know what it asks for and they have it. Not knowing is not having it.
 */
export function windowSentence(window: FinalWindow, met: boolean): string | null {
  switch (window.kind) {
    case 'unknown':
      return null
    case 'open':
      return window.last
        ? `Sin correlativas, últimas mesas: feb‑mar ${window.untilYear}`
        : `Sin correlativas hasta feb‑mar ${window.untilYear}`
    case 'closed':
      return met
        ? 'Pide correlativas, y ya las tenés'
        : `Pide correlativas desde abril de ${window.untilYear}`
  }
}

export function pendingFinalRows(
  views: readonly SubjectView[],
  items: readonly AcademicItem[],
  now: Date,
): PendingFinalRow[] {
  const gaps = new Set(enrollmentGaps(items, now).map((gap) => gap.final.id))
  return pendingFinals(views, now).map((entry) => {
    const scheduled = nextScheduledFinal(entry.subject.id, items, now)
    const note = finalPrerequisiteNote(
      {
        kind: 'final',
        curriculumSubjectId: entry.subject.id,
        // Checked against its booked date, or against today when there is none.
        dueAt: scheduled ? anchorOf(scheduled) : now.toISOString(),
        startsAt: null,
      },
      views,
      items,
    )
    return {
      ...entry,
      scheduled,
      warning: note ? finalNoteSentence(note) : null,
      window: finalWindow(entry.subject, now),
      missingEnrollment: scheduled !== null && gaps.has(scheduled.id),
    }
  })
}
