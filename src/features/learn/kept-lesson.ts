import { useCallback, useMemo, useSyncExternalStore } from 'react'

/**
 * The class that was going on, on this device, like the block of study: a reload must not
 * lose it. Who was teaching is not here (a key has only one place), only what was said.
 */
export interface KeptLesson {
  id: string
  topic: string
  subjectId: string | null
  subject: string | null
  /** The one that is written by hand: nobody has to teach it. */
  sample: boolean
  /** Whoever teaches was asked to look at the notes by itself. */
  folder: boolean
  /** The first message, for whoever goes on with it. */
  opening: string
  /** The steps that arrived whole, and what was said to each. */
  steps: { raw: string; answer: string | null; option: number | null }[]
}

const KEY = 'campus.class.v1'
/** A class is some twenty thousand letters, with the notes it was given. */
const MOST_LETTERS = 120_000
/** One per folder, of the last ones. */
const MOST_FOLDERS = 3
/** After a week it is better to start again. */
const STALE_MS = 7 * 24 * 3_600_000

interface Place {
  where: string
  at: number
  lesson: KeptLesson
}
const listeners = new Set<() => void>()

const stored = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
const isPlace = (one: Place | null) =>
  typeof one?.where === 'string' &&
  Date.now() - one.at < STALE_MS &&
  typeof one.lesson?.topic === 'string' &&
  typeof one.lesson.opening === 'string' &&
  Array.isArray(one.lesson.steps) &&
  one.lesson.steps.length > 0 &&
  one.lesson.steps.every((step) => typeof step?.raw === 'string')
function read(text = stored()): Place[] {
  try {
    const places: unknown = JSON.parse(text ?? '[]')
    return Array.isArray(places) ? (places as Place[]).filter(isPlace) : []
  } catch {
    return []
  }
}
function write(places: Place[]) {
  try {
    if (places.length > 0) localStorage.setItem(KEY, JSON.stringify(places))
    else localStorage.removeItem(KEY)
  } catch {
    /* Without storage the class goes on; it just does not survive a reload. */
  }
  listeners.forEach((listener) => listener())
}

export function keepLesson(where: string, lesson: KeptLesson): void {
  // Too long to keep whole: what there was of it is still a way back.
  if (JSON.stringify(lesson).length > MOST_LETTERS) return
  const others = read().filter((place) => place.where !== where)
  write([{ where, at: Date.now(), lesson }, ...others].slice(0, MOST_FOLDERS))
}

/** It ended, or they left it. Another one that took its place stays. */
export function forgetLesson(where: string, id: string): void {
  const places = read()
  const left = places.filter((place) => place.where !== where || place.lesson.id !== id)
  if (left.length < places.length) write(left)
}

/** What was here is gone for good, and so is the class that was going on over it. */
export function forgetLessonsOf(where: string): void {
  write(read().filter((place) => place.where !== where))
}

/** The one of this folder, if there is one. Another window may finish it. */
export function useKeptLesson(where: string | null): KeptLesson | null {
  const subscribe = useCallback((listener: () => void) => {
    listeners.add(listener)
    window.addEventListener('storage', listener)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', listener)
    }
  }, [])
  const text = useSyncExternalStore(subscribe, stored, () => null)
  return useMemo(
    () => read(text).find((place) => place.where === where)?.lesson ?? null,
    [text, where],
  )
}
