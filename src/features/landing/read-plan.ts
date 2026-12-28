import { parseIntake } from '@/domain/study-intake'
import {
  goalToday,
  studyDaysBetween,
  suggestStudyDays,
  type GoalToday,
} from '@/domain/study-plan'

import { shareOf } from './share-out'

/** What someone hands in, as Campus reads it. Null while something is missing. */
export interface Work {
  title: string
  unit: string
  total: number
  dueOn: string
  /** Days from today to the date. */
  available: number
}

export function readWork(text: string, today: string): Work | null {
  const { title, total, unit, dueOn } = parseIntake(text, today)
  if (!total || !dueOn || dueOn <= today) return null
  return { title, unit, total, dueOn, available: studyDaysBetween(today, dueOn) }
}

/** The days the app itself would leave free. */
export const usualDaysOff = (available: number) => available - suggestStudyDays(available)

/** One person's part of it, spread over the days that are not off. */
export function planFor(
  { title, unit, total, dueOn, available }: Work,
  today: string,
  { daysOff, people }: { daysOff: number; people: number },
): GoalToday {
  return goalToday(
    {
      id: 'landing',
      title,
      unit,
      total: shareOf(total, people),
      dueOn,
      subjectId: null,
      startsOn: today,
      studyDays: Math.max(1, available - Math.max(0, daysOff)),
      createdAt: today,
      archived: false,
    },
    [],
    today,
  )
}
