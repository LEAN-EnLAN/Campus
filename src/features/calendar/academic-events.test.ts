import { describe, expect, it } from 'vitest'

import type { AcademicItem } from '@/domain/types'
import { dateOnlyDueAt } from '@/features/items/due'

import {
  chipTitle,
  firstHour,
  monthDays,
  placeEntries,
  projectAcademicItems,
  rangeLabel,
  weekOf,
} from './academic-events'
import { calendarDayParam } from './calendar-search'

const at = (h: number, m = 0, day = 15) => new Date(2026, 8, day, h, m).toISOString()
const item = (over: Partial<AcademicItem> = {}): AcademicItem => ({
  id: 'i1',
  curriculumSubjectId: 'subj-analisis',
  kind: 'midterm',
  title: 'Parcial 1',
  startsAt: null,
  dueAt: at(16, 10),
  status: 'open',
  notes: null,
  ...over,
})
const only = (over: Partial<AcademicItem>) => {
  const { byDay } = projectAcademicItems([item(over)])
  expect(byDay.size).toBe(1)
  const [[day, entries]] = [...byDay] as [[string, ReturnType<typeof byDay.get>]]
  expect(entries).toHaveLength(1)
  return { day, ...entries![0]! }
}

describe('projectAcademicItems', () => {
  it('puts a deadline on its day, at its time, with no length of its own', () => {
    expect(only({})).toMatchObject({ day: '2026-09-15', time: '16:10', from: 970, to: 970 })
  })

  it('draws a real range when both dates point forwards', () => {
    expect(only({ startsAt: at(12), dueAt: at(16) })).toMatchObject({ from: 720, to: 960 })
  })

  it('takes the due date when the range is backwards: vault data is hand-edited', () => {
    expect(only({ startsAt: at(18), dueAt: at(16, 10) })).toMatchObject({ from: 970, to: 970 })
  })

  it('shows a range of several days on each of them, and stops at a mistake of years', () => {
    const { byDay } = projectAcademicItems([item({ startsAt: at(9, 0, 14), dueAt: at(18) })])
    expect([...byDay.keys()]).toEqual(['2026-09-14', '2026-09-15'])
    expect(byDay.get('2026-09-15')![0]).toMatchObject({ time: null, from: 0, to: 1080 })

    const typo = item({ startsAt: at(9), dueAt: new Date(2126, 8, 15).toISOString() })
    expect(projectAcademicItems([typo]).byDay.size).toBeLessThan(100)
  })

  it('keeps a night that ends at 00:00 on its own night', () => {
    expect(only({ startsAt: at(20), dueAt: at(0, 0, 16) })).toMatchObject({
      day: '2026-09-15',
      from: 1200,
      to: 1440,
    })
  })

  it('crosses midnight: the end of one day and the start of the next', () => {
    const { byDay } = projectAcademicItems([item({ startsAt: at(22), dueAt: at(2, 0, 16) })])
    expect(byDay.get('2026-09-15')).toMatchObject([{ time: '22:00', from: 1320, to: 1440 }])
    expect(byDay.get('2026-09-16')).toMatchObject([{ time: null, from: 0, to: 120 }])
  })

  it('a day taken whole has no hours, whether it opens, crosses or closes the range', () => {
    const { byDay } = projectAcademicItems([
      item({ startsAt: dateOnlyDueAt(2026, 9, 14), dueAt: dateOnlyDueAt(2026, 9, 16) }),
    ])
    expect([...byDay.keys()]).toEqual(['2026-09-14', '2026-09-15', '2026-09-16'])
    for (const entries of byDay.values())
      expect(entries).toMatchObject([{ time: null, from: null, to: null }])
  })

  it('reads a date saved without a time as that day and nothing finer', () => {
    for (const dueAt of [dateOnlyDueAt(2026, 9, 15), new Date(2026, 8, 15).toISOString()])
      expect(only({ dueAt })).toMatchObject({ day: '2026-09-15', time: null, from: null })
  })

  it('keeps a typed 23:59 as a time, on its own day', () => {
    expect(only({ dueAt: at(23, 59) })).toMatchObject({ day: '2026-09-15', time: '23:59' })
  })

  it('keeps DONE items: a calendar records what happened, unlike Hoy', () => {
    expect(only({ status: 'done' }).item.status).toBe('done')
  })

  it('drops CANCELLED items entirely, and names the undated ones', () => {
    const { byDay, undated } = projectAcademicItems([
      item({ status: 'cancelled' }),
      item({ id: 'nada', dueAt: null }),
      item({ id: 'rota', dueAt: 'no-es-fecha' }),
    ])
    expect(byDay.size).toBe(0)
    expect(undated.map((i) => i.id)).toEqual(['nada', 'rota'])
  })

  it('orders a day by the clock, then what has no time, ties by name', () => {
    const { byDay } = projectAcademicItems([
      item({ id: 'nada', title: 'A', dueAt: dateOnlyDueAt(2026, 9, 15) }),
      item({ id: 'b', title: 'B', dueAt: at(18) }),
      item({ id: 'a', title: 'A', dueAt: at(18) }),
      item({ id: 'antes', dueAt: at(8) }),
    ])
    expect(byDay.get('2026-09-15')!.map((e) => e.item.id)).toEqual(['antes', 'a', 'b', 'nada'])
  })
})

