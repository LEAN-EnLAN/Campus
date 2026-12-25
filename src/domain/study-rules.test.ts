import { describe, expect, it } from 'vitest'

import { enrollmentGaps } from './enrollment-gaps'
import {
  afterFailedFinal,
  cursadaDate,
  cursadaYearOf,
  cursadaYearOptions,
  finalWindow,
  freeFinalUntilYear,
  prerequisitesWaived,
  studyRulesFor,
  UTN_RULES,
} from './study-rules'
import type { AcademicItem, AcademicItemKind } from './types'

describe('the window without correlativas', () => {
  // The example printed in the UTN clarification: taken in 2017, free until 2019.
  it('matches the example in the reglamento', () => {
    expect(freeFinalUntilYear(2017, UTN_RULES)).toBe(2019)
  })

  it('runs through March and is over on the first of April', () => {
    const view = { freeFinalUntil: 2027 }
    expect(prerequisitesWaived(view, new Date(2027, 2, 31, 23))).toBe(true)
    expect(prerequisitesWaived(view, new Date(2027, 3, 1))).toBe(false)
    expect(prerequisitesWaived({ freeFinalUntil: null }, new Date(2027, 0, 1))).toBe(false)
  })

  it('says when these are the last mesas', () => {
    const view = { freeFinalUntil: 2027 }
    expect(finalWindow(view, new Date(2026, 5, 1))).toEqual({
      kind: 'open',
      untilYear: 2027,
      last: false,
    })
    expect(finalWindow(view, new Date(2026, 11, 24))).toMatchObject({ last: true })
    expect(finalWindow(view, new Date(2027, 4, 1)).kind).toBe('closed')
    expect(finalWindow({ freeFinalUntil: null }, new Date()).kind).toBe('unknown')
  })
})

describe('aplazos', () => {
  it('loses the cursada on the fourth, and never counts past it', () => {
    expect(afterFailedFinal(2, UTN_RULES)).toEqual({ failedFinals: 3, mustRetake: false })
    expect(afterFailedFinal(3, UTN_RULES)).toEqual({ failedFinals: 4, mustRetake: true })
    expect(afterFailedFinal(4, UTN_RULES).failedFinals).toBe(4)
  })
})

it('has rules only for the university whose reglamento was read', () => {
  expect(studyRulesFor('utn')).toBe(UTN_RULES)
  expect(studyRulesFor('unr')).toBeNull()
  expect(studyRulesFor(null)).toBeNull()
})

it('round-trips the year of the cursada, and offers an old one that is stored', () => {
  expect(cursadaYearOf(cursadaDate(2024))).toBe(2024)
  expect(cursadaYearOf('basura')).toBeNull()
  expect(cursadaYearOptions(new Date(2026, 5, 1), 2011)).toContain(2011)
})

describe('finals without an enrolment date', () => {
  const now = new Date(2026, 11, 24)
  const item = (
    id: string,
    kind: AcademicItemKind,
    subject: string | null,
    day: number,
  ): AcademicItem => ({
    id,
    kind,
    curriculumSubjectId: subject,
    title: id,
    startsAt: null,
    dueAt: new Date(2027, 1, day, 12).toISOString(),
    status: 'open',
    notes: null,
  })

  it('notices the final, soonest first, until the enrolment is written down', () => {
    const finals = [item('b', 'final', 'am2', 20), item('a', 'final', 'fis', 10)]
    expect(enrollmentGaps(finals, now).map((g) => g.final.id)).toEqual(['a', 'b'])
    const withOne = [...finals, item('r', 'registration', 'fis', 5)]
    expect(enrollmentGaps(withOne, now).map((g) => g.final.id)).toEqual(['b'])
  })

  it('takes one for the whole turno, and not one that closes after the exam', () => {
    const final = item('a', 'final', 'fis', 10)
    expect(enrollmentGaps([final, item('r', 'registration', null, 5)], now)).toEqual([])
    expect(enrollmentGaps([final, item('r', 'registration', 'fis', 15)], now)).toHaveLength(1)
  })
})
