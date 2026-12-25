import type { GoalToday } from '@/domain/study-plan'
import { formatQuota } from '@/domain/study-plan'
import type { AcademicItem } from '@/domain/types'
import type { AcademicPlan } from '@/features/academic/queries'
import { buildContextHeader, getPendingFinals, getUpcoming } from '@/features/assistant/context'
import type { TodayModel } from '@/features/items/today-model'

/**
 * What the student's own agent is told when a conversation starts: names, counts
 * and dates already worked out here, so it never has to compute a correlativa.
 * Notes of the items stay out.
 */
export function agentContext({
  now,
  list,
  edge,
  agenda,
  plan,
  items,
}: {
  now: Date
  list: readonly GoalToday[]
  edge: number
  agenda: TodayModel
  plan: AcademicPlan
  items: readonly AcademicItem[]
}): string {
  const data = {
    now,
    programName: plan.programName ?? plan.context?.unmappedLabel ?? null,
    isUnmapped: plan.isUnmapped,
    prerequisitesKnown: plan.prerequisitesKnown,
    prerequisitesNote: plan.prerequisitesNote,
    views: plan.views,
    items: [...items],
    availabilityInput: plan.availabilityInput,
  }
  return [
    buildContextHeader(data),
    `Aguanta bloques de unos ${edge} minutos.`,
    JSON.stringify({
      planes_de_estudio: list.map((g) => ({
        tema: g.goal.title,
        unidad: g.goal.unit,
        por_dia: formatQuota(g.quota),
        falta_hoy: g.left,
        hechas: g.done,
        total: g.goal.total,
        fecha: g.goal.dueOn,
        dias_de_colchon: g.cushion,
      })),
      atrasadas: agenda.overdue.map((e) => e.item.title),
      fechas: getUpcoming(data),
      finales: getPendingFinals(data).finales?.slice(0, 5),
    }),
  ].join('\n')
}
