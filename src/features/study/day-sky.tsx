import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

import { drawDaylight, redraw, type Spot } from '@/components/glass/engine'
import { useGlassPiece } from '@/components/glass/glass'
import { durationLabel, shortTime } from '@/domain/day-message'
import type { StudyPart } from '@/domain/study-data'
import {
  dragStretch,
  HOURS_CLOSE,
  HOURS_OPEN,
  HOURS_STEP,
  hoursLabel,
  hoursOf,
  partOfStretch,
  skyAt,
  stretchOf,
  USUAL_HOURS,
  type Stretch,
  type StudyHours,
} from '@/domain/study-hours'
import { moonPhase } from '@/domain/moon'
import { usePrefersReducedMotion } from '@/lib/hooks/use-prefers-reduced-motion'

type Grip = 'whole' | 'from' | 'to'
const DAY = 24 * 60
const MARKS = [6, 9, 12, 15, 18, 21, 24, 27, 30]
const STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 4,
  PageDown: -4,
  Home: -48,
  End: 48,
}
/** A hand on a mouse trembles this much while it clicks, CSS pixels. */
const TREMOR = 4
/** Where a minute of the long day falls on the picture. */
export const at = (minute: number) => `${((minute - HOURS_OPEN) / DAY) * 100}%`

/** The two of them stand at noon and at midnight, whatever the light. */
const ORBS = [
  { value: 'day', label: 'De día', at: 12 * 60 },
  { value: 'night', label: 'De noche', at: DAY },
] as const

/**
 * What the picture shows on its way to `target`: right behind the finger while it is
 * held, a glide when it is let go. Everything on the page moves by this one number, so
 * the glass, the light and the week never come apart.
 */
