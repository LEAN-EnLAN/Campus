import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'

import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import {
  lastLesson,
  lessonNote,
  NUDGES,
  OPTION_LETTERS,
  pathOf,
  recordLesson,
  scoreOf,
  type Verdict,
} from '@/domain/lesson'
import { sayMath } from '@/domain/say-math'
import { setLessons } from '@/domain/study-data'
import { studyDayOf } from '@/domain/study-plan'
import { Inline, RichText } from '@/features/assistant/rich-text'
import { Composer } from '@/features/study/composer'
import { DictateButton } from '@/features/study/dictate-button'
import { useStudy } from '@/features/study/use-study'

import { howKnown } from './idea-map'
import { answerStep, leaveLesson, markSaved, tryAgain, type Lesson, type Turn } from './lesson'
import { useDraft } from './use-draft'
import { useSaveNote } from './use-save-note'
import { comesBack } from './when'
import { useTeacher } from './use-teacher'
import { useWayBack } from './use-way-back'

const SAYS: Record<Verdict, string> = { bien: 'Bien', casi: 'Casi', mal: 'Todavía no' }

/** One step on the screen. The ones before are a dot away. */
export function LessonView({ lesson }: { lesson: Lesson }) {
  const { turns } = lesson
  const last = turns.at(-1)
  // While the next one has not said a word, the step being corrected stays.
  const silent = last?.state === 'arriving' && last.raw === ''
  const latest = silent && turns.length > 1 ? turns.length - 2 : turns.length - 1
  const [back, setBack] = useState<number | null>(null)
  const at = back ?? latest
  const turn = turns[at]
  const stage = useRef<HTMLElement>(null)
  const wayBack = useWayBack()

  function leave() {
    const back = leaveLesson()
    if (turns.some((one) => one.answer !== null) && !last?.step.end)
      wayBack('Saliste de la clase.', back)
  }

  // Each step starts at its top, and is where the keyboard and the reader are.
  useEffect(() => {
    setBack(null)
    window.scrollTo({ top: 0 })
    const at = document.activeElement
    if (!at || at === document.body || stage.current?.contains(at))
      stage.current?.focus({ preventScroll: true })
  }, [latest, turns.length])

  const live = back === null && turn?.state === 'done' && turn.answer === null
  useEffect(() => {
    if (!live) return
    const options = turn?.step.options.length ?? 0
    const onKey = (event: KeyboardEvent) => {
      // A key held down answers one question, not the next one too.
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      if ((event.target as HTMLElement).closest('input, textarea, [role="dialog"]')) return
      const key = event.key.toUpperCase()
      const option = /^[1-5]$/.test(key)
        ? Number(key) - 1
        : OPTION_LETTERS.indexOf(key as (typeof OPTION_LETTERS)[number])
      if (option < 0 || option >= options) return
      event.preventDefault()
      answerStep({ option })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [live, turn])

  if (!turn) return null
  const { ideas, of } = pathOf(turns.map((one) => one.step))
  const dot = (i: number) => {
    // The colour of a dot is how that step was answered: the next one says it.
    const verdict = turns[i + 1]?.step.verdict ?? null
    return (
      <button
        key={turns[i]!.id}
        type="button"
        aria-label={`Paso ${i + 1}${verdict ? `, ${SAYS[verdict].toLowerCase()}` : ''}`}
        aria-current={i === at ? 'step' : undefined}
        data-verdict={verdict ?? undefined}
        disabled={i > latest}
        onClick={() => setBack(i === latest ? null : i)}
      />
    )
  }
  return (
    <div className="lesson">
      <header className="lesson-top">
        <h1 tabIndex={-1}>{lesson.topic}</h1>
        <Button variant="ghost" size="sm" onClick={leave}>
          Salir
        </Button>
        {ideas.length > 0 ? (
          <ol className="lesson-path" aria-label="El plan">
            {ideas.map((idea, n) => (
              <li
                key={n}
                aria-label={`${sayMath(idea.name)}, ${howKnown(idea)}`}
                data-verdict={idea.verdict ?? undefined}
                data-here={of[at] === n || undefined}
              >
                <span className="lesson-idea">
                  <Inline text={idea.name} />
                </span>
                <span className="lesson-dots">
                  {turns.map((_, i) => (of[i] === n ? dot(i) : null))}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="lesson-path lesson-dots" role="group" aria-label="Pasos">
            {turns.map((_, i) => dot(i))}
          </div>
        )}
      </header>

      <section
        ref={stage}
        tabIndex={-1}
        className="lesson-stage glass"
        aria-label={`Paso ${at + 1}`}
        aria-busy={last?.state === 'arriving'}
      >
        <GlassFill />
        <div className="lesson-says" key={turn.id} aria-live="polite">
          {turn.step.verdict ? (
            <p className="lesson-verdict" data-verdict={turn.step.verdict}>
              <VerdictMark verdict={turn.step.verdict} /> {SAYS[turn.step.verdict]}
            </p>
          ) : null}
          {turn.step.text ? (
            <div className="lesson-text">
              <RichText
                text={turn.step.text}
                arriving={turn.state === 'arriving' && !turn.step.question}
              />
            </div>
          ) : null}
          {turn.step.question ? (
            <div className="lesson-question">
              <RichText text={turn.step.question} />
            </div>
          ) : null}
          {turn.raw === '' && turn.state === 'arriving' ? (
            <Waiting looking={turn.looking} first={turns.length === 1} />
          ) : null}
        </div>
        {turn.step.end ? (
          turn.state === 'done' ? (
            <End lesson={lesson} turn={turn} />
          ) : null
        ) : (
          <Answer
            key={`answer-${turn.id}`}
            turn={turn}
            live={live}
            // Only the script knows its lines; it cannot read what you write.
            typing={lesson.teacher.kind !== 'sample'}
            waiting={silent && back === null ? (last?.looking ?? '') : null}
          />
        )}
      </section>
    </div>
  )
}

function VerdictMark({ verdict }: { verdict: Verdict }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="lesson-mark">
      <path
        d={
          verdict === 'bien'
            ? 'm3.5 8.5 3 3 6-7'
            : verdict === 'casi'
              ? 'M3 9.5c1.7-2.6 3.3-2.6 5-1s3.3 1.6 5-1'
              : 'M12.5 6.5A5 5 0 1 0 13 9M12.7 3v3.7H9'
        }
      />
    </svg>
  )
}

export function Waiting({ looking, first }: { looking: string | null; first?: boolean }) {
  return (
    <p className="lesson-waiting">
      <span aria-hidden="true" className="lesson-pulse" />
      {looking ? `Mirando ${looking}` : first ? 'Preparando la clase' : 'Corrigiendo'}
    </p>
  )
}

function Answer({
  turn,
  live,
  typing,
  waiting,
}: {
  turn: Turn
  live: boolean
  typing: boolean
  /** The next step is on its way: what it is looking at, or ''. */
  waiting: string | null
}) {
  const { ear } = useTeacher()
  const [draft, setDraft] = useDraft(`paso-${turn.id}`)
  const [problem, setProblem] = useState<string | null>(null)
  const typed = useRef('')
  const { options } = turn.step

  return (
    <div className="lesson-answer">
      {options.length > 0 ? (
        <div className="lesson-options" role="group" aria-label="Opciones">
          {options.map((option, i) => (
            <button
              key={i}
              type="button"
              disabled={!live}
              data-chosen={turn.option === i || undefined}
              aria-label={`${OPTION_LETTERS[i]}: ${sayMath(option)}`}
              aria-pressed={turn.answer === null ? undefined : turn.option === i}
              onClick={() => answerStep({ option: i })}
            >
              <kbd aria-hidden="true">{OPTION_LETTERS[i]}</kbd>
              <span>
                <Inline text={option} />
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {turn.state === 'error' ? (
        <div role="alert" className="lesson-error">
          <p>{turn.error}</p>
          <Button variant="primary" onClick={tryAgain}>
            Probar de nuevo
          </Button>
          <Link to="/settings" search={{ seccion: 'asistente' }} className="quiet-link">
            Ver agentes
          </Link>
        </div>
      ) : turn.answer !== null && turn.option === null ? (
        <p className="lesson-said">{turn.answer}</p>
      ) : live && typing && options.length === 0 ? (
        <Composer
          value={draft}
          onChange={(next) => {
            setProblem(null)
            setDraft(next)
          }}
          onSubmit={(says) => {
            setDraft('')
            answerStep({ says })
          }}
          label="Tu respuesta"
          placeholder="Tu respuesta"
          autoFocus
          dictation={
            ear ? (
              <DictateButton
                key={ear}
                engine={ear}
                onText={(text) => setDraft([typed.current, text].filter(Boolean).join(' '))}
                onStart={() => (typed.current = draft.trim())}
                onError={setProblem}
              />
            ) : null
          }
        />
      ) : null}
      {problem ? (
        <p role="alert" className="text-danger text-sm">
          {problem}
        </p>
      ) : null}
      {turn.state !== 'error' ? (
        <div className="lesson-foot">
          {waiting !== null ? (
            <Waiting looking={waiting || null} />
          ) : (
            NUDGES.slice(0, typing ? undefined : 1).map((nudge) => (
              <button
                key={nudge.id}
                type="button"
                className="lesson-nudge"
                disabled={!live}
                onClick={() => answerStep({ says: nudge.says })}
              >
                {nudge.label}
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

function End({ lesson, turn }: { lesson: Lesson; turn: Turn }) {
  const study = useStudy()
  const { save, saving, saved } = useSaveNote(lesson.id)
  const now = new Date()
  const end = turn.step.end!
  const { right, answers } = scoreOf(lesson.turns.map((one) => one.step.verdict))
  const sample = lesson.teacher.kind === 'sample'
  const { change, data } = study

  // The end is reached once, whoever looks at it and however many times.
  useEffect(() => {
    if (sample || !markSaved()) return
    void change(
      setLessons((records) =>
        recordLesson(records, {
          id: lesson.id,
          topic: lesson.topic,
          subjectId: lesson.subjectId,
          day: studyDayOf(new Date()),
          right,
          answers,
          knows: end.knows,
          review: end.review,
          ideas: pathOf(lesson.turns.map((one) => one.step)).ideas,
        }),
      ),
    )
  }, [answers, change, end, lesson, right, sample])
  const record = sample ? null : lastLesson(data.lessons, lesson)

  return (
    <div className="lesson-end">
      {answers > 0 ? (
        <p className="lesson-score">
          <b>{String(right).replace('.', ',')}</b> de {answers}
        </p>
      ) : null}
      <div className="lesson-learned">
        <Learned title="Lo sabés" items={end.knows} verdict="bien" />
        <Learned title="Para repasar" items={end.review} verdict="casi" />
      </div>
      {record ? (
        <p className="lesson-next">
          Vuelve <strong>{comesBack(record, now).toLowerCase()}</strong>
        </p>
      ) : null}
      <div className="learn-row">
        <Button variant="primary" onClick={leaveLesson}>
          Listo
        </Button>
        {save && !sample ? (
          <Button
            variant="secondary"
            disabled={saving || saved}
            onClick={() =>
              void save(lesson.topic, async () => {
                const { toMarkdown } = await import('@/features/pieces/to-markdown')
                const steps = lesson.turns.map((one) => ({
                  ...one,
                  step: { ...one.step, text: toMarkdown(one.step.text) },
                }))
                return lessonNote(lesson.topic, steps)
              })
            }
          >
            Guardar en Notas
          </Button>
        ) : null}
        {sample ? (
          <Link
            to="/settings"
            search={{ seccion: 'asistente' }}
            className="quiet-link learn-choose"
          >
            Elegir quién enseña
          </Link>
        ) : null}
      </div>
    </div>
  )
}

function Learned({
  title,
  items,
  verdict,
}: {
  title: string
  items: readonly string[]
  verdict: Verdict
}) {
  if (items.length === 0) return null
  return (
    <section>
      <h2>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item} data-verdict={verdict}>
            <VerdictMark verdict={verdict} />
            <span>
              <Inline text={item} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
