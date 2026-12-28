import { useQueryClient } from '@tanstack/react-query'
import { Check, MessageCircle } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  answerWith,
  maskApiKey,
  readAssistantKeys,
  removeProviderKey,
  saveProviderKey,
  settingsOf,
  useAssistantKeys,
} from '@/features/assistant/storage'
import { useVoice } from '@/features/learn/use-voice'
import { VoiceRow } from '@/features/learn/voice-row'
import { agentStatusKey, saveChoice, useAgents } from '@/features/study/use-agents'
import {
  agentErrorText,
  deleteGroqKey,
  saveGroqKey,
  type AgentName,
  type LocalModel,
} from '@/lib/agent/client'
import type { Model } from '@/lib/ai/catalogue'
import { checkKey } from '@/lib/ai/client'
import { toAssistantError } from '@/lib/ai/errors'
import { preferredModel, useCatalogue } from '@/lib/ai/models'
import { ownerOfKey, PROVIDER_IDS, PROVIDERS, type ProviderId } from '@/lib/ai/providers'

import { AUTOMATIC, ModelPicker } from './model-picker'
import { ProviderMark } from './provider-mark'
import { SettingsError, SettingsFinePrint, SettingsGroup, SettingsRow } from './settings-ui'

const EAR_LABEL = { local: 'En esta Mac', groq: 'Groq' } as const
const PROGRAMS: readonly AgentName[] = ['claude', 'codex', 'local']
const PROGRAM_NAME: Record<AgentName, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  local: 'En tu compu',
}

type Who = AgentName | ProviderId
/** Where the two that can be installed are. */
const INSTALL = {
  claude: 'https://claude.com/claude-code',
  codex: 'https://developers.openai.com/codex/cli',
} as const

/** A key is tried for this long. */
const TRY_MS = 15_000

/** Pasted under the wrong name: it stays here. */
function notYours(apiKey: string, id: ProviderId): string | null {
  const owner = ownerOfKey(apiKey)
  return owner && owner !== id ? `Esa clave es de ${PROVIDERS[owner].name}.` : null
}

const isProgram = (who: Who): who is AgentName => (PROGRAMS as readonly string[]).includes(who)
const nameOf = (who: Who) => (isProgram(who) ? PROGRAM_NAME[who] : PROVIDERS[who].name)

/**
 * Ajustes → Agentes: who answers. The programs this computer already has with the
 * student's account, and every company that takes a key. One is always open below, so
 * looking at another moves nothing.
 */
export function AgentsSection() {
  const agents = useAgents()
  const { keys, answers } = useAssistantKeys()
  const catalogue = useCatalogue()
  const voice = useVoice()
  const { status } = agents
  const answering: Who | null = agents.agent ?? answers
  const [opened, setOpened] = useState<Who | null>(null)
  if (agents.isLoading) return null

  const who: Who = opened ?? answering ?? (status ? 'claude' : 'anthropic')
  const connected = (one: Who) =>
    isProgram(one) ? agents.installed.includes(one) : keys[one] !== undefined
  const disc = (one: Who) => {
    const state = one === answering ? 'answers' : connected(one) ? 'connected' : undefined
    return (
      <li key={one}>
        <button
          type="button"
          className="provider"
          data-state={state}
          aria-pressed={one === who}
          onClick={() => setOpened(one)}
        >
          <span className="provider-disc">
            <ProviderMark of={one} />
            {state ? (
              <span className="provider-badge" aria-hidden="true">
                {state === 'answers' ? <MessageCircle /> : <Check />}
              </span>
            ) : null}
          </span>
          {nameOf(one)}
          {state ? (
            <span className="sr-only">
              {state === 'answers' ? ', responde' : ', conectado'}
            </span>
          ) : null}
        </button>
      </li>
    )
  }

  return (
    <>
      <div className="providers">
        {status ? (
          <ul aria-label="En esta computadora">{PROGRAMS.map((program) => disc(program))}</ul>
        ) : null}
        <ul aria-label="Con tu clave">{PROVIDER_IDS.map((id) => disc(id))}</ul>
      </div>

      {who === 'local' ? (
        <LocalPane
          models={status?.agents.local?.models ?? []}
          answers={who === answering}
          model={agents.models.local ?? null}
        />
      ) : isProgram(who) ? (
        <ProgramPane
          key={who}
          program={who}
          version={status?.agents[who].version ?? null}
          installed={connected(who)}
          answers={who === answering}
          models={catalogue[who === 'claude' ? 'anthropic' : 'openai'] ?? []}
          model={agents.models[who] ?? null}
        />
      ) : (
        <KeyPane key={who} id={who} answers={who === answering} models={catalogue[who] ?? []} />
      )}

      {status ? (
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
          {/* Where nothing can dictate, a key would be of no use. */}
          {['unsupported_system', 'helper_missing'].includes(
            status.dictation.groq.reason ?? '',
          ) ? null : (
            <DictationKey hasKey={status.dictation.groq.hasKey} />
          )}
        </SettingsGroup>
      ) : null}
      <VoiceRow with={voice} manage />

      <SettingsFinePrint title="Qué se envía">
        <p>
          Con una clave, tu pregunta y lo justo para contestarla van directo a esa empresa. La
          clave queda solo en este dispositivo y pagás tu uso. Si lo compartís, borrala.
        </p>
        {status ? (
          <>
            <p>
              Lo que leen Claude Code y Codex va a Anthropic o a OpenAI, con tu cuenta. No
              pueden modificar nada. Claude Code solo ve tu carpeta; Codex puede leer otros
              archivos de esta computadora.
            </p>
            <p>Con un modelo en tu compu no sale nada y no pagás nada.</p>
            <p>
              El dictado en esta Mac no sale de la computadora. Con Groq, el audio va a Groq.
              Esa clave se guarda en el Llavero.
            </p>
            <p>
              Los audios y videos se hacen en esta Mac y quedan en tu carpeta. Las fotos se
              buscan en Wikimedia Commons.
            </p>
          </>
        ) : null}
        <p>La lista de modelos y precios es de models.dev.</p>
      </SettingsFinePrint>
    </>
  )
}

