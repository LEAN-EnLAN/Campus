import { useId, useState, type CSSProperties } from 'react'

import { GlassFill } from '@/components/glass/glass'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import {
  formatQuota,
  quotaOf,
  studyDaysBetween,
  suggestStudyDays,
  type StudyGoal,
} from '@/domain/study-plan'
import { plural } from '@/lib/text/plural'

export type PlanDraft = Pick<StudyGoal, 'title' | 'unit' | 'subjectId'> & {
  total: number | null
  dueOn: string | null
  studyDays?: number
}

export type PlanValues = Pick<
  StudyGoal,
  'title' | 'unit' | 'subjectId' | 'total' | 'dueOn' | 'studyDays'
>

const MOST = 99_999

/**
 * The number, before saying yes to it: what, how much, by when, and how many of
 * the days are for studying. Moving the slider trades nights for amount, so the
 * cushion is something the student chooses instead of something that happens.
 */
export function PlanCard({
  draft,
  startsOn,
  night,
  subjectName,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  draft: PlanDraft
  /** First day it can be studied: today for a new plan. */
  startsOn: string
  /** Studies at night: the words say "noche". */
  night: boolean
  subjectName: string | null
  submitLabel: string
  onSubmit: (values: PlanValues) => void
  onCancel: () => void
}) {
  const id = useId()
  const [title, setTitle] = useState(draft.title)
  const [total, setTotal] = useState(draft.total ? String(draft.total) : '')
  const [unit, setUnit] = useState(draft.unit)
  const [dueOn, setDueOn] = useState(draft.dueOn ?? '')
  const [chosen, setChosen] = useState<number | null>(draft.studyDays ?? null)

  const available = dueOn > startsOn ? studyDaysBetween(startsOn, dueOn) : 0
  // Not rounded: a plan that was raised keeps its exact number when only its name changes.
  const studyDays =
    available === 0
      ? 0
      : Math.min(available, Math.max(1, chosen ?? suggestStudyDays(available)))
  const shownDays = Math.round(studyDays)
  const amount = Number.isInteger(Number(total)) && Number(total) <= MOST ? Number(total) : 0
  const ready = title.trim() !== '' && amount > 0 && studyDays > 0
  const quota =
    ready || (amount > 0 && studyDays > 0) ? quotaOf({ total: amount, studyDays }) : null
  const cushion = available - shownDays
  // Enter writes it, Enter again accepts it; if something is missing, start there.
  const [startAt] = useState(() =>
    ready ? 'submit' : !draft.title ? 'title' : !draft.total ? 'total' : 'due',
  )
  const [one, many] = night ? ['noche', 'noches'] : ['día', 'días']

  return (
    <form
      className="plan-card glass"
      aria-label={submitLabel}
      onSubmit={(event) => {
        event.preventDefault()
        if (!ready) return
        onSubmit({
          title: title.trim(),
          unit: unit.trim().toLocaleLowerCase('es') || 'cosas',
          subjectId: draft.subjectId,
          total: amount,
          dueOn,
          studyDays,
        })
      }}
    >
      <GlassFill />
      <output className="plan-card-number" aria-live="polite">
        <strong className="display">{quota === null ? '—' : formatQuota(quota)}</strong>
        <span>
          {unit || 'cosas'} por {one}
        </span>
      </output>

      <div className="plan-card-fields">
        <label className="plan-field plan-field-wide">
          <span>Qué</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus={startAt === 'title'}
            placeholder="Análisis II"
            required
          />
          {subjectName && subjectName !== title ? <small>De {subjectName}</small> : null}
        </label>
        <label className="plan-field">
          <span>Cuánto</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MOST}
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            autoFocus={startAt === 'total'}
            placeholder="500"
            required
          />
        </label>
        <label className="plan-field">
          <span>De qué</span>
          <input
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="ejercicios"
          />
        </label>
        <div className="plan-field">
          <span aria-hidden="true">Para cuándo</span>
          <DateField
            aria-label="Para cuándo"
            value={dueOn}
            min={startsOn}
            autoFocus={startAt === 'due'}
            onChange={(next) => {
              setDueOn(next)
              setChosen(null)
            }}
            required
          />
        </div>
      </div>

      {available > 1 ? (
        <div className="plan-slider">
          <label htmlFor={`${id}-days`}>
            <strong>
              {shownDays} {plural(shownDays, one, many)}
            </strong>{' '}
            {cushion > 0 ? `y ${cushion} de colchón` : 'sin colchón'}
          </label>
          <input
            id={`${id}-days`}
            type="range"
            min={1}
            max={available}
            value={shownDays}
            style={{ '--fill': (shownDays - 1) / (available - 1) } as CSSProperties}
            onChange={(e) => setChosen(Number(e.target.value))}
          />
        </div>
      ) : dueOn && available === 0 ? (
        <p className="plan-card-note">Esa fecha ya llegó.</p>
      ) : null}

      <div className="plan-card-actions">
        <Button
          type="submit"
          variant="primary"
          disabled={!ready}
          autoFocus={startAt === 'submit'}
        >
          {submitLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}
