import type { WeekSlot } from './day-message'
import { DAYS } from './study-intake'
import type { Weekday } from './study-plan'
import { normalizeText } from './study-text'

/**
 * The typical week as the student thinks of it: "laburo de 9 a 17, de lunes a
 * viernes" is ONE thing, not five. The stored document keeps one slot per day
 * (that is what the day message reads); this groups them for the screen and
 * turns a change to the group back into slots.
 */
export interface Commitment {
  /** Stable while the times do not change: kind and hours name it. */
  key: string
  kind: WeekSlot['kind']
  from: string
  to: string
  days: Weekday[]
}

const mondayFirst = (day: Weekday) => (day + 6) % 7
const keyOf = (slot: Pick<WeekSlot, 'kind' | 'from' | 'to'>) =>
  `${slot.kind}-${slot.from}-${slot.to}`

export const toMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number)
  return h! * 60 + (m ?? 0)
}
export const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Same kind and same hours are one commitment, in the order the week meets them. */
export function commitmentsOf(week: readonly WeekSlot[]): Commitment[] {
  const byKey = new Map<string, Commitment>()
  for (const slot of week) {
    const key = keyOf(slot)
    const found = byKey.get(key)
    if (!found)
      byKey.set(key, {
        key,
        kind: slot.kind,
        from: slot.from,
        to: slot.to,
        days: [slot.day],
      })
    else if (!found.days.includes(slot.day)) found.days.push(slot.day)
  }
  const all = [...byKey.values()]
  for (const c of all) c.days.sort((a, b) => mondayFirst(a) - mondayFirst(b))
  return all.sort(
    (a, b) => mondayFirst(a.days[0]!) - mondayFirst(b.days[0]!) || a.from.localeCompare(b.from),
  )
}

/**
 * The week with one commitment replaced (or added, or removed with `null`).
 * Slots of days that stay keep their id; nothing else is touched.
 */
export function putCommitment(
  week: readonly WeekSlot[],
  key: string | null,
  next: Omit<Commitment, 'key'> | null,
  newId: () => string,
): WeekSlot[] {
  const old = week.filter((s) => keyOf(s) === key)
  const rest = week.filter((s) => keyOf(s) !== key)
  if (!next) return rest
  const same = keyOf(next)
  const taken = new Set(rest.filter((s) => keyOf(s) === same).map((s) => s.day))
  return [
    ...rest,
    ...next.days
      .filter((day) => !taken.has(day))
      .map((day) => ({
        id: old.find((s) => s.day === day)?.id ?? newId(),
        kind: next.kind,
        day,
        from: next.from,
        to: next.to,
      })),
  ]
}

const DAY = `(${DAYS.join('|')}|sabados|domingos)`
const TIME = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(?:hs?\b|horas?\b)?`

const weekday = (word: string) =>
  DAYS.indexOf(word.replace(/^(sabado|domingo)s$/, '$1')) as Weekday

/** "20hs", "20 h", "20:30", "a las 20": an hour on its own, and never a bare number. */
const ONE_HOUR =
  /\ba\s+las?\s+(\d{1,2})(?:[:.](\d{2}))?|\b(\d{1,2})(?:[:.](\d{2})\b|\s*(?:hs?|horas?)\b)/

/**
 * "Laburo de lunes a viernes de 9 a 17", "curso martes y jueves 19 a 22:30".
 * Null when there is no day or no hour: it never guesses either. Said when it starts
 * and not when it ends ("gimnasio lunes 20hs"), it is an hour long: the student sees it
 * before adding it, and stretches it.
 */
export function parseCommitment(raw: string): Omit<Commitment, 'key'> | null {
  const text = normalizeText(raw)
  const days = new Set<Weekday>()
  let rest = text.replace(new RegExp(`\\b${DAY}\\s+a\\s+${DAY}\\b`, 'g'), (_, a, b) => {
    for (let d = weekday(a); ; d = ((d + 1) % 7) as Weekday) {
      days.add(d)
      if (d === weekday(b)) break
    }
    return ' '
  })
  rest = rest.replace(new RegExp(`\\b${DAY}\\b`, 'g'), (_, a) => {
    days.add(weekday(a))
    return ' '
  })
  if (/\btodos los dias\b/.test(rest))
    for (const d of [0, 1, 2, 3, 4, 5, 6] as const) days.add(d)

  const hours = new RegExp(`${TIME}\\s*(?:a|hasta|-|–)\\s*(?:las\\s+)?${TIME}`).exec(rest)
  // "A las 8 de la noche" is not eight in the morning.
  const alone = hours || /\bde la (tarde|noche)\b/.test(rest) ? null : ONE_HOUR.exec(rest)
  if (days.size === 0 || !(hours || alone)) return null
  const start = hours
    ? Number(hours[1]) * 60 + Number(hours[2] ?? 0)
    : Number(alone![1] ?? alone![3]) * 60 + Number(alone![2] ?? alone![4] ?? 0)
  let end = hours ? Number(hours[3]) * 60 + Number(hours[4] ?? 0) : start + 60
  // "de 9 a 5": nobody finishes before starting.
  if (end === 0) end = 1440
  else if (end <= start && end + 720 > start && end < 720) end += 720
  if (end > 1440) return null
  // The day ends at 23:59, as everywhere else.
  end = Math.min(end, 1439)
  if (end <= start) return null
  return {
    kind: /\b(trabaj|labur|ofici|pasanti|guardia)/.test(text) ? 'work' : 'class',
    from: toTime(start),
    to: toTime(end),
    days: [...days].sort((a, b) => mondayFirst(a) - mondayFirst(b)),
  }
}

/** "lunes a viernes", "martes y jueves", "sábado". */
export function daysLabel(days: readonly Weekday[]): string {
  const NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
  const sorted = [...days].sort((a, b) => mondayFirst(a) - mondayFirst(b))
  if (sorted.length === 7) return 'todos los días'
  const run = sorted.every(
    (d, i) => i === 0 || mondayFirst(d) === mondayFirst(sorted[i - 1]!) + 1,
  )
  const names = sorted.map((d) => NAMES[d]!)
  if (run && names.length > 2) return `${names[0]} a ${names.at(-1)}`
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
}
