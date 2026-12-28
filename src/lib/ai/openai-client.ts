import {
  isTextBlock,
  type MessageParam,
  type OpaqueBlock,
  type ResponseBlock,
  type StreamRequest,
  type StreamResult,
  type ToolUseBlock,
} from './anthropic-client'
import { AssistantError, errorFromResponse, kindOfFailure, toAssistantError } from './errors'
import type { Provider } from './providers'
import { readSse } from './sse'

/**
 * Everyone who is not Anthropic, in the two dialects OpenAI wrote: `responses` for its
 * own models and `chat` for all the others.
 *
 * What comes back is told as the same blocks the Anthropic client gives, so the rest of
 * the assistant does not know who answered. Next to them goes a `native` block with the
 * turn exactly as it arrived: that is what is sent back, because the reasoning and the
 * signatures in it must return untouched.
 */

type Json = Record<string, unknown>
const asObject = (value: unknown): Json | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null
const asText = (value: unknown): string => (typeof value === 'string' ? value : '')

interface NativeBlock extends OpaqueBlock {
  type: 'native'
  value: unknown
}
const nativeOf = (blocks: readonly ResponseBlock[]): unknown =>
  (blocks.find((block) => block.type === 'native') as NativeBlock | undefined)?.value

const textOf = (blocks: readonly ResponseBlock[]) =>
  blocks
    .filter(isTextBlock)
    .map((block) => block.text)
    .join('')

// --- What is sent ----------------------------------------------------------------

function chatMessages(system: string, messages: readonly MessageParam[]): Json[] {
  const out: Json[] = [{ role: 'system', content: system }]
  for (const message of messages) {
    if (message.role === 'assistant') {
      const native = nativeOf(message.content)
      out.push(
        native ? (native as Json) : { role: 'assistant', content: textOf(message.content) },
      )
    } else if (typeof message.content === 'string') {
      out.push({ role: 'user', content: message.content })
    } else {
      for (const result of message.content)
        out.push({ role: 'tool', tool_call_id: result.tool_use_id, content: result.content })
    }
  }
  return out
}

function responsesInput(messages: readonly MessageParam[]): unknown[] {
  return messages.flatMap((message): unknown[] => {
    if (message.role === 'assistant') {
      const native = nativeOf(message.content)
      return Array.isArray(native)
        ? native
        : [{ role: 'assistant', content: textOf(message.content) }]
    }
    if (typeof message.content === 'string') return [{ role: 'user', content: message.content }]
    return message.content.map((result) => ({
      type: 'function_call_output',
      call_id: result.tool_use_id,
      output: result.content,
    }))
  })
}

export function buildOpenAiBody(provider: Provider, request: StreamRequest): Json {
  const { model, system, messages, tools = [], low, maxTokens = 8000 } = request
  if (provider.wire === 'responses')
    return {
      model,
      stream: true,
      // Nothing of the student's stays there: the conversation travels each time.
      store: false,
      include: ['reasoning.encrypted_content'],
      instructions: system,
      input: responsesInput(messages),
      max_output_tokens: maxTokens,
      ...(low ? { reasoning: { effort: 'low' } } : {}),
      ...(tools.length > 0
        ? {
            tools: tools.map(({ name, description, input_schema: parameters }) => ({
              type: 'function',
              name,
              description,
              parameters,
              strict: false,
            })),
          }
        : {}),
    }
  return {
    model,
    stream: true,
    messages: chatMessages(system, messages),
    ...(low
      ? provider.id === 'openrouter'
        ? { reasoning: { effort: 'low' } }
        : { reasoning_effort: 'low' }
      : {}),
    // Groq stops at 1024 unless told; the others do not need it said.
    ...(provider.id === 'groq' ? { max_completion_tokens: maxTokens } : {}),
    ...(tools.length > 0
      ? {
          tools: tools.map(({ name, description, input_schema: parameters }) => ({
            type: 'function',
            function: { name, description, parameters },
          })),
        }
      : {}),
  }
}

