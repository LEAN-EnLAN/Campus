import { DAY_STARTS_AT_HOUR, type Weekday } from './study-plan'

/**
 * The line that greets you on Hoy: "Tenés 1 h 20 antes de cursar a las 19".
 *
 * Fixed rules over the student's own typical week, no model. Every line carries
 * the number it stands on, and "aflojá" is only said when the plan can take it:
 * telling someone to rest and being wrong costs more than saying nothing.
 */

export interface WeekSlot {
  id: string
  kind: 'work' | 'class'
  day: Weekday
  /** `HH:MM`, same day. */
  from: string
  to: string
}

export interface DayMessageInput {
  now: Date
  slots: readonly WeekSlot[]
  /** Minutes to leave free before the next commitment. */
  travel: number
  /** What is left of today's amount, said the way the student counts it. */
  left: { amount: number; unit: string } | null
  /** Study days that can be skipped at the same number. Null without a plan. */
  cushion: number | null
  /** Open things that are overdue or due within three days. */
  pressing: { title: string; daysLeft: number }[]
}

export interface DayMessage {
  greeting: string
  /** Null when there is nothing true and useful to say. */
  text: string | null
  /** The plan can take a rest right now. */
  rest: boolean
}

const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h! * 60 + (m ?? 0)
}

/** "19" or "19:30": the way people say it. */
export function shortTime(time: string): string {
  const [h, m] = time.split(':')
  return m && m !== '00' ? `${Number(h)}:${m}` : String(Number(h))
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m}`
}

export function greetingAt(now: Date): string {
  const h = now.getHours()
  if (h < 5) return 'Seguís acá'
  if (h < 13) return 'Buen día'
  return h < 20 ? 'Buenas tardes' : 'Buenas noches'
}

const PLACE = { work: 'laburar', class: 'cursar' } as const
const DOING = { work: 'Estás laburando', class: 'Estás cursando' } as const
/** Shorter gaps than this are a corridor, not free time. */
const SMALLEST_GAP = 20
const LATE = 22 * 60

export function dayMessage(input: DayMessageInput): DayMessage {
  const { now, slots, travel, left, cushion, pressing } = input
  const greeting = greetingAt(now)
  const say = (text: string | null, rest = false): DayMessage => ({ greeting, text, rest })

  const urgent = pressing[0]
  const canRest = !urgent && (cushion === null ? left === null : cushion > 0)
  const amount = left ? `${left.amount} ${left.unit}` : null

  // Past midnight is still last night: its slots, and a clock that goes on to 24, 25…
  const early = now.getHours() < DAY_STARTS_AT_HOUR
  const weekday = (now.getDay() + (early ? 6 : 0)) % 7
  const today = slots
    .filter((s) => s.day === weekday && minutesOf(s.to) > minutesOf(s.from))
    .sort((a, b) => a.from.localeCompare(b.from))
  if (today.length === 0) return say(null)

  const at = (now.getHours() + (early ? 24 : 0)) * 60 + now.getMinutes()
  const current = today.find((s) => minutesOf(s.from) <= at && at < minutesOf(s.to))
  if (current) {
    return say(
      `${DOING[current.kind]} hasta las ${shortTime(current.to)}. ` +
        (amount ? `Lo tuyo espera: ${amount}.` : 'Después vemos.'),
    )
  }

  const next = today.find((s) => minutesOf(s.from) > at)
  const before = today.filter((s) => minutesOf(s.to) <= at).at(-1)
  if (next) {
    const free = Math.floor((minutesOf(next.from) - at - travel) / 5) * 5
    const go = `${PLACE[next.kind]} a las ${shortTime(next.from)}`
    if (free < SMALLEST_GAP) return say(`Ya casi es hora de salir a ${go}.`)
    const gap = `Tenés ${durationLabel(free)} antes de ${go}.`
    if (canRest) {
      const why = cushion ? ` Te sobran ${cushion} ${cushion === 1 ? 'día' : 'días'}.` : ''
      return say(
        before?.kind === 'work'
          ? `Saliste de laburar. ${gap}${why} Boludeá tranqui.`
          : `${gap}${why} Boludeá tranqui.`,
        true,
      )
    }
    if (urgent) return say(`${gap} ${urgencyLine(urgent)} Con un bloque alcanza por ahora.`)
    return say(`${gap} Un bloque ahora te alivia la noche.`)
  }

  // Everything fixed is over.
  if (left && before) {
    if (canRest && minutesOf(before.to) >= LATE) {
      return say(
        `Terminaste a las ${shortTime(before.to)}. Si hoy no da, no pasa nada: te ${cushion === 1 ? 'sobra 1 día' : `sobran ${cushion} días`}.`,
        true,
      )
    }
    // The week is free, but something is due: saying "nothing else" would be a lie.
    return say(urgent ? urgencyLine(urgent) : 'Ya no tenés nada más hoy: esto y listo.')
  }
  if (!left && !urgent) return say('Ya no tenés nada más hoy. Descansá.', true)
  return say(urgent ? urgencyLine(urgent) : null)
}

function urgencyLine({ title, daysLeft }: { title: string; daysLeft: number }): string {
  if (daysLeft < 0) return `${title} quedó atrasado.`
  if (daysLeft === 0) return `${title} es hoy.`
  return daysLeft === 1 ? `${title} es mañana.` : `${title} es en ${daysLeft} días.`
}
