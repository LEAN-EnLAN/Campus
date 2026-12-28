import { createFileRoute, Link } from '@tanstack/react-router'
import { useRef, useState } from 'react'

import { EmptyState, ErrorState, LoadingRows } from '@/components/empty-state'
import { AcademicYearDisclosure } from '@/components/academic-year-disclosure'
import { PageHeader, SectionHeading } from '@/components/page-header'
import { ProgressLine } from '@/components/progress-line'
import { SubjectRow } from '@/components/subject-row'
import { buttonVariants } from '@/components/ui/button'
import {
  AddManualSubjectForm,
  RemoveManualSubjectButton,
  manualSubjectsBanner,
} from '@/features/academic/manual-subjects'
import { computeProgress } from '@/domain/progress'
import { filterByTerm, type TermFilter } from '@/domain/simulation'
import { useAcademicPlan, type AcademicPlan } from '@/features/academic/queries'
import { SubjectStatusControl } from '@/features/academic/subject-status-control'
import { CareerTree } from '@/features/plan/career-tree'
import { ForkIcon } from '@/features/plan/fork-icon'
import { SimulationBar } from '@/features/plan/plan-simulation'
import { usePlanSimulation } from '@/features/plan/use-plan-simulation'
import { plural } from '@/lib/text/plural'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/_app/plan')({
  component: PlanScreen,
})

/**
 * CAP-PLAN-001 — the plan, one column per year.
 *
 * Note what this component does NOT do: it never computes availability. Every
 * status here arrives already resolved from `src/domain/availability.ts`.
 */
function PlanScreen() {
  const plan = useAcademicPlan()

  if (plan.isLoading) {
    return (
      <div className="blue-screen">
        <PageHeader title="Carrera" />
        <LoadingRows rows={8} />
      </div>
    )
  }

  if (plan.error) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Carrera" />
        <ErrorState error={plan.error} onRetry={plan.refetch} illustration="gentle-error" />
      </div>
    )
  }

  if (!plan.hasContext) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Carrera" />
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

  // CAP-ONBOARD-002 — a carrera that is not in Campus. The student builds their own
  // list; Campus keeps what they say and claims nothing else (no availability, no
  // correlativas, no "te falta").
  if (plan.isUnmapped) {
    const manualEarned = plan.progress.passed + plan.progress.equivalent
    return (
      <div className="blue-screen">
        <PageHeader
          title="Carrera"
          actions={
            plan.views.length > 0 ? (
              <Link
                to="/plan/progress"
                className={cn(buttonVariants({ variant: 'secondary' }))}
              >
                Cargar mi avance
              </Link>
            ) : undefined
          }
        />

        <p className="text-ink-muted text-sm">
          {manualSubjectsBanner}{' '}
          <Link
            to="/onboarding"
            className="text-accent-ink font-medium underline underline-offset-4"
          >
            Cambiar mi carrera
          </Link>
        </p>

        {plan.views.length > 0 ? (
          <ProgressLine
            value={manualEarned}
            total={plan.progress.total}
            label="materias que cargaste"
          />
        ) : null}

        {plan.byYear.map((group) => (
          <AcademicYearDisclosure
            key={group.yearLevel}
            year={group.yearLevel}
            summary={`${group.subjects.length} ${group.subjects.length === 1 ? 'materia' : 'materias'}`}
            initiallyOpen={
              plan.byYear.find((year) =>
                year.subjects.some((subject) => subject.status === 'in_progress'),
              )?.yearLevel === group.yearLevel
            }
          >
            <ul className="blue-list">
              {group.subjects.map((subject) => (
                <li key={subject.id}>
                  <SubjectRow
                    subject={subject}
                    control={
                      <span className="flex items-center gap-1">
                        <SubjectStatusControl subject={subject} />
                        <RemoveManualSubjectButton subject={subject} />
                      </span>
                    }
                  />
                </li>
              ))}
            </ul>
          </AcademicYearDisclosure>
        ))}

        <section aria-labelledby="agregar-materia" className="flex flex-col gap-3">
          <SectionHeading id="agregar-materia">Agregar una materia</SectionHeading>
          {plan.views.length === 0 ? (
            <EmptyState
              quiet
              illustration="plan-empty"
              title="Todavía no cargaste ninguna materia. Agregá la primera y después marcá en qué estás."
            />
          ) : null}
          <AddManualSubjectForm />
        </section>
      </div>
    )
  }

  return <CareerScreen plan={plan} />
}

/** The tree, for real or imagined: the same one, so what changes is seen changing. */
function CareerScreen({ plan }: { plan: AcademicPlan }) {
  const [simulating, setSimulating] = useState(false)
  const [term, setTerm] = useState<TermFilter>('all')
  const simulateRef = useRef<HTMLButtonElement>(null)
  const simulation = usePlanSimulation(plan)
  // Simulating needs the plan's correlativas: without them there is nothing to
  // recompute, and "no se te abre nada" would be a claim we cannot make.
  const canSimulate =
    plan.prerequisitesKnown && plan.availabilityInput !== null && plan.views.length > 0
  const { byId, byYear, diff, changes } = simulation
  const imagined = simulating
    ? {
        changed: new Set(changes.map((c) => c.subject.id)),
        opened: new Set(filterByTerm(diff.cursar, term).map((s) => s.id)),
        onPick: simulation.advance,
      }
    : undefined

  // The same count as over each year: imagined while simulating.
  const { passed, equivalent } = simulating
    ? computeProgress([...byId.values()])
    : plan.progress
  const earned = passed + equivalent

  function exit() {
    setSimulating(false)
    setTerm('all')
    simulation.reset()
    simulateRef.current?.focus()
  }

  return (
    <div className="blue-screen blue-screen-wide">
      <PageHeader
        title="Carrera"
        actions={
          <span className="flex flex-wrap gap-2">
            {canSimulate ? (
              <button
                ref={simulateRef}
                type="button"
                aria-pressed={simulating}
                onClick={() => (simulating ? exit() : setSimulating(true))}
                className={cn(
                  buttonVariants({ variant: simulating ? 'primary' : 'secondary' }),
                )}
              >
                <ForkIcon />
                Simular
              </button>
            ) : null}
            <Link to="/plan/progress" className={cn(buttonVariants({ variant: 'secondary' }))}>
              Cargar mi avance
            </Link>
          </span>
        }
      />

      {/* The one place the percentage is said. */}
      <ProgressLine
        value={earned}
        total={plan.progress.total}
        label={plural(plan.progress.total, 'materia aprobada', 'materias aprobadas')}
      />

      {plan.progress.flagged > 0 ? (
        <p className="text-ink-muted text-sm">
          {plan.progress.flagged} con correlativas pendientes
          {' · '}
          <Link to="/plan/progress" className="text-accent-ink underline underline-offset-4">
            Revisar
          </Link>
        </p>
      ) : null}

      {/* Silence here would read as "nada te bloquea", which is a claim we cannot make:
          a plan with no correlativas has to say so (P-05). */}
      {!plan.prerequisitesKnown && plan.views.length > 0 ? (
        <p className="text-ink-muted text-sm">
          Tu facultad todavía no publicó las correlatividades de este plan.
        </p>
      ) : null}

      <CareerTree
        byYear={simulating ? byYear : plan.byYear}
        subjectById={simulating ? byId : plan.subjectById}
        prerequisitesKnown={plan.prerequisitesKnown}
        imagined={imagined}
      />
      {simulating ? (
        <SimulationBar
          views={plan.views}
          simulation={simulation}
          term={term}
          onTerm={setTerm}
          onExit={exit}
        />
      ) : null}
    </div>
  )
}