function useGlide(target: Stretch, held: boolean): Stretch {
  const [shown, setShown] = useState(target)
  const last = useRef(target)
  const still = usePrefersReducedMotion()
  const { from, to } = target
  useEffect(() => {
    if (last.current.from === from && last.current.to === to) return
    let frame = 0
    let before = performance.now()
    const step = (now: number) => {
      const share = still ? 1 : 1 - Math.exp(-Math.min(now - before, 50) / (held ? 38 : 105))
      before = now
      const go = (a: number, b: number) => (Math.abs(b - a) < 1 ? b : a + (b - a) * share)
      last.current = { from: go(last.current.from, from), to: go(last.current.to, to) }
      setShown(last.current)
      if (last.current.from !== from || last.current.to !== to)
        frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [from, to, held, still])
  return shown
}

const painted = new WeakMap<HTMLCanvasElement, string>()
const tenth = (value: number) => Math.round(value * 10) / 10

/** The sky, painted around wherever the page put its sun, its moon and its pane. */
function paint(canvas: HTMLCanvasElement) {
  const field = canvas.parentElement!
  const box = canvas.getBoundingClientRect()
  const spot = (name: string): Spot => {
    const r = field.querySelector(name)!.getBoundingClientRect()
    const half = [tenth(r.width / 2), tenth(r.height / 2)] as const
    return { at: [tenth(r.x - box.x) + half[0], tenth(r.y - box.y) + half[1]], half }
  }
  const lens = spot('.sky-hold')
  const { minute, day, dusk, night } = canvas.dataset
  const picture = {
    part: [Number(day), Number(dusk), Number(night)],
    sun: spot('[data-orb="day"]'),
    moon: spot('[data-orb="night"]'),
    words: spot('.sky-says'),
    lens,
    radius: Math.min(14, lens.half[0]),
    // Never a whole dark one: it has to be seen.
    phase: Math.min(0.92, Math.max(0.08, moonPhase(new Date()))),
    time: Number(minute),
    fade: [lens.at[1] - lens.half[1], box.height],
    dark: document.documentElement.dataset.theme === 'dark',
  } satisfies Parameters<typeof drawDaylight>[2]
  // A scroll or the weather asks for every glass again; this one may be there already.
  const same = JSON.stringify([picture, box.width, window.devicePixelRatio])
  if (painted.get(canvas) === same) return
  if (!drawDaylight(canvas, box, picture)) return
  painted.set(canvas, same)
  field.dataset.drawn = 'on'
}

/**
 * When the student studies: one sky in the light of those hours, and on its horizon a
 * pane of glass that is dragged, or pulled by an end. The sun and the moon are always
 * both there; touching one takes the hours to it.
 *
 * `children` go under it on the same hours, as they move (`WeekLanes`); `note` says what
 * the hours add up to, and `foot` goes under everything.
 */
export function DaySky({
  hours,
  onChange,
  note = ({ from, to }) => durationLabel(to - from),
  children,
  foot,
}: {
  hours: StudyHours
  onChange: (hours: StudyHours, part: StudyPart) => void
  note?: (stretch: Stretch) => string
  children?: (stretch: Stretch) => ReactNode
  foot?: ReactNode
}) {
  const axis = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ grip: Grip; x: number; origin: Stretch } | null>(null)
  const [draft, setDraft] = useState<Stretch | null>(null)
  const air = useRef<HTMLCanvasElement>(null)
  const held = drag !== null
  const stretch = draft ?? stretchOf(hours)
  const shown = useGlide(stretch, held)
  const middle = (shown.from + shown.to) / 2
  const light = skyAt(middle)
  const part = partOfStretch(stretch)
  useGlassPiece(air, paint)
  useLayoutEffect(redraw)

  /** False when there is nothing new to say. */
  function save(next: Stretch): boolean {
    const { from, to } = stretchOf(hours)
    if (next.from === from && next.to === to) return false
    onChange(hoursOf(next), partOfStretch(next))
    return true
  }
  // What was let go of stays where it is until it comes back as the hours: without this
  // the pane jumps to the old ones for a frame.
  useEffect(() => setDraft(null), [hours.from, hours.to])

  function grab(event: PointerEvent<HTMLElement>, grip: Grip) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ grip, x: event.clientX, origin: stretch })
  }
  function pull(event: PointerEvent) {
    if (!drag) return
    const moved = event.clientX - drag.x
    if (!draft && Math.abs(moved) < TREMOR) return
    const by = (moved / axis.current!.clientWidth) * DAY
    setDraft(dragStretch(drag.origin, drag.grip, by))
  }
  function drop(event: PointerEvent<HTMLElement>) {
    // Safari does not focus what is pressed, and the arrows go on from there.
    event.currentTarget.focus({ preventScroll: true })
    setDrag(null)
    if (draft) {
      if (!save(draft)) setDraft(null)
    }
    // A click, not a pull: it was for the sun or the moon under the glass.
    else if (drag?.grip === 'whole')
      document
        .elementsFromPoint(event.clientX, event.clientY)
        .find((under) => under.matches('[data-orb]'))
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }
  const slider = (grip: Grip, label: string, value: number) => ({
    type: 'button' as const,
    role: 'slider',
    'aria-label': label,
    'aria-valuemin': HOURS_OPEN,
    'aria-valuemax': HOURS_CLOSE,
    'aria-valuenow': value,
    'aria-valuetext':
      grip === 'whole'
        ? hoursLabel(hoursOf(stretch))
        : shortTime(hoursOf({ from: value, to: value }).from),
    onPointerDown: (event: PointerEvent<HTMLElement>) => grab(event, grip),
    onPointerMove: pull,
    onPointerUp: drop,
    onPointerCancel: () => {
      setDrag(null)
      setDraft(null)
    },
    onKeyDown: (event: KeyboardEvent) => {
      const step = STEPS[event.key]
      if (!step) return
      event.preventDefault()
      save(dragStretch(stretch, grip, step * HOURS_STEP))
    },
  })

  return (
    <section
      className="sky"
      aria-label="Cuándo estudiás"
      data-held={held || undefined}
      data-week={children ? '' : undefined}
      style={
        {
          '--from': at(shown.from),
          '--to': at(shown.to),
          '--span': (shown.to - shown.from) / DAY,
          '--day': light.day,
          '--dusk': light.dusk,
          '--night': light.night,
        } as CSSProperties
      }
    >
      <div className="sky-field" data-part={part}>
        <canvas
          ref={air}
          className="sky-air"
          aria-hidden="true"
          data-minute={middle.toFixed(1)}
          data-day={light.day.toFixed(3)}
          data-dusk={light.dusk.toFixed(3)}
          data-night={light.night.toFixed(3)}
        />
        <p className="sky-says">
          <strong>{hoursLabel(hoursOf(stretch))}</strong>
          <span>{note(stretch)}</span>
        </p>
        <div ref={axis} className="sky-axis">
          <div role="group" aria-label="Momento del día">
            {ORBS.map((orb) => (
              <button
                key={orb.value}
                type="button"
                data-orb={orb.value}
                aria-label={orb.label}
                title={orb.label}
                aria-pressed={part === orb.value}
                style={{ left: at(orb.at) }}
                onClick={() => onChange(USUAL_HOURS[orb.value], orb.value)}
              />
            ))}
          </div>
          <button
            className="sky-hold"
            {...slider('whole', 'Tus horas', (stretch.from + stretch.to) / 2)}
          />
          <button
            className="sky-grip"
            data-end="from"
            {...slider('from', 'Desde', stretch.from)}
          />
          <button className="sky-grip" data-end="to" {...slider('to', 'Hasta', stretch.to)} />
        </div>
        <div className="sky-hours" aria-hidden="true">
          {MARKS.map((hour) => (
            <span key={hour} style={{ left: at(hour * 60) }}>
              {hour % 24}
            </span>
          ))}
        </div>
      </div>
      {children?.(shown)}
      {foot}
    </section>
  )
}