// --- What comes back ---------------------------------------------------------------

interface Assembler {
  apply: (payload: unknown) => void
  result: () => StreamResult
}

function finish(
  text: string,
  calls: { id: string; name: string; args: string }[],
  native: unknown,
  stopReason: string | null,
): StreamResult {
  const invalidToolUseIds: string[] = []
  const uses = calls.map(({ id, name, args }): ToolUseBlock => {
    try {
      return {
        type: 'tool_use',
        id,
        name,
        input: args.trim() === '' ? {} : (JSON.parse(args) as unknown),
      }
    } catch {
      invalidToolUseIds.push(id)
      return { type: 'tool_use', id, name, input: {} }
    }
  })
  return {
    content: [
      { type: 'native', value: native },
      ...(text ? [{ type: 'text' as const, text }] : []),
      ...uses,
    ],
    stopReason,
    invalidToolUseIds,
  }
}

/** Streamed text: a string, or (Mistral) a list where the thinking comes apart. */
function visible(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map(asObject)
    .map((piece) => (piece?.type === 'text' ? asText(piece.text) : ''))
    .join('')
}

/**
 * Pieces with the same `index` are one: strings add up, everything else is replaced.
 * Unless the piece brings another id: Google numbers two calls at once the same.
 */
function mergeByIndex(into: Json[], pieces: unknown, whole: readonly string[]) {
  if (!Array.isArray(pieces)) return
  for (const piece of pieces.map(asObject)) {
    if (!piece) continue
    const { index, ...fields } = piece
    let at = typeof index === 'number' ? index : into.length
    const id = asText(into[at]?.id)
    if (id && asText(fields.id) && id !== fields.id) at = into.length
    into[at] = mergeFields(into[at] ?? {}, fields, whole)
  }
}
function mergeFields(before: Json, change: Json, whole: readonly string[]): Json {
  const out = { ...before }
  for (const [name, value] of Object.entries(change)) {
    const inner = asObject(value)
    if (inner) out[name] = mergeFields(asObject(out[name]) ?? {}, inner, whole)
    else if (typeof value === 'string' && !whole.includes(name))
      out[name] = asText(out[name]) + value
    else if (value !== null && value !== undefined) out[name] = value
  }
  return out
}
/** Said once, or repeated whole on every piece. */
const WHOLE = ['id', 'type', 'name', 'format', 'signature', 'thought_signature']

export function createChatAssembler(
  provider: Provider,
  onText?: (delta: string) => void,
): Assembler {
  let text = ''
  let reasoning = ''
  const details: Json[] = []
  const calls: Json[] = []
  let ended: string | null = null
  return {
    apply(payload) {
      const event = asObject(payload)
      if (event?.error)
        throw new AssistantError(kindOfFailure(200, event), { who: provider.name })
      const choice = asObject(Array.isArray(event?.choices) ? event.choices[0] : null)
      if (!choice) return
      const delta = asObject(choice.delta)
      if (delta) {
        const piece = visible(delta.content)
        if (piece) {
          text += piece
          onText?.(piece)
        }
        reasoning += asText(delta.reasoning_content)
        mergeByIndex(details, delta.reasoning_details, WHOLE)
        mergeByIndex(calls, delta.tool_calls, WHOLE)
      }
      if (typeof choice.finish_reason === 'string') ended = choice.finish_reason
    },
    result() {
      const made = calls.filter(Boolean).map((call, i) => {
        const { name, arguments: args } = asObject(call.function) ?? {}
        return {
          // Some leave it out: the answer to the call needs one to point at.
          raw: { ...call, id: asText(call.id) || `call_${i}`, type: 'function' } as Json,
          name: asText(name),
          args: asText(args),
        }
      })
      const native: Json = {
        role: 'assistant',
        content: text,
        ...(provider.echo === 'reasoning_content' ? { reasoning_content: reasoning } : {}),
        ...(provider.echo === 'reasoning_details' && details.length > 0
          ? { reasoning_details: details.filter(Boolean) }
          : {}),
        ...(made.length > 0 ? { tool_calls: made.map((call) => call.raw) } : {}),
      }
      const stopReason =
        ended === 'length'
          ? 'max_tokens'
          : ended === 'content_filter'
            ? 'refusal'
            : made.length > 0
              ? 'tool_use'
              : ended
                ? 'end_turn'
                : null
      return finish(
        text,
        made.map(({ raw, name, args }) => ({ id: raw.id as string, name, args })),
        native,
        stopReason,
      )
    },
  }
}

