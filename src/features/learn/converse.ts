import { AgentError, agentErrorText, runAgent, type AgentName } from '@/lib/agent/client'
import { isTextBlock, type MessageParam } from '@/lib/ai/anthropic-client'
import { streamFrom } from '@/lib/ai/client'
import { AssistantError, toAssistantError } from '@/lib/ai/errors'
import { PROVIDERS } from '@/lib/ai/providers'
import type { AssistantSettings } from '@/features/assistant/storage'

/** Whoever answers: a program of the student's own, or a company with their key. */
export type Model =
  | {
      kind: 'agent'
      agent: AgentName
      model?: string
      vault: string
      /** It goes out to look, and cannot open the folder. */
      web?: boolean
    }
  | { kind: 'key'; settings: AssistantSettings }

/** What was said so far, kept the way each one remembers. */
export interface Thread {
  history: MessageParam[]
  session: string | null
}
export const NEW_THREAD: Thread = { history: [], session: null }

/**
 * One turn with whoever answers. Resolves with everything it said; throws an `Error`
 * with a sentence for the student. After an abort, what it does is nobody's business:
 * check the signal.
 */
export async function converse(
  who: Model,
  thread: Thread,
  {
    system,
    message,
    signal,
    onText,
    onLooking,
  }: {
    system: string
    message: string
    signal: AbortSignal
    onText?: (text: string) => void
    /** What it is looking at right now: a file, a search. */
    onLooking?: (what: string) => void
  },
): Promise<{ text: string; thread: Thread }> {
  let text = ''
  const hear = (piece: string) => {
    if (signal.aborted) return
    text += piece
    onText?.(piece)
  }
  if (who.kind === 'agent') {
    let failure: string | null = null
    const result = await runAgent({
      agent: who.agent,
      vault: who.vault,
      prompt: thread.session ? message : `${system}\n\n---\n\n${message}`,
      ...(who.model ? { model: who.model } : {}),
      ...(who.web ? { web: true } : {}),
      ...(thread.session ? { resume: thread.session } : {}),
      signal,
      onEvent: (event) => {
        if (event.type === 'text') hear(event.text)
        else if (event.type === 'tool') onLooking?.(event.detail || event.name)
        else if (event.type === 'error') failure = agentErrorText(event.code)
      },
    }).catch((cause: unknown) => {
      throw cause instanceof AgentError ? cause : new Error(agentErrorText(''))
    })
    if (!result?.ok && !signal.aborted) throw new Error(failure ?? agentErrorText(''))
    return { text, thread: { ...thread, session: result?.sessionId ?? thread.session } }
  }
  const { settings } = who
  const messages: MessageParam[] = [...thread.history, { role: 'user', content: message }]
  try {
    const answer = await streamFrom(settings.provider, {
      apiKey: settings.apiKey,
      model: settings.model,
      // A wrong step teaches something wrong: here it is worth its time to think.
      system,
      messages,
      signal,
      onText: hear,
    })
    if (answer.stopReason === 'refusal') throw new AssistantError('refusal')
    if (!text)
      text = answer.content
        .filter(isTextBlock)
        .map((block) => block.text)
        .join('')
    return {
      text,
      thread: {
        ...thread,
        history: [...messages, { role: 'assistant', content: answer.content }],
      },
    }
  } catch (cause) {
    throw toAssistantError(cause, signal, PROVIDERS[settings.provider].name)
  }
}
