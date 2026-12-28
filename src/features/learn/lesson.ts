import { useSyncExternalStore } from 'react'

import { OPTION_LETTERS, readStep, type LessonRecord, type LessonStep } from '@/domain/lesson'

import { howToDraw } from '@/features/pieces/teach'

import { converse, NEW_THREAD, type Model } from './converse'
import { inFront } from './front'
import { forgetLesson, keepLesson, type KeptLesson } from './kept-lesson'
import { sampleStep } from './sample'
import { catchUpMessage, openingMessage, TEACHER, type Note } from './teacher'

/** Who teaches: a program of the student's own, a company with their key, or the script. */
export type Teacher =
  | (Model & {
      /** What their notes say of the topic, for who cannot open the folder. */
      notes: readonly Note[]
      /** It can, and was asked to. */
      folder: boolean
    })
  | { kind: 'sample' }

export interface Turn {
  id: number
  raw: string
  step: LessonStep
  /** What the student said to this step, once they did. */
  answer: string | null
  /** Which option it was, when it was one. */
  option: number | null
  /** What it is looking at right now: a file, a search. */
  looking: string | null
  state: 'arriving' | 'done' | 'error'
  error: string | null
}

export interface Lesson {
  id: string
  topic: string
  subjectId: string | null
  subject: string | null
  teacher: Teacher
  turns: Turn[]
  /** Already written down, so that looking at the end twice does not do it twice. */
  saved: boolean
  /** The folder or the account it is of. Null where nothing is kept. */
  where: string | null
  /** The first message: whoever goes on with it after a reload needs it. */
  opening: string
  /** See `inFront`. */
  front: number
}

/**
 * The lesson going on. One per window and outside React: it goes on while the student
 * looks at another screen. Until its end the device keeps it (`kept-lesson.ts`); after it,
 * only how it went.
 */
let lesson: Lesson | null = null
let thread = NEW_THREAD
let running: AbortController | null = null
/** What was asked last, to try again after a failure. */
let asked = ''
let nextId = 1
const listeners = new Set<() => void>()

function set(next: Lesson | null) {
  lesson = next
  listeners.forEach((listener) => listener())
}
function patch(id: number, change: Partial<Turn>) {
  if (!lesson) return
  set({
    ...lesson,
    turns: lesson.turns.map((turn) => (turn.id === id ? { ...turn, ...change } : turn)),
  })
}

export function startLesson({
  topic,
  subjectId,
  subject,
  teacher,
  before,
  focus = null,
  where = null,
}: {
  topic: string
  subjectId: string | null
  subject: string | null
  teacher: Teacher
  where?: string | null
  before: LessonRecord | null
  /** The one idea of the topic they came for. */
  focus?: string | null
}): void {
  putAway()
  const opening = openingMessage({
    topic,
    subject,
    before,
    focus,
    notes: teacher.kind === 'sample' ? [] : teacher.notes,
    folder: teacher.kind !== 'sample' && teacher.folder,
  })
  set({
    id: crypto.randomUUID(),
    topic,
    subjectId,
    subject,
    teacher,
    turns: [],
    saved: false,
    where,
    opening,
    front: inFront(),
  })
  void go(opening)
}

/** One that a reload cut, from where it was. Whoever teaches now may be another. */
export function goOnWith(kept: KeptLesson, teacher: Teacher, where: string): void {
  putAway()
  const { id, topic, subjectId, subject, opening, steps } = kept
  set({
    id,
    topic,
    subjectId,
    subject,
    teacher,
    turns: steps.map(({ raw, answer, option }) => ({
      ...newTurn(),
      raw,
      step: readStep(raw),
      answer,
      option,
      state: 'done',
    })),
    saved: false,
    where,
    opening,
    front: inFront(),
  })
  const said = steps.at(-1)?.answer
  if (said) void go(said)
}

/** What there is of it, for a page that comes after this one. */
function keep() {
  if (!lesson?.where) return
  const { where, id, topic, subjectId, subject, teacher, opening } = lesson
  const whole = lesson.turns.filter((turn) => turn.state === 'done')
  if (whole.length === 0) return
  if (whole.at(-1)!.step.end) return forgetLesson(where, id)
  keepLesson(where, {
    id,
    topic,
    subjectId,
    subject,
    sample: teacher.kind === 'sample',
    folder: teacher.kind !== 'sample' && teacher.folder,
    opening,
    steps: whole.map(({ raw, answer, option }) => ({ raw, answer, option })),
  })
}

