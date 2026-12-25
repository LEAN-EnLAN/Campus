import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import {
  agentStatus,
  type AgentName,
  type AgentStatus,
  type DictationEngine,
} from '@/lib/agent/client'

export const AGENT_LABEL: Record<AgentName, string> = { claude: 'Claude', codex: 'Codex' }
export const agentStatusKey = ['agent-status'] as const

interface Choice {
  agent: AgentName | null
  dictation: DictationEngine | null
  /** The student read where their notes go before the first question. */
  told: boolean
}

const KEY = 'campus.agent.v1'
const CHANGED = 'campus-agent-choice'
const NONE: Choice = { agent: null, dictation: null, told: false }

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
    localStorage.setItem(KEY, JSON.stringify({ ...parse(raw()), ...change }))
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

  const installed = (['claude', 'codex'] as const).filter((a) => status?.agents[a].available)
  const agent =
    choice.agent && installed.includes(choice.agent) ? choice.agent : (installed[0] ?? null)

  const { local, groq } = status?.dictation ?? {}
  const ears: DictationEngine[] = [
    ...(local?.available ? (['local'] as const) : []),
    ...(groq?.available && groq.hasKey ? (['groq'] as const) : []),
  ]
  const dictation =
    choice.dictation && ears.includes(choice.dictation) ? choice.dictation : (ears[0] ?? null)

  return {
    told: choice.told,
    status,
    isLoading: query.isLoading,
    installed,
    agent,
    ears,
    dictation,
  }
}