describe('chipTitle: a Final names its subject', () => {
  it('adds the subject to a Final, unless the title already names it', () => {
    expect(chipTitle({ kind: 'final', title: 'Final' }, 'Análisis II')).toBe(
      'Final · Análisis II',
    )
    expect(chipTitle({ kind: 'final', title: 'Final de Análisis II' }, 'Análisis II')).toBe(
      'Final de Análisis II',
    )
  })

  it('leaves other kinds, and finals with no subject, as typed', () => {
    expect(chipTitle({ kind: 'midterm', title: 'Parcial' }, 'Álgebra')).toBe('Parcial')
    expect(chipTitle({ kind: 'final', title: 'Final' }, null)).toBe('Final')
  })

  it('reaches the grid', () => {
    const { byDay } = projectAcademicItems([item({ kind: 'final', title: 'Final' })], () => 'X')
    expect(byDay.get('2026-09-15')![0]!.title).toBe('Final · X')
  })
})

describe('the days on screen', () => {
  it('a month is whole weeks, Monday first, with every one of its days', () => {
    const december = monthDays(new Date(2026, 11, 26)).map(calendarDayParam)
    expect(december[0]).toBe('2026-11-30')
    expect(december.at(-1)).toBe('2027-01-03')
    // Starts on a Monday and ends on a Sunday: four weeks, no spare row.
    expect(monthDays(new Date(2027, 1, 10))).toHaveLength(28)
  })

  it('a week holds a Sunday at its end', () => {
    expect(weekOf(new Date(2026, 11, 27)).map(calendarDayParam)).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ])
  })
})

// QA: "dos cosas a la misma hora se pisan".
describe('placeEntries', () => {
  const lanes = (...times: [number, number?][]) => {
    const { byDay } = projectAcademicItems(
      times.map(([h, m], i) => item({ id: `${i}`, title: `${i}`, dueAt: at(h, m) })),
    )
    return placeEntries(byDay.get('2026-09-15')!, 60).map((p) => [p.lane, p.lanes])
  }

  it('leaves a lone entry the full width', () => {
    expect(lanes([10], [12])).toEqual([
      [0, 1],
      [0, 1],
    ])
  })

  it('splits the width between the ones that would cover each other', () => {
    expect(lanes([10], [10], [10, 30])).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ])
  })

  it('counts the end of the day: 23:00 and 23:59 are drawn at the same place', () => {
    expect(lanes([23], [23, 59])).toEqual([
      [0, 2],
      [1, 2],
    ])
  })
})

describe('placeEntries in a week that opens late', () => {
  it('starts at the top what comes from the night before', () => {
    const { byDay } = projectAcademicItems([item({ startsAt: at(22, 0, 14), dueAt: at(9) })])
    expect(placeEntries(byDay.get('2026-09-15')!, 40, 7 * 60)).toMatchObject([
      { top: 420, bottom: 540 },
    ])
  })
})

describe('firstHour', () => {
  const day = (...items: Partial<AcademicItem>[]) =>
    projectAcademicItems(items.map((over) => item(over))).byDay.get('2026-09-15') ?? []

  it('is the usual one unless something starts earlier', () => {
    expect(firstHour([], 7)).toBe(7)
    expect(firstHour(day({ dueAt: at(10) }), 7)).toBe(7)
    expect(firstHour(day({ dueAt: at(5, 30) }), 7)).toBe(5)
  })

  it('does not open the small hours for what is only still going', () => {
    expect(firstHour(day({ startsAt: at(22, 0, 14), dueAt: at(9) }), 7)).toBe(7)
    // This one ends before the day opens: hidden, it would be lost.
    expect(firstHour(day({ startsAt: at(22, 0, 14), dueAt: at(2) }), 7)).toBe(0)
  })
})

describe('rangeLabel', () => {
  it('says nothing for a deadline or a backwards range', () => {
    expect(rangeLabel(item())).toBeNull()
    expect(rangeLabel(item({ startsAt: at(18) }))).toBeNull()
  })

  it('names the hours in one day, and the days when there are several', () => {
    expect(rangeLabel(item({ startsAt: at(10), dueAt: at(12) }))).toBe('10:00 a 12:00')
    // Midnight ends that night: it is not a second day.
    expect(rangeLabel(item({ startsAt: at(20), dueAt: at(0, 0, 16) }))).toBe('20:00 a 00:00')
    expect(
      rangeLabel(item({ startsAt: at(9, 0, 14), dueAt: dateOnlyDueAt(2026, 9, 16) })),
    ).toBe('lun 14/9, 09:00 al mié 16/9')
  })
})
