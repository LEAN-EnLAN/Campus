import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'

import { anchoredPlace } from '@/components/ui/anchored'
import type { AcademicItem } from '@/domain/types'

import { EventFacts } from './event-card'

/**
 * What the chip under the pointer is. One card for the whole grid: it glides from one
 * chip to the next instead of blinking. Only for the eye; the chip already says it all.
 */
export function EventPeek({
  item,
  chip,
  subject,
  mark,
  now,
}: {
  item: AcademicItem
  chip: HTMLElement
  subject: string | null
  mark: string
  now: Date
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return
    const { left, top, origin } = anchoredPlace(
      chip.getBoundingClientRect(),
      { width: card.offsetWidth, height: card.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    )
    card.style.setProperty('--left', `${left}px`)
    card.style.setProperty('--top', `${top}px`)
    card.style.setProperty('--origin', origin)
  }, [item, chip])

  return createPortal(
    <div
      ref={ref}
      aria-hidden="true"
      className="event-peek campus-blue"
      style={{ '--mark': mark } as CSSProperties}
    >
      <EventFacts item={item} subject={subject} now={now} />
    </div>,
    document.body,
  )
}
