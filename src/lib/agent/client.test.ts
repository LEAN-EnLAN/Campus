import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AgentError,
  agentErrorText,
  agentStatus,
  deleteGroqKey,
  runAgent,
  saveGroqKey,
  startDictation,
  type AgentEvent,
  type DictationEvent,
} from './client'

type Reply = { status?: number; body: unknown } | 'offline' | 'html'

const requests: { method: string; url: string; body: unknown; token: string | undefined }[] = []

/** Answers `METHOD path`, in order; the last answer of a list repeats. */
function bridge(routes: Record<string, Reply | Reply[]>) {
  const fake = vi.fn(async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>
    requests.push({
      method: init.method ?? '',
      url,
      body: init.body ? JSON.parse(init.body as string) : undefined,
      token: headers['x-campus-capability'],
    })
    const route = routes[`${init.method} ${url.replace('/__campus/agent', '')}`]
    const reply = Array.isArray(route) ? (route.length > 1 ? route.shift() : route[0]) : route
    if (reply === undefined || reply === 'offline') throw new TypeError('failed')
    if (reply === 'html') return new Response('<!doctype html>', { status: 200 })
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 })
  })
  vi.stubGlobal('fetch', fake)
  return fake
}

const done = (seq: number, ok = true, reason = 'completed') => ({
  seq,
  type: 'done',
  ok,
  reason,
})
const page = (events: unknown[], finished = false) => ({ body: { events, done: finished } })
const refusal = (status: number, code: string) => ({ status, body: { ok: false, code } })
const ask = { agent: 'claude', vault: 'v1', prompt: 'hola' } as const

beforeEach(() => {
  requests.length = 0
  sessionStorage.clear()
  window.__CAMPUS_VAULT_TOKEN__ = 'tok'
})
afterEach(() => {
  delete window.__CAMPUS_VAULT_TOKEN__
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('without the bridge', () => {
  it('asks nothing when the page has no capability', async () => {
    delete window.__CAMPUS_VAULT_TOKEN__
    const fetch = bridge({})
    expect(await agentStatus()).toBeNull()
    expect(await runAgent({ ...ask, onEvent: vi.fn() })).toBeNull()
    expect(await startDictation({ engine: 'local', onEvent: vi.fn() })).toBeNull()
    expect(await saveGroqKey('gsk_12345678')).toBeNull()
    expect(await deleteGroqKey()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['html', 'offline'] as const)('is null when the answer is %s', async (reply) => {
    bridge({ 'GET /status': reply, 'POST /run': reply })
    expect(await agentStatus()).toBeNull()
    expect(await runAgent({ ...ask, onEvent: vi.fn() })).toBeNull()
  })

  it('is null for a server that does not know the endpoint', async () => {
    bridge({ 'GET /status': refusal(404, 'bad_request') })
    expect(await agentStatus()).toBeNull()
  })
})

describe('runAgent', () => {
  it('polls after the last event and hands them over in order', async () => {
    bridge({
      'POST /run': { body: { runId: 'r1' } },
      'GET /run/r1?after=0': page([
        { seq: 1, type: 'session', sessionId: 's1' },
        { seq: 2, type: 'text', text: 'ho' },
      ]),
      'GET /run/r1?after=2': [
        page([]),
        page([{ seq: 3, type: 'text', text: 'la' }, done(4)], true),
      ],
    })
    const events: AgentEvent[] = []
    const result = await runAgent({ ...ask, resume: 's0', onEvent: (e) => events.push(e) })
    expect(result).toEqual({ ok: true, reason: 'completed', sessionId: 's1' })
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4])
    expect(requests[0]).toEqual({
      method: 'POST',
      url: '/__campus/agent/run',
      body: { ...ask, resume: 's0' },
      token: 'tok',
    })
  })

  it('rejects with the code when it cannot start', async () => {
    bridge({ 'POST /run': refusal(409, 'run_in_progress') })
    const failure = await runAgent({ ...ask, onEvent: vi.fn() }).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(AgentError)
    expect(failure).toMatchObject({
      code: 'run_in_progress',
      message: agentErrorText('run_in_progress'),
    })
  })

  it('does not start when already aborted', async () => {
    const fetch = bridge({})
    const result = await runAgent({ ...ask, signal: AbortSignal.abort(), onEvent: vi.fn() })
    expect(result?.reason).toBe('cancelled')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('cancels on abort and ends when the server says so', async () => {
    const abort = new AbortController()
    bridge({
      'POST /run': { body: { runId: 'r1' } },
      'GET /run/r1?after=0': page([{ seq: 1, type: 'text', text: 'a' }]),
      'GET /run/r1?after=1': page([done(2, false, 'cancelled')], true),
      'POST /run/r1/cancel': { body: { ok: true } },
    })
    const onEvent = (e: AgentEvent) => {
      if (e.type === 'text') abort.abort()
    }
    const result = await runAgent({ ...ask, signal: abort.signal, onEvent })
    expect(result).toMatchObject({ ok: false, reason: 'cancelled' })
    expect(requests.filter((r) => r.url.endsWith('/cancel'))).toHaveLength(1)
  })

  it('asked again while the last one is stopping, it waits for it instead of failing', async () => {
    let stopped = false
    const seen: string[] = []
    let finish = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const path = url.replace('/__campus/agent', '')
        seen.push(path)
        const say = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status })
        if (path === '/run') {
          if (seen.filter((one) => one === '/run').length === 1) return say({ runId: 'r1' })
          return stopped ? say({ runId: 'r2' }) : say({ code: 'run_in_progress' }, 409)
        }
        if (path === '/run/r1/cancel') return say({ ok: true })
        if (path.startsWith('/run/r2')) return say({ events: [done(1)], done: true })
        await new Promise<void>((resolve) => (finish = resolve))
        return say({ events: [done(1, false, 'cancelled')], done: true })
      }),
    )
    const abort = new AbortController()
    const first = runAgent({ ...ask, signal: abort.signal, onEvent: vi.fn() })
    await vi.waitFor(() => expect(seen).toContain('/run/r1?after=0'))
    abort.abort()
    const second = runAgent({ ...ask, onEvent: vi.fn() })
    await Promise.resolve()
    expect(seen.filter((path) => path === '/run')).toHaveLength(1)
    stopped = true
    finish()
    expect(await first).toMatchObject({ reason: 'cancelled' })
    expect(await second).toMatchObject({ ok: true })
  })

  it('one that is going is not waited for: it says that it is busy', async () => {
    bridge({
      'POST /run': [{ body: { runId: 'r1' } }, refusal(409, 'run_in_progress')],
      'GET /run/r1?after=0': [page([]), page([]), page([done(1)], true)],
    })
    const first = runAgent({ ...ask, onEvent: vi.fn() })
    await expect(runAgent({ ...ask, onEvent: vi.fn() })).rejects.toMatchObject({
      code: 'run_in_progress',
    })
    await first
  })

  it('what a page that was reloaded left going is stopped first', async () => {
    sessionStorage.setItem('campus.run.v1', '/run/viejo')
    bridge({
      'POST /run/viejo/cancel': { body: { ok: true } },
      'POST /run': { body: { runId: 'r1' } },
      'GET /run/r1?after=0': page([done(1)], true),
    })
    await runAgent({ ...ask, onEvent: vi.fn() })
    expect(requests.map((r) => r.url.replace('/__campus/agent', ''))).toEqual([
      '/run/viejo/cancel',
      '/run',
      '/run/r1?after=0',
    ])
    expect(sessionStorage.getItem('campus.run.v1')).toBeNull()
  })

  it('stops the run when the listener breaks', async () => {
    bridge({
      'POST /run': { body: { runId: 'r1' } },
      'GET /run/r1?after=0': page([{ seq: 1, type: 'text', text: 'a' }]),
      'POST /run/r1/cancel': { body: { ok: true } },
    })
    const onEvent = () => {
      throw new Error('ui')
    }
    await expect(runAgent({ ...ask, onEvent })).rejects.toThrow('ui')
    expect(requests.at(-1)?.url).toBe('/__campus/agent/run/r1/cancel')
  })

  it('survives a dropped poll and gives up on a dead app', async () => {
    vi.useFakeTimers()
    bridge({
      'POST /run': { body: { runId: 'r1' } },
      'GET /run/r1?after=0': ['offline', 'offline', page([done(1)], true)],
    })
    const back = runAgent({ ...ask, onEvent: vi.fn() })
    await vi.runAllTimersAsync()
    expect(await back).toMatchObject({ ok: true })

    bridge({ 'POST /run': { body: { runId: 'r1' } }, 'GET /run/r1?after=0': 'offline' })
    const gone = runAgent({ ...ask, onEvent: vi.fn() }).catch((e: unknown) => e)
    await vi.runAllTimersAsync()
    expect(await gone).toMatchObject({ code: 'shutdown' })
  })
})

