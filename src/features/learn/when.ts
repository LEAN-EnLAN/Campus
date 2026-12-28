import { calendarDaysUntil } from '@/domain/course-summary'
import type { LessonRecord } from '@/domain/lesson'

/** When a topic comes back, in the words of a calendar on the wall. */
export function comesBack(record: Pick<LessonRecord, 'nextOn'>, now: Date): string {
  const days = calendarDaysUntil(new Date(`${record.nextOn}T12:00:00`), now)
  return days <= 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} días`
}
