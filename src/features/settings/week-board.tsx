import { X } from 'lucide-react'
import { useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react'

import { ArtIcon } from '@/components/art/icon'
import { Button } from '@/components/ui/button'
import { shortTime, type WeekSlot } from '@/domain/day-message'
import type { Weekday } from '@/domain/study-plan'
import {
  commitmentsOf,
  daysLabel,
  parseCommitment,
  putCommitment,
  toMinutes,
  toTime,
  type Commitment,
} from '@/domain/study-week'
import { maskTimeDigits, parseTimeInput } from '@/features/items/date-input'
import { WEEK } from '@/features/study/week'

type Draft = Omit<Commitment, 'key'>

const KIND = { work: 'Trabajo', class: 'Cursada' } as const
const SNAP = 30
const LAST = 24 * 60 - 1
/** How close to the end of a bar a grab stretches it instead of moving it. */
const EDGE = 10

/** What is being dragged: a new stretch, or a commitment being moved or stretched. */
interface Drag {
  mode: 'paint' | 'move' | 'start' | 'end'
  key: string | null
  from: { minute: number; row: number }
  origin: Draft
  draft: Draft
  moved: boolean
}

/** Long and in office hours is a job; anything else, a class. One tap changes it. */
const guessKind = (from: number, to: number): WeekSlot['kind'] =>
  to - from >= 300 && from < 14 * 60 ? 'work' : 'class'

/**
 * The typical week, as a picture you paint on.
 *
 * Three ways in that end in the same place: say it ("laburo de lunes a viernes de
 * 9 a 17"), drag it, or type it in the list. The list is the accessible one: it
 * does everything the picture does, so the picture is hidden from screen readers.
 */
export function WeekBoard({
  week,
  travel,
  onChange,
}: {
  week: readonly WeekSlot[]
  travel: number
  onChange: (week: WeekSlot[]) => void
}) {
  const [text, setText] = useState('')
  const [unread, setUnread] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const plot = useRef<HTMLDivElement>(null)
  // A commitment is named by its hours, which are what gets edited: this keeps the
  // same row (and the focus in it) while they change.
  const rowIds = useRef(new Map<string, string>())
  const rowId = (key: string) => {
    const known = rowIds.current.get(key)
    if (known) return known
    const id = crypto.randomUUID()
    rowIds.current.set(key, id)
    return id
  }

  const commitments = commitmentsOf(week)
  const said = text ? parseCommitment(text) : null
  // Nobody has class on a Sunday: the weekend shows up only when something is on it.
  const days = WEEK.filter(
    ({ value }) =>
      (value !== 0 && value !== 6) ||
      said?.days.includes(value) ||
      commitments.some((c) => c.days.includes(value)),
  )
  const start = Math.min(7 * 60, ...commitments.map((c) => toMinutes(c.from)))
  const opens = Math.floor(start / 60) * 60
  const span = 24 * 60 - opens

  function put(key: string | null, next: Draft | null) {
    if (key && next) {
      const id = rowIds.current.get(key)
      rowIds.current.delete(key)
      if (id) rowIds.current.set(`${next.kind}-${next.from}-${next.to}`, id)
    }
    onChange(putCommitment(week, key, next, () => crypto.randomUUID()))
  }

  function add(event: FormEvent) {
    event.preventDefault()
    if (!said) return setUnread(text.trim() !== '')
    put(null, said)
    setText('')
  }

  /** Where the pointer is: minutes of the day and row of the week. */
  function place(event: PointerEvent) {
    const box = plot.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    const row = Math.floor(((event.clientY - box.top) / box.height) * days.length)
    return { minute: opens + x * span, row: Math.min(days.length - 1, Math.max(0, row)) }
  }
  const snap = (minute: number) => Math.min(LAST, Math.round(minute / SNAP) * SNAP)

  function grab(event: PointerEvent<HTMLElement>, mode: Drag['mode'], c?: Commitment) {
    if (event.button !== 0) return
    event.stopPropagation()
    plot.current!.setPointerCapture(event.pointerId)
    const from = place(event)
    const at = Math.floor(from.minute / SNAP) * SNAP
    const origin: Draft = c ?? {
      kind: guessKind(at, at + SNAP),
      from: toTime(at),
      to: toTime(Math.min(LAST, at + 60)),
      days: [days[from.row]!.value],
    }
    setDrag({ mode, key: c?.key ?? null, from, origin, draft: origin, moved: false })
  }

  function move(event: PointerEvent) {
    if (!drag) return
    const now = place(event)
    const by = now.minute - drag.from.minute
    const { origin, mode } = drag
    const [a, b] = [toMinutes(origin.from), toMinutes(origin.to)]
    let next = origin
    if (mode === 'paint') {
      const [first, last] = [drag.from.minute, now.minute].sort((x, y) => x - y)
      const from = Math.floor(first! / SNAP) * SNAP
      const to = Math.min(LAST, Math.max(from + SNAP, Math.ceil(last! / SNAP) * SNAP))
      const [top, bottom] = [drag.from.row, now.row].sort((x, y) => x - y)
      next = {
        kind: guessKind(from, to),
        from: toTime(from),
        to: toTime(to),
        days: days.slice(top, bottom! + 1).map((d) => d.value),
      }
    } else if (mode === 'move') {
      const from = Math.max(opens, Math.min(LAST - (b - a), a + Math.round(by / SNAP) * SNAP))
      next = { ...origin, from: toTime(from), to: toTime(from + b - a) }
    } else if (mode === 'start') {
      next = { ...origin, from: toTime(Math.max(opens, Math.min(b - SNAP, snap(a + by)))) }
    } else {
      next = { ...origin, to: toTime(Math.max(a + SNAP, snap(b + by))) }
    }
    const moved = drag.moved || Math.abs(by) > SNAP / 3 || now.row !== drag.from.row
    setDrag({ ...drag, draft: moved ? next : origin, moved })
  }

  function drop() {
    if (!drag) return
    setDrag(null)
    if (drag.moved) put(drag.key, drag.draft)
    // A tap on a bar points at its line; a tap on nothing does nothing.
    else if (drag.key) setPicked(drag.key)
  }

  const shown = commitments.map((c) =>
    drag?.moved && drag.key === c.key ? { ...drag.draft, key: c.key, live: true } : c,
  )
  const ghost = drag?.mode === 'paint' && drag.moved ? drag.draft : said

  const bar = (c: Draft, key: string, day: Weekday, ghostly: boolean, held?: Commitment) => {
    const [from, to] = [toMinutes(c.from), toMinutes(c.to)]
    // The way there, up to whatever ends before it.
    const before = commitments
      .filter((o) => o.days.includes(day) && toMinutes(o.to) <= from)
      .map((o) => toMinutes(o.to))
    const way = ghostly ? 0 : Math.min(travel, from - Math.max(opens, ...before))
    const style = {
      '--at': `${((from - opens) / span) * 100}%`,
      '--long': `${((to - from) / span) * 100}%`,
      '--way': `${(way / (to - from)) * 100}%`,
    } as CSSProperties
    return (
      <span
        key={key}
        className="week-bar"
        data-kind={c.kind}
        data-ghost={ghostly || undefined}
        data-picked={(held && picked === held.key) || undefined}
        style={style}
        onPointerDown={
          held
            ? (event) => {
                const box = event.currentTarget.getBoundingClientRect()
                const x = event.clientX - box.left
                grab(event, x < EDGE ? 'start' : x > box.width - EDGE ? 'end' : 'move', held)
              }
            : undefined
        }
      >
        {way > 0 ? <i /> : null}
        <b>
          {shortTime(c.from)}–{c.to === '23:59' ? 24 : shortTime(c.to)}
        </b>
      </span>
    )
  }

  const hours = Array.from({ length: Math.floor(span / 240) + 1 }, (_, i) => 24 - i * 4)
    .filter((h) => h * 60 >= opens && h < 24)
    .reverse()

  return (
    <div className="week-board">
      <form className="week-say" onSubmit={add}>
        <input
          data-bare
          aria-label="Contame un compromiso de tu semana"
          aria-describedby="week-say-note"
          placeholder="Laburo de lunes a viernes de 9 a 17"
          value={text}
          autoComplete="off"
          onChange={(event) => {
            setText(event.target.value)
            setUnread(false)
          }}
        />
        <span id="week-say-note" className="week-note" role="status">
          {said
            ? `${KIND[said.kind]}, ${daysLabel(said.days)}, ${shortTime(said.from)} a ${shortTime(said.to)}`
            : unread
              ? 'Falta el día o la hora'
              : null}
        </span>
        <button type="submit" className="group" aria-label="Agregar a mi semana">
          <ArtIcon name="agregar" active={said !== null} />
        </button>
      </form>

      <div
        className="week-grid"
        style={{ '--days': days.length } as CSSProperties}
        aria-hidden="true"
        data-dragging={drag?.moved || undefined}
      >
        <div className="week-hours">
          {hours.map((h) => (
            <span
              key={h}
              style={{ '--at': `${((h * 60 - opens) / span) * 100}%` } as CSSProperties}
            >
              {h}
            </span>
          ))}
        </div>
        <div className="week-names">
          {days.map((d) => (
            <span key={d.value}>{d.name.slice(0, 3)}</span>
          ))}
        </div>
        <div
          ref={plot}
          className="week-plot"
          onPointerDown={(event) => grab(event, 'paint')}
          onPointerMove={move}
          onPointerUp={drop}
          onPointerCancel={() => setDrag(null)}
        >
          {hours.map((h) => (
            <em
              key={h}
              style={{ '--at': `${((h * 60 - opens) / span) * 100}%` } as CSSProperties}
            />
          ))}
          {days.map((d) => (
            <div key={d.value} className="week-day">
              {shown
                .filter((c) => c.days.includes(d.value))
                .map((c) =>
                  bar(
                    c,
                    c.key,
                    d.value,
                    false,
                    commitments.find((o) => o.key === c.key),
                  ),
                )}
              {ghost?.days.includes(d.value) ? bar(ghost, 'ghost', d.value, true) : null}
            </div>
          ))}
        </div>
      </div>

      {commitments.length > 0 ? (
        <ul className="week-list" aria-label="Tus compromisos">
          {commitments.map((c) => (
            <CommitmentRow
              key={rowId(c.key)}
              commitment={c}
              days={days}
              picked={picked === c.key}
              onPick={() => setPicked(c.key)}
              onChange={(next) => {
                setPicked(next ? `${next.kind}-${next.from}-${next.to}` : null)
                put(c.key, next)
              }}
            />
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function CommitmentRow({
  commitment: c,
  days,
  picked,
  onPick,
  onChange,
}: {
  commitment: Commitment
  days: typeof WEEK
  picked: boolean
  onPick: () => void
  onChange: (next: Draft | null) => void
}) {
  const name = `${KIND[c.kind].toLowerCase()} de ${shortTime(c.from)} a ${shortTime(c.to)}`
  const other = c.kind === 'work' ? 'class' : 'work'
  return (
    <li data-picked={picked || undefined} onFocus={onPick}>
      <button
        type="button"
        className="week-kind"
        data-kind={c.kind}
        aria-label={`${KIND[c.kind]}. Cambiar a ${KIND[other].toLowerCase()}`}
        onClick={() => onChange({ ...c, kind: other })}
      >
        {KIND[c.kind]}
      </button>
      <div className="week-days" role="group" aria-label={`Días de ${name}`}>
        {days.map((d) => {
          const on = c.days.includes(d.value)
          return (
            <button
              key={d.value}
              type="button"
              aria-pressed={on}
              aria-label={`${name}, ${d.name.toLowerCase()}`}
              // The last day goes with the whole commitment, from its own button.
              disabled={on && c.days.length === 1}
              onClick={() =>
                onChange({
                  ...c,
                  days: on ? c.days.filter((x) => x !== d.value) : [...c.days, d.value],
                })
              }
            >
              {d.short}
            </button>
          )
        })}
      </div>
      <span className="week-times">
        <TimeBox
          label={`Desde, ${name}`}
          value={c.from}
          allowed={(time) => time < c.to}
          onChange={(from) => onChange({ ...c, from })}
        />
        a
        <TimeBox
          label={`Hasta, ${name}`}
          value={c.to}
          allowed={(time) => time > c.from}
          onChange={(to) => onChange({ ...c, to })}
        />
      </span>
      <Button
        variant="ghost"
        size="icon-touch"
        aria-label={`Sacar ${name}`}
        onClick={() => onChange(null)}
      >
        <X aria-hidden="true" />
      </Button>
    </li>
  )
}

/** An hour, typed. It lands on Enter or on leaving; what makes no sense goes back. */
function TimeBox({
  label,
  value,
  allowed,
  onChange,
}: {
  label: string
  value: string
  allowed: (time: string) => boolean
  onChange: (time: string) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  function land() {
    if (typed === null) return
    // "9" is nine o'clock.
    const read = parseTimeInput(/^\d{1,2}$/.test(typed) ? `${typed}:00` : typed)
    setTyped(null)
    if (!read) return
    const time = toTime(read.hours * 60 + read.minutes)
    if (time !== value && allowed(time)) onChange(time)
  }
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      value={typed ?? value}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setTyped(maskTimeDigits(event.target.value))}
      onBlur={land}
      onKeyDown={(event) => {
        if (event.key === 'Enter') land()
        if (event.key === 'Escape') setTyped(null)
      }}
    />
  )
}
