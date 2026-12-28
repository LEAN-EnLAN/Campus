import { describe, expect, it, vi } from 'vitest'

import type { MessageParam, StreamRequest } from './anthropic-client'
import { checkKey, streamFrom } from './client'
import { AssistantError } from './errors'
import { PROVIDERS, type ProviderId } from './providers'
import { sseResponse } from './test-sse'

const KEY = 'sk-secreta-0000'
const TOOL = { name: 'get_upcoming', description: 'Fechas', input_schema: { type: 'object' } }
const data = (...events: unknown[]) => [
  ...events.map((event) => `data: ${JSON.stringify(event)}\n\n`),
  'data: [DONE]\n\n',
]
const delta = (change: object, finish: string | null = null) => ({
  choices: [{ index: 0, delta: change, finish_reason: finish }],
})

function asked(id: ProviderId, answer: () => Response) {
  const fetchImpl = vi.fn(async (..._args: [string, RequestInit]) => answer())
  const ask = (messages: MessageParam[], extra: Partial<StreamRequest> = {}) =>
    streamFrom(id, {
      apiKey: KEY,
      model: 'un-modelo',
      low: true,
      system: 'sistema',
      messages,
      tools: [TOOL],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      ...extra,
    })
  const body = (call: number) =>
    JSON.parse(fetchImpl.mock.calls[call]![1].body as string) as Record<string, never>
  return { ask, body, fetchImpl }
}
const kindOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'nada',
    (error: unknown) => (error instanceof AssistantError ? error.kind : 'otra cosa'),
  )

const messagesOf = (sent: unknown) => (sent as { messages: unknown[] }).messages

