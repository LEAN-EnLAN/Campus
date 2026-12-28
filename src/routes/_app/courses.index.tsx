import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Columns3, Layers, List, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { StatusGlyph } from '@/components/academic-status'
import { GROUP_STATUS } from '@/components/academic-status-vocabulary'
import { EmptyState, ErrorState, LoadingRows } from '@/components/empty-state'
import { Button, buttonVariants } from '@/components/ui/button'
import type { IllustrationName } from '@/components/ui/illustrations'
import { SearchField } from '@/components/ui/field'
import { PageHeader, SectionHeading } from '@/components/page-header'
import { SubjectRow } from '@/components/subject-row'
import {
  AddManualSubjectForm,
  RemoveManualSubjectButton,
} from '@/features/academic/manual-subjects'
import { SubjectStatusControl } from '@/features/academic/subject-status-control'
import {
  STATUS_GROUPS,
  defaultStatusFilter,
  groupByStatus,
  statusGroupOf,
  type StatusGroupId,
} from '@/domain/status-groups'
import type { SubjectView } from '@/domain/types'
import { useAcademicPlan } from '@/features/academic/queries'
import { CursadaReview } from '@/features/courses/cursada-review'
import { SubjectBoardView } from '@/features/courses/subject-board-view'

function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-AR')
}

type Filter = StatusGroupId | 'todas'

/** What the student chose, in the address: Back from a materia finds the same list. */
interface CoursesSearch {
  estado?: Filter
  buscar?: string
  vista?: 'tablero'
}

export const Route = createFileRoute('/_app/courses/')({
  validateSearch: (search: Record<string, unknown>): CoursesSearch => {
    const estado = FILTERS.find((filter) => filter.value === search.estado)?.value
    // A search for "2" comes back from the address as a number.
    const buscar = ['string', 'number'].includes(typeof search.buscar)
      ? String(search.buscar)
      : ''
    return {
      ...(estado ? { estado } : {}),
      ...(buscar ? { buscar } : {}),
      ...(search.vista === 'tablero' ? { vista: 'tablero' as const } : {}),
    }
  },
  component: CoursesScreen,
})

type View = 'list' | 'board'

const VIEWS: { value: View; label: string; Icon: LucideIcon }[] = [
  { value: 'list', label: 'Lista', Icon: List },
  { value: 'board', label: 'Tablero', Icon: Columns3 },
]

/**
 * The empty list's picture. A search that matched nothing is about the search,
 * not the status, so it wins over the chip; each status group then gets its own.
 */
function emptyArt(noSubjects: boolean, searching: boolean, filter: Filter): IllustrationName {
  if (noSubjects) return 'courses-empty'
  if (searching) return 'courses-filter-empty'
  switch (filter) {
    case 'cursando':
      return 'courses-current-empty'
    case 'final_pendiente':
      return 'status-final-pending'
    case 'aprobadas':
      return 'status-approved-celebration'
    default:
      return 'courses-filter-empty'
  }
}

const FILTERS: { value: Filter; label: string }[] = [
  ...STATUS_GROUPS.map((g) => ({ value: g.id as Filter, label: g.label })),
  { value: 'todas', label: 'Todas' },
]

