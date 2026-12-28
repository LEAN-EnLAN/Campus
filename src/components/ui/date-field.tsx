import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'

import { formatDateInput, parseDateInput } from '@/features/items/date-input'

import { Button } from './button'
import { MaskedDateInput } from './masked-date-input'

const MONTH = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' })
const FULL = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const STEP: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

const pad = (n: number) => String(n).padStart(2, '0')
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
function fromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year!, month! - 1, day!)
}
function toText(key: string): string {
  if (!key) return ''
  const d = fromKey(key)
  return formatDateInput({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() })
}

/**
 * A day: typed as dd/mm/aaaa, or picked from a month.
 *
 * `<input type="date">` shows the browser's own order and the browser's own
 * calendar, in whatever language the browser is; this one is always Campus.
 */
export function DateField({
  value,
  onChange,
  min,
  ...props
}: {
  /** `YYYY-MM-DD`, or empty. */
  value: string
  onChange: (value: string) => void
  /** First day that can be picked. */
  min: string
  autoFocus?: boolean
  required?: boolean
  'aria-label': string
}) {
  const [text, setText] = useState(() => toText(value))
  const [month, setMonth] = useState(() => fromKey(value || min))
  const [cursor, setCursor] = useState(value || min)
  const popover = useRef<HTMLDivElement>(null)
  const id = useId()

  const type = (next: string) => {
    setText(next)
    const read = next.length === 10 ? parseDateInput(next) : null
    onChange(read ? `${read.year}-${pad(read.month)}-${pad(read.day)}` : '')
  }
  const pick = (key: string) => {
    setText(toText(key))
    onChange(key)
    popover.current?.hidePopover()
  }
  const goTo = (key: string) => {
    setCursor(key)
    setMonth(fromKey(key))
    requestAnimationFrame(() =>
      popover.current?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus(),
    )
  }
  const turn = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1))
  const walk = (event: KeyboardEvent) => {
    const step = STEP[event.key]
    if (!step) return
    event.preventDefault()
    const next = fromKey(cursor)
    next.setDate(next.getDate() + step)
    if (keyOf(next) >= min) goTo(keyOf(next))
  }

  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const lead = (first.getDay() + 6) % 7
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const days = Array.from(
    { length },
    (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
  )
  const stop = days.some((d) => keyOf(d) === cursor)
    ? cursor
    : keyOf(days.find((d) => keyOf(d) >= min) ?? days[0]!)

  return (
    <div className="date-field">
      <MaskedDateInput
        value={value ? toText(value) : text}
        onChange={type}
        leadingIcon={null}
        {...props}
      />
      <button
        type="button"
        popoverTarget={id}
        aria-label="Elegir en el calendario"
        className="date-field-open"
      >
        <span aria-hidden="true" />
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Elegir el día"
        className="date-picker"
        onToggle={(event) => {
          if (event.newState === 'open') goTo(value && value >= min ? value : min)
        }}
      >
        <header>
          <strong aria-live="polite">{MONTH.format(month)}</strong>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Mes anterior"
            disabled={keyOf(first) <= min}
            onClick={() => turn(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Mes siguiente"
            onClick={() => turn(1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </header>
        <div className="date-picker-days" onKeyDown={walk}>
          {WEEKDAYS.map((day) => (
            <small key={day} aria-hidden="true">
              {day}
            </small>
          ))}
          {days.map((day, i) => {
            const key = keyOf(day)
            return (
              <button
                key={key}
                type="button"
                data-day={key}
                data-today={key === min || undefined}
                aria-label={FULL.format(day)}
                aria-pressed={key === value}
                disabled={key < min}
                tabIndex={key === stop ? 0 : -1}
                style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}
                onClick={() => pick(key)}
              >
                {day.getDate()}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
