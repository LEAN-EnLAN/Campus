import { describe, expect, it } from 'vitest'

import type { WeekSlot } from './day-message'
import { commitmentsOf, daysLabel, parseCommitment, putCommitment } from './study-week'

const slot = (id: string, kind: WeekSlot['kind'], day: number, from: string, to: string) =>
  ({ id, kind, day, from, to }) as WeekSlot
const WEEK = [
  slot('a', 'work', 1, '09:00', '17:00'),
  slot('b', 'class', 4, '19:00', '22:30'),
  slot('c', 'work', 2, '09:00', '17:00'),
  slot('d', 'class', 2, '19:00', '22:30'),
]
let n = 0
const newId = () => `new${++n}`

describe('the week as commitments', () => {
  it('reads same kind and hours as one thing', () => {
    expect(commitmentsOf(WEEK).map((c) => [c.kind, c.days])).toEqual([
      ['work', [1, 2]],
      ['class', [2, 4]],
    ])
  })

  it('changes the hours of every day at once and keeps their ids', () => {
    const next = putCommitment(
      WEEK,
      'work-09:00-17:00',
      { kind: 'work', from: '10:00', to: '18:00', days: [1, 2, 3] },
      newId,
    )
    expect(next.filter((s) => s.kind === 'work').map((s) => [s.id, s.day, s.from])).toEqual([
      ['a', 1, '10:00'],
      ['c', 2, '10:00'],
      ['new1', 3, '10:00'],
    ])
    expect(next.filter((s) => s.kind === 'class')).toHaveLength(2)
  })

  it('moved onto another one, does not repeat a day', () => {
    const next = putCommitment(
      [...WEEK, slot('e', 'class', 2, '18:00', '20:00')],
      'class-18:00-20:00',
      { kind: 'class', from: '19:00', to: '22:30', days: [2] },
      newId,
    )
    expect(commitmentsOf(next)[1]!.days).toEqual([2, 4])
    expect(next).toHaveLength(4)
  })

  it('removes the whole commitment', () => {
    expect(putCommitment(WEEK, 'work-09:00-17:00', null, newId)).toHaveLength(2)
  })
})

describe('a sentence', () => {
  it.each([
    ['Laburo de lunes a viernes de 9 a 17', 'work', [1, 2, 3, 4, 5], '09:00', '17:00'],
    ['curso martes y jueves de 19 a 22:30', 'class', [2, 4], '19:00', '22:30'],
    ['trabajo lunes, miércoles y viernes 9 a 5', 'work', [1, 3, 5], '09:00', '17:00'],
    ['sábados de 8 a 12 hs', 'class', [6], '08:00', '12:00'],
    ['Física el jueves de 18:15 hasta las 21', 'class', [4], '18:15', '21:00'],
    // The end of the day is 23:59 in the document.
    ['curso lunes de 19 a 24', 'class', [1], '19:00', '23:59'],
    ['guardia sábado de 9 a 0', 'work', [6], '09:00', '23:59'],
    ['curso lunes de 19 a 00:00', 'class', [1], '19:00', '23:59'],
    // When it ends was not said: an hour, to stretch.
    ['gimnasio lunes 20hs', 'class', [1], '20:00', '21:00'],
    ['gimnasio lunes 20 hs', 'class', [1], '20:00', '21:00'],
    ['gimnasio lunes y jueves 20h', 'class', [1, 4], '20:00', '21:00'],
    ['gimnasio lunes a las 20:30', 'class', [1], '20:30', '21:30'],
    ['guardia viernes 23hs', 'work', [5], '23:00', '23:59'],
  ])('%s', (text, kind, days, from, to) => {
    expect(parseCommitment(text)).toEqual({ kind, days, from, to })
  })

  it('never guesses the day or the hours', () => {
    expect(parseCommitment('trabajo de 9 a 17')).toBeNull()
    expect(parseCommitment('curso los martes')).toBeNull()
    expect(parseCommitment('lunes de 22 a 21')).toBeNull()
    expect(parseCommitment('lunes de 22 a 24:30')).toBeNull()
    expect(parseCommitment('lunes de 24 a 24')).toBeNull()
    expect(parseCommitment('gimnasio lunes 20')).toBeNull()
    expect(parseCommitment('gimnasio lunes 25hs')).toBeNull()
    expect(parseCommitment('gimnasio lunes a las 8 de la noche')).toBeNull()
  })
})

it.each([
  [[1, 2, 3, 4, 5], 'lunes a viernes'],
  [[4, 2], 'martes y jueves'],
  [[6], 'sábado'],
  [[0, 1, 2, 3, 4, 5, 6], 'todos los días'],
] as const)('%j reads %s', (days, label) => {
  expect(daysLabel(days)).toBe(label)
})
