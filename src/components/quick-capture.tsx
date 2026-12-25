import { ChevronDown } from 'lucide-react'
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SelectHTMLAttributes,
} from 'react'

import { parseCapture } from '@/domain/capture-intake'
import type { AcademicItem, AcademicItemKind, SubjectView } from '@/domain/types'
import { finalNoteSentence, finalPrerequisiteNote } from '@/features/items/final-check'
import {
  combineDue,
  dueToInputs,
  formatDateInput,
  maskDateDigits,
  maskTimeDigits,
  normalizePastedDate,
  parseDateInput,
  parseTimeInput,
} from '@/features/items/date-input'
import { Button } from './ui/button'
import { MaskedInput } from './ui/masked-input'
import { Modal } from './ui/modal'

/**
 * Quick capture — CAP-CAPTURE-001.
 *
 * One line: "parcial de Análisis el viernes a las 18:30". What it says fills the
 * pills under it (type, subject, day, hour) while it is typed, and each pill is a
 * control: touch one and it is yours, the sentence never changes it again.
 * Editing an item reads nothing: there the words are only its title.
 */

const KINDS: { value: AcademicItemKind; label: string }[] = [
  { value: 'assignment', label: 'Entrega' },
  { value: 'midterm', label: 'Parcial' },
  { value: 'final', label: 'Final' },
  { value: 'task', label: 'Tarea' },
  { value: 'registration', label: 'Inscripción' },
  { value: 'class', label: 'Clase' },
  { value: 'custom', label: 'Otro' },
]

/** What the dialog is called: what it is about to add, never "algo". */
const TITLE_BY_KIND: Record<AcademicItemKind, string> = {
  assignment: 'Agregar entrega',
  midterm: 'Agregar parcial',
  final: 'Agregar final',
  task: 'Agregar tarea',
  registration: 'Agregar inscripción',
  class: 'Agregar clase',
  custom: 'Agregar fecha',
}

/** The same dialog, editing: "Editar parcial", never a second form. */
const EDIT_TITLE_BY_KIND: Record<AcademicItemKind, string> = {
  assignment: 'Editar entrega',
  midterm: 'Editar parcial',
  final: 'Editar final',
  task: 'Editar tarea',
  registration: 'Editar inscripción',
  class: 'Editar clase',
  custom: 'Editar fecha',
}

export interface QuickCaptureValues {
  title: string
  kind: AcademicItemKind
  curriculumSubjectId: string | null
  dueAt: string | null
}

/** Any subset of a new item's fields; a null kind means "the default kind". */
export interface QuickCaptureInitialValues {
  title?: string
  kind?: AcademicItemKind | null
  curriculumSubjectId?: string | null
  dueAt?: string | null
}