export function createResponsesAssembler(
  provider: Provider,
  onText?: (delta: string) => void,
): Assembler {
  let text = ''
  let refused = false
  let stopReason: string | null = null
  const items: Json[] = []
  return {
    apply(payload) {
      const event = asObject(payload)
      if (!event) return
      const response = asObject(event.response)
      switch (event.type) {
        case 'response.output_text.delta':
          text += asText(event.delta)
          onText?.(asText(event.delta))
          return
        case 'response.refusal.delta':
          refused = true
          return
        case 'response.output_item.done': {
          const item = asObject(event.item)
          if (item) items.push(item)
          return
        }
        case 'response.completed':
          stopReason = 'end_turn'
          return
        case 'response.incomplete':
          stopReason =
            asObject(response?.incomplete_details)?.reason === 'content_filter'
              ? 'refusal'
              : 'max_tokens'
          return
        case 'response.failed':
        case 'error': {
          const error = response?.error ?? event.error ?? { code: event.code }
          throw new AssistantError(kindOfFailure(200, { error }), { who: provider.name })
        }
      }
    },
    result() {
      const calls = items
        .filter((item) => item.type === 'function_call')
        .map((item) => ({
          id: asText(item.call_id),
          name: asText(item.name),
          args: asText(item.arguments),
        }))
      const end = refused
        ? 'refusal'
        : stopReason === 'end_turn' && calls.length > 0
          ? 'tool_use'
          : stopReason
      return finish(text, calls, items, end)
    },
  }
}

// --- Requests ------------------------------------------------------------------------

export async function streamOpenAi(
  provider: Provider,
  request: StreamRequest,
): Promise<StreamResult> {
  const { signal, apiKey, onText } = request
  const who = provider.name
  const doFetch = request.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const path = provider.wire === 'responses' ? '/responses' : '/chat/completions'
  let response: Response
  try {
    response = await doFetch(`${provider.api}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(buildOpenAiBody(provider, request)),
      signal,
    })
  } catch (error) {
    throw toAssistantError(error, signal, who)
  }
  if (!response.ok) throw await errorFromResponse(response, who)
  if (!response.body) throw new AssistantError('server', { status: response.status, who })

  const assembler =
    provider.wire === 'responses'
      ? createResponsesAssembler(provider, onText)
      : createChatAssembler(provider, onText)
  try {
    for await (const { data } of readSse(response.body)) {
      if (!data || data === '[DONE]') continue
      let payload: unknown
      try {
        payload = JSON.parse(data)
      } catch {
        continue
      }
      assembler.apply(payload)
    }
  } catch (error) {
    throw toAssistantError(error, signal, who, 'cut')
  }
  const result = assembler.result()
  // Cut before its end: half an answer is not an answer, and its calls are not run.
  if (result.stopReason === null) throw new AssistantError('cut', { who })
  return result
}

/** Is this key good? Asks for something free that needs it. */
export async function checkOpenAiKey(
  provider: Provider,
  apiKey: string,
  { signal, fetchImpl }: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<void> {
  const doFetch = fetchImpl ?? globalThis.fetch.bind(globalThis)
  let response: Response
  try {
    response = await doFetch(`${provider.api}${provider.check}`, {
      headers: { authorization: `Bearer ${apiKey}` },
      signal,
    })
  } catch (error) {
    throw toAssistantError(error, signal, provider.name)
  }
  if (!response.ok) throw await errorFromResponse(response, provider.name)
}
