import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'

import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { readable } from '@/domain/piece-code'
import { answerNote, citedIn, isWeb } from '@/domain/citations'
import { siteOf } from '@/domain/research'
import { RichText, WordsContext } from '@/features/assistant/rich-text'
import { AskContext } from '@/features/pieces/ask-context'
import { Composer } from '@/features/study/composer'
import type { Passage } from '@/lib/sources/client'

import {
  askMore,
  leaveAnswers,
  retryAnswer,
  stopAnswer,
  type Answers,
  type Entry,
} from './answer'
import { detailOf, nameOf, SourceCard, useCitedWords, type Shown } from './source-card'
import { useDraft } from './use-draft'
import { useSaveNote } from './use-save-note'
import { useWayBack } from './use-way-back'

/** Questions over the student's own material, each answer beside what it leans on. */
export function AnswerView({ answers }: { answers: Answers }) {
  const { entries, passages } = answers
  const last = entries.at(-1)
  const [draft, setDraft] = useDraft(`respuesta-${answers.id}`)
  const [shown, setShown] = useState<Shown | null>(null)
  const end = useRef<HTMLElement>(null)
  const done = entries.filter((entry) => entry.state === 'done')
  const { save, saving, saved } = useSaveNote(`${answers.id} ${done.length}`)
  const wayBack = useWayBack()

  function leave() {
    const back = leaveAnswers()
    // One on its way is nowhere else, and neither is what they asked.
    if (last?.state === 'arriving' || (done.length > 0 && !saved))
      wayBack('Saliste de la respuesta.', back)
  }

  // A new question goes to the top of the window, and its answer grows under it.
  useEffect(() => {
    if (entries.length > 1) end.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [entries.length])

  return (
    <div className="lesson reply">
      <header className="lesson-top">
        <h1 tabIndex={-1}>{entries[0]?.question}</h1>
        <Button variant="ghost" size="sm" onClick={leave}>
          Salir
        </Button>
      </header>
      {entries.map((entry, i) => (
        <article
          key={entry.id}
          ref={i === entries.length - 1 ? end : undefined}
          className="reply-sheet glass"
          aria-label={entry.question}
          aria-busy={entry.state === 'arriving'}
        >
          <GlassFill />
          {i > 0 ? <h2>{entry.question}</h2> : null}
          <Reply
            entry={entry}
            last={i === entries.length - 1}
            research={answers.research === true && i === 0}
            passages={passages}
            onSource={(passage, anchor) => setShown({ passage, anchor })}
          />
        </article>
      ))}
      <div className="reply-more">
        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={(question) => {
            askMore(question)
            setDraft('')
          }}
          label="Otra pregunta"
          placeholder="Otra pregunta"
          busy={last?.state === 'arriving'}
          onStop={stopAnswer}
          footer={
            save ? (
              <button
                type="button"
                className="learn-notes"
                disabled={saving || saved || done.length === 0}
                onClick={() =>
                  void save(entries[0]?.question ?? '', async () => {
                    const { toMarkdown } = await import('@/features/pieces/to-markdown')
                    const written = done.map((one) => ({ ...one, text: toMarkdown(one.text) }))
                    return answerNote(written, passages)
                  })
                }
              >
                Guardar en Notas
              </button>
            ) : null
          }
        />
      </div>
      <SourceCard shown={shown} onClose={() => setShown(null)} />
    </div>
  )
}

function Reply({
  entry,
  last,
  research,
  passages,
  onSource,
}: {
  entry: Entry
  last: boolean
  research: boolean
  passages: readonly Passage[]
  onSource: (passage: Passage, anchor: DOMRect) => void
}) {
  const words = useCitedWords(passages, onSource)
  const cited = entry.state === 'done' ? citedIn(readable(entry.text), passages.length) : []

  return (
    <>
      {research ? (
        <Progress entry={entry} sources={passages.length} cited={cited.length} />
      ) : null}
      <div className="reply-text" aria-live="polite">
        {entry.text ? (
          <WordsContext value={words}>
            <AskContext value={last && entry.state === 'done' ? askMore : null}>
              <RichText text={entry.text} arriving={entry.state === 'arriving'} />
            </AskContext>
          </WordsContext>
        ) : null}
        {!entry.text && entry.plan.length > 0 ? (
          <ul className="research-plan">
            {entry.plan.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        ) : null}
        {entry.state === 'arriving' && !entry.text && !research ? (
          <p className="lesson-waiting">
            <span aria-hidden="true" className="lesson-pulse" />
            {entry.looking || 'Pensando'}
          </p>
        ) : null}
      </div>
      {entry.state === 'error' ? (
        <div role="alert" className="lesson-error">
          <p>{entry.error}</p>
          <Button variant="primary" onClick={retryAnswer}>
            Probar de nuevo
          </Button>
          <Link to="/settings" search={{ seccion: 'asistente' }} className="quiet-link">
            Ver agentes
          </Link>
        </div>
      ) : null}
      {cited.length > 0 ? (
        <ul className="reply-sources" aria-label="Fuentes">
          {cited.map((n) => {
            const passage = passages[n - 1]!
            return (
              <li key={n}>
                <button
                  type="button"
                  onClick={(event) =>
                    onSource(passage, event.currentTarget.getBoundingClientRect())
                  }
                >
                  <b className="cite">{n}</b>
                  <span>
                    <strong>{nameOf(passage)}</strong>
                    <span>{detailOf(passage)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </>
  )
}

const STAGES = ['Armando el plan', 'Buscando', 'Escribiendo', 'Revisando cada cita'] as const

/** Where the research is; after it, what it stands on. One line that never changes height. */
function Progress({ entry, sources, cited }: { entry: Entry; sources: number; cited: number }) {
  const { stage, looking } = entry
  if (entry.state === 'error' || (!stage && sources === 0)) return null
  const where = looking ? siteLabel(looking) : ''
  return (
    <div className="research-line" data-done={!stage || undefined}>
      <p role="status">
        {stage
          ? STAGES[stage - 1]
          : `${sources} ${sources === 1 ? 'fuente leída' : 'fuentes leídas'}, ${cited} en el informe`}
      </p>
      {stage === 2 ? <span>{where}</span> : null}
      <ol aria-hidden="true">
        {STAGES.map((name, i) => (
          <li
            key={name}
            data-state={!stage || i + 1 < stage ? 'done' : i + 1 === stage ? 'now' : undefined}
          />
        ))}
      </ol>
    </div>
  )
}
const siteLabel = (looking: string) => (isWeb(looking) ? siteOf(looking) : looking)
