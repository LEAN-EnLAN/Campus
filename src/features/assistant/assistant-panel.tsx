import { Link } from '@tanstack/react-router'
import { ArrowUp, CalendarPlus, RotateCcw, Square, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import { ErrorState } from '@/components/empty-state'
import { Button, buttonVariants } from '@/components/ui/button'
import { useLayer } from '@/components/ui/layers'
import type { AssistantErrorKind } from '@/lib/ai/errors'
import { PROVIDERS } from '@/lib/ai/providers'
import { cn } from '@/lib/utils'

import { useAssistantData } from './context'
import { RichText } from './rich-text'
import { useAssistantSettings } from './storage'
import type { ItemProposal } from './tools'
import { useAssistantChat, type ChatEntry } from './use-assistant-chat'

export const SUGGESTED_PROMPTS = [
  '¿Qué hago hoy?',
  '¿Qué final me conviene rendir primero?',
  'Armame un plan para esta semana',
  '¿Qué curso el cuatri que viene?',
] as const

/** What is solved where the key and the model are chosen. */
const IN_SETTINGS: ReadonlySet<AssistantErrorKind> = new Set([
  'invalid_key',
  'permission',
  'billing',
  'not_found',
  'too_long',
])

/**
 * The study assistant: a right-side sheet on desktop, a bottom sheet on a phone.
 *
 * Modal on purpose (focus trap, Escape, focus restore — the same contract as
 * `Modal`), but kept mounted while closed so a conversation survives closing it.
 */
export function AssistantPanel({
  open,
  onOpenChange,
  onProposeItem,
  asked = null,
}: {
  open: boolean
  /** A question that came with the opening: it is sent as soon as there is data. */
  asked?: { text: string } | null
  onOpenChange: (open: boolean) => void
  /** "Revisar y guardar" on a proposal: open Quick capture with it. Nothing is saved here. */
  onProposeItem: (proposal: ItemProposal) => void
}) {
  const titleId = useId()
  const purposeId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const settings = useAssistantSettings()
  const { data, isLoading, retry } = useAssistantData()
  const chat = useAssistantChat(settings, data)
  const [draft, setDraft] = useState('')

  const sent = useRef<{ text: string } | null>(null)
  const { send, busy } = chat
  const ready = open && settings !== null && data !== null && !busy
  useEffect(() => {
    if (!ready || !asked || sent.current === asked) return
    sent.current = asked
    void send(asked.text)
    // `send` is made again on every render; what matters is the question.
  }, [ready, asked])

  const close = () => onOpenChange(false)
  useLayer(open, panelRef, { onClose: close, initialFocus: inputRef })

  // Follow the answer as it streams in, unless the student went up to read.
  const following = useRef(true)
  useEffect(() => {
    const list = listRef.current
    if (list && following.current) list.scrollTop = list.scrollHeight
  }, [open, chat.entries])

  // The box grows with what is typed, up to its `max-h`.
  useLayoutEffect(() => {
    const box = inputRef.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [open, draft])

  if (!open) return null

  function submit(text: string) {
    if (!text.trim() || chat.busy) return
    following.current = true
    void chat.send(text)
    setDraft('')
  }

  /** What was pressed goes away with the press: the focus stays in the conversation. */
  function ask(text: string) {
    submit(text)
    listRef.current?.focus({ preventScroll: true })
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit(draft)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end">
      <div
        aria-hidden="true"
        onClick={close}
        className="motion-safe:animate-fade-in absolute inset-0 bg-(--scrim) backdrop-blur-[6px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={settings ? purposeId : undefined}
        className={cn(
          'bg-paper-elevated shadow-overlay relative flex w-full flex-col',
          'max-h-sheet rounded-t-3xl md:m-3 md:max-h-none md:w-md md:rounded-3xl',
          'motion-safe:animate-fade-in',
        )}
      >
        <div className="border-rule flex items-center gap-3 border-b-(length:--hairline) px-5 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-ink text-lg font-semibold tracking-tight">
              Agente
            </h2>
            {settings ? (
              <p id={purposeId} className="text-ink-muted text-sm leading-snug">
                Lo que preguntás va a {PROVIDERS[settings.provider].name}.
              </p>
            ) : null}
          </div>
          {settings && chat.entries.length > 0 ? (
            <Button
              variant="ghost"
              size="icon-touch"
              onClick={() => {
                chat.reset()
                inputRef.current?.focus()
              }}
              aria-label="Nueva conversación"
            >
              <RotateCcw aria-hidden="true" />
            </Button>
          ) : null}
          <Button variant="ghost" size="icon-touch" onClick={close} aria-label="Cerrar agente">
            <X aria-hidden="true" />
          </Button>
        </div>

        {!settings ? (
          <NoKeyState onNavigate={close} />
        ) : (
          <>
            <div
              ref={listRef}
              role="log"
              aria-label="Conversación"
              aria-busy={chat.busy}
              tabIndex={0}
              onScroll={({ currentTarget: list }) => {
                following.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48
              }}
              className="flex min-h-48 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-5 py-4 -outline-offset-2"
            >
              {chat.entries.length === 0 && !data && !isLoading ? (
                <ErrorState
                  quiet
                  title="No pudimos leer tus fechas"
                  onRetry={retry}
                  className="my-auto"
                />
              ) : chat.entries.length === 0 ? (
                <Suggestions disabled={!data || chat.busy} loading={isLoading} onPick={ask} />
              ) : (
                chat.entries.map((entry, i) => (
                  <Bubble
                    key={entry.id}
                    entry={entry}
                    onProposeItem={onProposeItem}
                    onRetry={i === chat.entries.length - 1 ? chat.retry : null}
                    onSettings={close}
                  />
                ))
              )}
            </div>

            <form
              className="border-rule border-t-(length:--hairline) px-4 pt-3 pb-4"
              onSubmit={(event) => {
                event.preventDefault()
                submit(draft)
              }}
            >
              <div className="bg-fill flex items-end gap-2 rounded-2xl p-1.5 pl-3.5 transition-shadow focus-within:shadow-(--focus-ring)">
                <label htmlFor={`${titleId}-input`} className="sr-only">
                  Tu pregunta
                </label>
                <textarea
                  data-bare
                  id={`${titleId}-input`}
                  ref={inputRef}
                  rows={1}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={onInputKeyDown}
                  placeholder="Preguntá sobre tus materias o fechas…"
                  className="text-ink placeholder:text-ink-faint max-h-32 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-sm leading-relaxed outline-none"
                />
                {chat.busy ? (
                  <Button
                    variant="secondary"
                    size="icon"
                    className="size-11 rounded-full"
                    // The second click of a double one on "Enviar" lands here.
                    onClick={(event) => (event.detail > 1 ? undefined : chat.stop())}
                    aria-label="Frenar respuesta"
                  >
                    <Square aria-hidden="true" className="size-3.5 fill-current" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    variant="primary"
                    size="icon"
                    className="size-11 rounded-full"
                    disabled={!draft.trim() || !data}
                    aria-label="Enviar pregunta"
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                )}
              </div>
              <p className="text-ink-muted mt-2 px-1 text-xs">
                Puede equivocarse: revisá las fechas.
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

function NoKeyState({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 py-12 text-center">
      <p className="text-ink max-w-72 text-sm leading-relaxed">Falta elegir quién responde.</p>
      <Link
        to="/settings"
        search={{ seccion: 'asistente' }}
        onClick={onNavigate}
        className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'rounded-full')}
      >
        Elegir
      </Link>
    </div>
  )
}

function Suggestions({
  disabled,
  loading,
  onPick,
}: {
  disabled: boolean
  loading: boolean
  onPick: (prompt: string) => void
}) {
  return (
    <div className="my-auto flex flex-col gap-4 py-4">
      <p className="text-ink text-base font-medium">¿En qué te doy una mano?</p>
      <ul className="flex flex-wrap gap-2" aria-label="Preguntas sugeridas">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(prompt)}
              className="btn-quiet text-ink min-h-11 rounded-3xl px-4 text-left text-sm transition-[background-color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
      {loading ? <p className="text-ink-muted text-xs">Cargando tu cursada…</p> : null}
    </div>
  )
}

function Bubble({
  entry,
  onProposeItem,
  onRetry,
  onSettings,
}: {
  entry: ChatEntry
  onProposeItem: (proposal: ItemProposal) => void
  /** Only the last one can be asked again. */
  onRetry: (() => void) | null
  onSettings: () => void
}) {
  if (entry.role === 'user') {
    return (
      <div className="bg-accent text-on-tint max-w-[85%] self-end rounded-2xl rounded-br-md px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap">
        {entry.text}
      </div>
    )
  }
  const waiting = entry.state === 'streaming' && entry.text === ''
  return (
    <div className="flex max-w-[92%] flex-col gap-2 self-start">
      {waiting ? (
        <p className="bg-fill-strong text-ink-muted rounded-2xl rounded-bl-md px-4 py-2.5 text-sm">
          <span className="motion-safe:animate-pulse">Mirando tus datos…</span>
        </p>
      ) : entry.text ? (
        <div className="bg-fill-strong text-ink rounded-2xl rounded-bl-md px-4 py-2.5 text-sm leading-relaxed">
          <RichText text={entry.text} arriving={entry.state === 'streaming'} />
          {entry.state === 'streaming' ? (
            <span
              aria-hidden="true"
              className="bg-accent ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 rounded-sm motion-safe:animate-pulse"
            />
          ) : null}
        </div>
      ) : null}
      {entry.proposals.map((proposal, index) => (
        <ProposalCard
          key={index}
          proposal={proposal}
          onReview={() => onProposeItem(proposal)}
        />
      ))}
      {entry.state === 'stopped' ? (
        <p className="text-ink-muted text-xs">Frenaste la respuesta.</p>
      ) : null}
      {entry.tooLong ? (
        <p className="text-ink-muted text-xs">Se cortó por lo larga. Pedile que siga.</p>
      ) : null}
      {entry.error ? (
        <>
          <p role="alert" className="text-danger text-sm font-medium">
            {entry.error.message}
          </p>
          {onRetry ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={onRetry}>
                Probar de nuevo
              </Button>
              {IN_SETTINGS.has(entry.error.kind) ? (
                <Link
                  to="/settings"
                  search={{ seccion: 'asistente' }}
                  onClick={onSettings}
                  className={buttonVariants({ size: 'sm' })}
                >
                  Ver agentes
                </Link>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

function ProposalCard({
  proposal,
  onReview,
}: {
  proposal: ItemProposal
  onReview: () => void
}) {
  return (
    <div className="bg-fill rounded-2xl p-4">
      <p className="text-ink-muted text-xs font-medium">{proposal.kindLabel}</p>
      <p className="text-ink mt-1 text-sm font-semibold">{proposal.title}</p>
      <p className="text-ink-muted text-sm">
        {[proposal.subjectName, proposal.whenLabel ?? 'Sin fecha'].filter(Boolean).join(' · ')}
      </p>
      <Button variant="primary" size="md" className="mt-3 rounded-full" onClick={onReview}>
        <CalendarPlus aria-hidden="true" />
        Revisar y guardar
      </Button>
      <p className="text-ink-muted mt-2 text-xs">No se guarda nada hasta que confirmes.</p>
    </div>
  )
}
