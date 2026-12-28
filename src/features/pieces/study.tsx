import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { OPTION_LETTERS } from '@/domain/lesson'
import { sayMath } from '@/domain/say-math'
import { Inline, RichText } from '@/features/assistant/rich-text'

import type { Question } from './read'

const AWAY: CSSProperties = { visibility: 'hidden' }

/** Cards to remember with: one at a time, the back is a tap away. */
export function Cards({
  tarjetas,
}: {
  tarjetas: readonly { frente: string; dorso: string }[]
}) {
  const [at, setAt] = useState(0)
  const [turned, setTurned] = useState(false)
  const now = Math.min(at, tarjetas.length - 1)
  const card = tarjetas[now]!
  const go = (by: 1 | -1) => {
    setAt((now + by + tarjetas.length) % tarjetas.length)
    setTurned(false)
  }
  const said = sayMath(turned ? card.dorso : card.frente)
  return (
    <div className="piece cards">
      <button
        key={now}
        type="button"
        className="card"
        aria-label={said}
        data-turned={turned || undefined}
        onClick={() => setTurned(!turned)}
      >
        <Side of="front">{card.frente}</Side>
        <Side of="back">{card.dorso}</Side>
        {/* As tall as the tallest: the next one pushes nothing. */}
        {tarjetas.flatMap((one, i) =>
          i === now
            ? []
            : [one.frente, one.dorso].map((text, j) => (
                <Side key={`${i}-${j}`} of={j === 0 ? 'front' : 'back'} style={AWAY}>
                  {text}
                </Side>
              )),
        )}
      </button>
      {tarjetas.length > 1 ? (
        <div className="cards-nav">
          <button type="button" aria-label="Anterior" onClick={() => go(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <span>
            {now + 1} de {tarjetas.length}
          </span>
          <button type="button" aria-label="Siguiente" onClick={() => go(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  )
}

function Side({
  of,
  style,
  children,
}: {
  of: 'front' | 'back'
  style?: CSSProperties
  children: string
}) {
  return (
    <span className="card-side" data-side={of} style={style} aria-hidden="true">
      <span>
        <Inline text={children} />
      </span>
    </span>
  )
}

/** A question at a time. Whether it was right is said at once, and why. */
export function Quiz({ preguntas }: { preguntas: readonly Question[] }) {
  const [picked, setPicked] = useState<readonly (number | null)[]>([])
  const [at, setAt] = useState(0)
  const right = preguntas.filter((one, i) => picked[i] === one.correcta).length
  const answered = picked[at] ?? null
  const quiz = useRef<HTMLDivElement>(null)
  const used = useRef(false)

  // The button that was pressed goes away: the keyboard goes on from what took its place.
  useEffect(() => {
    if (!used.current) return
    quiz.current
      ?.querySelector<HTMLElement>('[data-now] [data-next]')
      ?.focus({ preventScroll: true })
  }, [at, answered])
  const move = (to: number) => {
    used.current = true
    setAt(to)
  }

  return (
    <div ref={quiz} className="piece quiz">
      {/* All in the same place, so that going on pushes nothing. */}
      {preguntas.map((question, i) => (
        <Turn key={i} now={i === at}>
          <Ask
            question={question}
            count={`${i + 1} de ${preguntas.length}`}
            answer={picked[i] ?? null}
            last={i + 1 === preguntas.length}
            onPick={(option) => {
              used.current = true
              setPicked(preguntas.map((_, j) => (j === i ? option : (picked[j] ?? null))))
            }}
            onNext={() => move(i + 1)}
          />
        </Turn>
      ))}
      <Turn now={at >= preguntas.length}>
        <div className="quiz-end">
          <p className="quiz-score" data-next="" tabIndex={-1}>
            <b>{right}</b> de {preguntas.length}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setPicked([])
              move(0)
            }}
          >
            Otra vez
          </Button>
        </div>
      </Turn>
    </div>
  )
}

function Turn({ now, children }: { now: boolean; children: ReactNode }) {
  return (
    <div className="quiz-turn" data-now={now || undefined} style={now ? undefined : AWAY}>
      {children}
    </div>
  )
}

function Ask({
  question,
  count,
  answer,
  last,
  onPick,
  onNext,
}: {
  question: Question
  count: string
  answer: number | null
  last: boolean
  onPick: (option: number) => void
  onNext: () => void
}) {
  const { texto, opciones, correcta, porque } = question
  const done = answer !== null
  return (
    <>
      <p className="quiz-count">{count}</p>
      <div className="quiz-question" data-next={done ? undefined : ''} tabIndex={-1}>
        <Inline text={texto} />
      </div>
      <div className="lesson-options" role="group" aria-label="Opciones">
        {opciones.map((option, i) => {
          const mark = !done
            ? undefined
            : i === correcta
              ? 'bien'
              : i === answer
                ? 'mal'
                : undefined
          const verdict = mark && (mark === 'bien' ? 'Es esta' : 'No es esta')
          return (
            <button
              key={i}
              type="button"
              disabled={done}
              data-mark={mark}
              data-chosen={mark ? '' : undefined}
              aria-label={`${OPTION_LETTERS[i]}: ${sayMath(option)}${verdict ? `. ${verdict}` : ''}`}
              onClick={() => onPick(i)}
            >
              <kbd aria-hidden="true">{OPTION_LETTERS[i]}</kbd>
              <span className="quiz-option">
                <Inline text={option} />
              </span>
              {verdict ? <span className="quiz-mark">{verdict}</span> : null}
            </button>
          )
        })}
      </div>
      {/* Always there, with the room of what it is going to say: answering moves nothing. */}
      <div className="quiz-foot" style={done ? undefined : AWAY}>
        <div>{porque ? <RichText text={porque} /> : null}</div>
        <Button variant="primary" data-next={done ? '' : undefined} onClick={onNext}>
          {last ? 'Ver cómo te fue' : 'Siguiente'}
        </Button>
      </div>
      <p className="sr-only" aria-live="polite">
        {done
          ? `${answer === correcta ? 'Bien.' : `Era la ${OPTION_LETTERS[correcta]}.`} ${sayMath(porque)}`
          : ''}
      </p>
    </>
  )
}
