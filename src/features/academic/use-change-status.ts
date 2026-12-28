import { useToast } from '@/components/toast'
import { cursadaKey, cursadaToConfirm } from '@/domain/course-summary'
import { entryValueOf } from '@/domain/progress-entry'
import { statusLabel } from '@/domain/status-groups'
import { cursadaDate } from '@/domain/study-rules'
import type { StoredSubjectStatus, SubjectView } from '@/domain/types'

import { dismissNote } from './dismissed-notes'
import { useSetSubjectStatus, type SetSubjectStatusInput } from './queries'

/** What a change would erase: the grade, the year of the cursada, its aplazos. */
function losesSomething(subject: SubjectView, to: StoredSubjectStatus | null): boolean {
  const cursada = Boolean(subject.cursadaYear || subject.failedFinals)
  if (to === null) return cursada || subject.grade !== null
  return to === 'in_progress' && entryValueOf(subject.status) !== to && cursada
}

const manual = (subject: SubjectView) => (subject.manual ? { manual: true } : {})

/** A subject as it was when it was read: what a "Deshacer" writes back. */
export const asItWas = (subject: SubjectView): SetSubjectStatusInput => ({
  curriculumSubjectId: subject.id,
  status: entryValueOf(subject.status),
  grade: subject.grade,
  startedAt: subject.cursadaYear ? cursadaDate(subject.cursadaYear) : null,
  failedFinals: subject.failedFinals ?? 0,
  ...manual(subject),
})

/**
 * Who marks "Cursando" today has just said the cursada is not over: whether it is gets
 * asked when the next term ends, not a second later.
 */
export function startsNow(subject: Pick<SubjectView, 'id' | 'term'>): void {
  const period = cursadaToConfirm({ status: 'in_progress', term: subject.term }, new Date())
  if (period) dismissNote(cursadaKey(subject.id, period))
}

/**
 * A subject's status, changed by the student. "Sin marcar" and "Cursando" start the
 * subject over, and with it goes what only the student knew: a slip of the finger there
 * gets a way back that brings all of it.
 */
export function useChangeStatus() {
  const setStatus = useSetSubjectStatus()
  const toast = useToast()

  /** Back to what the subject was when it was read. */
  async function restore(subject: SubjectView) {
    try {
      await setStatus.mutateAsync(asItWas(subject))
    } catch {
      toast.show({ tone: 'error', message: 'No pudimos deshacerlo. Probá de nuevo.' })
    }
  }

  const offerUndo = (subject: SubjectView, message: string) =>
    toast.show({
      message,
      action: { label: 'Deshacer', onAction: () => void restore(subject) },
    })

  async function change(subject: SubjectView, status: StoredSubjectStatus | null) {
    if (status === 'in_progress') startsNow(subject)
    await setStatus.mutateAsync({
      curriculumSubjectId: subject.id,
      status,
      ...manual(subject),
    })
    if (losesSomething(subject, status))
      offerUndo(
        subject,
        `${subject.name}: ${status ? statusLabel(status).toLowerCase() : 'sin marcar'}`,
      )
  }

  return { change, offerUndo, isPending: setStatus.isPending }
}
