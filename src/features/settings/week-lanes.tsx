import { BookOpen, BriefcaseBusiness, Trash2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent,
} from 'react'

import { ArtIcon } from '@/components/art/icon'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { durationLabel, shortTime, type WeekSlot } from '@/domain/day-message'
import {
  freeOn,
  HOURS_CLOSE,
  HOURS_OPEN,
  HOURS_STEP,
  minutesIn,
  onLongDay,
  paintedOn,
  type Stretch,
} from '@/domain/study-hours'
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
import { at } from '@/features/study/day-sky'
import { WEEK } from '@/features/study/week'

type Draft = Omit<Commitment, 'key'>

const KIND = { work: 'Trabajo', class: 'Cursada' } as const
const KINDS = (['class', 'work'] as const).map((value) => ({ value, label: KIND[value] }))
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
  /** Let go of, and on its way back as part of the week. */
  dropped?: boolean
}

/** Long and in office hours is a job; anything else, a class. The card changes it. */
const guessKind = (from: number, to: number): WeekSlot['kind'] =>
  to - from >= 300 && from < 14 * 60 ? 'work' : 'class'
const named = (c: Draft): Commitment => ({ ...c, key: `${c.kind}-${c.from}-${c.to}` })
const newId = () => crypto.randomUUID()

const dayBefore = (day: Weekday) => ((day + 6) % 7) as Weekday
const dayAfter = (day: Weekday) => ((day + 1) % 7) as Weekday
/** The day ends at 23:59 in the document, and at 24 for whoever reads it. */
const until = (to: string) => (to === toTime(LAST) ? '24' : shortTime(to))

/** The days on the picture. Nobody has class on a Sunday: a weekend day shows up only
 *  when something is drawn on it, and what is before six is drawn on the night before. */
function daysOf(commitments: readonly Draft[]) {
  const drawn = new Set(
    commitments.flatMap((c) => {
      const { own, early } = onLongDay(toMinutes(c.from), toMinutes(c.to))
      return [...(own ? c.days : []), ...(early ? c.days.map(dayBefore) : [])]
    }),
  )
  return WEEK.filter(({ value }) => (value !== 0 && value !== 6) || drawn.has(value))
}

const across = ({ from, to }: Stretch) =>
  ({
    '--x': at(from),
    '--long': `${((to - from) / (HOURS_CLOSE - HOURS_OPEN)) * 100}%`,
  }) as CSSProperties

/**
 * The week the hours have to fit in, under the same hours as the sky. What is the same
 * on days in a row is one block; a lane is painted on, a block is moved, stretched or
 * opened. In colour, the time that is really left to study, and beside it how much.
 */
