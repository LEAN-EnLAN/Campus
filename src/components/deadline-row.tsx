import { Link } from '@tanstack/react-router'

import type { AcademicItem } from '@/domain/types'
import { dueTimeLabel } from '@/features/items/due'
import { icsUnavailableReason } from '@/features/items/ics'
import { itemKindLabel } from '@/features/items/kind-label'
import { cn } from '@/lib/utils'

import { ItemRowActions } from './item-row-actions'
import { DoneToggle } from './ui/done-toggle'
import { ItemMoreMenu } from './ui/item-more-menu'

// Re-exported: rows across the app import the label from here.
export { itemKindLabel }

/**
 * One obligation in the agenda.
 *
 * The time sits in a fixed-width tabular column so a list of five deadlines reads
 * as a schedule rather than as ragged prose.
 */
export function DeadlineRow({
  item,
  subjectName,
  subjectId,
  onToggle,
  onShare,
  onDownloadIcs,
  togglePending = false,
  onEdit,
  onDelete,
  overdue = false,
  dayLabel,
  className,
}: {
  item: AcademicItem
  subjectName?: string | null
  subjectId?: string | null
  onToggle?: (done: boolean) => void
  onShare?: () => void
  onDownloadIcs?: () => void
  /** The change is in flight: the circle waits instead of taking a second tap. */
  togglePending?: boolean
  onEdit?: () => void
  onDelete?: () => void
  overdue?: boolean
  /**
   * Which day this falls on. Required outside a section that already states the
   * day — "Próximamente · 09:00" without a day tells the student nothing.
   */
  dayLabel?: string | null
  className?: string
}) {
  // Only a time the student typed. An item saved with just a date has none, and
  // showing the end-of-day that stands in for it would invent a deadline hour.
  const time = dueTimeLabel(item)
  const done = item.status === 'done'

  const noIcs = icsUnavailableReason(item)

  return (
    // A container, so the row answers to its OWN width: in a narrow column the four
    // icons are one button, and with large text the words take a line of their own.
    // The rule between rows belongs to the list; in a bare list the row draws it.
    <div
      className={cn(
        'group border-rule @container py-3 in-[li+li]:border-t-(length:--hairline)',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {onToggle ? (
          <DoneToggle
            title={item.title}
            done={done}
            pending={togglePending}
            onToggle={onToggle}
          />
        ) : null}

        <span
          data-numeric
          className={cn(
            'min-w-11 shrink-0 text-xs',
            overdue ? 'text-danger font-medium' : 'text-ink-muted',
          )}
        >
          {time ?? (
            <>
              <span aria-hidden="true">—</span>
              <span className="sr-only">Sin hora</span>
            </>
          )}
        </span>

        <span className="min-w-[min(9rem,100%)] flex-1">
          <span
            className={cn(
              // A long token ("TP 1794627566315") breaks rather than setting a minimum width.
              'block text-sm wrap-anywhere',
              done ? 'text-ink-muted line-through' : 'text-ink',
            )}
          >
            {item.title}
          </span>
          <span className="text-ink-muted mt-0.5 block text-xs wrap-anywhere">
            {dayLabel ? (
              <>
                <span className="text-ink font-medium">{dayLabel}</span>
                {' · '}
              </>
            ) : null}
            {itemKindLabel(item.kind)}
            {subjectName ? (
              <>
                {' · '}
                {subjectId ? (
                  <Link
                    to="/courses/$courseId"
                    params={{ courseId: subjectId }}
                    className="tap hover:text-ink underline-offset-4 hover:underline"
                  >
                    {subjectName}
                  </Link>
                ) : (
                  subjectName
                )}
              </>
            ) : null}
            {overdue ? (
              <>
                {' · '}
                <span className="text-danger font-medium">Atrasada</span>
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
          className="@max-md:hidden"
        />
        <ItemMoreMenu
          title={item.title}
          onShare={onShare}
          onDownloadIcs={noIcs ? undefined : onDownloadIcs}
          onEdit={onEdit}
          onDelete={onDelete}
          className="reveal -my-2 -mr-2 @md:hidden"
        />
      </div>
    </div>
  )
}
