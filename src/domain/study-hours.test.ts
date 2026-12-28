import { describe, expect, it } from 'vitest'

import {
  dragStretch,
  freeOn,
  HOURS_CLOSE,
  HOURS_OPEN,
  hoursLabel,
  hoursOf,
  paintedOn,
  partOfStretch,
  skyAt,
  stretchOf,
  studyBands,
  studyBandsOn,
  USUAL_HOURS,
  without,
} from './study-hours'

const night = { from: '21:00', to: '00:30' }

describe('the hours of study', () => {
  it('a night is one piece, and comes back as it was typed', () => {
    expect(stretchOf(night)).toEqual({ from: 1260, to: 1470 })
    expect(hoursOf(stretchOf(night))).toEqual(night)
    expect(stretchOf({ from: '01:00', to: '03:00' })).toEqual({ from: 1500, to: 1620 })
  })

  it('moves whole, in half hours, and stops at the edges of the day', () => {
    const at = stretchOf(night)
    expect(dragStretch(at, 'whole', 52)).toEqual({ from: 1320, to: 1530 })
    expect(dragStretch(at, 'whole', -9999)).toEqual({ from: HOURS_OPEN, to: HOURS_OPEN + 210 })
    expect(dragStretch(at, 'whole', 9999).to).toBe(HOURS_CLOSE)
  })

  it('stretches by an end, never inside out', () => {
    const at = stretchOf(night)
    expect(dragStretch(at, 'from', -60)).toEqual({ from: 1200, to: 1470 })
    expect(dragStretch(at, 'from', 9999)).toEqual({ from: 1410, to: 1470 })
    expect(dragStretch(at, 'to', -9999)).toEqual({ from: 1260, to: 1320 })
  })

  it('each usual stretch is of the part it is for', () => {
    for (const part of ['day', 'dusk', 'night'] as const)
      expect(partOfStretch(stretchOf(USUAL_HOURS[part]))).toBe(part)
  })

  it('falls on a calendar day in one or two pieces', () => {
    expect(studyBands({ from: '09:00', to: '13:00' })).toEqual([{ from: 540, to: 780 }])
    expect(studyBands(night)).toEqual([
      { from: 0, to: 30 },
      { from: 1260, to: 1440 },
    ])
    expect(studyBands({ from: '21:00', to: '00:00' })).toEqual([{ from: 1260, to: 1440 }])
  })

  it('leaves out what is already taken', () => {
    const evening = { from: 1140, to: 1440 }
    expect(without(evening, [{ from: 1200, to: 1260 }])).toEqual([
      { from: 1140, to: 1200 },
      { from: 1260, to: 1440 },
    ])
    expect(without(evening, [{ from: 600, to: 1350 }])).toEqual([{ from: 1350, to: 1440 }])
    expect(without(evening, [{ from: 600, to: 1440 }])).toEqual([])
    expect(without(evening, [{ from: 600, to: 700 }])).toEqual([evening])
  })

  it('what is painted is in whole half hours, and stops at midnight on either side', () => {
    expect(paintedOn(19 * 60 + 10, 22 * 60 + 5)).toEqual({ from: 1140, to: 1350, next: false })
    // From the right to the left is the same stretch.
    expect(paintedOn(22 * 60 + 5, 19 * 60 + 10)).toEqual({ from: 1140, to: 1350, next: false })
    expect(paintedOn(23 * 60, 27 * 60)).toEqual({ from: 1380, to: 1440, next: false })
    // Past midnight: the small hours of the day after.
    expect(paintedOn(25 * 60 + 6, 28 * 60 - 6)).toEqual({ from: 60, to: 240, next: true })
    expect(paintedOn(24 * 60 + 40, 20 * 60)).toEqual({ from: 0, to: 60, next: true })
    expect(paintedOn(HOURS_CLOSE, HOURS_CLOSE)).toEqual({ from: 330, to: 360, next: true })
  })

  it('there is always one whole sky', () => {
    for (let minute = HOURS_OPEN; minute <= HOURS_CLOSE; minute += 15) {
      const { day, dusk, night: dark } = skyAt(minute)
      expect(day + dusk + dark).toBeCloseTo(1, 5)
      expect(Math.min(day, dusk, dark)).toBeGreaterThanOrEqual(0)
    }
    expect(skyAt(12 * 60).day).toBe(1)
    expect(skyAt(23 * 60).night).toBe(1)
  })

  it('reads the way it is said', () => {
    expect(hoursLabel(night)).toBe('21 a 0:30')
  })

  it('leaves for study what work, classes and the way to them do not take', () => {
    const slot = (kind: 'work' | 'class', day: 1 | 2, from: string, to: string) => ({
      id: `${kind}${day}`,
      kind,
      day,
      from,
      to,
    })
    const week = [
      slot('work', 1, '09:00', '17:00'),
      slot('class', 1, '19:00', '22:30'),
      slot('work', 2, '00:00', '08:00'),
    ]
    const evening = stretchOf({ from: '16:00', to: '23:00' })
    expect(freeOn(1, evening, week, 30)).toEqual([
      { from: 17 * 60, to: 18.5 * 60 },
      { from: 22.5 * 60, to: 23 * 60 },
    ])
    // Tuesday's watch starts at midnight: it is Monday's night that it takes.
    expect(freeOn(1, stretchOf(night), week, 0)).toEqual([{ from: 22.5 * 60, to: 24 * 60 }])
    expect(freeOn(3, evening, week, 30)).toEqual([evening])
  })
})

it('the usual hours are from Monday to Friday, and a night ends on the next day', () => {
  const night = { from: '21:00', to: '00:30' }
  const on = (day: 0 | 1 | 5 | 6, hours = night) =>
    studyBandsOn(day, hours).map(({ from, to }) => [from, to])
  expect(on(5)).toEqual([
    [0, 30],
    [1260, 1440],
  ])
  expect(on(6)).toEqual([[0, 30]])
  expect(on(0)).toEqual([])
  expect(on(1)).toEqual([[1260, 1440]])
  expect(on(6, { from: '09:00', to: '13:00' })).toEqual([])
})
