import type { WeekSlot } from './day-message'
import type { StudyGoal, StudySession } from './study-plan'

/** When the student studies. It sets the light of the app and the words, no rule. */
export type StudyPart = 'day' | 'dusk' | 'night'

export interface StudyPreferences {
  part: StudyPart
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
  preferences: StudyPreferences
}

export const DEFAULT_PREFERENCES: StudyPreferences = {
  part: 'night',
  simple: false,
  week: [],
  travel: 30,
  ready: false,
}

export const EMPTY_STUDY: StudyData = {
  goals: [],
  sessions: [],
  preferences: DEFAULT_PREFERENCES,
}

/** A stored document with anything missing filled in: the file is the student's to edit. */
export function readStudy(stored: Partial<StudyData> | null): StudyData {
  return {
    goals: stored?.goals ?? [],
    sessions: stored?.sessions ?? [],
    preferences: { ...DEFAULT_PREFERENCES, ...stored?.preferences },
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

export const addSession =
  (session: StudySession) =>
  (data: StudyData): StudyData => ({
    ...data,
    sessions: [...data.sessions, session],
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
