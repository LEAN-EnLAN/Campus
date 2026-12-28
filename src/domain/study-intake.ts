import { normalizeText } from './study-text'
import { addDays, fromDayNumber, toDayNumber } from './study-plan'

/**
 * "500 ejercicios de Análisis para el 13/1" → a goal, on this device.
 *
 * The way in has to work tired, dictated and offline, so it is a small parser and
 * not a model. It only proposes: whatever it did not understand comes back null
 * and the card asks for it.
 */
export interface Intake {
  title: string
  total: number | null
  unit: string
  /** The due day, never in the past. */
  dueOn: string | null
}

const NUMBER = String.raw`(\d{1,3}(?:[.\s]\d{3})+|\d{1,6})`

const WORDS: Record<string, number> = {
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  quince: 15,
  veinte: 20,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  mil: 1000,
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]
export const DAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']

/** Typed fast these lose their accent, and the unit is set in big letters on Hoy. */
const UNITS: Record<string, string> = {
  pagina: 'página',
  capitulo: 'capítulo',
  modulo: 'módulo',
  practico: 'práctico',
  teorico: 'teórico',
  guia: 'guía',
  articulo: 'artículo',
}

function spellUnit(typed: string): string {
  const unit = typed.toLocaleLowerCase('es')
  const fixed = UNITS[unit.replace(/s$/, '')]
  return fixed ? fixed + (unit.endsWith('s') ? 's' : '') : unit
}

const toNumber = (text: string): number | null =>
  /^\d/.test(text) ? Number(text.replace(/[.\s]/g, '')) : (WORDS[text] ?? null)

export interface Found {
  dueOn: string
  /** The words that said it, to leave them out of the title. */
  match: string
}

function dayFrom(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString().slice(0, 10)
}

/** The next time that day and month come round. */
function upcoming(
  month: number,
  day: number,
  year: number | null,
  today: string,
): string | null {
  if (year !== null) return dayFrom(year < 100 ? 2000 + year : year, month, day)
  const thisYear = Number(today.slice(0, 4))
  const candidate = dayFrom(thisYear, month, day)
  if (candidate && candidate > today) return candidate
  return dayFrom(thisYear + 1, month, day)
}

export function findDate(text: string, today: string): Found | null {
  const lead = String.raw`(?:(?:para|antes|hasta|vence|rindo|entrego)\s+)?(?:del?\s+|el\s+)*`

  const slash = new RegExp(`${lead}(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?`).exec(text)
  if (slash) {
    const dueOn = upcoming(
      Number(slash[2]),
      Number(slash[1]),
      slash[3] ? Number(slash[3]) : null,
      today,
    )
    if (dueOn) return { dueOn, match: slash[0] }
  }

  const named = new RegExp(`${lead}(\\d{1,2})\\s+de\\s+(${MONTHS.join('|')}|setiembre)`).exec(
    text,
  )
  if (named) {
    const month = named[2] === 'setiembre' ? 9 : MONTHS.indexOf(named[2]!) + 1
    const dueOn = upcoming(month, Number(named[1]), null, today)
    if (dueOn) return { dueOn, match: named[0] }
  }

  const within = /(?:en|dentro de)\s+(\d{1,3}|[a-z]+)\s+(dias?|semanas?|mes(?:es)?)/.exec(text)
  const count = within ? toNumber(within[1]!) : null
  if (within && count) {
    const size = within[2]!.startsWith('dia') ? 1 : within[2]!.startsWith('semana') ? 7 : 30
    return { dueOn: addDays(today, count * size), match: within[0] }
  }

  const weekday = new RegExp(
    `(?:para|antes del?|hasta)\\s+el\\s+(?:proximo\\s+)?(${DAYS.join('|')})`,
  ).exec(text)
  if (weekday) {
    const now = toDayNumber(today)
    for (let n = now + 1; n <= now + 7; n++) {
      if (DAYS[new Date(`${fromDayNumber(n)}T12:00:00Z`).getUTCDay()] === weekday[1])
        return { dueOn: fromDayNumber(n), match: weekday[0] }
    }
  }

  const tomorrow = /(?:para\s+)?(pasado\s+manana|manana)/.exec(text)
  if (tomorrow)
    return { dueOn: addDays(today, tomorrow[1] === 'manana' ? 1 : 2), match: tomorrow[0] }
  return null
}