/**
 * What is open below the discs. What is pressed here may go away with the press ("Que
 * responda", "Borrar"): the focus then stays in the pane instead of going back to the top.
 */
function Pane({
  name,
  state,
  children,
}: {
  name: string
  /** Changes with whatever may take a button away. */
  state: string
  children: ReactNode
}) {
  const pane = useRef<HTMLDivElement>(null)
  const before = useRef(state)
  useEffect(() => {
    if (before.current !== state && document.activeElement === document.body)
      pane.current?.focus({ preventScroll: true })
    before.current = state
  }, [state])
  return (
    <div ref={pane} tabIndex={-1} className="provider-pane" role="group" aria-label={name}>
      {children}
    </div>
  )
}

function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="settings-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
  )
}

/** Looks again at what this computer has: something was just installed or opened. */
function LookAgain() {
  const client = useQueryClient()
  const [looking, setLooking] = useState(false)
  return (
    <Button
      className="settings-steady"
      disabled={looking}
      onClick={() => {
        setLooking(true)
        void client
          .invalidateQueries({ queryKey: agentStatusKey })
          .finally(() => setLooking(false))
      }}
    >
      {looking ? 'Buscando…' : 'Buscar'}
    </Button>
  )
}

function Answers({
  answers,
  ready,
  onPick,
}: {
  answers: boolean
  ready: boolean
  onPick: () => void
}) {
  if (answers) return <p className="settings-value provider-answers">Responde</p>
  return (
    <Button variant="primary" disabled={!ready} onClick={onPick}>
      Que responda
    </Button>
  )
}

/** What each of these models is to the picker: free, and nobody says how much it reads. */
const asModel = ({ id, name, server }: LocalModel): Model => ({
  id,
  name: `${name} · ${server}`,
  context: 0,
  input: 0,
  output: 0,
  released: '',
  low: false,
})

/** A model that runs here: whichever Ollama, LM Studio or MLX has. */
function LocalPane({
  models,
  answers,
  model,
}: {
  models: readonly LocalModel[]
  answers: boolean
  model: { id: string; name: string } | null
}) {
  return (
    <Pane name={PROGRAM_NAME.local} state={`${answers} ${models.length > 0}`}>
      <SettingsGroup>
        <SettingsRow label={PROGRAM_NAME.local}>
          <Answers
            answers={answers}
            ready={models.length > 0}
            onPick={() => saveChoice({ agent: 'local', byKey: false })}
          />
        </SettingsRow>
        <SettingsRow label="Programa">
          {models.length === 0 ? (
            <>
              <OutLink href="https://ollama.com/download">Ollama</OutLink>
              <OutLink href="https://lmstudio.ai">LM Studio</OutLink>
            </>
          ) : (
            <p className="settings-value">
              {[...new Set(models.map((one) => one.server))].join(', ')}
            </p>
          )}
          <LookAgain />
        </SettingsRow>
        <SettingsRow label="Modelo">
          {model ? (
            <ModelPicker
              priced={false}
              models={models.map(asModel)}
              value={model.id}
              name={model.name}
              onChange={(next) => {
                const chosen = models.find((one) => one.id === next?.id)
                if (chosen) saveChoice({ models: { local: chosen } })
              }}
            />
          ) : (
            <p role="status" className="settings-value">
              Ninguno andando
            </p>
          )}
        </SettingsRow>
      </SettingsGroup>
    </Pane>
  )
}

