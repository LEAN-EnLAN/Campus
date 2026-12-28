import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import type { CSSProperties } from 'react'

import { itemKindLabel } from '@/components/deadline-row'
import { calendarDaysUntil, nextExam } from '@/domain/course-summary'
import { describeItemDate } from '@/domain/item-dates'
import { formatQuota, goalToday, studyDayOf } from '@/domain/study-plan'
import { unitFor } from '@/domain/study-text'
import type { AcademicItem } from '@/domain/types'
import { anchorOf, dueTimeLabel } from '@/features/items/due'
import { useStudy } from '@/features/study/use-study'

const short = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric' })

/**
 * The two things a materia is opened for: how long until the exam, and how much of it
 * is for today. Each one shows only when there is something to say.
 */
export function CourseNow({
  subjectId,
  items,
  now,
}: {
  subjectId: string
  items: readonly AcademicItem[]
  now: Date
}) {
  const { data } = useStudy()
  const exam = nextExam(items, now)
  const plan = data.goals
    .filter((goal) => !goal.archived && goal.subjectId === subjectId)
    .map((goal) => goalToday(goal, data.sessions, studyDayOf(now)))
    .find((goal) => goal.state !== 'finished')
  if (!exam && !plan) return null

  const days = exam ? calendarDaysUntil(new Date(anchorOf(exam)!), now) : 0
  const time = exam ? dueTimeLabel(exam) : null
  return (
    <div className="course-now">
      {exam ? (
        <section className="course-now-tile pane" aria-label={itemKindLabel(exam.kind)}>
          <p className="course-now-number">
            {days > 1 ? (
              <>
                <b>{days}</b> días
              </>
            ) : (
              <b>{days === 1 ? 'Mañana' : 'Hoy'}</b>
            )}
          </p>
          <p className="course-now-what">
            <strong>{exam.title}</strong>
            <span>{[describeItemDate(exam), time].filter(Boolean).join(', ')}</span>
          </p>
        </section>
      ) : null}
      {plan ? (
        <Link
          to="/today"
          className="course-now-tile pane group"
          aria-label={`${plan.goal.title}: ir a estudiar`}
        >
          <p className="course-now-number">
            <b>{formatQuota(plan.left)}</b> {unitFor(plan.left, plan.goal.unit)} hoy
          </p>
          <p className="course-now-what">
            <strong>{plan.goal.title}</strong>
            <span>
              {formatQuota(plan.done)} de {formatQuota(plan.goal.total)},{' '}
              {short.format(new Date(`${plan.goal.dueOn}T12:00:00`))}
            </span>
          </p>
          <ArrowRight aria-hidden="true" className="course-now-go" />
          <span
            className="course-now-bar"
            aria-hidden="true"
            style={{ '--done': plan.done / plan.goal.total } as CSSProperties}
          />
        </Link>
      ) : null}
    </div>
  )
}
