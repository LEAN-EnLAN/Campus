/**
 * The page's side of `/__campus/agent`: the student's own Claude Code and Codex
 * over the opened vault, and dictation. Contract: docs/desktop/AGENTES.md.
 *
 * Only the desktop app and `campus-serve` have the bridge. Anywhere else (the
 * web, `pnpm dev`) the entry points answer `null`: not an error, just not there.
 */

export type AgentName = 'claude' | 'codex'
export type DictationEngine = 'local' | 'groq'

export interface AgentStatus {
  agents: Record<AgentName, { available: boolean; version: string | null }>
  dictation: {
    /** `reason` is a code; `agentErrorText` has the sentence. */
    local: { available: boolean; reason: string | null }
    groq: { available: boolean; hasKey: boolean; reason: string | null }
  }
}

/** Why a job ended. Only `completed` is a success. */
export type EndReason =
  'completed' | 'failed' | 'cancelled' | 'timeout' | 'output_limit' | 'abandoned' | 'shutdown'

export interface DoneEvent {
  seq: number
  type: 'done'
  ok: boolean
  reason: EndReason
}

export interface ErrorEvent {
  seq: number
  type: 'error'
  code: string
  /** What the CLI itself said, in its own language. Often empty. */
  message?: string
}

export type AgentEvent =
  /** The next piece of the answer: append it. */
  | { seq: number; type: 'text'; text: string }
  /** `detail` is the file, the pattern or the command. Never what it returned. */
  | { seq: number; type: 'tool'; name: string; detail: string }
  /** Pass `sessionId` as `resume` to go on with this conversation. */
  | { seq: number; type: 'session'; sessionId: string }
  | ErrorEvent
  | DoneEvent

export type DictationEvent =
  /** The Mac is downloading Apple's speech model (once). Not recording yet. */
  | { seq: number; type: 'preparing' }
  | { seq: number; type: 'level'; level: number }
  /** Everything heard so far: replaces the previous partial. */
  | { seq: number; type: 'partial'; text: string }
  /** The whole transcript. Empty when nothing was said. */
  | { seq: number; type: 'final'; text: string }
  | ErrorEvent
  | DoneEvent

export interface RunOptions {
  agent: AgentName
  /** The id `openVaultSession` returned. Never a path. */
  vault: string
  prompt: string
  resume?: string
  signal?: AbortSignal
  onEvent: (event: AgentEvent) => void
}

export interface RunResult {
  ok: boolean
  reason: EndReason
  sessionId: string | null
}

export interface Dictation {
  /** Stop listening and transcribe: `final` and `done` still arrive. */
  stop: () => Promise<void>
  /** Drop the recording. The microphone is free when this resolves. */
  cancel: () => Promise<void>
}

const TEXT: Record<string, string> = {
  agent_unavailable: 'No encontramos ese programa en esta computadora.',
  run_in_progress: 'Ya hay una consulta en curso en esta carpeta.',
  prompt_too_long: 'La consulta es demasiado larga.',
  not_logged_in: 'Iniciá sesión en ese programa desde la Terminal y volvé a probar.',
  agent_failed: 'El programa terminó con un error.',
  timeout: 'Tardó demasiado y lo detuvimos.',
  output_limit: 'La respuesta era demasiado larga y la cortamos.',
  abandoned: 'Se detuvo porque la ventana dejó de escuchar.',
  shutdown: 'Campus se cerró.',
  closing: 'Campus se está cerrando.',
  unknown_vault: 'Volvé a abrir la carpeta y probá de nuevo.',
  root_unreadable: 'No podemos leer la carpeta. Volvé a abrirla.',
  unknown_run: 'Esa consulta ya no está disponible.',
  dictation_in_progress: 'Ya hay un dictado en curso.',
  dictation_unavailable: 'Esta versión de Campus no puede dictar.',
  helper_missing: 'Esta versión de Campus no puede dictar.',
  helper_failed: 'No pudimos iniciar el dictado.',
  unsupported_system: 'El dictado funciona solo en Mac.',
  dictation_failed: 'El dictado falló. Probá de nuevo.',
  macos_too_old: 'El dictado en esta Mac necesita macOS 26 o posterior.',
  locale_unsupported: 'Esta Mac no reconoce español sin conexión.',
  model_unavailable: 'No pudimos descargar el modelo de voz de Apple.',
  recognition_failed: 'No pudimos reconocer lo que dictaste.',
  microphone_denied:
    'Campus no tiene permiso para usar el micrófono. Activalo en Ajustes del Sistema › Privacidad y seguridad › Micrófono.',
  no_microphone: 'No encontramos un micrófono.',
  no_key: 'Falta la clave de Groq.',
  keychain_failed: 'El Llavero no guardó el cambio.',
  groq_unauthorized: 'Groq rechazó la clave.',
  groq_rate_limited: 'Llegaste al límite de Groq. Probá en un rato.',
  groq_too_large: 'El dictado es demasiado largo para Groq.',
  groq_offline: 'No pudimos conectarnos con Groq.',
  groq_failed: 'Groq no pudo transcribir el dictado.',
  bad_request: 'El pedido no es válido.',
}

