import { useAssistantSettings, type AssistantSettings } from '@/features/assistant/storage'
import { AGENT_LABEL, useAgents } from '@/features/study/use-agents'
import type { AgentName } from '@/lib/agent/client'
import { useWorkspace } from '@/lib/runtime/workspace'

export type Available =
  | { kind: 'agent'; name: string; agent: AgentName; model?: string; vault: string }
  | { kind: 'key'; name: string; settings: AssistantSettings }

/** Who can teach here: the same one that answers everywhere else. */
export function useTeacher() {
  const { vaultId } = useWorkspace()
  const agents = useAgents()
  const settings = useAssistantSettings()
  const agent = vaultId ? agents.agent : null
  const who: Available | null =
    agent && vaultId
      ? {
          kind: 'agent',
          name: agents.models[agent]?.name ?? AGENT_LABEL[agent],
          agent,
          model: agents.models[agent]?.id,
          vault: vaultId,
        }
      : settings
        ? { kind: 'key', name: settings.name, settings }
        : null
  return {
    who,
    isLoading: agents.isLoading,
    told: agents.told,
    toldKey: agents.toldKey,
    ear: agents.dictation,
    draws: agents.installed.includes('codex'),
  }
}
