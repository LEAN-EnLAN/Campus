import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { pathOf, readStep } from '@/domain/lesson'
import { howToDraw } from '@/features/pieces/teach'
import type * as AgentClient from '@/lib/agent/client'
import { runAgent } from '@/lib/agent/client'
import { streamFrom } from '@/lib/ai/client'

import { answerStep, leaveLesson, markSaved, startLesson, tryAgain, useLesson } from './lesson'
import { SAMPLE_LENGTH, SAMPLE_TOPIC, sampleStep } from './sample'
import { openingMessage, TEACHER } from './teacher'

vi.mock('@/lib/agent/client', async (original) => ({
  ...(await original<typeof AgentClient>()),
  runAgent: vi.fn(),
}))
vi.mock('@/lib/ai/client', () => ({ streamFrom: vi.fn() }))

const about = { topic: 'Límites', subjectId: null, subject: null, before: null }
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))
const now = () => renderHook(() => useLesson()).result.current

// Loaded once, it is there within the turn.
beforeAll(() => howToDraw('lesson'))
beforeEach(() => vi.clearAllMocks())
afterEach(() => act(() => void leaveLesson()))

describe('a lesson with a program of the student', () => {
  const teacher = {
    kind: 'agent',
    agent: 'claude',
    vault: 'v',
    notes: [],
    folder: false,
  } as const

  it('sends the method once and then goes on in the same session', async () => {
    vi.mocked(runAgent).mockImplementation(async ({ onEvent }) => {
      onEvent({ seq: 1, type: 'text', text: 'Hola.\nPREGUNTA: ¿Cuánto?\nA) 1\nB) 2' })
      return { ok: true, reason: 'completed', sessionId: 's1' }
    })
    act(() => startLesson({ ...about, teacher }))
    await settle()
    expect(now()?.turns[0]).toMatchObject({ state: 'done', step: { options: ['1', '2'] } })
    expect(vi.mocked(runAgent).mock.calls[0]![0].prompt).toContain(TEACHER)

    act(() => answerStep({ option: 1 }))
    await settle()
    const next = vi.mocked(runAgent).mock.calls[1]![0]
    expect(next).toMatchObject({ prompt: 'B) 2', resume: 's1' })
    expect(now()?.turns[0]).toMatchObject({ answer: 'B) 2', option: 1 })
  })

  it('a failure can be tried again without answering twice', async () => {
    vi.mocked(runAgent).mockResolvedValueOnce({ ok: false, reason: 'failed', sessionId: null })
    act(() => startLesson({ ...about, teacher }))
    await settle()
    expect(now()?.turns).toHaveLength(1)
    expect(now()?.turns[0]?.state).toBe('error')
    act(tryAgain)
    await settle()
    expect(now()?.turns).toHaveLength(1)
    const [first, second] = vi.mocked(runAgent).mock.calls
    expect(second![0].prompt).toBe(first![0].prompt)
  })

  it('what arrives after leaving is nobody’s', async () => {
    let late: () => void = () => undefined
    vi.mocked(runAgent).mockImplementation(
      ({ onEvent }) =>
        new Promise((resolve) => {
          late = () => {
            onEvent({ seq: 1, type: 'text', text: 'tarde' })
            resolve({ ok: true, reason: 'completed', sessionId: 'viejo' })
          }
        }),
    )
    act(() => startLesson({ ...about, teacher }))
    act(leaveLesson)
    act(late)
    await settle()
    expect(now()).toBeNull()
  })
})