/** A sentence for the student, for any code this API sends. */
export const agentErrorText = (code: string): string =>
  TEXT[code] ?? 'Algo falló. Probá de nuevo.'

export class AgentError extends Error {
  readonly code: string

  constructor(code: string) {
    super(agentErrorText(code))
    this.name = 'AgentError'
    this.code = code
  }
}

interface Answer {
  status: number
  body: Record<string, unknown>
}

/** One request. `null` when whoever answered is not the bridge. */
async function call(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  payload?: unknown,
): Promise<Answer | null> {
  const token = typeof window === 'undefined' ? undefined : window.__CAMPUS_VAULT_TOKEN__
  if (!token) return null
  try {
    const response = await fetch(`/__campus/agent${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-campus-capability': token },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    })
    // A static host or the dev server answers with a page.
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null) return null
    return { status: response.status, body: body as Record<string, unknown> }
  } catch {
    return null
  }
}

/** The body, or the refusal as an `AgentError`. */
function accepted(answer: Answer): Record<string, unknown> {
  if (answer.status === 200) return answer.body
  throw new AgentError(typeof answer.body.code === 'string' ? answer.body.code : 'unknown')
}

const RETRY_MS = 400

/** Read a job to its end, in order. Survives a dropped request, not a dead app. */
async function follow<E extends { seq: number; type: string }>(
  job: string,
  onEvent: (event: E | DoneEvent) => void,
): Promise<DoneEvent> {
  let after = 0
  let misses = 0
  for (;;) {
    const answer = await call('GET', `${job}?after=${after}`)
    if (!answer) {
      if (++misses > 3) throw new AgentError('shutdown')
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
      continue
    }
    misses = 0
    const { events, done } = accepted(answer) as { events: (E | DoneEvent)[]; done: boolean }
    for (const event of events) {
      after = event.seq
      onEvent(event)
      if (event.type === 'done') return event as DoneEvent
    }
    if (done) return { seq: after, type: 'done', ok: false, reason: 'failed' }
  }
}

/** What this computer can do, or `null` where there is no bridge. */
export async function agentStatus(): Promise<AgentStatus | null> {
  const answer = await call('GET', '/status')
  return answer?.status === 200 && 'agents' in answer.body
    ? (answer.body as unknown as AgentStatus)
    : null
}

/**
 * Ask, and hear the answer through `onEvent`. Resolves when the run ends, also
 * when it ends badly (the reason is in the result); rejects with `AgentError`
 * only if it could not start or Campus went away. Call it from a click.
 */
export async function runAgent({
  signal,
  onEvent,
  ...request
}: RunOptions): Promise<RunResult | null> {
  const ended = { ok: false, reason: 'cancelled', sessionId: null } as const
  if (signal?.aborted) return ended
  const answer = await call('POST', '/run', request)
  if (!answer) return null
  const job = `/run/${String(accepted(answer).runId)}`

  // The poll in flight then answers with the end, so there is one way out.
  const cancel = () => void call('POST', `${job}/cancel`)
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  let sessionId: string | null = null
  try {
    const done = await follow<AgentEvent>(job, (event) => {
      if (event.type === 'session') sessionId = event.sessionId
      onEvent(event)
    })
    return { ok: done.ok, reason: done.reason, sessionId }
  } catch (cause) {
    // Nobody is listening any more (`onEvent` threw, say): do not keep spending.
    cancel()
    throw cause
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

/**
 * Open the microphone. The first time, macOS asks the student for permission.
 * Everything after the start arrives through `onEvent`, ending with `done`.
 */
export async function startDictation(options: {
  engine: DictationEngine
  locale?: string
  onEvent: (event: DictationEvent) => void
}): Promise<Dictation | null> {
  const { engine, locale = 'es-AR', onEvent } = options
  const answer = await call('POST', '/dictation/start', { engine, locale })
  if (!answer) return null
  const job = `/dictation/${String(accepted(answer).id)}`
  const cancel = async () => {
    await call('POST', `${job}/cancel`)
  }
  void follow<DictationEvent>(job, onEvent).catch((cause: unknown) => {
    void cancel()
    if (!(cause instanceof AgentError)) throw cause
    onEvent({ seq: Infinity, type: 'error', code: cause.code })
    onEvent({ seq: Infinity, type: 'done', ok: false, reason: 'failed' })
  })
  return {
    stop: async () => {
      await call('POST', `${job}/stop`)
    },
    cancel,
  }
}

/** Keep the Groq key in the Keychain. `null` where there is no bridge. */
export async function saveGroqKey(key: string): Promise<true | null> {
  const answer = await call('PUT', '/groq-key', { key })
  return answer && accepted(answer) ? true : null
}

export async function deleteGroqKey(): Promise<true | null> {
  const answer = await call('DELETE', '/groq-key')
  return answer && accepted(answer) ? true : null
}