function CoursesScreen() {
  const plan = useAcademicPlan()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const [chosen, setChosen] = useState<Filter | null>(search.estado ?? null)
  const [view, setView] = useState<View>(search.vista ? 'board' : 'list')
  const [query, setQuery] = useState(search.buscar ?? '')
  const words = query.trim()
  // The address follows the screen, never the other way round: typing waits for nobody.
  useEffect(() => {
    if (
      search.estado === (chosen ?? undefined) &&
      (search.buscar ?? '') === words &&
      (search.vista === 'tablero') === (view === 'board')
    )
      return
    void navigate({
      to: '/courses',
      search: {
        ...(chosen ? { estado: chosen } : {}),
        ...(words ? { buscar: words } : {}),
        ...(view === 'board' ? { vista: 'tablero' as const } : {}),
      },
      replace: true,
      resetScroll: false,
      viewTransition: false,
    })
  }, [chosen, words, view, search.estado, search.buscar, search.vista, navigate])
  // Subjects whose status the student changed while on this filter. They stay in
  // place until the filter changes: a row that vanishes the moment it is marked
  // takes its "Guardado" with it, and looks like the tap did nothing.
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set())

  const groups = useMemo(() => groupByStatus(plan.views), [plan.views])
  const counts = useMemo(() => {
    const map = new Map<Filter, number>(
      STATUS_GROUPS.map((g) => [g.id, groups[g.id].length] as const),
    )
    map.set('todas', plan.views.length)
    return map
  }, [groups, plan.views.length])

  // "Disponible" is a claim about correlativas. With none published, the chip would
  // be a promise we cannot keep, so it is not offered at all.
  const filters = FILTERS.filter((f) => f.value !== 'disponibles' || plan.prerequisitesKnown)

  // The student's own choice wins; until they make one, open on the first group
  // that has something in it (never an empty list).
  const filter: Filter =
    chosen ??
    defaultStatusFilter(
      {
        disponibles: groups.disponibles.length,
        cursando: groups.cursando.length,
        final_pendiente: groups.final_pendiente.length,
        aprobadas: groups.aprobadas.length,
      },
      plan.prerequisitesKnown,
    )

  const spec = filters.find((f) => f.value === filter) ?? FILTERS[FILTERS.length - 1]!
  const showBoard = view === 'board'
  const searching = query.trim() !== ''

  const visible = useMemo(
    () =>
      (filter === 'todas'
        ? plan.views
        : plan.views.filter((v) => statusGroupOf(v.status) === filter || pinned.has(v.id))
      ).filter((v) => searchKey(v.name).includes(searchKey(query.trim()))),
    [plan.views, filter, pinned, query],
  )
  // A board has no status filter, but it does share the visible search field.
  // The dragged cards retain their real IDs and mutations through this filtered view.
  const boardSubjects = useMemo(
    () => plan.views.filter((v) => searchKey(v.name).includes(searchKey(query.trim()))),
    [plan.views, query],
  )

  function chooseFilter(next: Filter) {
    setChosen(next)
    setPinned(new Set())
  }

  /** A status was changed in the list: freeze the filter and the row where they are. */
  function keepInPlace(changed: SubjectView) {
    setChosen((current) => current ?? filter)
    setPinned((current) => new Set(current).add(changed.id))
  }

  if (plan.isLoading) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Materias" />
        <LoadingRows rows={6} />
      </div>
    )
  }

  if (plan.error) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Materias" />
        <ErrorState error={plan.error} onRetry={plan.refetch} illustration="gentle-error" />
      </div>
    )
  }

  if (!plan.hasContext) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Materias" />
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

  return (
    <div className="blue-screen">
      <PageHeader title="Materias" />
      <CursadaReview subjects={plan.views} />
      <div className="grid grid-cols-1 gap-6">
        <div className="grid grid-cols-1 gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SearchField
              label="Buscar materias"
              placeholder="Buscar materias…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {/* The board shows every column at once, so status filters would only
            contradict it (a pressed filter over a board that ignores it). */}
            {showBoard ? null : (
              <div role="group" aria-label="Filtrar materias" className="seg">
                {filters.map((f) => {
                  const active = filter === f.value
                  const count = counts.get(f.value) ?? 0
                  return (
                    <button
                      key={f.value}
                      type="button"
                      aria-pressed={active}
                      title={`${f.label}: ${count}`}
                      onClick={() => chooseFilter(f.value)}
                    >
                      {f.value === 'todas' ? (
                        <Layers aria-hidden="true" className="text-ink-muted size-4 shrink-0" />
                      ) : (
                        <StatusGlyph status={GROUP_STATUS[f.value]} />
                      )}
                      {/* The glyph is the filter; the word only on the chosen one.
                      Everyone else still hears it (sr-only) and sees it on hover. */}
                      <span className={active ? undefined : 'sr-only'}>{f.label}</span>{' '}
                      <span data-numeric>{count}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <div role="group" aria-label="Cómo ver tus materias" className="seg">
              {VIEWS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={view === value}
                  title={label}
                  onClick={() => setView(value)}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className={view === value ? undefined : 'sr-only'}>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <section aria-labelledby="listado" className="flex min-w-0 flex-col gap-1">
            {/* The pressed filter already says it; the outline still needs a heading. */}
            <h2 id="listado" className="sr-only">
              {showBoard ? 'Tablero' : spec.label}
            </h2>
            {showBoard ? (
              <div className="mt-2 min-w-0 overflow-x-auto">
                <SubjectBoardView subjects={boardSubjects} searching={searching} />
              </div>
            ) : visible.length === 0 ? (
              <EmptyState
                className="mt-2"
                illustration={emptyArt(
                  plan.isUnmapped && plan.views.length === 0,
                  searching,
                  filter,
                )}
                title={
                  plan.isUnmapped && plan.views.length === 0
                    ? 'Todavía no cargaste materias'
                    : searching
                      ? 'Ninguna se llama así'
                      : filter === 'cursando'
                        ? 'No estás cursando nada todavía'
                        : filter === 'final_pendiente'
                          ? 'No tenés finales pendientes'
                          : filter === 'aprobadas'
                            ? 'Todavía no tenés materias aprobadas'
                            : 'No hay materias acá'
                }
                action={
                  searching ? (
                    // It exists, only not under the pressed filter.
                    filter !== 'todas' && boardSubjects.length > 0 ? (
                      <Button variant="primary" onClick={() => chooseFilter('todas')}>
                        Buscar en todas
                      </Button>
                    ) : undefined
                  ) : filter === 'cursando' && plan.views.length > 0 ? (
                    <Link
                      to="/plan/progress"
                      className={buttonVariants({ variant: 'primary' })}
                    >
                      Cargar mi avance
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <ul className="pane pane-rows mt-1 [--rows-inset:2.75rem]">
                {visible.map((subject) => (
                  <li key={subject.id}>
                    <SubjectRow
                      subject={subject}
                      showYear
                      control={
                        <span className="flex items-center gap-1">
                          <SubjectStatusControl subject={subject} onChange={keepInPlace} />
                          {subject.manual ? (
                            <RemoveManualSubjectButton subject={subject} />
                          ) : null}
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {plan.isUnmapped ? (
            <section aria-labelledby="agregar-materia" className="flex flex-col gap-3">
              <SectionHeading id="agregar-materia">Agregar una materia</SectionHeading>
              <AddManualSubjectForm />
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}