export function QuickCapture({
  open,
  onOpenChange,
  subjects,
  defaultSubjectId = null,
  defaultKind = 'assignment',
  items = [],
  onSubmit,
  isPending = false,
  error = null,
  item = null,
  initialValues = null,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  subjects: readonly SubjectView[]
  defaultSubjectId?: string | null
  /** The kind the form opens on ("Agendar final" opens on `final`). */
  defaultKind?: AcademicItemKind
  /** Items already saved: a Final is checked against the finals already booked. */
  items?: readonly AcademicItem[]
  onSubmit: (values: QuickCaptureValues) => Promise<void> | void
  isPending?: boolean
  error?: string | null
  /** The item being edited. Absent, the dialog adds a new one. */
  item?: AcademicItem | null
  /**
   * A new item's fields filled in advance (a shared link). Nothing is saved
   * until the student presses Guardar. Ignored when editing.
   */
  initialValues?: QuickCaptureInitialValues | null
}) {
  const titleId = useId()
  const firstFieldRef = useRef<HTMLInputElement>(null)

  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<AcademicItemKind>(defaultKind)
  const [subjectId, setSubjectId] = useState<string>(defaultSubjectId ?? '')
  const [dueDate, setDueDate] = useState('')
  const [dueTime, setDueTime] = useState('')
  // The title complains only after a save attempt — never on leaving the field.
  // On blur, the message pushed the footer down mid-click, so pressing Cancelar
  // on an empty form first raised "Poné un título." and missed the button.
  const [touched, setTouched] = useState(false)
  // Date and time complain after a save attempt (or on leaving the field), never
  // while the student is still typing "2" on the way to "23/10/2026".
  const [submitted, setSubmitted] = useState(false)
  /** Fields the student (or whoever opened the dialog) set: the sentence leaves them alone. */
  const [own, setOwn] = useState(NOTHING_SET)
  const dateRef = useRef<HTMLInputElement>(null)
  const timeRef = useRef<HTMLInputElement>(null)
  // `isPending` arrives a render late; a double click lands before it does.
  const submitting = useRef(false)

  // Primitives, not the item object: a background refetch hands over a new
  // object for the same item, and that must not wipe what the student typed.
  const editingId = item?.id ?? null
  const prefill = item ? null : initialValues
  const editingTitle = item?.title ?? prefill?.title ?? ''
  const editingKind = item?.kind ?? prefill?.kind ?? defaultKind
  const editingSubject = item
    ? (item.curriculumSubjectId ?? '')
    : prefill
      ? (prefill.curriculumSubjectId ?? '')
      : (defaultSubjectId ?? '')
  const editingDueAt = item ? item.dueAt : (prefill?.dueAt ?? null)
  const initialDue = dueToInputs(editingDueAt)

  // Reset on open so a previous capture never leaks into the next one; editing,
  // start from what is stored.
  useEffect(() => {
    if (!open) return
    const due = dueToInputs(editingDueAt)
    setTitle(editingTitle)
    setKind(editingKind)
    setSubjectId(editingSubject)
    setDueDate(due.date)
    setDueTime(due.time)
    setTouched(false)
    setSubmitted(false)
    setOwn({
      kind: editingId !== null || editingKind !== 'assignment',
      subject: editingId !== null || editingSubject !== '',
      date: editingId !== null || due.date !== '',
      time: editingId !== null || due.time !== '',
    })
  }, [open, editingId, editingTitle, editingKind, editingSubject, editingDueAt])

  // Computed per render: the dialog can stay open across midnight.
  const today = dayKey(new Date())
  const read = useMemo(() => parseCapture(title, today, subjects), [title, today, subjects])

  if (!open) return null
  const editing = editingId !== null

  function write(text: string) {
    setTitle(text)
    if (editing) return
    const heard = parseCapture(text, today, subjects)
    if (!own.kind) setKind(heard.kind ?? editingKind)
    if (!own.subject) setSubjectId(heard.subject?.id ?? '')
    if (!own.date) setDueDate(heard.day ? inputOf(heard.day) : '')
    if (!own.time) setDueTime(heard.time ?? '')
  }
  const claim = (field: keyof typeof own) => setOwn((now) => ({ ...now, [field]: true }))

  // The day and the hour that went to their pills are not repeated in the title.
  const heardWhen = !editing && ((read.day && !own.date) || (read.time && !own.time))
  const trimmed = heardWhen && read.title ? read.title : title.trim()
  const titleError = touched && trimmed.length === 0 ? 'Poné un título.' : null

  // The app's own messages, in the app's own voice. The form opts out of the
  // browser's (`noValidate`), whose text follows the browser language and is
  // never announced next to the field it is about.
  const date = parseDateInput(dueDate)
  const time = parseTimeInput(dueTime)
  const dateError =
    submitted && dueDate.trim() !== '' && !date
      ? 'Escribí la fecha como dd/mm/aaaa, por ejemplo 23/10/2026.'
      : submitted && dueDate.trim() === '' && dueTime.trim() !== ''
        ? 'Elegí también el día.'
        : null
  const timeError =
    submitted && dueTime.trim() !== '' && !time
      ? 'Escribí la hora como hh:mm, por ejemplo 18:30.'
      : null

  // Informational and never blocking: see `final-check.ts`.
  const finalNote = finalPrerequisiteNote(
    {
      kind,
      curriculumSubjectId: subjectId || null,
      dueAt: combineDue(date, time),
      startsAt: null,
    },
    subjects,
    // The stored copy of the item being edited is stale by definition.
    editing ? items.filter((other) => other.id !== editingId) : items,
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (isPending || submitting.current) return
    setTouched(true)
    setSubmitted(true)
    // First problem wins the focus, in the order the fields appear.
    if (trimmed.length === 0) {
      firstFieldRef.current?.focus()
      return
    }
    const dateProblem =
      (dueDate.trim() !== '' && !date) || (dueDate.trim() === '' && dueTime.trim() !== '')
    if (dateProblem) {
      dateRef.current?.focus()
      return
    }
    if (dueTime.trim() !== '' && !time) {
      timeRef.current?.focus()
      return
    }

    submitting.current = true
    try {
      await onSubmit({
        title: trimmed,
        kind,
        curriculumSubjectId: subjectId || null,
        // A date with no time is DATE-ONLY, recorded as such; it is not due at 23:59.
        // An edit that left the date alone keeps the stored instant exactly.
        dueAt:
          editing && dueDate === initialDue.date && dueTime === initialDue.time
            ? editingDueAt
            : combineDue(date, time),
      })
    } finally {
      submitting.current = false
    }
  }

  const sameDay = date
    ? items.filter(
        (other) =>
          other.id !== editingId &&
          other.status === 'open' &&
          other.dueAt &&
          dayKey(new Date(other.dueAt)) === dayKey(toDate(date)),
      )
    : []
  const asks = own.subject || subjectId || editing ? [] : read.maybe

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isPending) onOpenChange(false)
      }}
      labelledBy={titleId}
      initialFocus={firstFieldRef}
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit} noValidate aria-busy={isPending} className="capture">
        <h2 id={titleId}>{(editing ? EDIT_TITLE_BY_KIND : TITLE_BY_KIND)[kind]}</h2>

        <input
          ref={firstFieldRef}
          data-bare
          className="capture-line"
          aria-label="¿Qué es?"
          aria-required="true"
          aria-invalid={titleError !== null}
          aria-describedby={`${titleId}-title`}
          placeholder={editing ? undefined : exampleFor(subjects)}
          value={title}
          onChange={(e) => write(e.target.value)}
          autoComplete="off"
        />
        <Problem id={`${titleId}-title`}>{titleError}</Problem>

        <div className="capture-pills">
          <PillSelect
            label="Tipo"
            value={kind}
            shown={KINDS.find((k) => k.value === kind)!.label}
            onChange={(e) => {
              claim('kind')
              setKind(e.target.value as AcademicItemKind)
            }}
          >
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </PillSelect>

          <PillSelect
            label="Materia"
            value={subjectId}
            shown={
              subjectId
                ? (subjects.find((s) => s.id === subjectId)?.name ?? 'Materia actual')
                : 'Sin materia'
            }
            empty={!subjectId}
            onChange={(e) => {
              claim('subject')
              setSubjectId(e.target.value)
            }}
          >
            <option value="">Sin materia</option>
            {/* An item whose subject is no longer in the plan keeps it unless
                the student picks another: an edit never clears it silently. */}
            {subjectId && !subjects.some((s) => s.id === subjectId) ? (
              <option value={subjectId}>Materia actual</option>
            ) : null}
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </PillSelect>

          <MaskedInput
            ref={dateRef}
            mask={maskDateDigits}
            fromPaste={(text) => (/\d/.test(text) ? normalizePastedDate(text) : null)}
            data-bare
            className="capture-pill w-30"
            placeholder="dd/mm/aaaa"
            aria-label="Fecha"
            aria-describedby={`${titleId}-date`}
            aria-invalid={dateError !== null}
            value={dueDate}
            onChange={(value) => {
              claim('date')
              setDueDate(value)
            }}
            onBlur={() => dueDate.trim() !== '' && setSubmitted(true)}
          />
          <MaskedInput
            ref={timeRef}
            mask={maskTimeDigits}
            data-bare
            className="capture-pill w-20"
            placeholder="hh:mm"
            aria-label="Hora"
            aria-describedby={`${titleId}-time`}
            aria-invalid={timeError !== null}
            value={dueTime}
            onChange={(value) => {
              claim('time')
              setDueTime(value)
            }}
            onBlur={() => dueTime.trim() !== '' && setSubmitted(true)}
          />
        </div>
        <Problem id={`${titleId}-date`}>{dateError}</Problem>
        <Problem id={`${titleId}-time`}>{timeError}</Problem>

        {asks.length > 1 ? (
          <div className="capture-ask" role="group" aria-label="¿De qué materia?">
            <span>¿De cuál?</span>
            {asks.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  claim('subject')
                  setSubjectId(s.id)
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
        ) : null}

        <DayStrip
          today={today}
          picked={date ? dayKey(toDate(date)) : null}
          items={items}
          onPick={(day) => {
            claim('date')
            setDueDate(day ? inputOf(day) : '')
          }}
        />

        <div className="capture-foot">
          <div className="capture-said">
            <p role="status">
              {date ? (
                <>
                  <strong>
                    {LONG_DAY.format(toDate(date))}
                    {time ? `, ${dueTime}` : ', todo el día'}
                  </strong>{' '}
                  · {distance(today, dayKey(toDate(date)))}
                  {sameDay.length > 0 ? `. Ese día ya tenés ${sameDay[0]!.title}` : null}
                  {sameDay.length > 1 ? ` y ${sameDay.length - 1} más` : null}
                </>
              ) : (
                'Sin fecha: queda en tu lista.'
              )}
            </p>
            {finalNote ? <p role="status">{finalNoteSentence(finalNote)}</p> : null}
            <Problem>{error}</Problem>
          </div>
          <Button
            variant="ghost"
            disabled={isPending}
            // Keep the focus where it is: a blur here would let a field show its
            // message and move this button out from under the pointer mid-click.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

const NOTHING_SET = { kind: false, subject: false, date: false, time: false }

const LONG_DAY = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
/** Sunday first, like `getDay`. X is Wednesday here as in the rest of Campus. */
const WEEKDAY = ['D', 'L', 'M', 'X', 'J', 'V', 'S']

const toDate = (d: { year: number; month: number; day: number }) =>
  new Date(d.year, d.month - 1, d.day)
const fromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year!, month! - 1, day)
}
/** `YYYY-MM-DD` of a day here, not in UTC. */
function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
function inputOf(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  return formatDateInput({ year: year!, month: month!, day: day! })
}
const daysBetween = (from: string, to: string) =>
  Math.round((fromKey(to).getTime() - fromKey(from).getTime()) / 86_400_000)

