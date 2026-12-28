/**
 * What can go wrong talking to whoever answers, in words a student can act on.
 *
 * The raw API message is never shown and never logged: it is in English, it is
 * not actionable, and nothing about the key belongs anywhere but the request.
 */

export type AssistantErrorKind =
  | 'invalid_key'
  | 'permission'
  | 'billing'
  | 'not_found'
  | 'rate_limit'
  | 'overloaded'
  | 'server'
  | 'bad_request'
  | 'too_long'
  | 'network'
  | 'cut'
  | 'aborted'
  | 'refusal'

/** `who`: the company that was asked, by its name. */
const MESSAGES: Record<AssistantErrorKind, (who: string) => string> = {
  invalid_key: (who) => `La clave de ${who} no es válida o fue revocada. Revisala en Agentes.`,
  permission: () => 'Tu clave no tiene permiso para usar este modelo. Elegí otro en Agentes.',
  billing: (who) =>
    `Tu cuenta de ${who} no tiene crédito. Cargalo en su página y probá de nuevo.`,
  not_found: () => 'Ese modelo no está disponible para tu clave. Elegí otro en Agentes.',
  rate_limit: () => 'Hiciste muchas consultas seguidas. Esperá un momento y probá de nuevo.',
  overloaded: (who) => `${who} está saturado en este momento. Probá de nuevo en unos minutos.`,
  server: (who) => `${who} tuvo un problema al responder. Probá de nuevo en un rato.`,
  bad_request: () =>
    'No se pudo procesar la consulta. Probá reformularla o empezá una conversación nueva.',
  too_long: () =>
    'Es demasiado para este modelo. Empezá una conversación nueva o elegí otro en Agentes.',
  network: (who) => `No hay conexión con ${who}. Revisá tu internet y probá de nuevo.`,
  cut: (who) => `La respuesta de ${who} llegó incompleta. Probá de nuevo.`,
  aborted: () => 'Frenaste la respuesta.',
  refusal: () => 'El modelo no quiso responder eso. Probá preguntarlo de otra forma.',
}

export function friendlyMessage(kind: AssistantErrorKind, who = 'Anthropic'): string {
  return MESSAGES[kind](who)
}

export class AssistantError extends Error {
  readonly kind: AssistantErrorKind
  readonly status: number | null

  constructor(
    kind: AssistantErrorKind,
    { status = null, who }: { status?: number | null; who?: string } = {},
  ) {
    super(friendlyMessage(kind, who))
    this.name = 'AssistantError'
    this.kind = kind
    this.status = status
  }
}

/** The API's own error `type`, which also arrives mid-stream without a status. */
export function kindFromErrorType(type: string | undefined): AssistantErrorKind | null {
  switch (type) {
    case 'authentication_error':
    case 'invalid_api_key':
    case 'API_KEY_INVALID':
      return 'invalid_key'
    case 'permission_error':
    case 'PERMISSION_DENIED':
      return 'permission'
    case 'billing_error':
    case 'insufficient_quota':
      return 'billing'
    case 'not_found_error':
    case 'model_not_found':
      return 'not_found'
    case 'rate_limit_error':
    case 'rate_limit_exceeded':
    case 'RESOURCE_EXHAUSTED':
      return 'rate_limit'
    case 'overloaded_error':
    case 'UNAVAILABLE':
      return 'overloaded'
    case 'api_error':
    case 'timeout_error':
    case 'server_error':
      return 'server'
    case 'request_too_large':
    case 'context_length_exceeded':
      return 'too_long'
    case 'invalid_request_error':
      return 'bad_request'
    default:
      return null
  }
}

export function kindFromStatus(status: number, type?: string): AssistantErrorKind {
  // Before the name: Groq calls it a limit, and waiting does not make it any smaller.
  if (status === 413) return 'too_long'
  const byType = kindFromErrorType(type)
  if (byType) return byType
  if (status === 401) return 'invalid_key'
  if (status === 402) return 'billing'
  if (status === 403) return 'permission'
  if (status === 404) return 'not_found'
  if (status === 408) return 'server'
  if (status === 429) return 'rate_limit'
  if (status === 529) return 'overloaded'
  if (status >= 500) return 'server'
  return 'bad_request'
}

/**
 * Some give the reason only in the sentence: Anthropic says "no credit" as a bad request,
 * and xAI a wrong key. It is read here to tell which it was, and goes no further.
 */
function kindFromSentence(sentence: string, kind: AssistantErrorKind) {
  // "Your API key does not have permission" is a good key.
  if (kind === 'bad_request' && /api key/i.test(sentence)) return 'invalid_key'
  if (/\bcredits?\b/i.test(sentence)) return 'billing'
  return null
}

/** What a body with an error means. `status`: the answer's own, or 200 in mid-stream. */
export function kindOfFailure(status: number, body: unknown): AssistantErrorKind {
  const { type, code, sentence } = readFailure(body)
  const kind = kindFromStatus(status === 200 ? (code ?? 500) : status, type)
  // Only where the rest left it open: a limit reached also talks about credits.
  return kind === 'bad_request' || kind === 'permission'
    ? (kindFromSentence(sentence, kind) ?? kind)
    : kind
}

/** Read the error of a failed response without trusting its shape. */
export async function errorFromResponse(
  response: Response,
  who?: string,
): Promise<AssistantError> {
  // Not JSON: the status decides.
  const body: unknown = await response.json().catch(() => null)
  const { status } = response
  return new AssistantError(kindOfFailure(status, body), { status, who })
}

const field = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined

/**
 * `type` is the name the company gives the error, the most specific one Campus knows:
 * `code` (OpenAI and those who copied it), `status` and `details[].reason` (Google, which
 * also wraps it all in a list) or `type` (Anthropic). `code` is the one that is a number.
 */
function readFailure(body: unknown): { type?: string; code?: number; sentence: string } {
  const whole: unknown = Array.isArray(body) ? body[0] : body
  const error = field(whole, 'error')
  const code = field(error, 'code')
  const sentence = typeof error === 'string' ? error : field(error, 'message')
  const details = field(error, 'details')
  const reasons = Array.isArray(details) ? details.map((d) => field(d, 'reason')) : []
  const names = [...reasons, ...['code', 'type', 'status'].map((name) => field(error, name))]
  const known = names.filter((name): name is string => typeof name === 'string')
  return {
    type: known.find((name) => kindFromErrorType(name) !== null) ?? known[0],
    code: typeof code === 'number' && code >= 400 ? code : undefined,
    sentence: typeof sentence === 'string' ? sentence : '',
  }
}

/** Anything thrown by a request, as an AssistantError. `cut`: it had begun to answer. */
export function toAssistantError(
  error: unknown,
  signal?: AbortSignal,
  who?: string,
  otherwise: 'network' | 'cut' = 'network',
): AssistantError {
  if (error instanceof AssistantError) return error
  // Nobody stopped it: it took too long.
  const { reason } = (signal ?? {}) as { reason?: unknown }
  if (reason instanceof DOMException && reason.name === 'TimeoutError')
    return new AssistantError('network', { who })
  if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
    return new AssistantError('aborted')
  }
  return new AssistantError(otherwise, { who })
}
