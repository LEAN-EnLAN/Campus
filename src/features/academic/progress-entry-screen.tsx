import { Link, useNavigate } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useRef, useState } from 'react'

import { EmptyState, ErrorState, LoadingRows } from '@/components/empty-state'
import { AcademicYearDisclosure } from '@/components/academic-year-disclosure'
import { PageHeader, SectionHeading } from '@/components/page-header'
import { StatusControl } from '@/components/status-control'
import { Button, buttonVariants } from '@/components/ui/button'
import { listOrderConflicts, orderConflictMessage } from '@/domain/consistency'
import { approveYear, revertChanges, type StatusChange } from '@/domain/progress-entry'
import type { SubjectView } from '@/domain/types'
import type { SetSubjectStatusInput } from '@/lib/backends/types'

import { useDismissedNotes } from './dismissed-notes'
import { manualSubjectsBanner } from './manual-subjects'
import { useAcademicPlan, useSetSubjectStatus, useSetSubjectStatuses } from './queries'
import { startsNow } from './use-change-status'

const TERM_LABEL: Record<SubjectView['term'], string> = {
  anual: 'Anual',
  '1c': '1° cuatr.',
  '2c': '2° cuatr.',
}

interface Undo {
  yearLevel: number
  changes: StatusChange[]
}

/**
 * "Cargar mi avance" — a student's whole history, set in one sitting.
 *
 * Every choice is saved the moment it is made, so there is no Guardar to forget.
 * Nothing is validated against correlativas while entering (the student knows
 * about equivalencias better than the plan does). "Listo" goes to Carrera, which says how
 * many contradict it; "Revisar mi avance" lists them in ONE place, never as a block.
 */
