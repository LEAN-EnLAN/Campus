import { Minus, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'

import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import type { BlockFeeling } from '@/domain/study-plan'

const FEELINGS: { value: BlockFeeling; label: string }[] = [
  { value: 'more', label: 'Podía seguir' },
  { value: 'right', label: 'Justo' },
  { value: 'lost', label: 'Me fui antes' },
]

/**
 * After a block: how many, and how it felt. The feeling saves, so with the
 * suggested amount right it is one tap.
 */
export function BlockReview({
  minutes,
  unit,
  suggested,
  max,
  onSave,
  onDiscard,
}: {
  minutes: number
  unit: string
  suggested: number
  max: number
  onSave: (amount: number, feeling: BlockFeeling) => void
  onDiscard: () => void
}) {
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  // As typed: a box that is being emptied to write another number is not a zero.
  const [typed, setTyped] = useState(String(suggested))
  const clamp = (n: number) => Math.min(max, Math.max(0, Math.round(n) || 0))
  const amount = clamp(Number(typed))
  const step = (by: number) => setTyped(String(clamp(amount + by)))

  useEffect(() => heading.current?.focus(), [])

  return (
    <section className="review glass" aria-labelledby={`${id}-title`}>
      <GlassFill />
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="display">
        {minutes} {minutes === 1 ? 'minuto' : 'minutos'}. ¿Cuánto hiciste?
      </h2>
      <div className="review-amount">
        <Button
          variant="outline"
          size="icon-touch"
          aria-label="Uno menos"
          onClick={() => step(-1)}
        >
          <Minus aria-hidden="true" />
        </Button>
        <label>
          <span className="sr-only">Cantidad de {unit}</span>
          <input
            data-bare
            className="display"
            type="number"
            inputMode="numeric"
            min={0}
            max={max}
            value={typed}
            style={{ '--digits': Math.max(2, typed.length) } as CSSProperties}
            onFocus={(e) => e.target.select()}
            onChange={(e) =>
              setTyped(Number(e.target.value) > max ? String(max) : e.target.value)
            }
            onBlur={() => setTyped(String(amount))}
          />
        </label>
        <Button
          variant="outline"
          size="icon-touch"
          aria-label="Uno más"
          onClick={() => step(1)}
        >
          <Plus aria-hidden="true" />
        </Button>
        <span className="review-unit">{unit}</span>
      </div>
      <p id={`${id}-how`} className="review-how">
        ¿Y la cabeza?
      </p>
      <div role="group" aria-labelledby={`${id}-how`} className="review-feelings">
        {FEELINGS.map((f) => (
          <button key={f.value} type="button" onClick={() => onSave(amount, f.value)}>
            <span className="display">{f.label}</span>
          </button>
        ))}
      </div>
      <button type="button" className="quiet-link" onClick={onDiscard}>
        No contar este bloque
      </button>
    </section>
  )
}
