import {
  isTextBlock,
  isToolUseBlock,
  type MessageParam,
  type ToolResultBlock,
} from '@/lib/ai/anthropic-client'
import { streamFrom } from '@/lib/ai/client'
import { AssistantError } from '@/lib/ai/errors'
import { PROVIDERS } from '@/lib/ai/providers'

import { buildContextHeader, type AssistantData } from './context'
import type { AssistantSettings } from './storage'
import { howToDraw } from '@/features/pieces/teach'

import { ASSISTANT_TOOLS, dispatchTool, SYSTEM_PROMPT, type ItemProposal } from './tools'

/** A runaway tool loop costs the student money; a real answer needs 1–3 rounds. */
export const MAX_TOOL_ROUNDS = 6

export interface TurnCallbacks {
  onText?: (delta: string) => void
  onProposal?: (proposal: ItemProposal) => void
  /** It reached the longest answer it can give: what it said stops there. */
  onTooLong?: () => void
}

const CONTEXT = /<contexto>[\s\S]*<\/contexto>/

/**
 * What Campus knows goes with the question, the first time and whenever it changed.
 * Never in the system prompt: a conversation already had is sent back as it was, and
 * the newest models refuse one whose beginning was rewritten.
 */
export function withContext(
  history: readonly MessageParam[],
  question: string,
  data: AssistantData,
): string {
  const now = `<contexto>\n${buildContextHeader(data)}\n</contexto>`
  const told = history
    .map(({ content }) => (typeof content === 'string' ? CONTEXT.exec(content)?.[0] : null))
    .filter(Boolean)
    .at(-1)
  return told === now ? question : `${now}\n\n${question}`
}

/**
 * The conversation for someone who was not in it: what was said, without the tool calls
 * and the reasoning, which only mean something to the model that wrote them.
 */
export function justTheWords(history: readonly MessageParam[]): MessageParam[] {
  return history.flatMap((message): MessageParam[] => {
    if (typeof message.content === 'string') return [message]
    if (message.role === 'user') return []
    const text = message.content.filter(isTextBlock)
    return text.length > 0 ? [{ role: 'assistant', content: text }] : []
  })
}

/**
 * One student question → the assistant's answer, running tools as asked.
 *
 * Returns the conversation with this turn appended (assistant turns verbatim,
 * thinking blocks included, as the API requires). Throws `AssistantError`; the
 * caller keeps its previous history so a failed turn leaves no half-answer.
 */
export async function runAssistantTurn({
  settings,
  history,
  question,
  data,
  signal,
  fetchImpl,
  callbacks = {},
}: {
  settings: AssistantSettings
  history: readonly MessageParam[]
  question: string
  data: AssistantData
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  callbacks?: TurnCallbacks
}): Promise<MessageParam[]> {
  const messages: MessageParam[] = [
    ...history,
    { role: 'user', content: withContext(history, question, data) },
  ]
  const who = PROVIDERS[settings.provider].name
  // The same words every time, or nothing said before could be reused.
  const system = SYSTEM_PROMPT + (await howToDraw('all'))

  let wroteText = false
  let proposed = false
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let separated = !wroteText
    const response = await streamFrom(settings.provider, {
      apiKey: settings.apiKey,
      model: settings.model,
      low: settings.low,
      system,
      messages,
      tools: ASSISTANT_TOOLS,
      signal,
      fetchImpl,
      onText: (delta) => {
        // Text from a later round starts a new paragraph, not mid-sentence.
        if (!separated) {
          callbacks.onText?.('\n\n')
          separated = true
        }
        wroteText = true
        callbacks.onText?.(delta)
      },
    })
    if (response.stopReason === 'refusal') throw new AssistantError('refusal')

    const calls = response.content.filter(isToolUseBlock)
    // A tool input cut off by max_tokens can still look valid: never run it.
    if (response.stopReason === 'max_tokens' && calls.length > 0) {
      throw new AssistantError('bad_request', { who })
    }
    const ended = response.stopReason !== 'tool_use' || calls.length === 0
    if (ended && !wroteText && !proposed) throw new AssistantError('cut', { who })
    messages.push({
      role: 'assistant',
      // After a card some say nothing more, and an empty turn cannot be sent back.
      content:
        response.content.length > 0 ? response.content : [{ type: 'text', text: 'Listo.' }],
    })
    if (ended) {
      if (response.stopReason === 'max_tokens') callbacks.onTooLong?.()
      return messages
    }

    const results: ToolResultBlock[] = calls.map((call) => {
      const outcome = dispatchTool(call, data, {
        invalidJson: response.invalidToolUseIds.includes(call.id),
      })
      if (outcome.proposal) {
        proposed = true
        callbacks.onProposal?.(outcome.proposal)
      }
      return outcome.result
    })
    // Every result of a round goes back in ONE user message.
    messages.push({ role: 'user', content: results })
  }
  throw new AssistantError('bad_request', { who })
}
