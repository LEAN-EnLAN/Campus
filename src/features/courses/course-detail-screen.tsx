import { Link } from '@tanstack/react-router'
import { CalendarDays, ChevronLeft, ChevronRight, GitFork, LockOpen, Plus } from 'lucide-react'
import { Fragment, useMemo, useState, type ReactNode } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { EmptyState, ErrorState, LoadingRows } from '@/components/empty-state'
import { QuickCapture, type QuickCaptureValues } from '@/components/quick-capture'
import { Button } from '@/components/ui/button'
import {
  calendarDaysUntil,
  courseOrder,
  courseTimeline,
  relativeDayLabel,
  type CourseBlock,
} from '@/domain/course-summary'
import { finalBlockers } from '@/domain/requirements'
import { finalWindow } from '@/domain/study-rules'
import type { AcademicItem, SubjectView } from '@/domain/types'
import { OrderConflictNote } from '@/features/academic/order-conflict-note'
import { useAcademicPlan } from '@/features/academic/queries'
import { SubjectStatusControl } from '@/features/academic/subject-status-control'
import {
  CorrelativasPanel,
  UnlocksList,
  correlativasNote,
} from '@/features/courses/correlativas-panel'
import { CourseMaterial } from '@/features/courses/course-material'
import { CourseNow } from '@/features/courses/course-now'
import { CourseSection } from '@/features/courses/course-section'
import { CursadaQuestion } from '@/features/courses/cursada-review'
import { SubjectDateRow } from '@/features/courses/subject-dates'
import { SubjectNotes } from '@/features/courses/subject-notes'
import { windowSentence } from '@/features/finals/finals-model'
import { useAcademicItems, useCreateAcademicItem, useResources } from '@/features/items/queries'
import { useCompleteItem } from '@/features/items/use-complete-item'
import { useItemActions } from '@/features/items/use-item-actions'
import { useRadarClock } from '@/features/radar/use-radar'

const TERM_LABEL = { anual: 'Anual', '1c': '1° cuatrimestre', '2c': '2° cuatrimestre' } as const

/** CAP-COURSE-001 — one materia: estado, fechas, correlativas, notas, material. */
export function CourseDetailScreen({ courseId }: { courseId: string }) {
  const plan = useAcademicPlan()
  const itemsQuery = useAcademicItems()
  const resourcesQuery = useResources()
  const createItem = useCreateAcademicItem()
  // Same "done" as Hoy and the calendar: feedback, Deshacer, and a Final asks how it went.
  const completion = useCompleteItem((id) =>
    id ? (plan.subjectById.get(id)?.name ?? null) : null,
  )
  const itemActions = useItemActions({ subjects: plan.views, items: itemsQuery.data ?? [] })
  const [captureOpen, setCaptureOpen] = useState(false)
  // A page left open overnight still counts the days right.
  const now = useRadarClock()

  const subject = plan.subjectById.get(courseId)
  const items = useMemo(
    () => (itemsQuery.data ?? []).filter((i) => i.curriculumSubjectId === courseId),
    [itemsQuery.data, courseId],
  )
  const resources = useMemo(
    () => (resourcesQuery.data ?? []).filter((r) => r.curriculumSubjectId === courseId),
    [resourcesQuery.data, courseId],
  )

  if (plan.isLoading) return <LoadingRows rows={6} />
  if (plan.error) {
    return (
      <div className="course-screen">
        <BackLink />
        <ErrorState error={plan.error} onRetry={plan.refetch} illustration="gentle-error" />
      </div>
    )
  }

  if (!subject) {
    return (
      <div className="course-screen">
        <BackLink />
        <EmptyState illustration="course-not-found" title="No encontramos esta materia" />
      </div>
    )
  }

  async function handleCapture(values: QuickCaptureValues) {
    // The dialog stays open and `createItem.error` is what the student reads; catching
    // here just keeps a failed save from surfacing as an unhandled rejection.
    try {
      await createItem.mutateAsync({
        title: values.title,
        kind: values.kind,
        curriculumSubjectId: courseId,
        dueAt: values.dueAt,
      })
      setCaptureOpen(false)
    } catch {
      /* surfaced through createItem.error */
    }
  }

  function openCapture() {
    if (createItem.isPending) return
    createItem.reset()
    setCaptureOpen(true)
  }

  const unlocks = subject.unlocks
    .map((id) => plan.subjectById.get(id))
    .filter((s): s is SubjectView => s !== undefined)
  const owesFinal = subject.status === 'regularized'

  const blocks: Record<CourseBlock, ReactNode> = {
    fechas: (
      <CourseSection
        id="fechas"
        icon={<CalendarDays />}
        title="Fechas"
        all="/calendar"
        action={
          <Button size="sm" onClick={openCapture}>
            <Plus aria-hidden="true" />
            {owesFinal ? 'Agendar final' : 'Agregar fecha'}
          </Button>
        }
      >
        {/* A failed fetch is not an empty list: telling the student "no tenés nada"
        here makes them re-add an entrega they already had. */}
        {itemsQuery.error && !itemsQuery.data ? (
          <ErrorState
            quiet
            title="No pudimos cargar tus fechas"
            error={itemsQuery.error as Error}
            onRetry={() => void itemsQuery.refetch()}
          />
        ) : itemsQuery.isLoading ? (
          <LoadingRows rows={2} />
        ) : items.length === 0 ? null : (
          <CourseDates
            items={items}
            now={now}
            rowProps={(item) => ({
              onToggle: (done) => completion.complete(item, done),
              togglePending: completion.isPending(item.id),
              onShare: () => void itemActions.share(item),
              onDownloadIcs: () => itemActions.downloadIcs(item),
              onEdit: () => itemActions.edit(item),
              onDelete: () => itemActions.remove(item),
            })}
          />
        )}
      </CourseSection>
    ),
    material: (
      <>
        <CourseMaterial
          courseId={courseId}
          resources={resources}
          isLoading={resourcesQuery.isLoading}
          error={(resourcesQuery.error as Error | null) ?? null}
          onRetry={() => void resourcesQuery.refetch()}
        />
        {/* Local folder only: the component renders nothing without one. */}
        <SubjectNotes subject={subject} />
      </>
    ),
    correlativas: (
      <CourseSection id="correlativas" icon={<GitFork />} title="Correlativas">
        {subject.requirements.length > 0 ? (
          <CorrelativasPanel subject={subject} subjectById={plan.subjectById} />
        ) : (
          <p className="course-quiet">
            {/* Saying "no te falta ninguna" when we never had the graph would be
            asserting an academic fact we do not have. */}
            {correlativasNote(subject, plan.prerequisitesKnown)}
          </p>
        )}
      </CourseSection>
    ),
    habilita:
      unlocks.length > 0 ? (
        <CourseSection id="habilita" icon={<LockOpen />} title="Habilita">
          <UnlocksList unlocks={unlocks} />
        </CourseSection>
      ) : null,
  }
  const order = courseOrder(subject.status)
  const column = (ids: readonly CourseBlock[]) => (
    <div className="course-column">
      {ids.map((id) => (
        <Fragment key={id}>{blocks[id]}</Fragment>
      ))}
    </div>
  )

  return (
    <div className="course-screen">
      <CourseHeader subject={subject} now={now} prerequisitesKnown={plan.prerequisitesKnown} />
      <CourseNow subjectId={courseId} items={items} now={now} />
      <div className="course-columns">
        {column(order.main)}
        {column(order.side)}
      </div>

      <QuickCapture
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        subjects={plan.views}
        items={itemsQuery.data ?? []}
        defaultSubjectId={courseId}
        defaultKind={owesFinal ? 'final' : undefined}
        onSubmit={handleCapture}
        isPending={createItem.isPending}
        error={createItem.error ? (createItem.error as Error).message : null}
      />
      {itemActions.dialogs}
      {completion.dialog}
    </div>
  )
}

