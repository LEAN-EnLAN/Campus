import type { StudyGoal } from '@/domain/study-plan'

/**
 * The plan a visitor made on the public page, taken into the demo and from there into the
 * account they create. It stays in this tab (sessionStorage) and goes away with it.
 */
export type BroughtPlan = Pick<
  StudyGoal,
  'title' | 'unit' | 'total' | 'studyDays' | 'startsOn' | 'dueOn'
>

const KEY = 'campus.demo-plan.v1'
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function bringPlan(plan: BroughtPlan | null): void {
  try {
    if (plan) sessionStorage.setItem(KEY, JSON.stringify(plan))
    else sessionStorage.removeItem(KEY)
  } catch {
    // Without storage the demo opens with its own example.
  }
}

/** What was brought, if it still makes sense today. */
export function broughtPlan(today: string): BroughtPlan | null {
  try {
    const plan = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as BroughtPlan | null
    if (!plan) return null
    const { title, unit, total, studyDays, startsOn, dueOn } = plan
    const ok =
      typeof title === 'string' &&
      typeof unit === 'string' &&
      [total, studyDays].every((n) => Number.isFinite(n) && n > 0) &&
      DAY.test(startsOn) &&
      DAY.test(dueOn) &&
      dueOn > today
    return ok ? { title, unit, total, studyDays, startsOn, dueOn } : null
  } catch {
    return null
  }
}
