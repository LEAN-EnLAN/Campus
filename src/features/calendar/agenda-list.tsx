import { itemKindLabel } from '@/components/deadline-row'
import { EmptyState } from '@/components/empty-state'
import { ItemRowActions } from '@/components/item-row-actions'
import type { AcademicItem } from '@/domain/types'
import { dueTimeLabel } from '@/features/items/due'
import { cn } from '@/lib/utils'

import { buildAgendaDays } from './agenda-days'

/**
 * The agenda: what is coming, from today on.
 *
 * Ours rather than the calendar library's. Its agenda covers a fixed window from
 * wherever you happen to be, writes "Starts" and "Ends" in English for anything
 * that crosses midnight, has no sentence for an empty range, and carries a
 * header that names a different period than the one listed. A list this simple
 * is cheaper to get right than to bend.
 */

const HEADER_FORMAT = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long' })
const DAY_FORMAT = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-6">
      <h3 className="text-ink tracking-title text-lg font-semibold">
        Desde hoy, {HEADER_FORMAT.format(now)}
      </h3>

      {days.length === 0 ? (
        <EmptyState quiet title="No tenés nada agendado de hoy en adelante." />
      ) : (
        <div className="mt-4 flex flex-col gap-6">
          {days.map((day) => (
            <section key={day.date.getTime()} className="flex flex-col">
              <h4 className="text-ink-muted border-rule border-b-(length:--hairline) pb-1.5 text-sm font-medium">
                {capitalize(DAY_FORMAT.format(day.date))}
              </h4>
              <ul>
                {day.items.map((item) => {
                  const time = dueTimeLabel(item)
                  const subject = subjectName(item)
                  const done = item.status === 'done'
                  return (
                    <li
                      key={item.id}
                      className="group border-rule flex items-baseline gap-x-3 border-b-(length:--hairline) py-2.5 max-sm:flex-wrap"
                    >
                      <span data-numeric className="text-ink-muted w-16 shrink-0 text-xs">
                        {time ?? 'Todo el día'}
                      </span>
                      <span className="min-w-0 flex-1 max-sm:basis-1/2">
                        <span
                          className={cn(
                            'block text-sm',
                            done ? 'text-ink-muted line-through' : 'text-ink',
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="text-ink-muted block text-xs">
                          {[itemKindLabel(item.kind), subject].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="ml-auto flex items-center gap-1 max-sm:w-full max-sm:pl-19">
                        <ItemRowActions
                          title={item.title}
                          onShare={onShare ? () => onShare(item) : undefined}
                          onDownloadIcs={onDownloadIcs ? () => onDownloadIcs(item) : undefined}
                          onEdit={onEdit ? () => onEdit(item) : undefined}
                          onDelete={onDelete ? () => onDelete(item) : undefined}
                        />
                        {onToggle ? (
                          <button
                            type="button"
                            onClick={() => onToggle(item, !done)}
                            disabled={isToggling?.(item.id)}
                            aria-busy={isToggling?.(item.id)}
                            className="text-ink-muted hover:text-ink hover:bg-fill-strong rounded-pill h-(--control-sm) shrink-0 px-3 text-xs font-medium transition-colors disabled:cursor-progress disabled:opacity-50 max-sm:-order-1 max-sm:mr-auto max-sm:-ml-3"
                          >
                            {done ? 'Marcar pendiente' : 'Marcar hecho'}
                          </button>
                        ) : null}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