export function WeekLanes({
  week,
  stretch,
  travel,
  onChange,
}: {
  week: readonly WeekSlot[]
  stretch: Stretch
  travel: number
  onChange: (week: WeekSlot[]) => void
}) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [open, setOpen] = useState<{ on: Commitment; anchor: DOMRect } | null>(null)
  const plot = useRef<HTMLDivElement>(null)
  const commitments = commitmentsOf(week)
  const days = daysOf(commitments)
  // A change takes a moment to come back in `week`; the card does not close meanwhile.
  const opened = open && (commitments.find((c) => c.key === open.on.key) ?? open.on)

  // The card gives the focus back to the block it came from, and a block whose hours
  // changed is another one.
  const lastOpen = useRef<string | null>(null)
  useEffect(() => {
    const key = lastOpen.current
    lastOpen.current = open?.on.key ?? null
    const active = document.activeElement
    if (open || !key || (active !== document.body && !active?.closest('[role="dialog"]')))
      return
    const blocks = [...plot.current!.querySelectorAll<HTMLElement>('.lane-block')]
    const block = blocks.find((b) => b.dataset.key === key) ?? blocks[0]
    block?.focus({ preventScroll: true })
  }, [open])

  // What was let go of stays put until the week has it, or it jumps back for a frame.
  useEffect(() => setDrag((now) => (now?.dropped ? null : now)), [week])

  /** False when it leaves the week as it was. */
  function put(key: string | null, next: Draft | null): boolean {
    const changed = putCommitment(week, key, next, newId)
    if (JSON.stringify(changed) === JSON.stringify(week)) return false
    onChange(changed)
    return true
  }

  /** Where the pointer is: minutes of the day and row of the week. */
  function place(event: PointerEvent) {
    const box = plot.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    const row = Math.floor(((event.clientY - box.top) / box.height) * days.length)
    return {
      minute: HOURS_OPEN + x * (HOURS_CLOSE - HOURS_OPEN),
      row: Math.min(days.length - 1, Math.max(0, row)),
    }
  }

  function painted(start: Drag['from'], now: Drag['from']): Draft {
    const { from, to, next } = paintedOn(start.minute, now.minute)
    const [top, bottom] = [start.row, now.row].sort((x, y) => x - y)
    const touched = days.slice(top, bottom! + 1).map((d) => d.value)
    return {
      kind: guessKind(from, to),
      from: toTime(from),
      to: toTime(Math.min(LAST, to)),
      days: next ? touched.map(dayAfter) : touched,
    }
  }

  function grab(event: PointerEvent<HTMLElement>, mode: Drag['mode'], c?: Commitment) {
    if (event.button !== 0) return
    event.stopPropagation()
    plot.current!.setPointerCapture(event.pointerId)
    const from = place(event)
    const origin = c ?? painted(from, from)
    setDrag({ mode, key: c?.key ?? null, from, origin, draft: origin, moved: false })
  }

  function move(event: PointerEvent) {
    if (!drag || drag.dropped) return
    const now = place(event)
    const { origin, mode } = drag
    const by = Math.round((now.minute - drag.from.minute) / HOURS_STEP) * HOURS_STEP
    const a = toMinutes(origin.from)
    // Midnight is 24, or half hours pulled back from it would all end in :29 and :59.
    const b = origin.to === toTime(LAST) ? LAST + 1 : toMinutes(origin.to)
    const ends = (minute: number) => toTime(Math.min(LAST, minute))
    let next = origin
    if (mode === 'paint') {
      next = painted(drag.from, now)
    } else if (mode === 'move') {
      const from = Math.max(0, Math.min(LAST + 1 - (b - a), a + by))
      next = { ...origin, from: toTime(from), to: ends(from + b - a) }
    } else if (mode === 'start') {
      next = { ...origin, from: toTime(Math.max(0, Math.min(b - HOURS_STEP, a + by))) }
    } else {
      next = { ...origin, to: ends(Math.max(a + HOURS_STEP, b + by)) }
    }
    setDrag({
      ...drag,
      draft: next,
      // A block only goes sideways: up or down, the hand trembled on a click.
      moved: drag.moved || by !== 0 || (mode === 'paint' && now.row !== drag.from.row),
    })
  }

  function drop(event: PointerEvent) {
    if (!drag || drag.dropped) return
    const here = new DOMRect(event.clientX, event.clientY, 0, 0)
    if (drag.moved) {
      setDrag(put(drag.key, drag.draft) ? { ...drag, dropped: true } : null)
      // What was just painted is asked about once: it may not be what it looked like.
      if (drag.mode === 'paint') setOpen({ on: named(drag.draft), anchor: here })
    } else {
      setDrag(null)
      if (drag.key) setOpen({ on: named(drag.origin), anchor: here })
    }
  }

  const shown = commitments.map((c) =>
    drag?.moved && drag.key === c.key ? { ...drag.draft, key: c.key } : c,
  )
  const ghost = drag?.mode === 'paint' && drag.moved ? drag.draft : null

  /** A commitment in as few pieces as it can be drawn in: one per run of days. */
  const blocks = (c: Draft & { key?: string }) => {
    const { own, early } = onLongDay(toMinutes(c.from), toMinutes(c.to))
    const runs = (piece: Stretch | null, rowOf: (day: Weekday) => number) => {
      if (!piece) return []
      const rows = c.days
        .map(rowOf)
        .filter((row) => row >= 0)
        .sort((a, b) => a - b)
      const first = rows.filter((row) => !rows.includes(row - 1))
      return first.map((row) => {
        let end = row
        while (rows.includes(end + 1)) end++
        return { piece, row, rows: end - row + 1 }
      })
    }
    const rowOf = (day: Weekday) => days.findIndex((d) => d.value === day)
    return [
      ...runs(own, rowOf),
      // Before six it belongs to the night before.
      ...runs(early, (day) => rowOf(dayBefore(day))),
    ]
  }

  const block = (c: Draft & { key?: string }) =>
    blocks(c).map(({ piece, row, rows }, i) => {
      const saved = commitments.find((o) => o.key === c.key)
      const way = saved ? Math.min(travel, piece.from - HOURS_OPEN) : 0
      const Icon = c.kind === 'work' ? BriefcaseBusiness : BookOpen
      const said = `${shortTime(c.from)}–${until(c.to)}`
      return (
        <button
          key={`${c.key ?? 'ghost'}-${row}-${piece.from}`}
          type="button"
          className="lane-block"
          data-ghost={!saved || undefined}
          data-row={row}
          data-key={c.key}
          data-open={(saved && open?.on.key === saved.key) || undefined}
          // One commitment is one stop for the keyboard, however many pieces it is in.
          tabIndex={i === 0 ? 0 : -1}
          aria-hidden={i === 0 ? undefined : true}
          aria-label={`${KIND[c.kind]}, ${daysLabel(c.days)}, ${shortTime(c.from)} a ${until(c.to)}`}
          style={
            {
              ...across(piece),
              '--row': row,
              '--rows': rows,
              '--way': `${(way / (piece.to - piece.from)) * 100}%`,
            } as CSSProperties
          }
          onPointerDown={(event) => {
            if (!saved) return
            const box = event.currentTarget.getBoundingClientRect()
            const x = event.clientX - box.left
            // An hour on a phone is ten pixels: some of them are still its middle.
            const edge = Math.min(EDGE, box.width / 4)
            grab(event, x < edge ? 'start' : x > box.width - edge ? 'end' : 'move', saved)
          }}
          // The keyboard or a screen reader: the pointer has its own way in, above.
          onClick={(event) => {
            if (!saved || event.detail !== 0) return
            setOpen({ on: saved, anchor: event.currentTarget.getBoundingClientRect() })
          }}
        >
          {way > 0 ? <i /> : null}
          <span>
            <Icon aria-hidden="true" />
            <b>{KIND[c.kind]}</b>
            <em>{said}</em>
          </span>
        </button>
      )
    })

  // While something is being moved, the time left is the one it would leave.
  const slots = [...shown, ...(ghost ? [ghost] : [])].flatMap((c) =>
    c.days.map((day) => ({ id: '', kind: c.kind, day, from: c.from, to: c.to })),
  )
  return (
    <>
      <div
        ref={plot}
        className="lanes"
        role="group"
        aria-label="Tu semana"
        data-dragging={(drag?.moved && !drag.dropped) || undefined}
        onPointerDown={(event) => grab(event, 'paint')}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={() => setDrag(null)}
      >
        <span className="lanes-beam" aria-hidden="true" style={across(stretch)} />
        {days.map((d) => {
          const free = freeOn(d.value, stretch, slots, travel)
          const left = Math.round(minutesIn(free))
          return (
            <div key={d.value} className="lane" data-left={left > 0 || undefined}>
              <span className="lane-name" aria-hidden="true">
                {d.short}
              </span>
              {free.map((piece, i) => (
                <span key={i} className="lane-free" aria-hidden="true" style={across(piece)} />
              ))}
              <span className="lane-left">
                <span className="sr-only">{d.name}, para estudiar: </span>
                {left > 0 ? durationLabel(left) : '0'}
              </span>
            </div>
          )
        })}
        {shown.map(block)}
        {ghost ? block(ghost) : null}
      </div>
      <CommitmentCard
        commitment={opened}
        anchor={open?.anchor ?? null}
        onClose={() => setOpen(null)}
        onChange={(next) => {
          setOpen(open && next ? { ...open, on: named(next) } : null)
          put(opened!.key, next)
        }}
      />
    </>
  )
}

