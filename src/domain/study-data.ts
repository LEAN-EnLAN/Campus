import type { WeekSlot } from './day-message'
import type { LessonRecord } from './lesson'
import type { StudyHours } from './study-hours'
import type { StudyGoal, StudySession } from './study-plan'

/** When the student studies. It sets the light of the app and the words, no rule. */
export type StudyPart = 'day' | 'dusk' | 'night'

export interface StudyPreferences {
  part: StudyPart
  /** The exact hours, when the student said them. `part` follows them. */
  hours: StudyHours | null
  /** One thing on the screen at a time, for when the head is not all there. */
  simple: boolean
  /** Work and class, the same every week. Empty: Campus never talks about free time. */
  week: WeekSlot[]
  /** Minutes to keep free before the next commitment. */
  travel: number
  /** The student answered the first-run questions. */
  ready: boolean
}

export interface StudyData {
  goals: StudyGoal[]
  sessions: StudySession[]
  /** One per topic learned with the teacher, and when to come back to it. */
  lessons: LessonRecord[]
  preferences: StudyPreferences
}

export const DEFAULT_PREFERENCES: StudyPreferences = {
  part: 'night',
  hours: null,
  simple: false,
  week: [],
  travel: 30,
  ready: false,
}

export const EMPTY_STUDY: StudyData = {
  goals: [],
  sessions: [],
  lessons: [],
  preferences: DEFAULT_PREFERENCES,
}

const listOf = <T>(value: T[] | null | undefined): T[] => (Array.isArray(value) ? value : [])
const isTime = (value: unknown) =>
  typeof value === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(value)

/**
 * A stored document with anything missing, or not what it should be, filled in: the
 * file is the student's to edit, and a slip there must not leave Hoy blank.
 */
export function readStudy(stored: Partial<StudyData> | null): StudyData {
  const preferences = { ...DEFAULT_PREFERENCES, ...stored?.preferences }
  const { hours, week } = preferences
  return {
    goals: listOf(stored?.goals),
    sessions: listOf(stored?.sessions),
    lessons: listOf(stored?.lessons),
    preferences: {
      ...preferences,
      hours: hours && isTime(hours.from) && isTime(hours.to) ? hours : null,
      week: listOf(week),
    },
  }
}

export const addGoal =
  (goal: StudyGoal) =>
  (data: StudyData): StudyData => ({
    ...data,
    goals: [...data.goals, goal],
  })

export const changeGoal =
  (id: string, change: Partial<StudyGoal>) =>
  (data: StudyData): StudyData => ({
    ...data,
    goals: data.goals.map((g) => (g.id === id ? { ...g, ...change, id } : g)),
  })

/** Saying it twice (the answer to the first time got lost) counts it once. */
export const addSession =
  (session: StudySession) =>
  (data: StudyData): StudyData => ({
    ...data,
    sessions: [...data.sessions.filter((s) => s.id !== session.id), session],
  })

export const removeSession =
  (id: string) =>
  (data: StudyData): StudyData => ({
    ...data,
    sessions: data.sessions.filter((s) => s.id !== id),
  })

export const setPreferences =
  (change: Partial<StudyPreferences>) =>
  (data: StudyData): StudyData =>
    readStudy({ ...data, preferences: { ...data.preferences, ...change } })

export const setLessons =
  (change: (lessons: readonly LessonRecord[]) => LessonRecord[]) =>
  (data: StudyData): StudyData => ({ ...data, lessons: change(data.lessons) })
