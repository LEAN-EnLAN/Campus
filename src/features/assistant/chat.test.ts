import { describe, expect, it, vi } from 'vitest'

import type { MessageParam } from '@/lib/ai/anthropic-client'
import { AssistantError } from '@/lib/ai/errors'
import { errorResponse, sseFrame, sseResponse, textTurn, toolTurn } from '@/lib/ai/test-sse'

import { justTheWords, runAssistantTurn } from './chat'
import { assistantData } from './fixtures'
import type { ItemProposal } from './tools'

const settings = {
  provider: 'anthropic',
  apiKey: 'sk-ant-test',
  model: 'claude-haiku-5-5',
  name: 'Claude Haiku 5.5',
  low: true,
} as const

function bodyOf(fetchImpl: ReturnType<typeof vi.fn>, call: number) {
  const init = (fetchImpl.mock.calls[call] as unknown as [string, RequestInit])[1]
  return JSON.parse(init.body as string) as { messages: MessageParam[]; system: string }
}

describe('runAssistantTurn', () => {
  it('runs the tool the model asks for and sends every result back before answering', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(sseResponse(toolTurn('tu_1', 'get_pending_finals', {})))
      .mockResolvedValueOnce(sseResponse(textTurn('Rendí Análisis Matemático I primero.')))
    let text = ''
    const history = await runAssistantTurn({
      settings,
      history: [],
      question: '¿Qué final me conviene rendir primero?',
      data: assistantData(),
      fetchImpl,
      callbacks: { onText: (d) => (text += d) },
    })

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const second = bodyOf(fetchImpl, 1)
    // The assistant turn is echoed verbatim (thinking included), then ONE user message of results.
    expect(second.messages[1]).toMatchObject({
      role: 'assistant',
      content: [
        { type: 'thinking', signature: 'sig' },
        { type: 'tool_use', id: 'tu_1' },
      ],
    })
    expect(second.messages[2]).toMatchObject({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'tu_1' }],
    })
    expect(JSON.stringify(second.messages[2])).toContain('Análisis Matemático I')
    expect(second.system).toContain('rioplatense')
    // What changes goes with the question: the start of a conversation never does.
    expect(second.system).not.toContain('2026-11-19')
    expect(second.messages[0]!.content).toContain('2026-11-19')
    expect(history).toHaveLength(4)
    expect(text).toBe('Rendí Análisis Matemático I primero.')
  })

  it('surfaces propose_item as a card and never writes anything itself', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        sseResponse(
          toolTurn('tu_p', 'propose_item', {
            title: 'TP 3',
            kind: 'assignment',
            date: '2026-11-27',
          }),
        ),
      )
      .mockResolvedValueOnce(sseResponse(textTurn('Te dejé la tarjeta para guardarla.')))
    const proposals: ItemProposal[] = []
    await runAssistantTurn({
      settings,
      history: [],
      question: 'Agendá el TP 3 para el 27',
      data: assistantData(),
      fetchImpl,
      callbacks: { onProposal: (p) => proposals.push(p) },
    })
    expect(proposals).toEqual([expect.objectContaining({ title: 'TP 3', whenLabel: '27/11' })])
    // Only api.anthropic.com was called: nothing reached the backend.
    for (const [url] of fetchImpl.mock.calls as unknown as [string][]) {
      expect(url.startsWith('https://api.anthropic.com/')).toBe(true)
    }
  })

  it('sends a conversation back as it was, and tells what changed only when it did', async () => {
    const fetchImpl = vi.fn(async () => sseResponse(textTurn('Dale.')))
    const ask = (history: MessageParam[], question: string, data = assistantData()) =>
      runAssistantTurn({
        settings,
        history,
        question,
        data,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    const first = await ask([], 'uno')
    const second = await ask(first, 'dos')
    const later = { ...assistantData(), now: new Date(2026, 10, 25, 12) }
    await ask(second, 'tres', later)

    const [a, b, c] = [0, 1, 2].map((call) => bodyOf(fetchImpl, call))
    expect(b!.system).toBe(a!.system)
    expect(c!.system).toBe(a!.system)
    expect(c!.messages.slice(0, 4)).toEqual(second)
    expect(b!.messages[2]!.content).toBe('dos')
    expect(c!.messages[4]!.content).toContain('2026-11-25')
  })

  it('someone else gets the words of the conversation, not the calls', async () => {
    const said: MessageParam[] = [
      { role: 'user', content: '¿Qué hago?' },
      { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'x', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: '{}' }] },
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: '', signature: 's' },
          { type: 'text', text: 'Sintaxis.' },
        ],
      },
    ]
    expect(justTheWords(said)).toEqual([
      said[0],
      { role: 'assistant', content: [{ type: 'text', text: 'Sintaxis.' }] },
    ])
  })

  it('stops on a refusal with a friendly error', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        sseResponse([sseFrame({ type: 'message_delta', delta: { stop_reason: 'refusal' } })]),
      )
    await expect(
      runAssistantTurn({
        settings,
        history: [],
        question: 'x',
        data: assistantData(),
        fetchImpl,
      }),
    ).rejects.toMatchObject({ kind: 'refusal' })
  })

  it('propagates typed API errors', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(errorResponse(429, 'rate_limit_error'))
    const error: unknown = await runAssistantTurn({
      settings,
      history: [],
      question: 'x',
      data: assistantData(),
      fetchImpl,
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AssistantError)
    expect((error as AssistantError).kind).toBe('rate_limit')
  })

  const once = (...answers: Response[]) => {
    const fetchImpl = vi.fn()
    for (const answer of answers) fetchImpl.mockResolvedValueOnce(answer)
    const cut = vi.fn()
    const turn = runAssistantTurn({
      settings,
      history: [],
      question: 'x',
      data: assistantData(),
      fetchImpl,
      callbacks: { onTooLong: cut },
    })
    return { turn, cut }
  }
  const ending = (stop_reason: string) =>
    sseResponse([sseFrame({ type: 'message_delta', delta: { stop_reason } })])

  it('an answer with nothing in it is a failure, not an empty bubble', async () => {
    await expect(once(ending('end_turn')).turn).rejects.toMatchObject({ kind: 'cut' })
    await expect(once(ending('max_tokens')).turn).rejects.toMatchObject({ kind: 'cut' })
  })

  it('a card is an answer, and what follows can still be asked', async () => {
    const card = toolTurn('tu_p', 'propose_item', { title: 'TP 3', kind: 'assignment' })
    const history = await once(sseResponse(card), ending('end_turn')).turn
    expect(history.at(-1)).toMatchObject({ role: 'assistant', content: [{ type: 'text' }] })
  })

  it('says when the answer reached its longest', async () => {
    const long = textTurn('Primero').map((frame) => frame.replace('end_turn', 'max_tokens'))
    const { turn, cut } = once(sseResponse(long))
    await turn
    expect(cut).toHaveBeenCalledOnce()
  })
})