describe('chat', () => {
  it('goes straight to the company, with the key only in the header', async () => {
    for (const id of ['google', 'openrouter', 'groq', 'mistral', 'deepseek', 'xai'] as const) {
      const { ask, body, fetchImpl } = asked(id, () =>
        sseResponse(data(delta({ content: 'Hola' }), delta({}, 'stop'))),
      )
      let text = ''
      const result = await ask([{ role: 'user', content: '¿Qué hago?' }], {
        onText: (piece) => (text += piece),
      })
      expect(text).toBe('Hola')
      expect(result.stopReason).toBe('end_turn')
      const [url, init] = fetchImpl.mock.calls[0]!
      expect(url).toBe(`${PROVIDERS[id].api}/chat/completions`)
      expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`)
      expect(init.body).not.toContain(KEY)
      expect(body(0)).toMatchObject({
        model: 'un-modelo',
        stream: true,
        messages: [
          { role: 'system', content: 'sistema' },
          { role: 'user', content: '¿Qué hago?' },
        ],
        tools: [{ type: 'function', function: { name: 'get_upcoming' } }],
      })
    }
  })

  it('puts a call back together and returns it with its signature untouched', async () => {
    const answer = () =>
      sseResponse(
        data(
          delta({
            tool_calls: [
              {
                index: 0,
                id: 'c1',
                type: 'function',
                function: { name: 'get_upcoming', arguments: '{"da' },
                extra_content: { google: { thought_signature: 'FIRMA' } },
              },
            ],
          }),
          delta({ tool_calls: [{ index: 0, function: { arguments: 'ys":7}' } }] }),
          delta({}, 'tool_calls'),
        ),
      )
    const { ask, body } = asked('google', answer)
    const question: MessageParam = { role: 'user', content: '¿Qué hago?' }
    const turn = await ask([question])
    expect(turn.stopReason).toBe('tool_use')
    expect(turn.content.at(-1)).toEqual({
      type: 'tool_use',
      id: 'c1',
      name: 'get_upcoming',
      input: { days: 7 },
    })

    await ask([
      question,
      { role: 'assistant', content: turn.content },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'c1', content: '[]' }] },
    ])
    expect(messagesOf(body(1)).slice(2)).toEqual([
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: 'c1',
            type: 'function',
            function: { name: 'get_upcoming', arguments: '{"days":7}' },
            extra_content: { google: { thought_signature: 'FIRMA' } },
          },
        ],
      },
      { role: 'tool', tool_call_id: 'c1', content: '[]' },
    ])
  })

  it('gives back the reasoning only to who asks for it, and never shows it', async () => {
    const answer = () =>
      sseResponse(
        data(
          delta({
            reasoning_content: 'pienso ',
            reasoning_details: [{ index: 0, type: 'reasoning.text', text: 'a' }],
          }),
          delta({
            reasoning_content: 'más',
            reasoning_details: [
              { index: 0, type: 'reasoning.text', text: 'b', signature: 'F' },
            ],
          }),
          delta({ content: 'Listo' }, 'stop'),
        ),
      )
    const sentBack = async (id: ProviderId) => {
      const { ask, body } = asked(id, answer)
      const turn = await ask([{ role: 'user', content: 'x' }])
      expect(JSON.stringify(turn.content.slice(1))).toBe('[{"type":"text","text":"Listo"}]')
      await ask([
        { role: 'user', content: 'x' },
        { role: 'assistant', content: turn.content },
        { role: 'user', content: 'y' },
      ])
      return messagesOf(body(1))[2]
    }
    const plain = { role: 'assistant', content: 'Listo' }
    expect(await sentBack('deepseek')).toEqual({ ...plain, reasoning_content: 'pienso más' })
    expect(await sentBack('openrouter')).toEqual({
      ...plain,
      reasoning_details: [{ type: 'reasoning.text', text: 'ab', signature: 'F' }],
    })
    expect(await sentBack('groq')).toEqual(plain)
  })

  it('reads the thinking of Mistral apart from its text', async () => {
    const { ask } = asked('mistral', () =>
      sseResponse(
        data(
          delta({ content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'mmm' }] }] }),
          delta({ content: [{ type: 'text', text: 'Dale' }] }, 'stop'),
        ),
      ),
    )
    const { content } = await ask([{ role: 'user', content: 'x' }])
    expect(content[1]).toEqual({ type: 'text', text: 'Dale' })
  })

  it('an answer that was cut is an error, not half an answer', async () => {
    const { ask } = asked('groq', () => sseResponse(data(delta({ content: 'Rendí Aná' }))))
    expect(await kindOf(ask([{ role: 'user', content: 'x' }]))).toBe('cut')
  })
})

describe('OpenAI', () => {
  it('is asked to store nothing, and gets its own items back', async () => {
    const reasoning = {
      type: 'reasoning',
      id: 'rs_1',
      encrypted_content: 'CIFRADO',
      summary: [],
    }
    const call = {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name: 'get_upcoming',
      arguments: '{"days":7}',
    }
    const { ask, body, fetchImpl } = asked('openai', () =>
      sseResponse(
        data(
          { type: 'response.output_item.done', output_index: 0, item: reasoning },
          { type: 'response.output_item.done', output_index: 1, item: call },
          { type: 'response.completed', response: { status: 'completed' } },
        ),
      ),
    )
    const turn = await ask([{ role: 'user', content: 'x' }])
    expect(turn.stopReason).toBe('tool_use')
    expect(turn.content.at(-1)).toMatchObject({ id: 'call_1', input: { days: 7 } })
    await ask([
      { role: 'user', content: 'x' },
      { role: 'assistant', content: turn.content },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'call_1', content: '[]' }],
      },
    ])
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://api.openai.com/v1/responses')
    expect(body(1)).toMatchObject({
      store: false,
      instructions: 'sistema',
      reasoning: { effort: 'low' },
      input: [
        { role: 'user', content: 'x' },
        reasoning,
        call,
        { type: 'function_call_output', call_id: 'call_1', output: '[]' },
      ],
    })
  })

  it('tells apart a refusal, an answer too long and a failure', async () => {
    const end = async (...events: unknown[]) => {
      const { ask } = asked('openai', () => sseResponse(data(...events)))
      return (await ask([{ role: 'user', content: 'x' }])).stopReason
    }
    expect(
      await end(
        { type: 'response.refusal.delta', delta: 'No' },
        { type: 'response.completed' },
      ),
    ).toBe('refusal')
    expect(
      await end({
        type: 'response.incomplete',
        response: { incomplete_details: { reason: 'max_output_tokens' } },
      }),
    ).toBe('max_tokens')
    expect(
      await kindOf(
        end({ type: 'response.failed', response: { error: { code: 'rate_limit_exceeded' } } }),
      ),
    ).toBe('rate_limit')
  })
})

describe('is the key good?', () => {
  const answer = (status: number, body: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
  const check = (id: ProviderId, status: number, body: unknown) =>
    kindOf(checkKey(id, KEY, 'm', { fetchImpl: answer(status, body) }))

  it('understands how each one says no', async () => {
    expect(await check('openai', 200, {})).toBe('nada')
    expect(await check('openai', 401, { error: { code: 'invalid_api_key' } })).toBe(
      'invalid_key',
    )
    expect(
      await check('openai', 429, {
        error: { type: 'insufficient_quota', code: 'insufficient_quota' },
      }),
    ).toBe('billing')
    // Google: a list, a 400, and the reason inside.
    expect(
      await check('google', 400, [
        {
          error: {
            code: 400,
            status: 'INVALID_ARGUMENT',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        },
      ]),
    ).toBe('invalid_key')
    expect(await check('openrouter', 401, { error: { code: 401, message: 'x' } })).toBe(
      'invalid_key',
    )
    expect(await check('deepseek', 402, {})).toBe('billing')
  })

  it('names the company in what the student reads', async () => {
    const failure = checkKey('mistral', KEY, 'm', { fetchImpl: answer(401, {}) })
    await expect(failure).rejects.toThrow(/clave de Mistral/)
    await expect(failure).rejects.not.toThrow(KEY)
  })
})
