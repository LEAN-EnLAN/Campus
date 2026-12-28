import { describe, expect, it } from 'vitest'

import { breakAfter, estimateNight, studyEdge } from './study-edge'
import { looksLikeGoal, matchSubject, parseIntake } from './study-intake'
import { methodFor } from './study-methods'
import {
  addDays,
  amountAfter,
  amountOnDay,
  formatQuota,
  goalToday,
  orderGoals,
  quotaOf,
  recentNights,
  replanOptions,
  studyDayOf,
  studyDaysBetween,
  suggestStudyDays,
  type BlockFeeling,
  type StudyGoal,
  type StudySession,
  type Weekday,
} from './study-plan'

const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const START = '2026-12-24'

const goal = (over: Partial<StudyGoal> = {}): StudyGoal => ({
  id: 'g',
  title: 'Guía de Análisis',
  subjectId: null,
  unit: 'ejercicios',
  total: 500,
  studyDays: 15,
  startsOn: START,
  dueOn: addDays(START, 20),
  createdAt: '2026-12-24T00:00:00.000Z',
  ...over,
})

let n = 0
const session = (over: Partial<StudySession> = {}): StudySession => ({
  id: `s${n++}`,
  goalId: 'g',
  day: START,
  startedAt: `2026-12-24T21:00:00.${String(n).padStart(3, '0')}Z`,
  minutes: 25,
  amount: 0,
  feeling: null,
  ...over,
})

describe('the constant number', () => {
  it('is 33,3 for 500 things over 15 of 20 days, leaving 5 of cushion', () => {
    expect(suggestStudyDays(20)).toBe(15)
    expect(formatQuota(quotaOf(goal()))).toBe('33,3')
    const day = goalToday(goal(), [], START, EVERY_DAY)
    expect(day).toMatchObject({ target: 33, daysLeft: 20, daysNeeded: 15, cushion: 5 })
    expect(day.state).toBe('on-track')
  })

  it('gives whole things that differ by one at most and add up exactly', () => {
    const days = Array.from({ length: 15 }, (_, i) => amountOnDay(goal(), i))
    expect(days.reduce((a, b) => a + b, 0)).toBe(500)
    expect(new Set(days)).toEqual(new Set([33, 34]))
  })

  it('a skipped night costs cushion, never a bigger number', () => {
    const after = goalToday(goal(), [], addDays(START, 3), EVERY_DAY)
    expect(after.target).toBe(33)
    expect(after.cushion).toBe(2)
  })

  it('holds when followed to the end, whatever is skipped within the cushion', () => {
    const sessions: StudySession[] = []
    const targets: number[] = []
    for (let i = 0; i < 20; i++) {
      const day = addDays(START, i)
      const today = goalToday(goal(), sessions, day, EVERY_DAY)
      if (today.state === 'finished') break
      expect(today.cushion).toBeGreaterThanOrEqual(0)
      if (i % 4 === 3) continue // four or five nights off
      targets.push(today.target)
      sessions.push(session({ day, amount: today.left }))
    }
    expect(goalToday(goal(), sessions, addDays(START, 20), EVERY_DAY).state).toBe('finished')
    expect(Math.max(...targets) - Math.min(...targets)).toBeLessThanOrEqual(1)
  })

  it('says a whole amount for the next day, and never more than what is left', () => {
    const small = { total: 10, studyDays: 20 }
    expect(amountAfter(small, 0)).toBe(1)
    expect(amountAfter(small, 9)).toBe(1)
    expect(amountAfter(small, 10)).toBe(0)
    expect(amountAfter({ total: 500, studyDays: 15 }, 33)).toBe(33)
  })

  it('counts what is done today against today only', () => {
    const today = goalToday(goal(), [session({ amount: 20 })], START, EVERY_DAY)
    expect(today).toMatchObject({ target: 33, doneToday: 20, left: 13 })
  })

  it('respects the days the student does not study', () => {
    // 24/12/2026 is a Thursday.
    expect(studyDaysBetween(START, addDays(START, 7), [1, 2, 3, 4, 5])).toBe(5)
  })

  it('says it does not fit instead of raising the number, and offers three ways out', () => {
    const today = goalToday(goal(), [], addDays(START, 7), EVERY_DAY)
    expect(today.state).toBe('does-not-fit')
    expect(today.target).toBe(33)

    for (const option of replanOptions(today, EVERY_DAY)) {
      const next = goalToday({ ...goal(), ...option.change }, [], addDays(START, 7), EVERY_DAY)
      expect(next.cushion, option.kind).toBeGreaterThanOrEqual(0)
      expect(next.quota, option.kind).toBeCloseTo(option.quota, 5)
    }
  })

  it('keeps small and odd goals sane', () => {
    const one = goal({ total: 3, studyDays: 10, dueOn: addDays(START, 13) })
    const first = goalToday(one, [], START, EVERY_DAY)
    expect(first.target).toBeGreaterThanOrEqual(1)
    expect(goalToday(goal({ total: 1, studyDays: 1 }), [], START, EVERY_DAY).target).toBe(1)
  })

  it('puts first what has the least room', () => {
    const tight = goalToday(
      goal({ id: 'tight', dueOn: addDays(START, 16) }),
      [],
      START,
      EVERY_DAY,
    )
    const loose = goalToday(goal(), [], START, EVERY_DAY)
    expect(orderGoals([loose, tight])[0]!.goal.id).toBe('tight')
  })
})

