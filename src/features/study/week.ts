import type { StudyPart } from '@/domain/study-data'
import type { Weekday } from '@/domain/study-plan'

export const PARTS: { value: StudyPart; label: string }[] = [
  { value: 'day', label: 'De día' },
  { value: 'dusk', label: 'A la tarde' },
  { value: 'night', label: 'De noche' },
]

/** Monday first, the way a week is lived. */
export const WEEK: { value: Weekday; short: string; name: string }[] = [
  { value: 1, short: 'L', name: 'Lunes' },
  { value: 2, short: 'M', name: 'Martes' },
  { value: 3, short: 'X', name: 'Miércoles' },
  { value: 4, short: 'J', name: 'Jueves' },
  { value: 5, short: 'V', name: 'Viernes' },
  { value: 6, short: 'S', name: 'Sábado' },
  { value: 0, short: 'D', name: 'Domingo' },
]
