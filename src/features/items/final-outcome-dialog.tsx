import { GraduationCap } from 'lucide-react'
import { useId, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import { Modal, ModalFooter, ModalHeader } from '@/components/ui/modal'
import { afterFailedFinal, type StudyRules } from '@/domain/study-rules'

export type FinalOutcome = 'passed' | 'failed' | 'absent'

export interface FinalOutcomeResult {
  outcome: FinalOutcome
  /** Should the subject's state follow the result? Never true for an absence. */
  updateSubject: boolean
  /** The nota, when the student gave one and the subject is being updated. */
  grade: number | null
}

const OUTCOMES: { value: FinalOutcome; label: string }[] = [
  { value: 'passed', label: 'Aprobé' },
  { value: 'failed', label: 'Desaprobé' },
  { value: 'absent', label: 'Ausente' },
]

const STATE_LABEL: Record<'passed' | 'failed', string> = {
  passed: 'Aprobada',
  failed: 'Desaprobada',
}

/** A nota as typed: 1–10, one decimal at most, comma or point. */
function parseGrade(text: string): number | null | 'invalid' {
  const trimmed = text.trim()
  if (trimmed === '') return null
  if (!/^\d{1,2}([.,]\d)?$/.test(trimmed)) return 'invalid'
  const value = Number(trimmed.replace(',', '.'))
  return value >= 1 && value <= 10 ? value : 'invalid'
}

/**
 * What happened at the Final.
 *
 * Marking a Final done used to be a tick. Agreed position: ask the result
 * (Aprobé / Desaprobé / Ausente) and OFFER to update the subject — never do it
 * silently, and never block: Cancelar leaves everything as it was.
 */
export function FinalOutcomeDialog({
  open,
  title,
  subjectName,
  rules = null,
  failedFinals = 0,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  /** The subject the Final belongs to, if any. */
  subjectName: string | null
  /** The reglamento, when we read it: it decides what a failed final means. */
  rules?: StudyRules | null
  /** Aplazos before this one. */
  failedFinals?: number
  onConfirm: (result: FinalOutcomeResult) => void
  onClose: () => void
}) {
  const titleId = useId()
  const outcomeErrorId = useId()
  const firstOutcome = useRef<HTMLInputElement>(null)
  const gradeInput = useRef<HTMLInputElement>(null)
  const [outcome, setOutcome] = useState<FinalOutcome | null>(null)
  const [update, setUpdate] = useState(true)
  const [gradeText, setGradeText] = useState('')
  const [submitted, setSubmitted] = useState(false)

  if (!open) return null

  const offersState = subjectName !== null && (outcome === 'passed' || outcome === 'failed')
  // Under a reglamento we know, a failed final is an aplazo: the cursada stands
  // until the last one. Without one, all we can offer is the student's own word.
  const aplazo = outcome === 'failed' && rules ? afterFailedFinal(failedFinals, rules) : null
  const asksGrade = offersState && update && aplazo === null
  const grade = parseGrade(gradeText)
  const outcomeError = submitted && outcome === null ? 'Elegí cómo te fue.' : null
  const gradeError =
    submitted && asksGrade && grade === 'invalid' ? 'La nota va de 1 a 10.' : null

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (outcome === null) {
      firstOutcome.current?.focus()
      return
    }
    if (asksGrade && grade === 'invalid') {
      gradeInput.current?.focus()
      return
    }
    const updateSubject = offersState && update
    onConfirm({
      outcome,
      updateSubject,
      grade: asksGrade && grade !== 'invalid' ? grade : null,
    })
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 p-4 sm:p-6">
        <ModalHeader
          titleId={titleId}
          title={<>¿Cómo te fue en {title}?</>}
          icon={<GraduationCap />}
        />

        <fieldset
          aria-describedby={outcomeError ? outcomeErrorId : undefined}
          className="flex flex-col gap-2"
        >
          <legend className="sr-only">Resultado</legend>
          {OUTCOMES.map(({ value, label }) => (
            <label
              key={value}
              className="border-rule bg-paper-elevated hover:border-field has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent-ink has-focus-visible:outline-focus flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 text-sm font-medium transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                ref={value === 'passed' ? firstOutcome : undefined}
                aria-invalid={Boolean(outcomeError)}
                aria-describedby={outcomeError ? outcomeErrorId : undefined}
                name="resultado"
                value={value}
                checked={outcome === value}
                onChange={() => setOutcome(value)}
              />
              {label}
            </label>
          ))}
          {outcomeError ? (
            <p id={outcomeErrorId} role="alert" className="text-danger text-xs font-medium">
              {outcomeError}
            </p>
          ) : null}
        </fieldset>
        {/* Room for what each answer adds: choosing one never moves the buttons. */}
        {subjectName !== null ? (
          <div className="flex min-h-34 flex-col gap-3">
            {offersState ? (
              <>
                <label className="border-rule-soft flex min-h-11 items-start gap-3 border-t pt-3 text-sm">
                  <input
                    type="checkbox"
                    checked={update}
                    onChange={(e) => setUpdate(e.target.checked)}
                    className="mt-0.5"
                  />
                  {aplazo
                    ? `Anotar el aplazo ${aplazo.failedFinals} de ${rules!.maxFailedFinals} en ${subjectName}`
                    : `Marcar ${subjectName} como ${STATE_LABEL[outcome as 'passed' | 'failed']}`}
                </label>
                {aplazo ? (
                  <p role="status" className="text-ink-muted text-sm">
                    {aplazo.mustRetake
                      ? `Con ${rules!.maxFailedFinals} aplazos hay que recursar (${rules!.name}), salvo que sea tu última materia. Confirmalo en tu departamento.`
                      : `No perdés la cursada: sigue regularizada y podés volver a rendir (${rules!.name}).`}
                  </p>
                ) : null}
                {asksGrade ? (
                  <TextField
                    ref={gradeInput}
                    label="Nota (opcional)"
                    inputMode="decimal"
                    autoComplete="off"
                    value={gradeText}
                    onChange={(e) => setGradeText(e.target.value)}
                    error={gradeError}
                    className="max-w-28"
                  />
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}

        <ModalFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary">
            Guardar
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
