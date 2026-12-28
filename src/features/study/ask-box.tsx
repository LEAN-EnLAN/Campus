import { Link } from '@tanstack/react-router'
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

import { Button } from '@/components/ui/button'
import { askAssistant } from '@/features/assistant/ask'
import { RichText } from '@/features/assistant/rich-text'
import { AskContext } from '@/features/pieces/ask-context'
import { useAssistantSettings } from '@/features/assistant/storage'
import { useSources } from '@/features/learn/use-sources'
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
import type { HeardWay } from './heard'
import { Told } from './told'
import { AGENT_LABEL, saveChoice, useAgents } from './use-agents'

/** Asked with what Campus knows of today, which goes along with every question. */
const SUM_UP = 'Resumime el día: qué me conviene hacer hoy y qué se viene esta semana.'

/** The composer on Hoy: a plan or a date becomes a card, anything else goes to the agent. */
export function AskBox({
  value,
  onChange,
  exampleDate,
  onPlan,
  confirm,
  context,
  hasDay,
  compact,
  autoFocus = false,
}: {
  value: string
  onChange: (value: string) => void
  /** A day ahead of today, for the example. */
  exampleDate: string
  /** Returns false when the text is not a plan. */
  onPlan: (text: string) => boolean
  /** What to ask about a sentence that says a date, or what they are taking. */
  confirm: (text: string, way: HeardWay) => ReactNode | null
  /** What Campus knows today, for a new conversation. Read when asking. */
  context: () => string
  /** There is something written down to sum up. */
  hasDay: boolean
  compact: boolean
  /** It opens with something already written, to send or to go on with. */
  autoFocus?: boolean
}) {
  const { vaultId } = useWorkspace()
  const agents = useAgents()
  const chat = useAgentChat()
  const [hint, setHint] = useState<string | null>(null)
  // What was typed before the microphone opened: dictation adds to it.
  const typed = useRef('')
  /** What was dictated is on its way: one more, and the microphone is a new one, off. */
  const [sent, setSent] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const log = useFollowed(chat.turns, box)
  /** A question waiting for the student to read where their notes go. */
  const [asking, setAsking] = useState<string | null>(null)
  /** A sentence Campus understood, waiting for their yes. */
  const [heard, setHeard] = useState<string | null>(null)
  const agent = vaultId ? agents.agent : null
  const { lookUp } = useSources(agent === 'local')
  /** Without a program of their own, whoever has the student's key. */
  const byKey = useAssistantSettings()

  /** Back to where they write, when what they pressed is no longer there. */
  const write = () => box.current?.querySelector('textarea')?.focus({ preventScroll: true })

  function clear() {
    onChange('')
    setSent((n) => n + 1)
  }

  const wayOf = (text: string): HeardWay => ({
    ask:
      agent || byKey
        ? () => {
            setHeard(null)
            put(text)
            write()
          }
        : null,
    close() {
      setHeard(null)
      write()
    },
    done() {
      setHeard(null)
      clear()
      write()
    },
  })
  const card = heard === null ? null : confirm(heard, wayOf(heard))

  function submit(text: string) {
    if (confirm(text, wayOf(text)) !== null) return setHeard(text)
    if (onPlan(text)) return clear()
    put(text)
  }

  /** To whoever answers, or how to find somebody. */
  function put(text: string) {
    if (!agent && byKey) {
      clear()
      return askAssistant(text)
    }
    if (!agent || !vaultId) {
      setHint(
        text.includes('?')
          ? 'Elegí quién responde y preguntá.'
          : `Así: "120 páginas de Sintaxis para el ${exampleDate}".`,
      )
      return
    }
    if (!agents.told) return setAsking(text)
    clear()
    send(text)
  }

  function send(text: string) {
    if (!agent || !vaultId) return
    setAsking(null)
    const model = agents.models[agent]?.id
    void ask({
      agent,
      model,
      vault: vaultId,
      question: text,
      context: context(),
      // It cannot open the folder by itself, so what it needs goes with the question.
      lookUp: agent === 'local' ? lookUp : null,
    })
  }

  return (
    <div ref={box} className="ask" data-compact={compact || undefined}>
      {chat.turns.length > 0 ? (
        <div className="answers">
          <div
            ref={log}
            role="log"
            aria-label="Respuestas"
            aria-busy={chat.busy}
            // Long answers scroll in here: the arrows have to reach it too.
            tabIndex={0}
          >
            {chat.turns.map((turn) => (
              <Turn
                key={turn.id}
                turn={turn}
                onPlan={(plan) => {
                  // A plan it could not write the way it was asked to: they finish it.
                  if (onPlan(plan)) return
                  onChange(plan)
                  write()
                }}
                onAsk={turn === chat.turns.at(-1) && turn.state === 'done' ? send : null}
              />
            ))}
          </div>
          <button
            type="button"
            className="quiet-link"
            onClick={() => {
              forgetChat()
              write()
            }}
          >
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
      {card}
      {asking && agent && !card ? (
        <Told
          by={{ agent }}
          yes="Dale, preguntar"
          onYes={() => {
            clear()
            send(asking)
            write()
          }}
          onNo={() => {
            setAsking(null)
            write()
          }}
        />
      ) : null}
      <Composer
        value={value}
        onChange={(next) => {
          setHint(null)
          setHeard(null)
          onChange(next)
        }}
        placeholder={
          agent || byKey
            ? `500 ejercicios de Análisis para el ${exampleDate}, o preguntá algo`
            : `500 ejercicios de Análisis para el ${exampleDate}`
        }
        onSubmit={submit}
        autoFocus={autoFocus}
        busy={chat.busy}
        onStop={() => {
          stopAsking()
          // The button goes with the answer it stopped.
          write()
        }}
        dictation={
          agents.dictation ? (
            <DictateButton
              key={`${agents.dictation}-${sent}`}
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
          <>
            {agent ? (
              agents.installed.length > 1 ? (
                <button
                  type="button"
                  className="composer-agent"
                  aria-label={`Responde ${AGENT_LABEL[agent]}. Cambiar`}
                  onClick={() => {
                    const { installed } = agents
                    const next = installed[(installed.indexOf(agent) + 1) % installed.length]!
                    saveChoice({ agent: next, told: false })
                  }}
                >
                  {AGENT_LABEL[agent]}
                </button>
              ) : (
                <span className="composer-agent">{AGENT_LABEL[agent]}</span>
              )
            ) : byKey ? (
              <span className="composer-agent">{byKey.name}</span>
            ) : null}
            {(agent || byKey) && hasDay && chat.turns.length === 0 ? (
              <button
                type="button"
                className="composer-agent composer-day"
                // Its place stays: the box does not move under who starts to write.
                data-off={value !== '' || undefined}
                onClick={() => put(SUM_UP)}
              >
                Resumime el día
              </button>
            ) : null}
          </>
        }
      />
    </div>
  )
}

const HANDS = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const

/**
 * The conversation scrolls inside its own height. A new question goes to its top and the
 * answer is written under it, with the box in the window; whoever scrolls away, in the
 * conversation or in the page, is left where they went.
 */
function useFollowed(turns: readonly ChatTurn[], box: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDivElement>(null)
  const last = turns.at(-1)?.id
  useLayoutEffect(() => {
    const log = ref.current
    const question = log?.lastElementChild
    if (!log || last === undefined || !question) return
    const follow = () => {
      log.scrollTop += question.getBoundingClientRect().top - log.getBoundingClientRect().top
      box.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' })
    }
    follow()
    if (typeof ResizeObserver === 'undefined') return
    // Its size, not its words: a formula or a drawing takes its room after them.
    const rows = new ResizeObserver(follow)
    rows.observe(question)
    // Their hand, not the position: the box moves by itself while it grows.
    const theirs = (event: Event) => {
      if (event.type === 'keydown' && event.target instanceof HTMLTextAreaElement) return
      stop()
    }
    const stop = () => {
      rows.disconnect()
      for (const name of HANDS) window.removeEventListener(name, theirs)
    }
    for (const name of HANDS) window.addEventListener(name, theirs, { passive: true })
    return stop
  }, [last, box])
  return ref
}

function Turn({
  turn,
  onPlan,
  onAsk,
}: {
  turn: ChatTurn
  onPlan: (text: string) => void
  onAsk: ((question: string) => void) | null
}) {
  const { text, plan } = splitPlan(turn.answer)
  return (
    <article className="answer">
      <p className="answer-question">{turn.question}</p>
      {text ? (
        <div className="answer-text">
          <AskContext value={onAsk}>
            <RichText text={text} arriving={turn.state === 'running'} />
          </AskContext>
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
