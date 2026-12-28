import { describe, expect, it, vi } from 'vitest'

import { checkKey, streamFrom } from './client'
import { AssistantError } from './errors'
import { PROVIDER_IDS, PROVIDERS, type ProviderId } from './providers'
import { sseResponse, textTurn } from './test-sse'

const KEY = 'clave-de-prueba-0000'

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected a failure')
    },
    (error: unknown) => {
      if (error instanceof AssistantError) return error
      throw error
    },
  )
const answering = (answer: () => Response) =>
  vi.fn(async (..._args: [string, RequestInit]) => answer())
const ask = (id: ProviderId, fetchImpl: unknown, signal?: AbortSignal) =>
  streamFrom(id, {
    apiKey: KEY,
    model: 'un-modelo',
    system: 's',
    messages: [{ role: 'user', content: 'x' }],
    signal,
    fetchImpl: fetchImpl as typeof fetch,
  })
const says = (status: number, body: unknown) =>
  answering(() => new Response(JSON.stringify(body), { status }))
const frames = (...events: unknown[]) =>
  answering(() => sseResponse(events.map((event) => `data: ${JSON.stringify(event)}\n\n`)))

describe('every company, the same failure', () => {
  it.each(PROVIDER_IDS)(
    '%s: each status is a sentence that names it or says what to do',
    async (id) => {
      const kinds = {
        401: 'invalid_key',
        402: 'billing',
        403: 'permission',
        404: 'not_found',
        408: 'server',
        413: 'too_long',
        429: 'rate_limit',
        500: 'server',
        503: 'server',
      }
      for (const [status, kind] of Object.entries(kinds)) {
        const error = await failure(ask(id, says(Number(status), {})))
        expect(error.kind, status).toBe(kind)
        expect(`${error.message} ${String(error.stack)}`).not.toContain(KEY)
      }
      // A page instead of an answer: a proxy, a login wall.
      const page = answering(() => new Response('<html>', { status: 502 }))
      expect((await failure(ask(id, page))).message).toContain(PROVIDERS[id].name)
    },
  )

  it.each(PROVIDER_IDS)('%s: an answer cut halfway is not an answer', async (id) => {
    const wire = PROVIDERS[id].wire
    const half =
      wire === 'messages'
        ? answering(() => sseResponse(textTurn('Rendí Análisis primero').slice(0, 4)))
        : wire === 'responses'
          ? frames({ type: 'response.output_text.delta', delta: 'Rendí' })
          : frames({ choices: [{ delta: { content: 'Rendí' } }] })
    const error = await failure(ask(id, half))
    expect(error.kind).toBe('cut')
    expect(error.message).toContain(PROVIDERS[id].name)
  })

  it.each(PROVIDER_IDS)('%s: the line dropping while it answers is a cut', async (id) => {
    const dropped = answering(
      () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              controller.error(new TypeError('network error'))
            },
          }),
        ),
    )
    expect((await failure(ask(id, dropped))).kind).toBe('cut')
  })

  it('stopping halfway is not a failure to report', async () => {
    const abort = new AbortController()
    const slow = answering(
      () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              abort.abort()
              controller.error(new DOMException('aborted', 'AbortError'))
            },
          }),
        ),
    )
    expect((await failure(ask('groq', slow, abort.signal))).kind).toBe('aborted')
  })

  it('hangs up when the answer turns into an error, so nobody pays for the rest', async () => {
    const cancel = vi.fn()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"error":{"code":502}}\n\n'))
      },
      cancel,
    })
    await failure(
      ask(
        'openrouter',
        answering(() => new Response(body)),
      ),
    )
    expect(cancel).toHaveBeenCalled()
  })
})

describe('what only the sentence says', () => {
  it('no credit, said as a bad request', async () => {
    const body = {
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: 'Your credit balance is too low to access the Anthropic API.',
      },
    }
    expect((await failure(ask('anthropic', says(400, body)))).kind).toBe('billing')
    const team = { code: 'The caller does not have permission', error: 'No credits yet.' }
    expect((await failure(ask('xai', says(403, team)))).kind).toBe('billing')
  })

  it('a wrong key, said as a bad request', async () => {
    const body = {
      code: 'Client specified an invalid argument',
      error: 'Incorrect API key provided: cl***00.',
    }
    expect((await failure(ask('xai', says(400, body)))).kind).toBe('invalid_key')
  })

  it('a good key without permission is not a wrong key', async () => {
    const body = {
      type: 'error',
      error: {
        type: 'permission_error',
        message: 'Your API key does not have permission to use the specified resource.',
      },
    }
    expect((await failure(ask('anthropic', says(403, body)))).kind).toBe('permission')
  })

  it('a conversation that no longer fits', async () => {
    const long = { error: { code: 'context_length_exceeded', type: 'invalid_request_error' } }
    expect((await failure(ask('openai', says(400, long)))).kind).toBe('too_long')
    // Groq calls it a limit, but waiting would not make it any smaller.
    const groq = { error: { type: 'tokens', code: 'rate_limit_exceeded' } }
    expect((await failure(ask('groq', says(413, groq)))).kind).toBe('too_long')
  })

  it('an error in the middle, by its number or by its name', async () => {
    const kindOf = async (id: ProviderId, event: unknown) =>
      (await failure(ask(id, frames(event)))).kind
    expect(await kindOf('openrouter', { error: { code: 429, message: 'x' } })).toBe(
      'rate_limit',
    )
    expect(await kindOf('google', { error: { code: 503, status: 'UNAVAILABLE' } })).toBe(
      'overloaded',
    )
    expect(await kindOf('openai', { type: 'error', code: 'insufficient_quota' })).toBe(
      'billing',
    )
    expect(
      await kindOf('openai', { type: 'error', error: { code: 'rate_limit_exceeded' } }),
    ).toBe('rate_limit')
  })
})

describe('two calls at once', () => {
  it('stay two when both come with the same number', async () => {
    const call = (id: string, args: string) => ({
      index: 0,
      id,
      type: 'function',
      function: { name: 'get_upcoming', arguments: args },
    })
    const answer = frames(
      { choices: [{ delta: { tool_calls: [call('a', '{"days":1}')] } }] },
      { choices: [{ delta: { tool_calls: [call('b', '{"days":2}')] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    )
    const { content, invalidToolUseIds } = await ask('google', answer)
    expect(content.filter((block) => block.type === 'tool_use')).toMatchObject([
      { id: 'a', input: { days: 1 } },
      { id: 'b', input: { days: 2 } },
    ])
    expect(invalidToolUseIds).toEqual([])
  })
})

describe('a key that cannot be one', () => {
  it.each(['clave con espacios', 'gsk_…', 'gsk_ñ', 'gsk_a\nb'])(
    'is turned down here: %s',
    async (apiKey) => {
      const fetchImpl = says(200, {})
      for (const id of ['anthropic', 'groq'] as const)
        expect(
          (await failure(checkKey(id, apiKey, 'm', { fetchImpl: fetchImpl as never }))).kind,
        ).toBe('invalid_key')
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )
})
