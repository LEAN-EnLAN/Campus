import { X } from 'lucide-react'
import { useId } from 'react'

import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'

import type { CalendarEntry } from './academic-events'
import { EventChip, type EventHandlers } from './event-chip'

const FULL_DAY = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** Everything on one day: under the month on a phone, or in a card from its "+2". */
export function DayEntries({
  entries,
  events,
}: {
  entries: readonly CalendarEntry[]
  events: EventHandlers
}) {
  return (
    <ul className="day-entries">
      {entries.map((entry) => (
        <li key={entry.item.id}>
          <EventChip entry={entry} events={events} />
        </li>
      ))}
    </ul>
  )
}

export function DayCard({
  day,
  anchor,
  entries,
  events,
  open,
  onClose,
}: {
  day: Date
  anchor: DOMRect
  entries: readonly CalendarEntry[]
  events: EventHandlers
  open: boolean
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      anchor={anchor}
      className="sm:max-w-72"
    >
      <div className="day-card">
        <h3 id={titleId} className="first-letter:uppercase">
          {FULL_DAY.format(day)}
        </h3>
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
        <DayEntries entries={entries} events={events} />
      </div>
    </Modal>
  )
}
