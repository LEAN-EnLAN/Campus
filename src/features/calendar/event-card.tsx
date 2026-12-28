import { CalendarPlus, Pencil, Share2, Trash2, X } from 'lucide-react'
import { useId, type CSSProperties } from 'react'

import { itemKindLabel } from '@/components/deadline-row'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { calendarDaysUntil } from '@/domain/course-summary'
import type { AcademicItem } from '@/domain/types'
import { anchorOf, dueTimeLabel } from '@/features/items/due'
import { icsUnavailableReason } from '@/features/items/ics'
import { cn } from '@/lib/utils'

import { rangeLabel } from './academic-events'

const DAY = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

function awayLabel(days: number): string {
  if (days === 0) return 'Hoy'
  if (Math.abs(days) === 1) return days > 0 ? 'Mañana' : 'Ayer'
  return days > 0 ? `En ${days} días` : `Hace ${-days} días`
}

/** How far it is; for what lasts and is under way, how far its end is. */
function when(item: AcademicItem, due: Date, now: Date): string {
  const starts = item.startsAt ? new Date(item.startsAt) : null
  if (!starts || !(+starts < +due)) return awayLabel(calendarDaysUntil(due, now))
  const toStart = calendarDaysUntil(starts, now)
  const toEnd = calendarDaysUntil(due, now)
  if (toStart >= 0 || toEnd < 0) return awayLabel(toStart >= 0 ? toStart : toEnd)
  return `Termina ${awayLabel(toEnd).toLowerCase()}`
}

/** What an event is, in three lines. The same on the way there (hover) and once open. */
export function EventFacts({
  item,
  subject,
  now,
  titleId,
}: {
  item: AcademicItem
  subject: string | null
  now: Date
  titleId?: string
}) {
  const anchor = anchorOf(item)
  const date = anchor ? new Date(anchor) : null
  const range = rangeLabel(item)
  const time = range ?? dueTimeLabel(item)
  // A range of days already says them.
  const days = range?.includes(' al ') ?? false
  const Title = titleId ? 'h3' : 'strong'
  return (
    <div className="event-facts">
      <span className="event-kind">
        {[itemKindLabel(item.kind), subject].filter(Boolean).join(' · ')}
      </span>
      <Title
        id={titleId}
        className="event-title"
        data-done={item.status === 'done' || undefined}
      >
        {item.title}
      </Title>
      {date ? (
        <span className="event-when">
          <span className="first-letter:uppercase">
            {[days ? null : DAY.format(date), time].filter(Boolean).join(', ')}
          </span>
          <b>{when(item, date, now)}</b>
        </span>
      ) : null}
    </div>
  )
}

/**
 * An event, open: a card that grows out of its chip (a sheet on a phone). Marking it
 * done, fixing it and removing it are all here.
 */
export function EventCard({
  item,
  subject,
  mark,
  now,
  anchor,
  open = true,
  onClose,
  onToggle,
  onShare,
  onDownloadIcs,
  onEdit,
  onDelete,
}: {
  item: AcademicItem | null
  subject: string | null
  /** The colour of its subject. */
  mark?: string
  now: Date
  /** Where the chip is. Without it the card is centred. */
  anchor?: DOMRect | null
  /** False while it leaves. */
  open?: boolean
  onClose: () => void
  onToggle: (item: AcademicItem, done: boolean) => void
  onShare?: (item: AcademicItem) => void
  onDownloadIcs?: (item: AcademicItem) => void
  onEdit: (item: AcademicItem) => void
  onDelete: (item: AcademicItem) => void
}) {
  const titleId = useId()
  if (!item) return null
  const done = item.status === 'done'
  const icsBlocked = icsUnavailableReason(item)
  /** The card goes first, so the dialog that follows owns the focus. */
  const leave = (next: (item: AcademicItem) => void) => () => {
    onClose()
    next(item)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      anchor={anchor}
      className="sm:max-w-88"
    >
      <div className="event-card" style={{ '--mark': mark } as CSSProperties}>
        <EventFacts item={item} subject={subject} now={now} titleId={titleId} />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Cerrar"
          title="Cerrar"
          className="event-close"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>

        {item.notes ? <p className="event-notes">{item.notes}</p> : null}

        <div className="event-actions">
          <Button
            variant={done ? 'secondary' : 'primary'}
            className="mr-auto"
            onClick={leave(() => onToggle(item, !done))}
          >
            {done ? 'Reabrir' : 'Marcar como hecho'}
          </Button>
          {/* Copying and downloading keep the card open: no dialog follows them. */}
          {onShare ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Copiar para WhatsApp"
              title="Copiar para WhatsApp"
              onClick={() => onShare(item)}
            >
              <Share2 aria-hidden="true" />
            </Button>
          ) : null}
          {onDownloadIcs ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Descargar .ics"
              aria-disabled={icsBlocked ? true : undefined}
              title={icsBlocked ?? 'Descargar .ics'}
              onClick={icsBlocked ? undefined : () => onDownloadIcs(item)}
              className={cn(icsBlocked && 'cursor-not-allowed opacity-40')}
            >
              <CalendarPlus aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Editar"
            title="Editar"
            onClick={leave(onEdit)}
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Eliminar"
            title="Eliminar"
            className="hover:text-danger"
            onClick={leave(onDelete)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>
    </Modal>
  )
}