export function ProgressEntryScreen() {
  const plan = useAcademicPlan()
  const navigate = useNavigate()
  const setStatus = useSetSubjectStatus()
  const setMany = useSetSubjectStatuses()
  const { isDismissed } = useDismissedNotes()

  const [undo, setUndo] = useState<Undo | null>(null)
  const [done, setDone] = useState(false)
  const summary = useRef<HTMLElement>(null)

  if (plan.isLoading) {
    return (
      <div className="blue-screen flex flex-col gap-3">
        <PageHeader title="Contanos hasta dónde llegaste" />
        <LoadingRows rows={8} />
      </div>
    )
  }
  if (plan.error) {
    return (
      <div className="blue-screen flex flex-col gap-3">
        <PageHeader title="Contanos hasta dónde llegaste" />
        <ErrorState error={plan.error} onRetry={plan.refetch} illustration="gentle-error" />
      </div>
    )
  }
  if (!plan.hasContext) {
    return (
      <div className="blue-screen flex flex-col gap-3">
        <PageHeader title="Contanos hasta dónde llegaste" />
        <EmptyState
          illustration="plan-unselected"
          title="Todavía no elegiste tu carrera"
          action={
            <Link to="/onboarding" className={buttonVariants({ variant: 'primary' })}>
              Elegir mi carrera
            </Link>
          }
        />
      </div>
    )
  }
  if (plan.views.length === 0) {
    return (
      <div className="blue-screen flex flex-col gap-3">
        <PageHeader title="Contanos hasta dónde llegaste" />
        <EmptyState
          illustration="plan-empty"
          title="Todavía no hay materias para marcar"
          action={
            <Link to="/plan" className={buttonVariants({ variant: 'primary' })}>
              Ir a tu plan
            </Link>
          }
        />
      </div>
    )
  }

  const byId = new Map(plan.views.map((v) => [v.id, v]))
  const toInput = (
    subjectId: string,
    status: SetSubjectStatusInput['status'],
  ): SetSubjectStatusInput => ({
    curriculumSubjectId: subjectId,
    status,
    ...(byId.get(subjectId)?.manual ? { manual: true } : {}),
  })

  function approve(yearLevel: number) {
    const changes = approveYear(plan.views, yearLevel)
    if (changes.length === 0) return
    setUndo({ yearLevel, changes })
    setMany.mutate(
      changes.map((c) => toInput(c.subjectId, c.to)),
      // Nothing was marked, so there is nothing to undo.
      { onError: () => setUndo(null) },
    )
  }

  function revert() {
    if (!undo) return
    setMany.mutate(revertChanges(undo.changes).map((c) => toInput(c.subjectId, c.status)))
    setUndo(null)
  }

  function finish() {
    setDone(true)
    // The summary is the point of the click: bring it into view and to the reader.
    requestAnimationFrame(() => summary.current?.focus())
  }

  const conflicts = listOrderConflicts(plan.views).filter((c) => !isDismissed(c.key))

  return (
    <div className="blue-screen flex flex-col gap-3">
      {/* The last onboarding step: its spot sits beside the title, not above the years. */}
      <div>
        <PageHeader
          className="min-w-0 flex-1"
          title="Contanos hasta dónde llegaste"
          actions={
            <Button
              variant="secondary"
              onClick={finish}
              disabled={setMany.isPending || setStatus.isPending}
            >
              Revisar mi avance
            </Button>
          }
        />
      </div>

      {plan.isUnmapped ? (
        <p className="pane text-ink-muted px-4 py-3 text-sm">{manualSubjectsBanner}</p>
      ) : null}

      {plan.byYear.map((group) => {
        const approvable = approveYear(plan.views, group.yearLevel).length
        const approved = group.subjects.filter(
          (s) => s.status === 'passed' || s.status === 'equivalent',
        ).length
        return (
          <AcademicYearDisclosure
            key={group.yearLevel}
            year={group.yearLevel}
            summary={`${approved} de ${group.subjects.length} aprobadas`}
            initiallyOpen={
              plan.byYear.find((year) =>
                year.subjects.some((subject) => subject.status === 'in_progress'),
              )?.yearLevel === group.yearLevel
            }
          >
            <div className="mt-3 flex min-h-11 flex-wrap items-center gap-3">
              {approvable > 0 ? (
                <Button
                  variant="secondary"
                  onClick={() => approve(group.yearLevel)}
                  disabled={setMany.isPending || setStatus.isPending}
                >
                  Aprobé todo {group.yearLevel}° año
                </Button>
              ) : (
                <p className="text-ink-muted inline-flex items-center gap-1.5 text-sm">
                  <Check aria-hidden="true" className="size-4" />
                  Todo el {group.yearLevel}° año está aprobado
                </p>
              )}
              {undo && undo.yearLevel === group.yearLevel ? (
                <p
                  role="status"
                  className="text-ink-muted flex flex-wrap items-center gap-x-3 text-sm"
                >
                  <span>
                    Marcamos {undo.changes.length}{' '}
                    {undo.changes.length === 1 ? 'materia' : 'materias'} de {group.yearLevel}°
                    año como {undo.changes.length === 1 ? 'aprobada' : 'aprobadas'}.
                  </span>
                  <button
                    type="button"
                    onClick={revert}
                    disabled={setMany.isPending || setStatus.isPending}
                    className="text-accent-ink text-sm font-medium underline underline-offset-4"
                  >
                    Deshacer
                  </button>
                </p>
              ) : null}
            </div>

            <ul className="mt-2">
              {group.subjects.map((subject) => (
                <li
                  key={subject.id}
                  className="border-rule-soft flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="text-ink text-sm">{subject.name}</p>
                    <p className="text-ink-muted text-xs">
                      {TERM_LABEL[subject.term]}
                      {subject.elective ? ' · Electiva' : null}
                    </p>
                  </div>
                  <StatusControl
                    subjectName={subject.name}
                    status={subject.status}
                    onChange={(status) => {
                      // A hand edit after "Aprobé todo" makes the old undo unsafe.
                      setUndo(null)
                      if (status === 'in_progress') startsNow(subject)
                      return setStatus.mutateAsync(toInput(subject.id, status))
                    }}
                  />
                </li>
              ))}
            </ul>
          </AcademicYearDisclosure>
        )
      })}

      {setMany.error ? (
        <p role="alert" className="text-danger text-sm font-medium">
          {(setMany.error as Error).message}
        </p>
      ) : null}

      <div className="flex flex-col items-start gap-3">
        <Button
          variant="primary"
          size="lg"
          onClick={() => void navigate({ to: '/plan' })}
          disabled={setMany.isPending || setStatus.isPending}
        >
          Listo
        </Button>
      </div>

      {done ? (
        conflicts.length === 0 ? (
          <p
            ref={summary as React.RefObject<HTMLParagraphElement | null>}
            tabIndex={-1}
            className="text-ink text-sm outline-none"
          >
            Todo cierra con el plan.{' '}
            <Link to="/plan" className="text-accent-ink underline underline-offset-4">
              Ver tu plan
            </Link>
          </p>
        ) : (
          <section
            ref={summary}
            tabIndex={-1}
            aria-labelledby="para-revisar"
            className="flex flex-col gap-3 outline-none"
          >
            <SectionHeading id="para-revisar">Para revisar</SectionHeading>
            <p className="text-ink text-sm">
              {conflicts.length} {conflicts.length === 1 ? 'materia' : 'materias'} con
              correlativas pendientes
            </p>
            <ul className="flex flex-col gap-2">
              {conflicts.map((conflict) => {
                const subject = byId.get(conflict.subjectId)
                if (!subject) return null
                return (
                  <li key={conflict.key} className="border-rule-soft border-b pb-2 text-sm">
                    <Link
                      to="/courses/$courseId"
                      params={{ courseId: subject.id }}
                      className="text-ink font-medium underline-offset-4 hover:underline"
                    >
                      {subject.name}
                    </Link>
                    <p className="text-ink-muted">{orderConflictMessage(conflict)}</p>
                  </li>
                )
              })}
            </ul>
            <Link to="/plan" className="text-accent-ink text-sm underline underline-offset-4">
              Ver tu plan
            </Link>
          </section>
        )
      ) : null}
    </div>
  )
}
