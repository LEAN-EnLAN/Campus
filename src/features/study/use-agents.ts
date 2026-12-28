import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { useAssistantSettings } from '@/features/assistant/storage'
import {
  agentStatus,
  type AgentName,
  type AgentStatus,
  type DictationEngine,
} from '@/lib/agent/client'
import type { ProviderId } from '@/lib/ai/providers'

export const AGENT_LABEL: Record<AgentName, string> = {
  claude: 'Claude',
  codex: 'Codex',
  local: 'Tu compu',
}
export const agentStatusKey = ['agent-status'] as const

interface Choice {
  agent: AgentName | null
  dictation: DictationEngine | null
  /** Someone with a key answers, although this computer has a program that could. */
  byKey: boolean
  /** Which of its models, for the ones that were told. */
  models: Partial<Record<AgentName, { id: string; name: string } | null>>
  /** The student read where their notes go before the first question. */
  told: boolean
  /** The same, for the company whose key answers. Another company is another answer. */
  toldKey: ProviderId | null
}

const KEY = 'campus.agent.v1'
const CHANGED = 'campus-agent-choice'
const NONE: Choice = {
  agent: null,
  dictation: null,
  byKey: false,
  models: {},
  told: false,
  toldKey: null,
}

function raw(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

function parse(text: string): Choice {
  try {
    return { ...NONE, ...(JSON.parse(text || '{}') as Partial<Choice>) }
  } catch {
    return NONE
  }
}

/** Which agent and which ear. This computer's choice: the other one may not have them. */
export function saveChoice(change: Partial<Choice>) {
  try {
    const now = parse(raw())
    const models = { ...now.models, ...change.models }
    localStorage.setItem(KEY, JSON.stringify({ ...now, ...change, models }))
  } catch {
    /* the choice lasts until the reload */
  }
  window.dispatchEvent(new Event(CHANGED))
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGED, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGED, listener)
    window.removeEventListener('storage', listener)
  }
}

/** What this computer can do, and what the student picked out of it. */
export function useAgents() {
  const query = useQuery({
    queryKey: agentStatusKey,
    queryFn: agentStatus,
    staleTime: 5 * 60_000,
    retry: false,
  })
  const choice = parse(useSyncExternalStore(subscribe, raw, () => ''))
  const status: AgentStatus | null = query.data ?? null

  const installed = (['claude', 'codex', 'local'] as const).filter(
    // An older bridge does not know of the last one.
    (a) => status?.agents[a]?.available,
  )
  // With a key answering there is no program to ask, even if it is installed.
  const withKey = useAssistantSettings() !== null && choice.byKey
  const agent = withKey
    ? null
    : choice.agent && installed.includes(choice.agent)
      ? choice.agent
      : (installed[0] ?? null)

  // The one they chose, if it is still there; if not, the first that is.
  const here = status?.agents.local?.models ?? []
  const localModel = here.find((m) => m.id === choice.models.local?.id) ?? here[0] ?? null

  const { local, groq } = status?.dictation ?? {}
  const ears: DictationEngine[] = [
    ...(local?.available ? (['local'] as const) : []),
    ...(groq?.available && groq.hasKey ? (['groq'] as const) : []),
  ]
  const dictation =
    choice.dictation && ears.includes(choice.dictation) ? choice.dictation : (ears[0] ?? null)

  return {
    // With a model of this computer nothing goes anywhere.
    told: choice.told || agent === 'local',
    toldKey: choice.toldKey,
    models: { ...choice.models, local: localModel },
    status,
    isLoading: query.isLoading,
    installed,
    agent,
    ears,
    dictation,
  }
}
