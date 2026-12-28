import type { CSSProperties } from 'react'

import { DeadlineRow } from '@/components/deadline-row'
import { EmptyState } from '@/components/empty-state'
import { calendarDaysUntil } from '@/domain/course-summary'
import type { AcademicItem } from '@/domain/types'

import { buildAgendaDays } from './agenda-days'

/** The agenda: what is coming, from today on. The same rows as Hoy, under their day. */

const WEEKDAY = new Intl.DateTimeFormat('es-AR', { weekday: 'long' })
const MONTH = new Intl.DateTimeFormat('es-AR', { month: 'long' })

function dayName(day: Date, now: Date): string {
  const away = calendarDaysUntil(day, now)
  return away === 0 ? 'hoy' : away === 1 ? 'mañana' : WEEKDAY.format(day)
}

export function AgendaList({
  items,
  now,
  subjectName,
  onToggle,
  onShare,
  onDownloadIcs,
  isToggling,
  onEdit,
  onDelete,
}: {
  items: readonly AcademicItem[]
  now: Date
  subjectName: (item: AcademicItem) => string | null
  onToggle?: (item: AcademicItem, done: boolean) => void
  onShare?: (item: AcademicItem) => void
  onDownloadIcs?: (item: AcademicItem) => void
  /** That item's change is in flight: its button waits instead of taking a second tap. */
  isToggling?: (id: string) => boolean
  onEdit?: (item: AcademicItem) => void
  onDelete?: (item: AcademicItem) => void
}) {
  const days = buildAgendaDays(items, now)
  if (days.length === 0)
    return <EmptyState quiet title="No tenés nada agendado de hoy en adelante." />

  return (
    <div className="agenda">
      {days.map((day, i) => {
        const id = `agenda-${day.date.getTime()}`
        return (
          <section
            key={id}
            aria-labelledby={id}
            style={{ '--i': Math.min(i, 10) } as CSSProperties}
          >
            <h2 id={id} data-today={calendarDaysUntil(day.date, now) === 0 || undefined}>
              <b>{day.date.getDate()}</b>
              <span>
                <span>{dayName(day.date, now)}</span> <span>{MONTH.format(day.date)}</span>
              </span>
            </h2>
            <ul>
              {day.items.map((item) => (
                <li key={item.id}>
                  <DeadlineRow
                    item={item}
                    subjectName={subjectName(item)}
                    subjectId={item.curriculumSubjectId}
                    togglePending={isToggling?.(item.id)}
                    onToggle={onToggle && ((done) => onToggle(item, done))}
                    onShare={onShare && (() => onShare(item))}
                    onDownloadIcs={onDownloadIcs && (() => onDownloadIcs(item))}
                    onEdit={onEdit && (() => onEdit(item))}
                    onDelete={onDelete && (() => onDelete(item))}
                  />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
