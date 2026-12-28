import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as Client from '@/lib/agent/client'
import type { RunOptions, RunResult } from '@/lib/agent/client'

import { ask, forgetChat, splitPlan, stopAsking, useAgentChat } from './agent-chat'

/** The program, as the test wants it to behave: what each run was asked, and its end. */
const runs: { options: RunOptions; end: (result: Partial<RunResult>) => void }[] = []
vi.mock('@/lib/agent/client', async (original) => ({
  ...(await original<typeof Client>()),
  runAgent: (options: RunOptions) =>
    new Promise<RunResult>((resolve) => {
      const end = (result: Partial<RunResult>) =>
        resolve({ ok: true, reason: 'completed', sessionId: null, ...result })
      runs.push({ options, end })
    }),
}))
vi.mock('@/features/pieces/teach', () => ({ howToDraw: async () => '' }))

const settle = () => act(async () => new Promise((done) => setTimeout(done)))
const question = (text: string) =>
  act(async () => void ask({ agent: 'claude', vault: 'v', question: text, context: 'hoy' }))
const chat = () => renderHook(useAgentChat).result.current
const say = (run: number, text: string) =>
  act(() => runs[run]!.options.onEvent({ seq: 1, type: 'text', text }))

beforeEach(async () => {
  forgetChat()
  runs.forEach((run) => run.end({ ok: false }))
  await settle()
  runs.length = 0
})

describe('the conversation', () => {
  it('goes on from the last answer', async () => {
    await question('uno')
    await settle()
    say(0, 'Hola')
    runs[0]!.end({ sessionId: 's1' })
    await settle()
    expect(chat()).toMatchObject({ busy: false, turns: [{ answer: 'Hola', state: 'done' }] })
    await question('dos')
    await settle()
    expect(runs[1]!.options).toMatchObject({ resume: 's1', prompt: 'dos' })
  })

  it('forgotten halfway, does not come back in the next one', async () => {
    await question('vieja')
    await settle()
    act(forgetChat)
    await question('nueva')
    await settle()
    // The folder takes one at a time: the new one waits for the old to be over.
    expect(runs).toHaveLength(1)
    expect(runs[0]!.options.signal!.aborted).toBe(true)
    runs[0]!.end({ ok: false, reason: 'cancelled', sessionId: 'old' })
    await settle()
    expect(runs[1]!.options.resume).toBeUndefined()
    expect(chat()).toMatchObject({ busy: true, turns: [{ question: 'nueva' }] })
    // And the new one can still be stopped.
    act(stopAsking)
    expect(runs[1]!.options.signal!.aborted).toBe(true)
  })

  it('one the program lost starts over by itself', async () => {
    await question('uno')
    await settle()
    say(0, 'Hola')
    runs[0]!.end({ sessionId: 's1' })
    await settle()
    await question('dos')
    await settle()
    act(() => runs[1]!.options.onEvent({ seq: 1, type: 'error', code: 'session_lost' }))
    runs[1]!.end({ ok: false, reason: 'failed' })
    await settle()
    expect(chat().turns[1]).toMatchObject({ state: 'error' })
    await question('tres')
    await settle()
    expect(runs[2]!.options.resume).toBeUndefined()
  })

  it('an end without a word is not an answer, and a stop is not a failure', async () => {
    await question('uno')
    await settle()
    runs[0]!.end({})
    await settle()
    expect(chat().turns[0]).toMatchObject({ state: 'error', error: expect.any(String) })
    await question('dos')
    await settle()
    act(stopAsking)
    runs[1]!.end({ ok: false, reason: 'cancelled' })
    await settle()
    expect(chat().turns[1]).toMatchObject({ state: 'stopped', error: null })
  })
})

it('takes the plan line out of the answer', () => {
  expect(
    splitPlan('Te conviene Análisis.\n\nPLAN: 60 ejercicios de Análisis para el 13/1'),
  ).toEqual({
    text: 'Te conviene Análisis.',
    plan: '60 ejercicios de Análisis para el 13/1',
  })
})

it('reads it in bold too, and leaves an answer without one alone', () => {
  expect(splitPlan('Dale.\n**PLAN:** 20 temas de Física para el 3/2').plan).toBe(
    '20 temas de Física para el 3/2',
  )
  expect(splitPlan('Tu plan es bueno.')).toEqual({ text: 'Tu plan es bueno.', plan: null })
})
