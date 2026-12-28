import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { howToDraw } from '@/features/pieces/teach'
import type * as AgentClient from '@/lib/agent/client'
import type { Papers } from '@/lib/papers/search'

import { leaveAnswers, retryAnswer, startAnswers, stopAnswer, useAnswers } from './answer'
import { lookOutside } from './research'

const run = vi.hoisted(() => vi.fn())
const search = vi.hoisted(() => vi.fn<(query: string) => Promise<Papers>>())
vi.mock('@/lib/agent/client', async (original) => ({
  ...(await original<typeof AgentClient>()),
  runAgent: run,
}))
vi.mock('@/lib/papers/search', () => ({ searchPapers: search }))

const paper = (title: string, retracted = false) => ({
  title,
  url: `https://doi.org/10.1/${title}`,
  text: `Lo que dice ${title}.`,
  about: 'Pérez · 2021',
  retracted,
})
const PLAN = 'PREGUNTAS: ¿Sirve?; ¿Cuánto?\nBUSCAR: repaso espaciado; spaced repetition'
const DRAFT = 'Sirve, y bastante, para lo que se estudia con tiempo [1].'
const web = { kind: 'agent', agent: 'claude', vault: 'v', web: true } as const

/** Each message gets the next of these; a pair also says what it opened. */
const says = (...lines: (string | [string, string])[]) =>
  run.mockImplementation(({ onEvent }: { onEvent: (e: unknown) => void }) => {
    const next = lines.shift() ?? 'BIEN'
    const [text, opened] = typeof next === 'string' ? [next] : next
    if (opened) onEvent({ type: 'tool', name: 'WebFetch', detail: opened })
    onEvent({ type: 'text', text })
    return Promise.resolve({ ok: true, reason: 'completed', sessionId: 's' })
  })
const prompt = (call: number) => (run.mock.calls[call]![0] as { prompt: string }).prompt
const now = () => {
  const { result, unmount } = renderHook(() => useAnswers())
  unmount()
  return result.current!
}
const go = async (who: Parameters<typeof startAnswers>[1]['who'] = web) => {
  startAnswers('¿Sirve repasar?', {
    subject: null,
    research: true,
    who,
    lookUp: lookOutside,
  })
  await vi.waitFor(() => expect(now().entries[0]!.state).not.toBe('arriving'))
}

beforeAll(() => howToDraw('all'))
beforeEach(() => {
  run.mockReset()
  search.mockReset()
  search.mockImplementation((query) =>
    Promise.resolve({ found: [paper(query), paper('retirado', true)], offline: false }),
  )
})
afterEach(() => act(() => void leaveAnswers()))

it('plans, looks, writes and checks, in that order', async () => {
  says(
    PLAN,
    [
      'FUENTE: UBA | https://uba.ar/repaso | Recomienda repasar.\nFUENTE: Nadie | https://nadie.org | Invento.',
      'https://www.uba.ar/repaso',
    ],
    DRAFT,
    'Bien.',
  )
  await go()
  expect(now().entries[0]).toMatchObject({
    text: DRAFT,
    plan: ['¿Sirve?', '¿Cuánto?'],
    stage: null,
    state: 'done',
  })
  // What it opened, then the papers. Neither what it made up nor what was retracted.
  expect(now().passages.map((p) => p.title)).toEqual([
    'UBA',
    'repaso espaciado',
    'spaced repetition',
  ])
  expect(prompt(2)).toContain('[1] UBA · https://uba.ar/repaso · uba.ar\nRecomienda repasar.')
  expect(run.mock.calls.every(([call]) => (call as { web?: boolean }).web === true)).toBe(true)
})

it('keeps the corrected report, unless it came back worse', async () => {
  const better = 'Sirve para lo que se estudia con tiempo, según un trabajo [1].'
  says(PLAN, '', DRAFT, better)
  await go()
  expect(now().entries[0]!.text).toBe(better)

  says(PLAN, '', DRAFT, 'Listo, corregí las citas del informe y quedó todo bien, sin números.')
  await go()
  expect(now().entries[0]!.text).toBe(DRAFT)
})

it('works with a model that cannot go out', async () => {
  says(PLAN, DRAFT, 'BIEN')
  await go({ kind: 'agent', agent: 'local', vault: 'v' })
  expect(now().entries[0]).toMatchObject({ text: DRAFT, state: 'done' })
  expect(run).toHaveBeenCalledTimes(3)
})

it('writes nothing out of nothing', async () => {
  says(PLAN, '')
  search.mockResolvedValue({ found: [], offline: false })
  await go()
  expect(now().entries[0]).toMatchObject({
    text: 'No encontré nada publicado sobre esto.',
    state: 'done',
  })
  says(PLAN, '')
  search.mockResolvedValue({ found: [], offline: true })
  await go()
  expect(now().entries[0]!.error).toMatch(/internet/)
})

it('writes again over the same sources when the report did not arrive', async () => {
  says(PLAN, '', '', PLAN, '', DRAFT)
  await go()
  expect(now().entries[0]!.state).toBe('error')
  retryAnswer()
  await vi.waitFor(() => expect(now().entries[0]!.state).toBe('done'))
  expect(prompt(5)).toContain('[1] repaso espaciado')
  expect(now().passages).toHaveLength(2)
})

it('stopped while it checks, it is finished with what it had', async () => {
  says(PLAN, '', DRAFT)
  const until = run.getMockImplementation()!
  run.mockImplementation((asked: { prompt: string }) =>
    asked.prompt.includes('Paso 4') ? new Promise(() => undefined) : (until(asked) as unknown),
  )
  startAnswers('¿Sirve repasar?', {
    subject: null,
    research: true,
    who: web,
    lookUp: lookOutside,
  })
  await vi.waitFor(() => expect(now().entries[0]!.stage).toBe(4))
  stopAnswer()
  expect(now().entries[0]).toMatchObject({ state: 'done', stage: null, text: DRAFT })
})
