import { joinNames } from './requirements'
import { prerequisitesWaived } from './study-rules'
import type { SubjectView } from './types'

/**
 * "Finales pendientes": which regularizada to sit first.
 *
 * Passing a final can open two things, and they are not worth the same:
 *   - a CURSADA, when a plan asks for this subject aprobada just to take the
 *     next one (UTN's Ord. 1878: Economía asks for Análisis I and Álgebra);
 *   - another FINAL that asks for this one aprobada.
 * Whatever only asks for it cursada is open already: the regularizada did that,
 * and crediting the final with it would be a false claim.
 *
 * Read-only over `SubjectView.requirements`, which the domain already resolved
 * from the official correlativas. Nothing is inferred: a plan with no published
 * correlativas yields zero dependents for every subject, and the screen has to
 * say "unknown" rather than "habilita 0".
 */

export interface FinalDependent {
  subject: SubjectView
  /** What else it still waits on, besides the final in question. */
  alsoNeeds: string[]
}

export interface PendingFinal {
  subject: SubjectView
  /** Subjects you cannot take until this one is aprobada, in plan order. */
  opensToTake: FinalDependent[]
  /** Subjects whose final asks for this one aprobada, in plan order. */
  opens: FinalDependent[]
}

/** Year, then the plan's own order, then name. The order the plan is read in. */
export function comparePlanOrder(a: SubjectView, b: SubjectView): number {
  return (
    a.yearLevel - b.yearLevel ||
    a.displayOrder - b.displayOrder ||
    a.name.localeCompare(b.name, 'es')
  )
}

const DONE: ReadonlySet<SubjectView['status']> = new Set(['passed', 'equivalent'])

/** Subjects that need `subjectId` aprobada for `kind`, skipping ones already past it. */
function dependentsOf(
  subjectId: string,
  views: readonly SubjectView[],
  kind: 'to_take' | 'to_pass',
  now: Date,
): FinalDependent[] {
  const dependents: FinalDependent[] = []
  for (const view of views) {
    if (view.id === subjectId || DONE.has(view.status)) continue
    // Already cursando or regularizada: there is no cursada left to open.
    if (kind === 'to_take' && view.status !== 'blocked') continue
    // Its final asks for nothing right now, so passing this one opens nothing there.
    if (kind === 'to_pass' && prerequisitesWaived(view, now)) continue
    const asks = view.requirements.filter((r) => r.kind === kind)
    if (!asks.some((r) => r.curriculumSubjectId === subjectId && r.needs === 'aprobar'))
      continue
    const alsoNeeds = new Map<string, string>()
    for (const r of asks) {
      if (!r.met && r.curriculumSubjectId !== subjectId)
        alsoNeeds.set(r.curriculumSubjectId, r.name)
    }
    dependents.push({ subject: view, alsoNeeds: [...alsoNeeds.values()] })
  }
  return dependents.sort((a, b) => comparePlanOrder(a.subject, b.subject))
}

/** Subjects whose final needs `subjectId` aprobada. */
export function finalDependents(
  subjectId: string,
  views: readonly SubjectView[],
  now: Date = new Date(),
): FinalDependent[] {
  return dependentsOf(subjectId, views, 'to_pass', now)
}

/** Subjects you cannot even take until `subjectId` is aprobada. */
export function cursadaDependents(
  subjectId: string,
  views: readonly SubjectView[],
  now: Date = new Date(),
): FinalDependent[] {
  return dependentsOf(subjectId, views, 'to_take', now)
}

/** The year its window closes; far away when it is closed already or unknown. */
function closesAt(view: SubjectView, now: Date): number {
  return prerequisitesWaived(view, now) ? view.freeFinalUntil! : 9999
}

/**
 * Every regularizada, best final to sit first: the one that opens the most
 * cursadas, then the most finals, then the one whose window without correlativas
 * closes first. Ties keep plan order.
 */
export function pendingFinals(
  views: readonly SubjectView[],
  now: Date = new Date(),
): PendingFinal[] {
  return views
    .filter((view) => view.status === 'regularized')
    .map((subject) => ({
      subject,
      opensToTake: cursadaDependents(subject.id, views, now),
      opens: finalDependents(subject.id, views, now),
    }))
    .sort(
      (a, b) =>
        b.opensToTake.length - a.opensToTake.length ||
        b.opens.length - a.opens.length ||
        closesAt(a.subject, now) - closesAt(b.subject, now) ||
        comparePlanOrder(a.subject, b.subject),
    )
}

/**
 * "Habilita el final de 3 materias" / "… de 1 materia". It names the FINAL on
 * purpose: "Habilita 3 materias" reads as three subjects you could start taking.
 */
export function opensLabel(count: number): string {
  return `Habilita el final de ${count} ${count === 1 ? 'materia' : 'materias'}`
}

/** "Te abre la cursada de 2 materias". */
export function opensToTakeLabel(count: number): string {
  return `Te abre la cursada de ${count} ${count === 1 ? 'materia' : 'materias'}`
}

/** One dependent as a line: its name, and what else its final waits on. */
export function dependentLine(dependent: FinalDependent): string {
  if (dependent.alsoNeeds.length === 0) return dependent.subject.name
  const { alsoNeeds } = dependent
  // Proyecto Final waits on half the carrera: listing it buries the line's point.
  const others =
    alsoNeeds.length > 4 ? `otras ${alsoNeeds.length} materias` : joinNames(alsoNeeds)
  return `${dependent.subject.name} (también pide ${others})`
}
