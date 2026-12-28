import { useSyncExternalStore } from 'react'

import { isProviderId, type ProviderId } from '@/lib/ai/providers'

/**
 * The keys the student brought, and which one answers. On this device only.
 *
 * One localStorage key, nothing else: an API key is never copied into another entry, a
 * query cache, telemetry, the data export or a Campus server. Deleting the last one
 * removes the whole entry.
 */
export const ASSISTANT_STORAGE_KEY = 'campus.assistant.v2'
/** Before there was more than one company: `{ apiKey, model }`, Anthropic's. */
const FIRST_KEY = 'campus.assistant.v1'
const CHANGE_EVENT = 'campus-assistant-change'

export interface ProviderKey {
  apiKey: string
  model: string
  /** The model's own name, to show without the catalogue. */
  name: string
  /** It takes "think little". */
  low: boolean
}
export interface AssistantKeys {
  answers: ProviderId | null
  keys: Partial<Record<ProviderId, ProviderKey>>
}
/** What a conversation runs on. */
export interface AssistantSettings extends ProviderKey {
  provider: ProviderId
}

const NONE: AssistantKeys = { answers: null, keys: {} }

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

function json(raw: string | null): Record<string, unknown> {
  try {
    return record(JSON.parse(raw ?? ''))
  } catch {
    return {}
  }
}

function readKey(value: unknown): ProviderKey | null {
  const { apiKey, model, name, low } = record(value)
  if (typeof apiKey !== 'string' || apiKey.trim() === '') return null
  if (typeof model !== 'string' || model === '') return null
  return { apiKey, model, name: typeof name === 'string' ? name : model, low: low === true }
}

function parse(raw: string | null): AssistantKeys {
  const { answers, keys } = json(raw)
  const found: AssistantKeys['keys'] = {}
  for (const [id, value] of Object.entries(record(keys))) {
    const key = readKey(value)
    if (isProviderId(id) && key) found[id] = key
  }
  const have = Object.keys(found) as ProviderId[]
  const chosen = isProviderId(answers) && found[answers] ? answers : (have[0] ?? null)
  return { answers: chosen, keys: found }
}

function snapshot(): string | null {
  try {
    const store = storage()
    const now = store?.getItem(ASSISTANT_STORAGE_KEY)
    if (now) return now
    // The key someone already had keeps working, and stops being in two places.
    const first = store?.getItem(FIRST_KEY)
    if (!store || !first) return null
    const { apiKey, model } = json(first)
    const haiku = model === 'claude-haiku-5-5'
    const key = readKey({
      apiKey,
      model: haiku ? model : 'claude-sonnet-5-5',
      name: haiku ? 'Claude Haiku 5.5' : 'Claude Sonnet 5.5',
      low: true,
    })
    const moved = key
      ? JSON.stringify({ answers: 'anthropic', keys: { anthropic: key } })
      : null
    if (moved) store.setItem(ASSISTANT_STORAGE_KEY, moved)
    store.removeItem(FIRST_KEY)
    return moved
  } catch {
    return null
  }
}

export const readAssistantKeys = (): AssistantKeys => parse(snapshot())

/** False when this browser keeps nothing: private, full or forbidden. */
function write(next: AssistantKeys): boolean {
  const store = storage()
  const empty = Object.keys(next.keys).length === 0
  try {
    if (empty) store?.removeItem(ASSISTANT_STORAGE_KEY)
    else store?.setItem(ASSISTANT_STORAGE_KEY, JSON.stringify(next))
    // The old entry too, or a deleted key would come back from it. Last: it may be the only one.
    store?.removeItem(FIRST_KEY)
  } catch {
    return false
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
  return store !== null
}

/** A key, or another model for it. The first one starts answering. Was it kept? */
export function saveProviderKey(id: ProviderId, key: ProviderKey): boolean {
  const apiKey = key.apiKey.trim()
  if (!apiKey) return false
  const now = readAssistantKeys()
  return write({ answers: now.answers ?? id, keys: { ...now.keys, [id]: { ...key, apiKey } } })
}

export function removeProviderKey(id: ProviderId): void {
  const now = readAssistantKeys()
  const keys = { ...now.keys }
  delete keys[id]
  const next = (Object.keys(keys)[0] as ProviderId | undefined) ?? null
  write({ answers: now.answers === id ? next : now.answers, keys })
}

/** Every key, gone from this device. */
export function forgetKeys(): void {
  write(NONE)
}

export function answerWith(id: ProviderId): void {
  const now = readAssistantKeys()
  if (now.keys[id]) write({ ...now, answers: id })
}

export function settingsOf({ answers, keys }: AssistantKeys): AssistantSettings | null {
  const key = answers ? keys[answers] : undefined
  return answers && key ? { provider: answers, ...key } : null
}

/** "…a1b2": enough to recognise a key, never enough to use it. */
export function maskApiKey(apiKey: string): string {
  return `…${apiKey.slice(-4)}`
}

// --- React ---------------------------------------------------------------------

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ASSISTANT_STORAGE_KEY) onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** Re-renders when they change here or in another tab. */
export function useAssistantKeys(): AssistantKeys {
  // The raw string is the snapshot (stable across reads); parsing it is cheap.
  const raw = useSyncExternalStore(subscribe, snapshot, () => null)
  return raw ? parse(raw) : NONE
}

/** Who answers with a key, or null where there is none. */
export const useAssistantSettings = (): AssistantSettings | null =>
  settingsOf(useAssistantKeys())
