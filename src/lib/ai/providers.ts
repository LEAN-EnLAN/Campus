/**
 * Who can answer with the student's own key. One entry per company, and nothing about
 * any of them lives anywhere else.
 *
 * Every address was checked to accept a browser (CORS) and every `wire` against the
 * company's own documentation, 2026-12.
 */
export const PROVIDER_IDS = [
  'anthropic',
  'openai',
  'google',
  'openrouter',
  'groq',
  'mistral',
  'deepseek',
  'xai',
] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export interface Provider {
  id: ProviderId
  name: string
  /**
   * How it is spoken to. `responses` is OpenAI's: its reasoning models refuse tools on
   * the older chat endpoint.
   */
  wire: 'messages' | 'responses' | 'chat'
  api: string
  /** `GET` with the key, free: is the key good? Relative to `api`. */
  check: string
  /** Where a key is made. */
  keys: string
  /** What a key looks like. */
  hint: string
  /** The first of these that exists is the one offered; if none does, the newest. */
  prefer: readonly string[]
  /** Reasoning it wants back untouched on the next request of the same answer. */
  echo?: 'reasoning_content' | 'reasoning_details'
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    wire: 'messages',
    api: 'https://api.anthropic.com/v1',
    check: '/models',
    keys: 'https://platform.claude.com/settings/keys',
    hint: 'sk-ant-…',
    prefer: ['claude-sonnet-5-6', 'claude-sonnet-5-5'],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    wire: 'responses',
    api: 'https://api.openai.com/v1',
    check: '/models',
    keys: 'https://platform.openai.com/api-keys',
    hint: 'sk-…',
    prefer: ['gpt-6.1-terra', 'gpt-6.2-sol'],
  },
  google: {
    id: 'google',
    name: 'Google',
    wire: 'chat',
    api: 'https://generativelanguage.googleapis.com/v1beta/openai',
    check: '/models',
    keys: 'https://aistudio.google.com/apikey',
    hint: 'AIza…',
    prefer: ['gemini-flash-latest'],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    wire: 'chat',
    api: 'https://openrouter.ai/api/v1',
    // Its list of models is public: only this one says whether the key is good.
    check: '/key',
    keys: 'https://openrouter.ai/settings/keys',
    hint: 'sk-or-…',
    prefer: ['anthropic/claude-sonnet-5.6'],
    echo: 'reasoning_details',
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    wire: 'chat',
    api: 'https://api.groq.com/openai/v1',
    check: '/models',
    keys: 'https://console.groq.com/keys',
    hint: 'gsk_…',
    prefer: ['openai/gpt-oss-120b'],
  },
  mistral: {
    id: 'mistral',
    name: 'Mistral',
    wire: 'chat',
    api: 'https://api.mistral.ai/v1',
    check: '/models',
    keys: 'https://console.mistral.ai/api-keys',
    hint: 'Clave',
    prefer: ['mistral-large-latest'],
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    wire: 'chat',
    api: 'https://api.deepseek.com',
    check: '/models',
    keys: 'https://platform.deepseek.com/api_keys',
    hint: 'sk-…',
    prefer: ['deepseek-flash'],
    echo: 'reasoning_content',
  },
  xai: {
    id: 'xai',
    name: 'xAI',
    wire: 'chat',
    api: 'https://api.x.ai/v1',
    check: '/models',
    keys: 'https://console.x.ai',
    hint: 'xai-…',
    prefer: ['grok-4.7'],
  },
}

/** The keys that say whose they are. The rest begin like someone else's, or like nothing. */
const BEGINS: readonly [string, ProviderId][] = [
  ['sk-ant-', 'anthropic'],
  ['sk-proj-', 'openai'],
  ['sk-or-', 'openrouter'],
  ['AIza', 'google'],
  ['gsk_', 'groq'],
  ['xai-', 'xai'],
]
/** Whose key this is, when it shows: one company's key is never sent to another. */
export const ownerOfKey = (apiKey: string): ProviderId | null =>
  BEGINS.find(([begins]) => apiKey.startsWith(begins))?.[1] ?? null

export const isProviderId = (value: unknown): value is ProviderId =>
  PROVIDER_IDS.some((id) => id === value)
