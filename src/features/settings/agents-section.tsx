import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { agentStatusKey, AGENT_LABEL, saveChoice, useAgents } from '@/features/study/use-agents'
import { AssistantSettingsSection } from '@/features/assistant/assistant-settings'
import { agentErrorText, deleteGroqKey, saveGroqKey } from '@/lib/agent/client'

import { SettingsError, SettingsFinePrint, SettingsGroup, SettingsRow } from './settings-ui'

const EAR_LABEL = { local: 'En esta Mac', groq: 'Groq' } as const

/**
 * Ajustes → Agentes: the student's own Claude Code and Codex, and the microphone.
 * Where the computer has no bridge (the web), only the key-based assistant shows.
 */
export function AgentsSection() {
  const agents = useAgents()
  const { status } = agents
  if (!status) return agents.isLoading ? null : <AssistantSettingsSection />

  return (
    <>
      <SettingsGroup>
        {(['claude', 'codex'] as const).map((name) => {
          const { available, version } = status.agents[name]
          return (
            <SettingsRow key={name} label={name === 'claude' ? 'Claude Code' : 'Codex'}>
              <p className="settings-value" data-ready={available || undefined}>
                {available ? (version ?? 'Listo') : 'No instalado'}
              </p>
            </SettingsRow>
          )
        })}
        {agents.agent && agents.installed.length > 1 ? (
          <SettingsRow label="Responde">
            <SegmentedControl
              label="Qué agente responde"
              options={agents.installed.map((a) => ({ value: a, label: AGENT_LABEL[a] }))}
              value={agents.agent}
              onChange={(agent) => saveChoice({ agent, told: false })}
            />
          </SettingsRow>
        ) : null}
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow label="Dictado">
          {agents.dictation && agents.ears.length > 1 ? (
            <SegmentedControl
              label="Quién transcribe"
              options={agents.ears.map((e) => ({ value: e, label: EAR_LABEL[e] }))}
              value={agents.dictation}
              onChange={(dictation) => saveChoice({ dictation })}
            />
          ) : (
            <p className="settings-value">
              {agents.dictation
                ? EAR_LABEL[agents.dictation]
                : agentErrorText(status.dictation.local.reason ?? 'dictation_unavailable')}
            </p>
          )}
        </SettingsRow>
        <GroqKey hasKey={status.dictation.groq.hasKey} />
      </SettingsGroup>
      <AssistantSettingsSection title="Con clave de Anthropic" />
      <SettingsFinePrint title="Qué se envía">
        <p>
          Lo que leen va a Anthropic o a OpenAI, con tu cuenta. No pueden modificar nada. Claude
          Code solo ve tu carpeta; Codex puede leer otros archivos de esta computadora.
        </p>
        <p>
          El dictado en esta Mac no sale de la computadora. Con Groq, el audio va a Groq. La
          clave se guarda en el Llavero.
        </p>
      </SettingsFinePrint>
    </>
  )
}

function GroqKey({ hasKey }: { hasKey: boolean }) {
  const id = useId()
  const queryClient = useQueryClient()
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setKey('')
      await queryClient.invalidateQueries({ queryKey: agentStatusKey })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : agentErrorText(''))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsRow label="Clave de Groq" labelFor={hasKey ? undefined : id}>
      {hasKey ? (
        <>
          <p className="settings-value">Guardada</p>
          <Button disabled={busy} onClick={() => void run(deleteGroqKey)}>
            Borrar
          </Button>
        </>
      ) : (
        <form
          className="settings-key"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            if (key.trim()) void run(() => saveGroqKey(key.trim()))
          }}
        >
          <input
            id={id}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="gsk_…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <Button type="submit" disabled={busy || !key.trim()}>
            Guardar
          </Button>
        </form>
      )}
      {error ? <SettingsError>{error}</SettingsError> : null}
    </SettingsRow>
  )
}
