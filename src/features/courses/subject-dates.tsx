import { itemKindLabel } from '@/components/deadline-row'
import { ItemRowActions } from '@/components/item-row-actions'
import { DoneToggle } from '@/components/ui/done-toggle'
import { ItemMoreMenu } from '@/components/ui/item-more-menu'
import { describeItemDate } from '@/domain/item-dates'
import type { AcademicItem } from '@/domain/types'
import { dueTimeLabel } from '@/features/items/due'
import { icsUnavailableReason } from '@/features/items/ics'
import { cn } from '@/lib/utils'

/**
 * One row of a subject's "Fechas": the DATE first, the time only if one was set.
 *
 * Deliberately not `DeadlineRow`: that row is a schedule (time column, "—"
 * placeholder) built for a list already grouped by day. Here nothing groups the
 * rows, so the date is the first thing you read.
 */
export function SubjectDateRow({
  item,
  onToggle,
  onShare,
  onDownloadIcs,
  togglePending = false,
  onEdit,
  onDelete,
  relative = null,
  overdue = false,
}: {
  item: AcademicItem
  onToggle: (done: boolean) => void
  onShare?: () => void
  onDownloadIcs?: () => void
  togglePending?: boolean
  onEdit?: () => void
  onDelete?: () => void
  /** "Mañana", "En 9 días", "Atrasada" — said after the kind. */
  relative?: string | null
  /** Past its date and still open: the relative label reads as a warning. */
  overdue?: boolean
}) {
  const date = describeItemDate(item)
  const time = dueTimeLabel(item)
  const done = item.status === 'done'
  const undated = date === 'Sin fecha'
  const noIcs = icsUnavailableReason(item)

  return (
    <div
      className="course-date group"
      data-done={done ? '' : undefined}
      data-overdue={overdue ? '' : undefined}
    >
      <span data-numeric className={cn('course-date-when', undated && 'is-undated')}>
        {date}
        {time ? (
          <span className="course-date-time">
            <span className="sr-only"> · </span>
            {time}
          </span>
        ) : null}
      </span>

      <span className="course-date-rail">
        <DoneToggle
          title={item.title}
          done={done}
          pending={togglePending}
          onToggle={onToggle}
        />
      </span>

      <span className="course-date-body">
        <span className={cn('course-date-title', done && 'is-done')}>{item.title}</span>
        <span className="course-date-meta">
          {itemKindLabel(item.kind)}
          {relative ? (
            <>
              {' · '}
              <span className={overdue ? 'text-danger font-medium' : undefined}>
                {relative}
              </span>
            </>
          ) : null}
        </span>
      </span>

      <ItemRowActions
        title={item.title}
        onShare={onShare}
        onDownloadIcs={onDownloadIcs}
        icsDisabledReason={noIcs}
        onEdit={onEdit}
        onDelete={onDelete}
        className="course-date-actions max-md:hidden"
      />
      <ItemMoreMenu
        title={item.title}
        onShare={onShare}
        onDownloadIcs={noIcs ? undefined : onDownloadIcs}
        onEdit={onEdit}
        onDelete={onDelete}
        className="course-date-more md:hidden"
      />
    </div>
  )
}