/** Off the screen, to make room for another thing. */
export function putAway(): void {
  running?.abort()
  running = null
  thread = NEW_THREAD
  set(null)
}

/** Returns the way back to it: a lesson that is left is not kept. */
export function leaveLesson(): () => void {
  const left = { lesson, thread, asked }
  putAway()
  if (left.lesson?.where) forgetLesson(left.lesson.where, left.lesson.id)
  return () => {
    running?.abort()
    ;({ thread, asked } = left)
    set(left.lesson && { ...left.lesson, front: inFront() })
    keep()
    // The step that was on its way does not come any more.
    const last = lesson?.turns.at(-1)
    if (last?.state === 'arriving')
      patch(last.id, { looking: null, state: 'error', error: 'Se cortó. Probá de nuevo.' })
  }
}

/** True for the one who gets to write it down: a lesson counts once. */
export function markSaved(): boolean {
  if (!lesson || lesson.saved) return false
  set({ ...lesson, saved: true })
  return true
}

/** The student's turn: an option, words of their own, or a nudge. */
export function answerStep(answer: { option: number } | { says: string }): void {
  const turn = lesson?.turns.at(-1)
  if (!lesson || turn?.state !== 'done') return
  const option = 'option' in answer ? answer.option : null
  const says =
    'option' in answer
      ? `${OPTION_LETTERS[answer.option]}) ${turn.step.options[answer.option] ?? ''}`
      : answer.says
  patch(turn.id, { answer: says, option })
  keep()
  void go(says)
}

export function tryAgain(): void {
  const turn = lesson?.turns.at(-1)
  if (!lesson || turn?.state !== 'error') return
  set({ ...lesson, turns: lesson.turns.slice(0, -1) })
  void go(asked)
}

const newTurn = (): Turn => ({
  id: nextId++,
  raw: '',
  step: readStep(''),
  answer: null,
  option: null,
  looking: null,
  state: 'arriving',
  error: null,
})

async function go(message: string): Promise<void> {
  const now = lesson
  if (!now) return
  asked = message
  const turn = newTurn()
  const { id } = turn
  const controller = new AbortController()
  running = controller
  set({ ...now, turns: [...now.turns, turn] })
  let raw = ''
  const hear = (text: string) => {
    if (controller.signal.aborted) return
    raw += text
    patch(id, { raw, step: readStep(raw, true), looking: null })
  }
  const end = (error: string | null) => {
    if (controller.signal.aborted) return
    const step = readStep(raw)
    // Neither a question nor an end: it can still be answered in words.
    const empty = step.text === '' && !step.question && !step.end
    const failed = error ?? (empty ? 'No llegó nada. Probá de nuevo.' : null)
    patch(id, { raw, step, looking: null, state: failed ? 'error' : 'done', error: failed })
    if (running === controller) running = null
    keep()
  }

  const { teacher } = now
  if (teacher.kind === 'sample') {
    // Long enough to see the answer land before the next step takes its place.
    await new Promise((resolve) => setTimeout(resolve, now.turns.length > 0 ? 420 : 0))
    if (controller.signal.aborted || !lesson) return
    raw = sampleStep(
      lesson.turns.filter((turn) => turn.answer !== null).map((turn) => turn.option),
    )
    return end(null)
  }
  const isLocal = teacher.kind === 'agent' && teacher.agent === 'local'
  try {
    const said = await converse(teacher, thread, {
      system: `${TEACHER}${await howToDraw(isLocal ? 'few' : 'lesson')}\nEn una clase, como mucho una pieza por mensaje, siempre antes de PREGUNTA, y nunca una que muestre la respuesta.`,
      // Whoever has not said a word of it has to be told what was said.
      message:
        thread === NEW_THREAD && now.turns.length > 0
          ? catchUpMessage(now.opening, now.turns)
          : message,
      signal: controller.signal,
      onText: hear,
      onLooking: (looking) => patch(id, { looking }),
    })
    if (controller.signal.aborted) return
    raw = said.text
    thread = said.thread
    end(null)
  } catch (cause) {
    end((cause as Error).message)
  }
}

export function useLesson(): Lesson | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => lesson,
    () => null,
  )
}