/** Words that open a sentence without saying what the work is. */
const OPENING =
  /^(?:(?:tengo|hay|necesito|quiero|debo)\s+(?:que\s+)?)?(?:(?:hacer|leer|estudiar|resolver|terminar|preparar|entregar|ver|repasar)\s+)?/

export function parseIntake(raw: string, today: string): Intake {
  const original = raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!]+$/, '')
  // Same length as `original`: every index found here points at the student's own text.
  let text = normalizeText(original)
  let shown = original
  const cut = (from: number, length: number) => {
    text = text.slice(0, from) + ' ' + text.slice(from + length)
    shown = shown.slice(0, from) + ' ' + shown.slice(from + length)
  }

  const found = findDate(text, today)
  if (found) cut(text.indexOf(found.match), found.match.length)

  const opening = OPENING.exec(text)![0]
  if (opening) cut(0, opening.length)

  const wordNumber = Object.keys(WORDS)
    .sort((a, b) => b.length - a.length)
    .join('|')
  const amount = new RegExp(`(?:^|\\s)(?:${NUMBER}|(${wordNumber}))\\s+([a-z]{3,})`).exec(text)
  let total: number | null = null
  let unit = 'cosas'
  if (amount) {
    total = toNumber(amount[1] ?? amount[2]!)
    const at = amount.index + amount[0].length - amount[3]!.length
    unit = spellUnit(shown.slice(at, at + amount[3]!.length))
    cut(amount.index, amount[0].length)
  }

  const title = shown
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:de\s+la|de\s+los|de\s+las|del|de|para)\s+/i, '')
    .replace(/[\s,;:]+$/, '')
    .replace(/\s+(?:de|para|en|el)$/i, '')
  return {
    title: title ? title[0]!.toLocaleUpperCase('es') + title.slice(1) : '',
    total: total && total > 0 ? total : null,
    unit,
    dueOn: found?.dueOn ?? null,
  }
}

/** Is this a plan ("500 ejercicios…"), and not a question for the agent? */
export function looksLikeGoal(raw: string, today: string): boolean {
  if (raw.includes('?') || raw.includes('¿')) return false
  const intake = parseIntake(raw, today)
  return intake.total !== null && (intake.dueOn !== null || intake.title !== '')
}

/** The subject the student named, if exactly one matches best. */
export function matchSubject<T extends { id: string; name: string }>(
  title: string,
  subjects: readonly T[],
): T | null {
  const words = tokens(title)
  if (words.length === 0) return null
  const scored = subjects
    .map((subject) => {
      const name = tokens(subject.name)
      const hits = words.filter((w) =>
        name.some((n) => n === w || (w.length >= 4 && n.startsWith(w))),
      )
      return { subject, hits: hits.length, extra: name.length - hits.length }
    })
    .filter((s) => s.hits === words.length)
    .sort((a, b) => a.extra - b.extra)
  const [first, second] = scored
  if (!first || (second && second.extra === first.extra)) return null
  return first.subject
}

const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' }
const FILLER = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'a', 'en'])

export function tokens(text: string): string[] {
  return normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => ROMAN[w] ?? w)
}

/** What people call it: "am2" for Análisis Matemático II, "so" for Sistemas Operativos. */
export function acronym(name: readonly string[]): string {
  return name.map((word) => (/^\d+$/.test(word) ? word : word[0])).join('')
}

/** The date in the examples: always ahead, never a day that already went by. */
export function exampleDate(today: string): string {
  const [, month, day] = addDays(today, 20).split('-').map(Number)
  return `${day}/${month}`
}