/** "Laburo de lunes a viernes de 9 a 17": the week, said. */
export function SayWeek({
  week,
  onChange,
}: {
  week: readonly WeekSlot[]
  onChange: (week: WeekSlot[]) => void
}) {
  const [text, setText] = useState('')
  const [unread, setUnread] = useState(false)
  const said = text ? parseCommitment(text) : null

  function add(event: FormEvent) {
    event.preventDefault()
    if (!said) return setUnread(text.trim() !== '')
    onChange(putCommitment(week, null, said, newId))
    setText('')
  }
  return (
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
          ? `${KIND[said.kind]}, ${daysLabel(said.days)}, ${shortTime(said.from)} a ${until(said.to)}`
          : unread
            ? 'Falta el día o la hora'
            : null}
      </span>
      <button type="submit" className="group" aria-label="Agregar a mi semana">
        <ArtIcon name="agregar" active={said !== null} />
      </button>
    </form>
  )
}

/** One commitment, open beside its bar: what it is, which days, from when to when. */
function CommitmentCard({
  commitment,
  anchor,
  onClose,
  onChange,
}: {
  commitment: Commitment | null
  anchor: DOMRect | null
  onClose: () => void
  onChange: (next: Draft | null) => void
}) {
  const titleId = useId()
  // It keeps what it said while it leaves.
  const [last, setLast] = useState(commitment)
  if (commitment && commitment !== last) setLast(commitment)
  const c = commitment ?? last
  if (!c) return null
  // Out of the pane: inside it, a dialog would be cut by its corners.
  return createPortal(
    <Modal
      open={commitment !== null}
      onClose={onClose}
      labelledBy={titleId}
      anchor={anchor}
      className="sm:max-w-80"
    >
      <div className="lane-card">
        <h3 id={titleId} className="sr-only">
          {KIND[c.kind]}, {daysLabel(c.days)}
        </h3>
        <SegmentedControl
          label="Qué es"
          options={KINDS}
          value={c.kind}
          onChange={(kind) => onChange({ ...c, kind })}
        />
        <div className="lane-days" role="group" aria-label="Días">
          {WEEK.map((d) => {
            const on = c.days.includes(d.value)
            return (
              <button
                key={d.value}
                type="button"
                aria-pressed={on}
                aria-label={d.name}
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
        <div className="lane-times">
          <TimeBox
            label="Desde"
            value={c.from}
            allowed={(time) => time < c.to}
            onChange={(from) => onChange({ ...c, from })}
          />
          a
          <TimeBox
            label="Hasta"
            value={c.to === toTime(LAST) ? '24:00' : c.to}
            allowed={(time) => time > c.from}
            midnight={toTime(LAST)}
            onChange={(to) => onChange({ ...c, to })}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Sacar de mi semana"
            title="Sacar de mi semana"
            onClick={() => onChange(null)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
          <Button variant="primary" onClick={onClose}>
            Listo
          </Button>
        </div>
      </div>
    </Modal>,
    document.body,
  )
}

/** An hour, typed. It lands on Enter or on leaving; what makes no sense goes back. */
function TimeBox({
  label,
  value,
  allowed,
  midnight,
  onChange,
}: {
  label: string
  value: string
  allowed: (time: string) => boolean
  /** What "24" and "0" are here, where they are the end of the day. */
  midnight?: string
  onChange: (time: string) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  function land() {
    if (typed === null) return
    // "9" is nine o'clock.
    const read = parseTimeInput(/^\d{1,2}$/.test(typed) ? `${typed}:00` : typed)
    const ends = midnight && /^(24|00?)(:00)?$/.test(typed)
    setTyped(null)
    if (!read && !ends) return
    const time = ends ? midnight : toTime(read!.hours * 60 + read!.minutes)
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
