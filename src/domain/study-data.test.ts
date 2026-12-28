import { describe, expect, it } from 'vitest'

import {
  addSession,
  DEFAULT_PREFERENCES,
  EMPTY_STUDY,
  readStudy,
  type StudyData,
} from './study-data'

const stored = (value: unknown) => readStudy(value as Partial<StudyData> | null)

describe('readStudy', () => {
  it('fills in what a document does not have', () => {
    expect(stored(null)).toEqual(EMPTY_STUDY)
    expect(stored({ preferences: { simple: true } }).preferences).toEqual({
      ...DEFAULT_PREFERENCES,
      simple: true,
    })
  })

  it('survives a slip of the student editing the file by hand', () => {
    const read = stored({
      goals: null,
      sessions: {},
      preferences: { week: null, hours: { from: '21' } },
    })
    expect(read.goals).toEqual([])
    expect(read.sessions).toEqual([])
    expect(read.preferences.week).toEqual([])
    expect(read.preferences.hours).toBeNull()
  })

  it('leaves good hours as they are, over midnight too', () => {
    const hours = { from: '21:00', to: '00:30' }
    expect(stored({ preferences: { hours } }).preferences.hours).toEqual(hours)
  })
})

it('a block sent twice is counted once', () => {
  const session = {
    id: 'g@2026-12-27T18:00:00.000Z',
    goalId: 'g',
    day: '2026-12-27',
    startedAt: '2026-12-27T18:00:00.000Z',
    minutes: 25,
    amount: 10,
    feeling: 'right' as const,
  }
  const twice = addSession({ ...session, amount: 12 })(addSession(session)(EMPTY_STUDY))
  expect(twice.sessions).toEqual([{ ...session, amount: 12 }])
})