describe('the night', () => {
  it('keeps 01:30 in the night before', () => {
    expect(studyDayOf(new Date(2026, 11, 25, 1, 30))).toBe('2026-12-24')
    expect(studyDayOf(new Date(2026, 11, 25, 9, 0))).toBe('2026-12-25')
  })

  it('draws the last fourteen, today last', () => {
    const nights = recentNights([session({ minutes: 50 })], START)
    expect(nights).toHaveLength(14)
    expect(nights.at(-1)).toEqual({ day: START, minutes: 50, studied: true })
  })
})

describe('the edge', () => {
  const run = (list: [BlockFeeling, number][]) =>
    studyEdge(list.map(([feeling, minutes]) => session({ feeling, minutes })))

  it('starts at 25 and admits it is not learned', () => {
    expect(studyEdge([])).toEqual({ minutes: 25, blocks: 0, learned: false })
  })

  it('grows when there was more to give and shrinks to where the head left', () => {
    expect(
      run([
        ['more', 25],
        ['more', 28],
        ['more', 31],
      ]).minutes,
    ).toBeGreaterThan(30)
    const lost = run([
      ['lost', 14],
      ['lost', 14],
      ['lost', 14],
    ])
    expect(lost.minutes).toBeLessThan(18)
    expect(lost.learned).toBe(true)
  })

  it('settles near where the head really leaves', () => {
    // Someone who holds 35 minutes, whatever the block asks for.
    const sessions: StudySession[] = []
    for (let i = 0; i < 20; i++) {
      const { minutes } = studyEdge(sessions)
      sessions.push(
        minutes > 35
          ? session({ minutes: 35, feeling: 'lost' })
          : session({ minutes, feeling: minutes < 32 ? 'more' : 'right' }),
      )
    }
    expect(studyEdge(sessions).minutes).toBeGreaterThanOrEqual(30)
    expect(studyEdge(sessions).minutes).toBeLessThanOrEqual(39)
  })

  it('does not learn endurance from a block that was cut short', () => {
    expect(run([['more', 5]]).minutes).toBe(25)
  })

  it('estimates only after measuring', () => {
    expect(estimateNight([], 'g', 33, studyEdge([]))).toBeNull()
    const measured = [session({ minutes: 25, amount: 10 })]
    expect(estimateNight(measured, 'g', 33, studyEdge(measured))).toEqual({
      minutes: 83,
      blocks: 4,
    })
  })

  it('gives a long break after the fourth block', () => {
    expect(breakAfter(25, 1)).toBe(5)
    expect(breakAfter(25, 4)).toBe(20)
  })
})

describe('writing it down', () => {
  it.each([
    [
      '500 ejercicios de Análisis II para el 13/1',
      'Análisis II',
      500,
      'ejercicios',
      '2027-01-13',
    ],
    ['Tengo que hacer 500 cosas en 20 días', '', 500, 'cosas', '2027-01-13'],
    [
      'leer 120 páginas de Sistemas Operativos en dos semanas',
      'Sistemas Operativos',
      120,
      'páginas',
      '2027-01-07',
    ],
    [
      'quinientos ejercicios de álgebra para el 15 de febrero',
      'Álgebra',
      500,
      'ejercicios',
      '2027-02-15',
    ],
    ['1.200 páginas de Economía antes del 1/3/2027', 'Economía', 1200, 'páginas', '2027-03-01'],
    ['30 problemas de física para el lunes', 'Física', 30, 'problemas', '2026-12-28'],
    ['120 paginas de Sintaxis para el 12/1', 'Sintaxis', 120, 'páginas', '2027-01-12'],
  ])('%s', (text, title, total, unit, dueOn) => {
    expect(parseIntake(text, START)).toEqual({ title, total, unit, dueOn })
    expect(looksLikeGoal(text, START)).toBe(true)
  })

  it('leaves out what it did not understand instead of guessing', () => {
    expect(parseIntake('Estudiar Redes', START)).toEqual({
      title: 'Redes',
      total: null,
      unit: 'cosas',
      dueOn: null,
    })
    expect(parseIntake('10 ejercicios para el 31/2', START).dueOn).toBeNull()
  })

  it('does not take a question for a plan', () => {
    expect(looksLikeGoal('¿Qué finales me conviene rendir primero?', START)).toBe(false)
    expect(looksLikeGoal('explicame la regla de la cadena', START)).toBe(false)
  })

  it('finds the subject, and stays quiet when two fit', () => {
    const subjects = [
      'Análisis Matemático I',
      'Análisis Matemático II',
      'Sistemas Operativos',
    ].map((name, id) => ({ id: String(id), name }))
    expect(matchSubject('Análisis 2', subjects)?.name).toBe('Análisis Matemático II')
    expect(matchSubject('operativos', subjects)?.name).toBe('Sistemas Operativos')
    expect(matchSubject('Análisis', subjects)).toBeNull()
  })
})

describe('methods', () => {
  it('starts with starting, then rotates by the kind of work', () => {
    expect(methodFor(goal(), 0).id).toBe('pomodoro')
    expect(methodFor(goal(), 2).id).toBe('intercalado')
    expect(methodFor(goal({ unit: 'páginas' }), 2).id).toBe('explicar')
  })
})
