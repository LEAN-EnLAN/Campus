import { describe, expect, it } from 'vitest'

import {
  calendarDaysUntil,
  courseOrder,
  courseTimeline,
  cursadaToConfirm,
  nextExam,
  relativeDayLabel,
} from './course-summary'
import type { AcademicItem } from './types'

const NOW = new Date(2026, 10, 19, 15, 0) // jue 19/11, 15:00 local

function item(id: string, due: Date | null, over: Partial<AcademicItem> = {}): AcademicItem {
  return {
    id,
    curriculumSubjectId: 'am2',
    kind: 'assignment',
    title: id,
    startsAt: null,
    dueAt: due ? due.toISOString() : null,
    status: 'open',
    notes: null,
    ...over,
  }
}

const day = (n: number) => new Date(2026, 10, 19 + n, 9)

describe('courseTimeline', () => {
  it('puts overdue first, then upcoming by date, undated, and finished apart', () => {
    const t = courseTimeline(
      [
        item('later', new Date(2026, 10, 28, 9)),
        item('done', new Date(2026, 10, 20), { status: 'done' }),
        item('nodate', null),
        item('today', new Date(2026, 10, 19, 10)), // earlier today: still today, not overdue
        item('late', new Date(2026, 10, 17)),
      ],
      NOW,
    )
    expect(t.overdue.map((i) => i.id)).toEqual(['late'])
    expect(t.upcoming.map((i) => i.id)).toEqual(['today', 'later'])
    expect(t.undated.map((i) => i.id)).toEqual(['nodate'])
    expect(t.finished.map((i) => i.id)).toEqual(['done'])
  })
})

describe('nextExam', () => {
  it('is the soonest parcial or final ahead, not whatever comes first', () => {
    const items = [
      item('tp', day(1), { kind: 'assignment' }),
      item('final', day(20), { kind: 'final' }),
      item('parcial', day(9), { kind: 'midterm' }),
      item('pasado', day(-3), { kind: 'midterm' }),
    ]
    expect(nextExam(items, NOW)?.id).toBe('parcial')
    expect(nextExam([items[0]!, items[3]!], NOW)).toBeNull()
  })
})

describe('courseOrder', () => {
  it('leads with what the student came for', () => {
    expect(courseOrder('in_progress').main[0]).toBe('fechas')
    expect(courseOrder('blocked').main[0]).toBe('correlativas')
    expect(courseOrder('passed').side[0]).toBe('habilita')
  })
  it('loses no block, whatever the status', () => {
    for (const status of [
      'in_progress',
      'regularized',
      'passed',
      'equivalent',
      'failed',
      'available',
      'blocked',
      'pending',
    ] as const) {
      const { main, side } = courseOrder(status)
      expect([...main, ...side].sort()).toEqual([
        'correlativas',
        'fechas',
        'habilita',
        'material',
      ])
    }
  })
})

describe('cursadaToConfirm', () => {
  const ask = (term: '1c' | '2c' | 'anual', month: number, status = 'in_progress' as const) =>
    cursadaToConfirm({ status, term }, new Date(2026, month - 1, 15))

  it('asks once the term may have ended, never in the middle of it', () => {
    expect(ask('1c', 5)).toBeNull()
    expect(ask('1c', 7)).toBe('2026')
    expect(ask('2c', 10)).toBeNull()
    expect(ask('2c', 12)).toBe('2026')
    expect(ask('anual', 7)).toBeNull()
    expect(ask('anual', 12)).toBe('2026')
  })
  it('in January still asks about last year, under the same name', () => {
    expect(ask('anual', 1)).toBe('2025')
    expect(ask('2c', 2)).toBe('2025')
  })
  it('asks only about what is being taken', () => {
    const passed = { status: 'passed', term: '1c' } as const
    expect(cursadaToConfirm(passed, new Date(2026, 7, 1))).toBeNull()
  })
})

describe('day labels', () => {
  it('counts calendar days, not 24-hour blocks', () => {
    expect(calendarDaysUntil(new Date(2026, 10, 20, 1), NOW)).toBe(1)
    expect(calendarDaysUntil(new Date(2026, 10, 19, 23), NOW)).toBe(0)
  })

  it('reads as Hoy / Mañana / En N días', () => {
    expect(relativeDayLabel(0)).toBe('Hoy')
    expect(relativeDayLabel(1)).toBe('Mañana')
    expect(relativeDayLabel(5)).toBe('En 5 días')
  })
})