function distance(today: string, day: string): string {
  const days = daysBetween(today, day)
  if (days === 0) return 'es hoy'
  if (days === 1) return 'es mañana'
  if (days < 0) return 'ya pasó'
  return `faltan ${days} días`
}

/** An example with something they are really taking. */
function exampleFor(subjects: readonly SubjectView[]): string {
  const taking = subjects.find((s) => s.status === 'in_progress')
  return `Parcial de ${taking?.name ?? 'Análisis'} el viernes 18:30`
}

function Problem({ id, children }: { id?: string; children: string | null }) {
  // Announced: it appears next to a field the student may not be looking at.
  return children ? (
    <p id={id} role="alert" className="capture-problem">
      {children}
    </p>
  ) : null
}

/** A native select wearing its own value: the pill is as wide as what it says. */
function PillSelect({
  label,
  shown,
  empty = false,
  ...props
}: {
  label: string
  shown: string
  empty?: boolean
} & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="capture-pill capture-select" data-empty={empty || undefined}>
      <span aria-hidden="true">{shown}</span>
      <ChevronDown aria-hidden="true" />
      <select aria-label={label} {...props} />
    </span>
  )
}

const STRIP = 14

/** Two weeks at a glance, with a dot on the days that already have something. */
function DayStrip({
  today,
  picked,
  items,
  onPick,
}: {
  today: string
  picked: string | null
  items: readonly AcademicItem[]
  onPick: (day: string | null) => void
}) {
  const ahead = picked ? daysBetween(today, picked) : 0
  // A day further out brings its own two weeks.
  const start = fromKey(ahead >= 0 && ahead < STRIP ? today : picked!)
  if (ahead < 0 || ahead >= STRIP) start.setDate(start.getDate() - 3)
  const days = Array.from({ length: STRIP }, (_, i) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    return { day, key: dayKey(day) }
  })
  const busy = new Map<string, number>()
  for (const item of items) {
    if (!item.dueAt || item.status !== 'open') continue
    const key = dayKey(new Date(item.dueAt))
    busy.set(key, (busy.get(key) ?? 0) + 1)
  }
  // One Tab stop; the arrows walk the days.
  const stop = days.some((d) => d.key === picked) ? picked : days[0]!.key
  function walk(event: KeyboardEvent<HTMLButtonElement>) {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const next = by > 0 ? 'nextElementSibling' : 'previousElementSibling'
    ;(event.currentTarget[next] as HTMLElement | null)?.focus()
  }
  return (
    <div className="capture-days" role="group" aria-label="Elegir el día">
      {days.map(({ day, key }) => {
        const count = busy.get(key) ?? 0
        return (
          <button
            key={key}
            type="button"
            tabIndex={key === stop ? 0 : -1}
            aria-pressed={key === picked}
            aria-label={`${LONG_DAY.format(day)}${count ? `, ya tenés ${count}` : ''}`}
            data-today={key === today || undefined}
            onKeyDown={walk}
            onClick={() => onPick(key === picked ? null : key)}
          >
            <small aria-hidden="true">{WEEKDAY[day.getDay()]}</small>
            <span aria-hidden="true">{day.getDate()}</span>
            {count ? <i aria-hidden="true" /> : null}
          </button>
        )
      })}
    </div>
  )
}