describe('dictation', () => {
  it('starts in es-AR, reports, and stops', async () => {
    const events: DictationEvent[] = []
    let finish = () => {}
    const finished = new Promise<void>((resolve) => (finish = resolve))
    bridge({
      'POST /dictation/start': { body: { id: 'd1' } },
      'GET /dictation/d1?after=0': page([{ seq: 3, type: 'level', level: 0.4 }]),
      'GET /dictation/d1?after=3': page(
        [{ seq: 4, type: 'final', text: 'hola' }, done(5)],
        true,
      ),
      'POST /dictation/d1/stop': { body: { ok: true } },
    })
    const dictation = await startDictation({
      engine: 'local',
      onEvent: (e) => {
        events.push(e)
        if (e.type === 'done') finish()
      },
    })
    await dictation?.stop()
    await finished
    expect(requests[0]?.body).toEqual({ engine: 'local', locale: 'es-AR' })
    expect(requests.some((r) => r.url.endsWith('/d1/stop'))).toBe(true)
    expect(events.map((e) => e.type)).toEqual(['level', 'final', 'done'])
  })

  it('always ends with done, also when Campus went away', async () => {
    bridge({
      'POST /dictation/start': { body: { id: 'd1' } },
      'GET /dictation/d1?after=0': refusal(404, 'unknown_run'),
      'POST /dictation/d1/cancel': { body: { ok: true } },
    })
    const events: DictationEvent[] = []
    await startDictation({ engine: 'groq', onEvent: (e) => events.push(e) })
    await vi.waitFor(() => expect(events.map((e) => e.type)).toEqual(['error', 'done']))
  })
})

describe('the Groq key', () => {
  it('goes in the body, never in the address', async () => {
    bridge({
      'PUT /groq-key': { body: { ok: true } },
      'DELETE /groq-key': { body: { ok: true } },
    })
    expect(await saveGroqKey('gsk_12345678')).toBe(true)
    expect(await deleteGroqKey()).toBe(true)
    expect(requests.map((r) => r.url)).toEqual([
      '/__campus/agent/groq-key',
      '/__campus/agent/groq-key',
    ])
    expect(requests[0]?.body).toEqual({ key: 'gsk_12345678' })
  })

  it('says when the Keychain refused', async () => {
    bridge({ 'PUT /groq-key': refusal(500, 'keychain_failed') })
    await expect(saveGroqKey('gsk_12345678')).rejects.toMatchObject({ code: 'keychain_failed' })
  })
})
