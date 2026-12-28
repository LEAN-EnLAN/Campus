import {
  checkApiKey,
  streamMessage,
  type StreamRequest,
  type StreamResult,
} from './anthropic-client'
import { AssistantError } from './errors'
import { checkOpenAiKey, streamOpenAi } from './openai-client'
import { PROVIDERS, type ProviderId } from './providers'

/** One answer, from whoever the student chose. */
export function streamFrom(id: ProviderId, request: StreamRequest): Promise<StreamResult> {
  const provider = PROVIDERS[id]
  return provider.wire === 'messages' ? streamMessage(request) : streamOpenAi(provider, request)
}

/** Is this key good (and, where it can be asked, for this model)? Costs nothing. */
export async function checkKey(
  id: ProviderId,
  apiKey: string,
  model: string,
  options?: { signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<void> {
  const provider = PROVIDERS[id]
  // No key has spaces or an "…", and a browser refuses to put them in a header.
  if (!/^[\x21-\x7e]+$/.test(apiKey))
    throw new AssistantError('invalid_key', { who: provider.name })
  return provider.wire === 'messages'
    ? checkApiKey(apiKey, model, options)
    : checkOpenAiKey(provider, apiKey, options)
}
