import { Link } from '@tanstack/react-router'
import { CalendarClock, CalendarPlus, Hourglass, LockOpen, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { EmptyState, ErrorState, LoadingRows } from '@/components/empty-state'
import {
  QuickCapture,
  type QuickCaptureInitialValues,
  type QuickCaptureValues,
} from '@/components/quick-capture'
import { Button, buttonVariants } from '@/components/ui/button'
import { describeItemDate } from '@/domain/item-dates'
import {
  dependentLine,
  opensLabel,
  opensToTakeLabel,
  type FinalDependent,
} from '@/domain/pending-finals'
import { cursadaDate, cursadaYearOptions, type StudyRules } from '@/domain/study-rules'
import type { StoredSubjectStatus } from '@/domain/types'
import { useAcademicPlan, useSetSubjectStatus } from '@/features/academic/queries'
import { dueTimeLabel } from '@/features/items/due'
import { useAcademicItems, useCreateAcademicItem } from '@/features/items/queries'
import { useCompleteItem } from '@/features/items/use-complete-item'
import { useToast } from '@/components/toast'

import { pendingFinalRows, windowSentence, type PendingFinalRow } from './finals-model'

/** What the capture dialog opens on. */
type Capture = Required<Pick<QuickCaptureInitialValues, 'title' | 'kind'>> & {
  curriculumSubjectId: string | null
}

const NEW_FINAL: Capture = { title: '', kind: 'final', curriculumSubjectId: null }

/**
 * Finales: which one to sit first, until when, and what is missing to get there.
 *
 * Every regularizada, in the order of what passing it opens. The reglamento part
 * (window without correlativas, aplazos) shows only for a university whose
 * reglamento we read; the rest of the screen works for anyone.
 */
export function FinalsScreen() {
  const plan = useAcademicPlan()
  const itemsQuery = useAcademicItems()
  const createItem = useCreateAcademicItem()
  const setStatus = useSetSubjectStatus()
  const toast = useToast()
  const [capture, setCapture] = useState<Capture | null>(null)
  const { complete, recordFinal, dialog } = useCompleteItem((id) =>
    id ? (plan.subjectById.get(id)?.name ?? null) : null,
  )

  const items = itemsQuery.data ?? []
  const now = new Date()
  const rows = pendingFinalRows(plan.views, items, now)

  function openCapture(next: Capture) {
    if (createItem.isPending) return
    createItem.reset()
    setCapture(next)
  }

  async function handleCapture(values: QuickCaptureValues) {
    try {
      await createItem.mutateAsync(values)
      setCapture(null)
    } catch {
      /* surfaced through createItem.error, inside the dialog */
    }
  }

  function saveCursada(
    row: PendingFinalRow,
    change: { startedAt?: string | null; failedFinals?: number },
  ) {
    setStatus.mutate(
      {
        curriculumSubjectId: row.subject.id,
        status: row.subject.status as StoredSubjectStatus,
        ...change,
      },
      {
        onError: () =>
          toast.show({ tone: 'error', message: 'No pudimos guardarlo. Probá de nuevo.' }),
      },
    )
  }

  return (
    <div className="blue-screen finals">
      {dialog}
      <header className="blue-screen-head">
        <div>
          <h1 className="blue-screen-title">Finales</h1>
        </div>
        {plan.hasContext ? (
          <Button variant="primary" onClick={() => openCapture(NEW_FINAL)}>
            <CalendarPlus aria-hidden="true" /> Anotar una mesa
          </Button>
        ) : null}
      </header>

      {plan.isLoading || itemsQuery.isLoading ? (
        <LoadingRows rows={5} />
      ) : plan.error ? (
        <ErrorState error={plan.error} onRetry={plan.refetch} illustration="gentle-error" />
      ) : itemsQuery.error && !itemsQuery.data ? (
        // Without them every final would read as not booked yet.
        <ErrorState
          title="No pudimos cargar tus fechas"
          error={itemsQuery.error as Error}
          onRetry={() => void itemsQuery.refetch()}
        />
      ) : !plan.hasContext ? (
        <EmptyState
          illustration="plan-unselected"
          title="Todavía no elegiste tu carrera"
          action={
            <Link to="/onboarding" className={buttonVariants({ variant: 'primary' })}>
              Elegir mi carrera
            </Link>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          illustration="courses-finals-empty"
          title="No tenés finales pendientes"
          action={
            <Link to="/plan/progress" className={buttonVariants({ variant: 'primary' })}>
              Cargar mi avance
            </Link>
          }
        />
      ) : (
        <>
          {plan.prerequisitesKnown ? null : (
            <p className="text-ink-muted max-w-prose text-sm">
              En el orden del plan: tu carrera no tiene las correlatividades cargadas.
            </p>
          )}
          <ol
            className="finals-sheet"
            aria-label="Finales pendientes, del que más te abre al que menos"
          >
            {rows.map((row, index) => (
              <FinalRow
                key={row.subject.id}
                row={row}
                position={index + 1}
                rules={plan.rules}
                prerequisitesKnown={plan.prerequisitesKnown}
                now={now}
                onBook={() =>
                  openCapture({
                    title: `Final de ${row.subject.name}`,
                    kind: 'final',
                    curriculumSubjectId: row.subject.id,
                  })
                }
                onEnrollment={() =>
                  openCapture({
                    title: `Cierra la inscripción al final de ${row.subject.name}`,
                    kind: 'registration',
                    curriculumSubjectId: row.subject.id,
                  })
                }
                onResult={() =>
                  row.scheduled ? complete(row.scheduled, true) : recordFinal(row.subject)
                }
                onYear={(year) =>
                  saveCursada(row, { startedAt: year === null ? null : cursadaDate(year) })
                }
                onFailedFinals={(failedFinals) => saveCursada(row, { failedFinals })}
              />
            ))}
          </ol>
          {plan.rules ? <RulesNote rules={plan.rules} /> : null}
        </>
      )}

      <QuickCapture
        open={capture !== null}
        onOpenChange={(open) => {
          if (!open) setCapture(null)
        }}
        subjects={plan.views}
        items={items}
        initialValues={capture}
        onSubmit={handleCapture}
        isPending={createItem.isPending}
        error={createItem.error instanceof Error ? createItem.error.message : null}
      />
    </div>
  )
}

function FinalRow({
  row,
  position,
  rules,
  prerequisitesKnown,
  now,
  onBook,
  onEnrollment,
  onResult,
  onYear,
  onFailedFinals,
}: {
  row: PendingFinalRow
  position: number
  rules: StudyRules | null
  prerequisitesKnown: boolean
  now: Date
  onBook: () => void
  onEnrollment: () => void
  onResult: () => void
  onYear: (year: number | null) => void
  onFailedFinals: (count: number) => void
}) {
  const { subject, scheduled, window, warning } = row
  const time = scheduled ? dueTimeLabel(scheduled) : null
  const sentence = rules ? windowSentence(window, prerequisitesKnown && warning === null) : null
  const opensNothing = row.opensToTake.length + row.opens.length === 0

  return (
    <li className="finals-row">
      <span className="finals-position" aria-hidden="true">
        {position}
      </span>

      <div className="finals-body">
        <h2 className="finals-name">
          <Link to="/courses/$courseId" params={{ courseId: subject.id }}>
            {subject.name}
          </Link>
          <span className="finals-year">{subject.yearLevel}° año</span>
        </h2>

        <ul className="finals-facts">
          {prerequisitesKnown && row.opensToTake.length > 0 ? (
            <Fact icon={<LockOpen />}>
              <Dependents
                label={opensToTakeLabel(row.opensToTake.length)}
                list={row.opensToTake}
              />
            </Fact>
          ) : null}
          {prerequisitesKnown && row.opens.length > 0 ? (
            <Fact icon={<LockOpen />}>
              <Dependents label={opensLabel(row.opens.length)} list={row.opens} />
            </Fact>
          ) : null}
          {prerequisitesKnown && opensNothing ? (
            <Fact icon={<LockOpen />}>No abre ninguna</Fact>
          ) : null}
          {sentence ? (
            <Fact
              icon={<Hourglass />}
              tone={window.kind === 'open' && window.last ? 'warning' : undefined}
            >
              {sentence}
            </Fact>
          ) : null}
          {warning ? (
            <Fact icon={<TriangleAlert />} tone="warning" strong="Correlativas">
              {warning}
            </Fact>
          ) : null}
          {scheduled ? (
            <Fact icon={<CalendarClock />} strong={`Rendís ${describeItemDate(scheduled)}`}>
              {time ? `a las ${time}` : null}
            </Fact>
          ) : null}
          {row.missingEnrollment ? (
            <Fact icon={<TriangleAlert />} tone="warning">
              ¿Cuándo cierra la inscripción?{' '}
              <button
                type="button"
                className="finals-inline-action"
                aria-label={`Anotar cuándo cierra la inscripción de ${subject.name}`}
                onClick={onEnrollment}
              >
                Anotar
              </button>
            </Fact>
          ) : null}
        </ul>
      </div>

      <div className="finals-side">
        {rules ? (
          <div className="finals-fields">
            <label className="pick">
              <span>Cursada</span>
              <select
                aria-label={`Año en que cursaste ${subject.name}`}
                value={subject.cursadaYear ?? ''}
                onChange={(e) => onYear(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">¿Año?</option>
                {cursadaYearOptions(now, subject.cursadaYear ?? null).map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <label className="pick">
              <span>Aplazos</span>
              <select
                aria-label={`Aplazos en ${subject.name}`}
                value={subject.failedFinals ?? 0}
                onChange={(e) => onFailedFinals(Number(e.target.value))}
              >
                {Array.from({ length: rules.maxFailedFinals }, (_, n) => (
                  <option key={n} value={n}>
                    {n} de {rules.maxFailedFinals}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        <div className="finals-actions">
          {scheduled ? null : (
            <Button
              variant={position === 1 ? 'primary' : 'secondary'}
              aria-label={`Agendar final de ${subject.name}`}
              onClick={onBook}
            >
              Agendar final
            </Button>
          )}
          <Button
            variant="secondary"
            aria-label={`Cargar el resultado del final de ${subject.name}`}
            onClick={onResult}
          >
            Ya rendí
          </Button>
        </div>
      </div>
    </li>
  )
}

function Fact({
  icon,
  strong,
  tone,
  children,
}: {
  icon: ReactNode
  strong?: string
  tone?: 'warning'
  children?: ReactNode
}) {
  return (
    <li data-tone={tone}>
      <span aria-hidden="true" className="finals-fact-icon">
        {icon}
      </span>
      <span className="min-w-0">
        {strong ? <strong>{strong}</strong> : null}
        {strong && children ? ' ' : null}
        {children}
      </span>
    </li>
  )
}

/** How many, and which ones (with what else each asks for) a click away. */
function Dependents({ label, list }: { label: string; list: readonly FinalDependent[] }) {
  return (
    <details>
      <summary>{label}</summary>
      <ul className="finals-dependents">
        {list.map((dependent) => (
          <li key={dependent.subject.id}>{dependentLine(dependent)}</li>
        ))}
      </ul>
    </details>
  )
}

function RulesNote({ rules }: { rules: StudyRules }) {
  const read = new Date(`${rules.readAt}T12:00:00`).toLocaleDateString('es-AR')
  return (
    <p className="finals-rules">
      Según la{' '}
      <a href={rules.sourceUrl} target="_blank" rel="noreferrer noopener">
        {rules.name}
      </a>{' '}
      y de{' '}
      <a href={rules.clarificationUrl} target="_blank" rel="noreferrer noopener">
        su aclaración
      </a>
      , leídas el {read} en otras regionales. Confirmalo en tu departamento.
    </p>
  )
}
