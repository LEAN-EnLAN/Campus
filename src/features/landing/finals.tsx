import { useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui/button'
import { plural } from '@/lib/text/plural'

import { prefersStill } from './still'
import { useSwing } from './swing'
import { Title } from './title'
import { finalsLeft, HUNG } from './try-plan'

const NONE: ReadonlySet<string> = new Set()

/** Which of those still hanging to sit first. */
const firstOf = (sat: ReadonlySet<string>) =>
  finalsLeft(sat).find((f) => HUNG.some((h) => h.subject.id === f.subject.id))

/**
 * "Finales colgados", taken at its word: they hang from a line, in the app's own order.
 * The one to sit first is the one in orange; take it down and the next one is.
 */
export function Finals() {
  const [sat, setSat] = useState(NONE)
  const line = useRef<HTMLOListElement>(null)
  const again = useRef<HTMLButtonElement>(null)
  useSwing(line)
  /** The line is longer than a phone: once one has fallen, it runs on to the next. */
  function pull(taken: ReadonlySet<string>) {
    const at = HUNG.findIndex((h) => h.subject.id === firstOf(taken)?.subject.id)
    const sheet = line.current?.querySelectorAll('button').item(at)?.parentElement
    if (!sheet || !line.current) return
    line.current.scrollTo?.({
      left: sheet.offsetLeft - (line.current.clientWidth - sheet.offsetWidth) / 2,
      behavior: prefersStill() ? 'instant' : 'smooth',
    })
  }
  const left = HUNG.length - sat.size
  const first = firstOf(sat)

  return (
    <section id="finales" aria-labelledby="lp-finals" className="lp-finals">
      <div className="lp-head">
        <Title id="lp-finals">
          {left === 0
            ? 'Ningún final colgado.'
            : `${COUNT[left]} ${plural(left, 'final colgado', 'finales colgados')}.`}
        </Title>
        {left < HUNG.length ? (
          <Button
            ref={again}
            size="lg"
            onClick={(event) => {
              // This button goes away: by keyboard, on to the first sheet.
              if (event.detail === 0) flushSync(() => setSat(NONE))
              else setSat(NONE)
              pull(NONE)
              if (event.detail === 0) line.current?.querySelector('button')?.focus()
            }}
          >
            Volver a colgarlos
          </Button>
        ) : (
          <p>Rendí primero el naranja.</p>
        )}
      </div>
      <ol ref={line} className="lp-line">
        <Cord />
        {HUNG.map(({ subject, opensToTake }, i) => {
          const down = sat.has(subject.id)
          const isFirst = first?.subject.id === subject.id
          return (
            <li
              key={subject.id}
              data-down={down || undefined}
              style={{ '--i': i } as CSSProperties}
            >
              <img src="/landing/broche.webp" alt="" width="80" height="300" loading="lazy" />
              <button
                type="button"
                data-hung
                data-first={isFirst || undefined}
                disabled={down}
                onClick={(event) => {
                  const next = new Set([...sat, subject.id])
                  setSat(next)
                  window.setTimeout(() => pull(next), prefersStill() ? 0 : FALLEN)
                  // By keyboard, the focus goes on to the next one instead of falling too.
                  if (event.detail > 0) return
                  const after = HUNG.findIndex((h) => !next.has(h.subject.id))
                  if (after < 0) again.current?.focus()
                  else line.current?.querySelectorAll('button').item(after)?.focus()
                }}
              >
                <small>{isFirst ? 'Primero este' : null}</small>
                <strong className="display">{subject.name}</strong>
                <span>
                  Sin este no cursás {either.format(opensToTake.map((f) => f.subject.name))}.
                </span>
                <em>Ya lo rendí</em>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** By now the sheet is off the picture. */
const FALLEN = 450

const COUNT = ['Cero', 'Un', 'Dos', 'Tres', 'Cuatro']
const either = {
  format: (names: readonly string[]) =>
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ni ${names.at(-1)}`,
}

/** Tied at both ends of the window, it gives in the middle: sheets hang from this curve. */
const Cord = () => (
  <li aria-hidden="true" className="lp-cord">
    <svg viewBox="0 0 100 10" preserveAspectRatio="none">
      <path d="M0 0Q50 20 100 0" />
    </svg>
  </li>
)
