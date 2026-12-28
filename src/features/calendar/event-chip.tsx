import type { CSSProperties, MouseEvent, PointerEvent } from 'react'

import type { AcademicItem } from '@/domain/types'
import { itemKindLabel } from '@/features/items/kind-label'

import type { CalendarEntry } from './academic-events'
import type { EventPaint } from './event-paint'

/** What every grid needs to know about an item, and what it can do with one. */
export interface EventHandlers {
  subjectOf: (item: AcademicItem) => string | null
  paintOf: (item: AcademicItem) => EventPaint
  /** The colour of its subject alone, to read on a plain surface. */
  markOf: (item: AcademicItem) => string
  onOpen: (item: AcademicItem, chip: HTMLElement) => void
  /** The pointer is on it, or left. */
  onPeek: (item: AcademicItem | null, chip?: HTMLElement) => void
}

export const paintVars = (paint: EventPaint) =>
  ({ '--chip': paint.bg, '--chip-ink': paint.ink, '--mark': paint.line }) as CSSProperties

export function EventChip({
  entry: { item, title, time },
  events: { subjectOf, paintOf, onOpen, onPeek },
  block = false,
  style,
}: {
  entry: CalendarEntry
  events: EventHandlers
  /** In the hours of a week: as tall as its box, with room for its subject. */
  block?: boolean
  style?: CSSProperties
}) {
  const subject = subjectOf(item)
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className="event-chip"
      data-block={block || undefined}
      data-done={item.status === 'done' || undefined}
      style={{ ...paintVars(paintOf(item)), ...style }}
      onClick={(event: MouseEvent<HTMLElement>) => {
        event.stopPropagation()
        // Safari does not focus a clicked button, and the card gives the focus back.
        event.currentTarget.focus({ preventScroll: true })
        onOpen(item, event.currentTarget)
      }}
      onPointerEnter={(event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'mouse') onPeek(item, event.currentTarget)
      }}
      onPointerLeave={() => onPeek(null)}
    >
      {time ? <time>{time}</time> : null}
      <span className="event-chip-title">{title}</span>
      {block && subject && !title.includes(subject) ? (
        <span className="event-chip-subject">{subject}</span>
      ) : null}
      <span className="sr-only">
        , {itemKindLabel(item.kind)}
        {!block && subject && !title.includes(subject) ? `, ${subject}` : null}
        {item.status === 'done' ? ', hecho' : null}
      </span>
    </button>
  )
}
