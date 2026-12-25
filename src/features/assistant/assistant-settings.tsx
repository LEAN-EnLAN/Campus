import { useId, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import {
  SettingsError,
  SettingsFinePrint,
  SettingsGroup,
  SettingsRow,
} from '@/features/settings/settings-ui'
import { checkApiKey } from '@/lib/ai/anthropic-client'
import { toAssistantError } from '@/lib/ai/errors'
import {
  ASSISTANT_MODELS,
  DEFAULT_ASSISTANT_MODEL,
  isAssistantModel,
  type AssistantModelId,
} from '@/lib/ai/models'

import {
  clearAssistantSettings,
  maskApiKey,
  saveAssistantSettings,
  useAssistantSettings,
} from './storage'

type Status =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'ok'; message: string }
  | { kind: 'error'; message: string }

/**
 * Ajustes → Asistente: "traé tu propia clave".
 *
 * The key is pasted here, kept in this browser only and sent nowhere but the
 * `x-api-key` header of requests to Anthropic. Never echoed back in full.
 */
export function AssistantSettingsSection({ title }: { title?: string } = {}) {
  const settings = useAssistantSettings()
  const [draftKey, setDraftKey] = useState('')
  const [draftModel, setDraftModel] = useState<AssistantModelId | null>(null)
  const [keyError, setKeyError] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const keyId = useId()
  const keyErrorId = useId()
  const modelId = useId()

  const model = draftModel ?? settings?.model ?? DEFAULT_ASSISTANT_MODEL

  function save(event: FormEvent) {
    event.preventDefault()
    const apiKey = draftKey.trim() || settings?.apiKey || ''
    if (!apiKey) {
      setKeyError('Pegá tu clave de Anthropic.')
      return
    }
    setKeyError(null)
    saveAssistantSettings({ apiKey, model })
    setDraftKey('')
    setDraftModel(null)
    setStatus({ kind: 'ok', message: 'Guardada.' })
  }

  async function test() {
    const apiKey = draftKey.trim() || settings?.apiKey
    if (!apiKey) {
      setKeyError('Pegá tu clave de Anthropic.')
      return
    }
    setKeyError(null)
    setStatus({ kind: 'checking' })
    try {
      await checkApiKey(apiKey, model)
      setStatus({ kind: 'ok', message: 'Funciona.' })
    } catch (error) {
      setStatus({ kind: 'error', message: toAssistantError(error).message })
    }
  }

  function remove() {
    clearAssistantSettings()
    setDraftKey('')
    setDraftModel(null)
    setStatus({ kind: 'ok', message: 'Borrada.' })
  }

  return (
    <>
      <form onSubmit={save} noValidate>
        <SettingsGroup title={title}>
          <SettingsRow label="Clave de Anthropic" labelFor={keyId}>
            <input
              id={keyId}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={settings ? maskApiKey(settings.apiKey) : 'sk-ant-…'}
              value={draftKey}
              onChange={(event) => setDraftKey(event.target.value)}
              aria-describedby={keyError ? keyErrorId : undefined}
              aria-invalid={Boolean(keyError)}
            />
            {keyError ? (
              <p id={keyErrorId} role="alert" className="settings-error">
                {keyError}
              </p>
            ) : null}
          </SettingsRow>
          <SettingsRow label="Modelo" labelFor={modelId}>
            <select
              id={modelId}
              value={model}
              onChange={(event) => {
                if (isAssistantModel(event.target.value)) setDraftModel(event.target.value)
              }}
            >
              {ASSISTANT_MODELS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </SettingsRow>
          <SettingsRow>
            {settings ? (
              <Button variant="ghost" onClick={remove}>
                Borrar clave
              </Button>
            ) : (
              <a
                className="settings-link"
                href="https://console.anthropic.com/settings/keys"
                target="_blank"
                rel="noopener noreferrer"
              >
                Conseguir una
                <span className="sr-only">(se abre en otra pestaña)</span>
              </a>
            )}
            <Button onClick={() => void test()} disabled={status.kind === 'checking'}>
              {status.kind === 'checking' ? 'Probando…' : 'Probar'}
            </Button>
            <Button type="submit" variant="primary">
              Guardar
            </Button>
            {status.kind === 'error' ? <SettingsError>{status.message}</SettingsError> : null}
            <p aria-live="polite" className="settings-done">
              {status.kind === 'ok' ? status.message : null}
            </p>
          </SettingsRow>
        </SettingsGroup>
      </form>
      {title ? null : (
        <SettingsFinePrint title="Qué se envía">
          <p>
            Tu pregunta y lo justo para contestarla, directo a Anthropic. La clave queda solo en
            este dispositivo y pagás tu uso. Si lo compartís, borrala.
          </p>
        </SettingsFinePrint>
      )}
    </>
  )
}
