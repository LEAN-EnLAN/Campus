import { Link } from '@tanstack/react-router'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { RichText } from '@/features/assistant/rich-text'
import { useWorkspace } from '@/lib/runtime/workspace'

import {
  ask,
  forgetChat,
  splitPlan,
  stopAsking,
  useAgentChat,
  type ChatTurn,
} from './agent-chat'
import { Composer } from './composer'
import { DictateButton } from './dictate-button'
import { AGENT_LABEL, saveChoice, useAgents } from './use-agents'

/** The composer on Hoy: a plan becomes a card, anything else goes to the agent. */
export function AskBox({
  value,
  onChange,
  exampleDate,
  onPlan,
  context,
  compact,
}: {
  value: string
  onChange: (value: string) => void
  /** A day ahead of today, for the example. */
  exampleDate: string
  /** Returns false when the text is not a plan. */
  onPlan: (text: string) => boolean
  /** What Campus knows today, for a new conversation. Read when asking. */
  context: () => string
  compact: boolean
}) {
  const { vaultId } = useWorkspace()
  const agents = useAgents()
  const chat = useAgentChat()
  const [hint, setHint] = useState<string | null>(null)
  // What was typed before the microphone opened: dictation adds to it.
  const typed = useRef('')
  /** A question waiting for the student to read where their notes go. */
  const [asking, setAsking] = useState<string | null>(null)
  const agent = vaultId ? agents.agent : null

  function submit(text: string) {
    if (onPlan(text)) return
    if (!agent || !vaultId) {
      setHint(
        text.includes('?')
          ? 'Para preguntar hace falta Claude Code o Codex.'
          : `Así: "120 páginas de Sintaxis para el ${exampleDate}".`,
      )
      return
    }
    if (!agents.told) return setAsking(text)
    send(text)
  }

  function send(text: string) {
    if (!agent || !vaultId) return
    setAsking(null)
    onChange('')
    void ask({ agent, vault: vaultId, question: text, context: context() })
  }

  return (
    <div className="ask" data-compact={compact || undefined}>
      {chat.turns.length > 0 ? (
        <div className="answers">
          <div role="log" aria-label="Respuestas" aria-busy={chat.busy}>
            {chat.turns.map((turn) => (
              <Turn key={turn.id} turn={turn} onPlan={onPlan} />
            ))}
          </div>
          <button type="button" className="quiet-link" onClick={forgetChat}>
            Empezar de cero
          </button>
        </div>
      ) : null}
      {hint ? (
        <p role="status" className="ask-hint">
          {hint}{' '}
          <Link to="/settings" search={{ seccion: 'asistente' }} className="quiet-link">
            Ver agentes
          </Link>
        </p>
      ) : null}
      {asking && agent ? (
        <div className="ask-told" role="group" aria-label="Antes de la primera pregunta">
          <p>
            {AGENT_LABEL[agent]} lee tus apuntes
            {agent === 'codex' ? ' y otros archivos de esta computadora' : ''}. Lo que lea va a{' '}
            {agent === 'claude' ? 'Anthropic' : 'OpenAI'}, con tu cuenta.
          </p>
          <Button
            variant="primary"
            onClick={() => {
              saveChoice({ told: true })
              send(asking)
            }}
          >
            Dale, preguntar
          </Button>
          <Button variant="ghost" onClick={() => setAsking(null)}>
            No
          </Button>
        </div>
      ) : null}
      <Composer
        value={value}
        onChange={(next) => {
          setHint(null)
          onChange(next)
        }}
        placeholder={
          agent
            ? `500 ejercicios de Análisis para el ${exampleDate}, o preguntá algo`
            : `500 ejercicios de Análisis para el ${exampleDate}`
        }
        onSubmit={submit}
        busy={chat.busy}
        onStop={stopAsking}
        dictation={
          agents.dictation ? (
            <DictateButton
              key={agents.dictation}
              engine={agents.dictation}
              onText={(text) => onChange([typed.current, text].filter(Boolean).join(' '))}
              onStart={() => {
                typed.current = value.trim()
                setHint(null)
              }}
              onError={setHint}
            />
          ) : null
        }
        footer={
          agent ? (
            agents.installed.length > 1 ? (
              <button
                type="button"
                className="composer-agent"
                aria-label={`Responde ${AGENT_LABEL[agent]}. Cambiar`}
                onClick={() =>
                  saveChoice({ agent: agent === 'claude' ? 'codex' : 'claude', told: false })
                }
              >
                {AGENT_LABEL[agent]}
              </button>
            ) : (
              <span className="composer-agent">{AGENT_LABEL[agent]}</span>
            )
          ) : null
        }
      />
    </div>
  )
}

function Turn({ turn, onPlan }: { turn: ChatTurn; onPlan: (text: string) => boolean }) {
  const { text, plan } = splitPlan(turn.answer)
  return (
    <article className="answer">
      <p className="answer-question">{turn.question}</p>
      {text ? (
        <div className="answer-text">
          <RichText text={text} />
        </div>
      ) : null}
      {turn.state === 'running' ? (
        <p className="answer-status">
          {turn.looking ? `Mirando ${turn.looking}` : 'Pensando…'}
        </p>
      ) : null}
      {plan && turn.state === 'done' ? (
        <Button variant="primary" onClick={() => onPlan(plan)}>
          Armar este plan
        </Button>
      ) : null}
      {turn.state === 'stopped' ? <p className="answer-status">Lo frenaste.</p> : null}
      {turn.error ? (
        <p role="alert" className="text-danger text-sm">
          {turn.error}
        </p>
      ) : null}
    </article>
  )
}