function CourseHeader({
  subject,
  now,
  prerequisitesKnown,
}: {
  subject: SubjectView
  now: Date
  prerequisitesKnown: boolean
}) {
  const meta = [
    `${subject.yearLevel}° año`,
    TERM_LABEL[subject.term],
    subject.grade !== null ? `Nota ${subject.grade}` : null,
    subject.status === 'regularized'
      ? windowSentence(
          finalWindow(subject, now),
          prerequisitesKnown && finalBlockers(subject).length === 0,
        )
      : null,
  ].filter(Boolean)

  return (
    <header className="course-head">
      <BackLink />
      <h1 className="course-title">{subject.name}</h1>
      <div className="course-meta">
        {/* CAP-PLAN-002 — changing this recalculates dependants in the domain. */}
        <SubjectStatusControl variant="pill" subject={subject} />
        <p>{meta.join(' · ')}</p>
        <Link to="/aprender" search={{ materia: subject.id }} className="course-learn group">
          <ArtIcon name="aprender" /> Aprender
        </Link>
        <CursadaQuestion subject={subject} />
      </div>
      <OrderConflictNote subject={subject} dismissible />
    </header>
  )
}

type RowProps = Omit<Parameters<typeof SubjectDateRow>[0], 'item'>

/** The timeline: what is overdue, then what is ahead, then undated; done ones folded away. */
function CourseDates({
  items,
  now,
  rowProps,
}: {
  items: readonly AcademicItem[]
  now: Date
  rowProps: (item: AcademicItem) => RowProps
}) {
  const timeline = courseTimeline(items, now)
  const open = [...timeline.overdue, ...timeline.upcoming, ...timeline.undated]
  const relativeOf = (item: AcademicItem): string | null => {
    if (timeline.overdue.includes(item)) return 'Atrasada'
    const raw = item.dueAt ?? item.startsAt
    return raw ? relativeDayLabel(calendarDaysUntil(new Date(raw), now)) : null
  }

  return (
    <div className="flex flex-col gap-3">
      {open.length > 0 ? (
        <ol className="course-timeline">
          {open.map((item) => (
            <li key={item.id}>
              <SubjectDateRow
                item={item}
                relative={relativeOf(item)}
                overdue={timeline.overdue.includes(item)}
                {...rowProps(item)}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="course-quiet">No te queda nada pendiente en esta materia.</p>
      )}
      {timeline.finished.length > 0 ? (
        <details className="course-done">
          <summary>
            <ChevronRight aria-hidden="true" className="course-done-chevron size-4" />
            {timeline.finished.length === 1
              ? '1 fecha hecha'
              : `${timeline.finished.length} fechas hechas`}
          </summary>
          <ol className="course-timeline">
            {timeline.finished.map((item) => (
              <li key={item.id}>
                <SubjectDateRow item={item} {...rowProps(item)} />
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  )
}

function BackLink() {
  return (
    <Link to="/courses" className="course-back">
      <ChevronLeft aria-hidden="true" className="size-4" />
      Materias
    </Link>
  )
}