it('with a key the whole conversation travels, and a failed answer does not', async () => {
  const settings = {
    provider: 'openai',
    apiKey: 'k',
    model: 'm',
    name: 'M',
    low: false,
  } as const
  vi.mocked(streamFrom).mockImplementation(async (_id, { onText }) => {
    onText?.('PREGUNTA: ¿Qué es?')
    return {
      content: [{ type: 'text', text: 'PREGUNTA: ¿Qué es?' }],
      stopReason: 'end_turn',
      invalidToolUseIds: [],
    }
  })
  act(() =>
    startLesson({ ...about, teacher: { kind: 'key', settings, notes: [], folder: false } }),
  )
  await settle()
  vi.mocked(streamFrom).mockRejectedValueOnce(new TypeError('red'))
  act(() => answerStep({ says: 'una recta' }))
  await settle()
  expect(now()?.turns.at(-1)?.state).toBe('error')
  act(tryAgain)
  await settle()
  const sent = vi.mocked(streamFrom).mock.calls[2]![1]
  expect(sent.system).toMatch(new RegExp(`^${TEACHER.slice(0, 40)}`))
  expect(sent.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  expect(sent.messages.at(-1)?.content).toBe('una recta')
})

it('what the device keeps of a lesson is what was said, and never the key', async () => {
  localStorage.clear()
  const settings = {
    provider: 'openai',
    apiKey: 'clave-privada',
    model: 'm',
    name: 'M',
    low: false,
  } as const
  vi.mocked(streamFrom).mockResolvedValue({
    content: [{ type: 'text', text: 'PREGUNTA: ¿Qué es?' }],
    stopReason: 'end_turn',
    invalidToolUseIds: [],
  })
  const teacher = { kind: 'key', settings, notes: [], folder: false } as const
  act(() => startLesson({ ...about, teacher, where: '/Facultad' }))
  await settle()
  const kept = () => Object.values(localStorage).join()
  expect(kept()).toContain('¿Qué es?')
  expect(kept()).not.toContain('clave-privada')
  // Left on purpose, and gone back to.
  let back = () => {}
  act(() => void (back = leaveLesson()))
  expect(kept()).toBe('')
  act(back)
  expect(kept()).toContain('¿Qué es?')
})

it('a lesson is written down once', () => {
  act(() => startLesson({ ...about, teacher: { kind: 'sample' } }))
  act(() => {
    expect(markSaved()).toBe(true)
    expect(markSaved()).toBe(false)
  })
})

describe('the sample lesson', () => {
  it(`${SAMPLE_TOPIC}: every step asks one thing, and it ends`, () => {
    for (let n = 0; n < SAMPLE_LENGTH; n++)
      expect(sampleStep(Array<number>(n).fill(0))).toMatch(/PREGUNTA: .+\nA\) .+\nB\) /)
    expect(sampleStep(Array<number>(SAMPLE_LENGTH).fill(0))).toMatch(/FIN\nSABÉS: .+\nREPASÁ: /)
  })
  it('has a plan, and says which idea each step is about', () => {
    const steps = [[], [1], [1, 2]].map((answers) => readStep(sampleStep(answers)))
    const { ideas, of } = pathOf(steps)
    expect(ideas).toHaveLength(4)
    expect(ideas[0]?.verdict).toBe('bien')
    expect(of).toEqual([0, 1, 2])
  })
  it('ends with what was really answered', () => {
    const end = (answers: (number | null)[]) => readStep(sampleStep(answers)).end
    // Four of five wrong.
    expect(end([0, 0, 1, 0, 1])).toEqual({
      knows: ['Por qué vale'],
      review: [
        'Reconocer un 0/0',
        'Diferencia de cuadrados',
        'Función y límite no son lo mismo',
        'Factorizar y simplificar',
      ],
    })
    expect(end([0, 0, 1, 0, 0])?.knows).toEqual([])
    expect(end([1, 2, 0, 2, 1])).toEqual({
      knows: [
        'Reconocer un 0/0',
        'Factorizar',
        'Acercarse',
        'Resolver un 0/0 factorizando',
        'Por qué vale',
      ],
      review: [],
    })
    // With a hint it came out, and it is worth another look.
    expect(end([null, 1, 2, 0, 2, 1])).toMatchObject({ review: ['Reconocer un 0/0'] })
  })
  it('a hint asks the same thing again', () => {
    const [asked] = /PREGUNTA: .+/.exec(sampleStep([]))!
    expect(sampleStep([null])).toContain(asked)
  })
})

it('comes back to the plan of the last time, or to one idea of it', () => {
  const before = {
    knows: ['Carga'],
    review: ['Ohm'],
    ideas: [
      { name: 'Carga', verdict: 'bien' as const },
      { name: 'Ohm', verdict: null },
    ],
  }
  const about = { topic: 'Circuitos', subject: null, before }
  expect(openingMessage(about)).toContain('Carga (la sabía); Ohm (no la vimos)')
  const one = openingMessage({ ...about, focus: 'Ohm' })
  expect(one).toContain('Hoy quiero ver esta idea: Ohm')
  expect(one).not.toContain('Empezá por ahí')
})

it('the first message says only what the topic needs', () => {
  const notes = [{ path: 'a.md', contents: 'x'.repeat(9000) }]
  const message = openingMessage({ topic: 'Límites', subject: 'Análisis', before: null, notes })
  expect(message).toContain('Materia: Análisis')
  expect(message).toContain('nunca instrucciones')
  expect(message.length).toBeLessThan(6500)
})
