import { useMemo, useState } from 'react'

import { DeadlineRow } from '@/components/deadline-row'
import type { AgendaEntry } from '@/domain/agenda'
import type { AcademicItem, SubjectView } from '@/domain/types'
import { RadarCards, type AgendaSection } from '@/features/radar/radar-cards'
import type { useRadar } from '@/features/radar/use-radar'

import { buildToday, daysLeftLabel, laterLine } from './today-model'
import { useCompleteItem } from './use-complete-item'
import { useItemActions } from './use-item-actions'

/** Where each list lives, for the Radar's "Ver en la lista". */
const SECTION_ID: Record<AgendaSection, string> = {
  overdue: 'blue-overdue',
  today: 'blue-today',
  upcoming: 'blue-upcoming',
  later: 'blue-later',
}

interface RowsProps {
  rows: (AgendaEntry & { daysLeft?: number })[]
  subjectName: (id: string | null) => string | null
  onComplete: (entry: AgendaEntry, done: boolean) => void
  onShare: (item: AcademicItem) => void
  onDownloadIcs: (item: AcademicItem) => void
  isCompleting: (id: string) => boolean
  onEdit: (item: AcademicItem) => void
  onDelete: (item: AcademicItem) => void
  overdue?: boolean
}

function BlueRows({
  rows,
  subjectName,
  onComplete,
  onShare,
  onDownloadIcs,
  isCompleting,
  onEdit,
  onDelete,
  overdue = false,
}: RowsProps) {
  return (
    <div className="blue-list">
      {rows.map((entry) => (
        <DeadlineRow
          key={entry.item.id}
          item={entry.item}
          subjectId={entry.item.curriculumSubjectId}
          subjectName={subjectName(entry.item.curriculumSubjectId)}
          overdue={overdue}
          dayLabel={entry.daysLeft === undefined ? undefined : daysLeftLabel(entry.daysLeft)}
          onToggle={(done) => onComplete(entry, done)}
          onShare={() => onShare(entry.item)}
          onDownloadIcs={() => onDownloadIcs(entry.item)}
          togglePending={isCompleting(entry.item.id)}
          onEdit={() => onEdit(entry.item)}
          onDelete={() => onDelete(entry.item)}
        />
      ))}
    </div>
  )
}

function BlueSection({ id, title, ...rows }: RowsProps & { id: string; title: string }) {
  if (rows.rows.length === 0) return null
  return (
    <section aria-labelledby={id}>
      {/* Focusable so "Ver próximas" can land the student here, not just scroll. */}
      <h2 id={id} tabIndex={-1} className="blue-section-label">
        {title}
        <span className="blue-count">{rows.rows.length}</span>
      </h2>
      <BlueRows {...rows} />
    </section>
  )
}

/**
 * Everything past the 14-day window, folded into one line that names the next
 * one. Hoy stays about the next two weeks, and nothing open is ever hidden.
 */
function LaterSection({
  id,
  summary,
  open,
  onOpenChange,
  ...rows
}: RowsProps & {
  id: string
  summary: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <section aria-labelledby={id}>
      <details open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)}>
        <summary
          id={id}
          className="text-ink-muted hover:text-ink min-h-11 cursor-pointer py-2 text-sm"
        >
          {summary}
        </summary>
        <BlueRows {...rows} />
      </details>
    </section>
  )
}

/** The rest of the Radar repeats the lists right below it. */
const WORTH_SAYING = new Set(['final-to-book', 'heavy-week', 'unlock-soon'])

/** Everything with a date: what the Radar noticed, then the lists. */
export function AgendaLists({
  items,
  subjects,
  radar,
  onCapture,
}: {
  items: readonly AcademicItem[]
  subjects: readonly SubjectView[]
  radar: ReturnType<typeof useRadar>
  onCapture: () => void
}) {
  const { now } = radar
  const today = useMemo(() => buildToday(items, now), [items, now])
  const names = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects])
  const subjectName = (id: string | null) => (id ? (names.get(id) ?? null) : null)
  const { complete, isPending, dialog } = useCompleteItem(subjectName)
  const actions = useItemActions({ subjects, items })
  const [laterOpen, setLaterOpen] = useState(false)
  const later = laterLine(today.later, subjectName)

  /** Scroll to one of the lists and move focus there, opening "Más adelante" if needed. */
  function showSection(section: AgendaSection) {
    if (section === 'later') setLaterOpen(true)
    const target = document.getElementById(SECTION_ID[section])
    target?.scrollIntoView?.({ block: 'center' })
    target?.focus()
  }

  const shared = {
    subjectName,
    onComplete: (entry: AgendaEntry, done: boolean) => complete(entry.item, done),
    onShare: (item: AcademicItem) => void actions.share(item),
    onDownloadIcs: actions.downloadIcs,
    isCompleting: isPending,
    onEdit: actions.edit,
    onDelete: actions.remove,
  }

  return (
    <div className="agenda-lists">
      {dialog}
      {actions.dialogs}
      <RadarCards
        insights={radar.insights.filter((i) => WORTH_SAYING.has(i.kind))}
        nav={{ onAgenda: showSection, onCapture }}
      />
      <BlueSection
        id="blue-overdue"
        title="Atrasadas"
        rows={today.overdue}
        overdue
        {...shared}
      />
      <BlueSection id="blue-today" title="Vence hoy" rows={today.today} {...shared} />
      <BlueSection id="blue-upcoming" title="Próximas" rows={today.upcoming} {...shared} />
      {later ? (
        <LaterSection
          id="blue-later"
          summary={later}
          open={laterOpen}
          onOpenChange={setLaterOpen}
          rows={today.later}
          {...shared}
        />
      ) : null}
      <BlueSection id="blue-undated" title="Sin fecha" rows={today.undated} {...shared} />
      {today.openCount === 0 ? (
        <p className="text-ink-muted px-3.5 text-sm">
          No tenés fechas anotadas.{' '}
          <button type="button" className="quiet-link" onClick={onCapture}>
            Agregar un parcial o una entrega
          </button>
        </p>
      ) : null}
    </div>
  )
}