/** Claude Code or Codex: installed or not, and which of their models. */
function ProgramPane({
  program,
  version,
  installed,
  answers,
  models,
  model,
}: {
  program: 'claude' | 'codex'
  version: string | null
  installed: boolean
  answers: boolean
  models: readonly Model[]
  model: { id: string; name: string } | null
}) {
  const pick = (next: Model | null) =>
    saveChoice({ models: { [program]: next ? { id: next.id, name: next.name } : null } })
  return (
    <Pane name={PROGRAM_NAME[program]} state={`${answers} ${installed}`}>
      <SettingsGroup>
        <SettingsRow label={PROGRAM_NAME[program]}>
          <Answers
            answers={answers}
            ready={installed}
            onPick={() => saveChoice({ agent: program, byKey: false, told: false })}
          />
        </SettingsRow>
        <SettingsRow label="Versión">
          {installed ? (
            <p className="settings-value">{version ?? 'Instalado'}</p>
          ) : (
            <>
              <OutLink href={INSTALL[program]}>Instalar</OutLink>
              <LookAgain />
            </>
          )}
        </SettingsRow>
        <SettingsRow label="Modelo">
          <ModelPicker
            automatic
            priced={false}
            models={models}
            value={model?.id ?? AUTOMATIC}
            name={model?.name ?? 'Automático'}
            onChange={pick}
          />
        </SettingsRow>
      </SettingsGroup>
    </Pane>
  )
}

/**
 * A company that takes a key. The key stays in this browser and goes nowhere but the
 * `authorization` of requests to that company. It is tried before it is kept, and
 * never shown again in full.
 */
function KeyPane({
  id,
  answers,
  models,
}: {
  id: ProviderId
  answers: boolean
  models: readonly Model[]
}) {
  const provider = PROVIDERS[id]
  const saved = useAssistantKeys().keys[id]
  const inputId = useId()
  const errorId = useId()
  const [draft, setDraft] = useState('')
  const [chosen, setChosen] = useState<Model | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const offered = chosen ?? preferredModel(id, models)
  const model = saved ? { id: saved.model, name: saved.name, low: saved.low } : offered

  function keep(apiKey: string, model: Pick<Model, 'id' | 'name' | 'low'>): boolean {
    const { id: which, name, low } = model
    const kept = saveProviderKey(id, { apiKey, model: which, name, low })
    if (!kept) setError('Este navegador no deja guardar la clave.')
    return kept
  }

  async function connect(event: FormEvent) {
    event.preventDefault()
    const apiKey = draft.trim()
    if (!apiKey || !model || busy) return
    const wrong = notYours(apiKey, id)
    setError(wrong)
    if (wrong) return
    setBusy(true)
    const signal = AbortSignal.timeout(TRY_MS)
    const failure = await checkKey(id, apiKey, model.id, { signal }).then(
      () => null,
      (cause: unknown) => toAssistantError(cause, signal, provider.name),
    )
    setBusy(false)
    setError(failure?.message ?? null)
    // Only a key the company turned down is not worth keeping.
    if (failure?.kind !== 'invalid_key' && keep(apiKey, model)) setDraft('')
  }

  return (
    <Pane name={provider.name} state={`${answers} ${saved !== undefined}`}>
      <SettingsGroup>
        <SettingsRow label={provider.name}>
          <Answers
            answers={answers}
            ready={saved !== undefined}
            onPick={() => {
              answerWith(id)
              saveChoice({ byKey: true })
            }}
          />
        </SettingsRow>
        <SettingsRow label="Clave" labelFor={saved ? undefined : inputId}>
          {saved ? (
            <>
              <p className="settings-value">{maskApiKey(saved.apiKey)}</p>
              <Button
                onClick={() => {
                  removeProviderKey(id)
                  setError(null)
                  // Without keys left, the next one does not answer before being told to.
                  if (settingsOf(readAssistantKeys()) === null) saveChoice({ byKey: false })
                }}
              >
                Borrar
              </Button>
            </>
          ) : (
            <>
              <OutLink href={provider.keys}>Conseguir una</OutLink>
              <form className="settings-key" onSubmit={(event) => void connect(event)}>
                <input
                  id={inputId}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={provider.hint}
                  readOnly={busy}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  aria-invalid={error !== null}
                  aria-describedby={error ? errorId : undefined}
                />
                <Button
                  type="submit"
                  className="settings-steady"
                  disabled={busy || !draft.trim() || !model}
                >
                  {busy ? 'Probando…' : 'Conectar'}
                </Button>
              </form>
            </>
          )}
        </SettingsRow>
        <SettingsRow label="Modelo">
          {model ? (
            <ModelPicker
              models={models}
              value={model.id}
              name={model.name}
              onChange={(next) => {
                if (!next) return
                setChosen(next)
                setError(null)
                if (saved) keep(saved.apiKey, next)
              }}
            />
          ) : null}
        </SettingsRow>
      </SettingsGroup>
      <p id={errorId} role="alert" className="settings-error">
        {error}
      </p>
    </Pane>
  )
}

function DictationKey({ hasKey }: { hasKey: boolean }) {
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
    <SettingsRow label="Dictar con Groq" labelFor={hasKey ? undefined : id}>
      {hasKey ? (
        <>
          <p className="settings-value">Clave guardada</p>
          <Button disabled={busy} onClick={() => void run(deleteGroqKey)}>
            Borrar
          </Button>
        </>
      ) : (
        <form
          className="settings-key"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            const wrong = notYours(key.trim(), 'groq')
            if (wrong) setError(wrong)
            else if (key.trim()) void run(() => saveGroqKey(key.trim()))
          }}
        >
          <input
            id={id}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="gsk_…"
            readOnly={busy}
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
