import { useEffect, useRef, useState } from 'react'

import type { MessageParam } from '@/lib/ai/anthropic-client'
import { AssistantError, toAssistantError, type AssistantErrorKind } from '@/lib/ai/errors'
import { PROVIDERS } from '@/lib/ai/providers'

import { justTheWords, runAssistantTurn } from './chat'
import type { AssistantData } from './context'
import type { AssistantSettings } from './storage'
import type { ItemProposal } from './tools'

export interface ChatEntry {
  id: number
  role: 'user' | 'assistant'
  text: string
  proposals: ItemProposal[]
  state: 'streaming' | 'done' | 'stopped' | 'error'
  error?: { kind: AssistantErrorKind; message: string }
  /** It stopped at the longest answer it can give. */
  tooLong?: boolean
}

/**
 * The conversation as the panel shows it, plus the API history behind it.
 *
 * The history only advances when a turn finishes: a stopped or failed answer
 * stays on screen (marked) but is not sent back as context next time.
 */
export function useAssistantChat(
  settings: AssistantSettings | null,
  data: AssistantData | null,
) {
  const [entries, setEntries] = useState<ChatEntry[]>([])
  const [busy, setBusy] = useState(false)
  const history = useRef<MessageParam[]>([])
  /** Who the history was written by. */
  const author = useRef<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const nextId = useRef(1)

  // Without that key, or without this screen, nobody goes on asking.
  const apiKey = settings?.apiKey
  useEffect(() => () => controller.current?.abort(), [apiKey])

  function patch(id: number, update: (entry: ChatEntry) => ChatEntry) {
    setEntries((all) => all.map((entry) => (entry.id === id ? update(entry) : entry)))
  }

  async function send(question: string) {
    const text = question.trim()
    if (!text || controller.current || !settings || !data) return
    const userId = nextId.current++
    const answerId = nextId.current++
    setEntries((all) => [
      ...all,
      { id: userId, role: 'user', text, proposals: [], state: 'done' },
      { id: answerId, role: 'assistant', text: '', proposals: [], state: 'streaming' },
    ])
    setBusy(true)
    const abort = new AbortController()
    controller.current = abort
    const answering = `${settings.provider}/${settings.model}`
    const past = author.current === answering ? history.current : justTheWords(history.current)
    try {
      const turn = await runAssistantTurn({
        settings,
        history: past,
        question: text,
        data,
        signal: abort.signal,
        callbacks: {
          onText: (delta) => patch(answerId, (e) => ({ ...e, text: e.text + delta })),
          onProposal: (p) => patch(answerId, (e) => ({ ...e, proposals: [...e.proposals, p] })),
          onTooLong: () => patch(answerId, (e) => ({ ...e, tooLong: true })),
        },
      })
      if (abort.signal.aborted) throw new AssistantError('aborted')
      history.current = turn
      author.current = answering
      patch(answerId, (e) => ({ ...e, state: 'done' }))
    } catch (error) {
      const failure = toAssistantError(error, abort.signal, PROVIDERS[settings.provider].name)
      patch(answerId, (e) =>
        failure.kind === 'aborted'
          ? { ...e, state: 'stopped' }
          : { ...e, state: 'error', error: { kind: failure.kind, message: failure.message } },
      )
    } finally {
      // Unless another conversation already began.
      if (controller.current === abort) {
        controller.current = null
        setBusy(false)
      }
    }
  }

  /** The question whose answer failed, asked again in its place. */
  function retry() {
    const [question, answer] = entries.slice(-2)
    if (answer?.state !== 'error' || !question || controller.current) return
    setEntries((all) => all.slice(0, -2))
    void send(question.text)
  }

  function stop() {
    controller.current?.abort()
  }

  function reset() {
    stop()
    controller.current = null
    setBusy(false)
    history.current = []
    setEntries([])
  }

  return { entries, busy, send, retry, stop, reset }
}
