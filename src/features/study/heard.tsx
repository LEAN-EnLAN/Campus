import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { useToast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import type { Capture } from '@/domain/capture-intake'
import { statusLabel } from '@/domain/status-groups'
import type { Taking } from '@/domain/taking-intake'
import type { AcademicItem, SubjectView } from '@/domain/types'
import { useSetSubjectStatuses } from '@/features/academic/queries'
import { asItWas, startsNow } from '@/features/academic/use-change-status'
import { itemKindLabel } from '@/features/items/kind-label'

/** What the student can do with a sentence besides what Campus understood. */
export interface HeardWay {
  /** To whoever answers. Null where nobody does. */
  ask: (() => void) | null
  /** Back to the text, as it was. */
  close: () => void
  /** It was used: the box is free again. */
  done: () => void
}

const DAY = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

/** What Campus understood of a sentence, to be confirmed: nothing is saved before. */
function Heard({
  label,
  children,
  yes,
  disabled = false,
  onYes,
  more,
  way,
}: {
  label: string
  children: ReactNode
  yes: string
  disabled?: boolean
  onYes: () => void
  more?: ReactNode
  way: HeardWay
}) {
  const box = useRef<HTMLFormElement>(null)
  const heading = useId()
  // It is about what was just typed: Enter says yes, Tab goes to the rest.
  useEffect(() => {
    const find = (what: string) => box.current?.querySelector<HTMLElement>(what)
    ;(find('[type=submit]:enabled') ?? find('input'))?.focus({ preventScroll: true })
  }, [])
  return (
    <form
      ref={box}
      className="ask-told"
      aria-labelledby={heading}
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled) onYes()
      }}
    >
      <h2 id={heading}>{label}</h2>
      {children}
      <Button type="submit" variant="primary" disabled={disabled}>
        {yes}
      </Button>
      {more}
      <Button variant="ghost" onClick={way.ask ?? way.close}>
        {way.ask ? 'Preguntar' : 'No'}
      </Button>
    </form>
  )
}

/** "Parcial de Sintaxis el viernes a las 9": a date for the calendar. */
export function HeardDate({
  heard,
  title,
  onAdd,
  onEdit,
  way,
}: {
  heard: Capture<SubjectView>
  title: string
  /** False when it could not be saved. */
  onAdd: () => Promise<boolean>
  /** In the form, with every field to change. */
  onEdit: () => void
  way: HeardWay
}) {
  const [saving, setSaving] = useState(false)
  // Several subjects fit: the form asks which.
  const asks = heard.maybe.length > 1
  const kind: AcademicItem['kind'] = heard.kind ?? 'assignment'
  async function add() {
    if (asks) return onEdit()
    setSaving(true)
    if (await onAdd()) way.done()
    else setSaving(false)
  }
  return (
    <Heard
      label={title}
      yes="Agregar"
      disabled={saving}
      onYes={() => void add()}
      more={
        asks ? null : (
          <Button variant="ghost" onClick={onEdit}>
            Cambiar
          </Button>
        )
      }
      way={way}
    >
      <p>
        {[
          itemKindLabel(kind),
          heard.day && DAY.format(new Date(`${heard.day}T12:00:00`)),
          heard.time,
          heard.subject?.name,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </Heard>
  )
}

/** "Curso Análisis 2, Física 2 y Sintaxis": subjects of the plan to mark. */
export function HeardTaking({ taking, way }: { taking: Taking<SubjectView>; way: HeardWay }) {
  const setStatuses = useSetSubjectStatuses()
  const toast = useToast()
  // One already passed is left for the student to say.
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(taking.found.filter((s) => !isPassed(s)).map((s) => s.id)),
  )
  const all = [...taking.found, ...taking.ask.flatMap((one) => one.options)]
  const subjects = all.filter((s, i) => picked.has(s.id) && all.indexOf(s) === i)

  async function mark() {
    const changed = subjects.filter((s) => s.status !== 'in_progress')
    try {
      changed.forEach(startsNow)
      if (changed.length > 0)
        await setStatuses.mutateAsync(
          changed.map((s) => ({
            curriculumSubjectId: s.id,
            status: 'in_progress' as const,
            ...(s.manual ? { manual: true } : {}),
          })),
        )
    } catch {
      toast.show({ tone: 'error', message: 'No pudimos guardarlo. Probá de nuevo.' })
      return
    }
    way.done()
    toast.show({
      message: `Cursando: ${subjects.map((s) => s.name).join(', ')}`,
      ...(changed.length > 0
        ? {
            action: {
              label: 'Deshacer',
              onAction: () =>
                setStatuses.mutate(changed.map(asItWas), {
                  onError: () =>
                    toast.show({
                      tone: 'error',
                      message: 'No pudimos deshacerlo. Probá de nuevo.',
                    }),
                }),
            },
          }
        : {}),
    })
  }

  const option = (subject: SubjectView) => (
    <label key={subject.id} className="heard-subject">
      <input
        type="checkbox"
        checked={picked.has(subject.id)}
        onChange={(event) => {
          const next = new Set(picked)
          if (event.target.checked) next.add(subject.id)
          else next.delete(subject.id)
          setPicked(next)
        }}
      />
      <span>{subject.name}</span>
      {isPassed(subject) ? <small>{statusLabel(subject.status)}</small> : null}
    </label>
  )
  return (
    <Heard
      label="¿Las marco como cursando?"
      yes="Marcar"
      disabled={subjects.length === 0 || setStatuses.isPending}
      onYes={() => void mark()}
      way={way}
    >
      {taking.found.length > 0 ? (
        <div className="heard-subjects">{taking.found.map(option)}</div>
      ) : null}
      {taking.ask.map(({ said, options }) => (
        <fieldset key={said} className="heard-subjects">
          <legend>¿Qué {said}?</legend>
          {options.map(option)}
        </fieldset>
      ))}
      {taking.unknown.length > 0 ? (
        <p>No está en tu plan: {taking.unknown.join(', ')}</p>
      ) : null}
    </Heard>
  )
}

const isPassed = (subject: SubjectView) =>
  subject.status === 'passed' || subject.status === 'equivalent'
