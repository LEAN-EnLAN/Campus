import type { AcademicItemKind, SubjectStatus } from './types'
import { acronym, DAYS, findDate, looksLikeGoal, tokens } from './study-intake'
import { addDays } from './study-plan'
import { normalizeText } from './study-text'

/**
 * "Parcial de Análisis el viernes a las 18:30" → a dated item, on this device.
 *
 * Same idea as `study-intake`: a small parser that proposes and never insists.
 * What it did not find comes back null, and the dialog shows every guess as a
 * control the student can change before saving.
 */
export interface Capture<T> {
  /** What was typed without the day and the hour, which have their own place. */
  title: string
  kind: AcademicItemKind | null
  /** `YYYY-MM-DD` */
  day: string | null
  /** `HH:MM` */
  time: string | null
  subject: T | null
  /** Two or three subjects that fit equally well: worth asking, not guessing. */
  maybe: T[]
}

interface Subject {
  id: string
  name: string
  status?: SubjectStatus
}

/** In order: "entrega del TP final" is an entrega, "final de Física" a final. */
const KINDS: [AcademicItemKind, RegExp][] = [
  ['registration', /\b(inscripcion|inscribirme|anotarme)\b/],
  ['midterm', /\b(parcial(?:es|ito)?|recu(?:peratorio)?|globalizador)\b/],
  ['assignment', /\b(tps?|trabajos? practicos?|entrega|entregar|informe|monografia)\b/],
  ['final', /\b(final(?:es)?|rindo|rendir)\b/],
  ['class', /\b(clase|teorica|practica de)\b/],
  ['task', /^(?!entregar|rendir)[a-z]{2,}(?:ar|er|ir)\b/],
]

function findDay(text: string, today: string) {
  const found = findDate(text, today)
  if (found) return found
  const near = /\b(?:para\s+)?(hoy|esta noche)\b/.exec(text)
  if (near) return { dueOn: today, match: near[0] }
  const named = new RegExp(
    `\\b(?:este\\s+|el\\s+)?(?:proximo\\s+)?(${DAYS.join('|')})\\b`,
  ).exec(text)
  if (!named) return null
  const now = new Date(`${today}T12:00:00Z`).getUTCDay()
  // Said on a Friday, "el viernes" is the next one.
  const ahead = (DAYS.indexOf(named[1]!) - now + 7) % 7 || 7
  return { dueOn: addDays(today, ahead), match: named[0] }
}

function findTime(text: string) {
  const found =
    /\b(?:a|tipo)\s+las?\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:hs?|horas)\b)?(?:\s+de\s+la\s+(manana|tarde|noche))?/.exec(
      text,
    ) ??
    /\b(\d{1,2}):(\d{2})(?:\s*hs?\b)?/.exec(text) ??
    /\b(\d{1,2})()\s*(?:hs|h|horas)\b/.exec(text)
  if (!found) return null
  let hours = Number(found[1])
  const minutes = Number(found[2] || 0)
  if ((found[3] === 'tarde' || found[3] === 'noche') && hours < 12) hours += 12
  if (hours > 23 || minutes > 59) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return { time: `${pad(hours)}:${pad(minutes)}`, match: found[0] }
}

/** "TP 4", "guía 2": that number counts the work, not the year of the subject. */
const COUNTED =
  /\b(tps?|parcial|final|guia|unidad|practico|practica|trabajo practico|modulo|capitulo|informe|entrega|clase|recu(?:peratorio)?)\s+(?:n[ro°]*\.?\s*)?\d+/g
const NOISE = new Set(
  'tp tps parcial final finales guia unidad practico practica trabajo modulo capitulo informe entrega entregar clase recuperatorio recu primer primero segundo tercer tercero para con por que un una al mi se lo es primera segunda'.split(
    ' ',
  ),
)

const isNumber = (word: string) => /^\d+$/.test(word)

/** Subjects being taken come up in conversation; approved ones hardly ever. */
const LIKELY: Partial<Record<SubjectStatus, number>> = { in_progress: 2, regularized: 1 }

function findSubject<T extends Subject>(text: string, subjects: readonly T[]) {
  const words = tokens(text.replace(COUNTED, ' ')).filter((w) => !NOISE.has(w))
  const scored = subjects.flatMap((subject) => {
    const name = tokens(subject.name)
    const short = acronym(name)
    let hits = 0
    let said = false
    for (const w of words) {
      if (name.includes(w)) hits += 1
      else if (w.length >= 4 && name.some((n) => n.startsWith(w))) hits += 1
      else if (short.length > 1 && w === short) hits += name.length
      else continue
      if (!isNumber(w)) said = true
    }
    // "2" alone names nothing.
    return said ? [{ subject, hits, likely: LIKELY[subject.status ?? 'pending'] ?? 0 }] : []
  })
  const best = Math.max(0, ...scored.map((s) => s.hits))
  let top = scored.filter((s) => s.hits === best)
  const likely = Math.max(0, ...top.map((s) => s.likely))
  top = top.filter((s) => s.likely === likely)
  const found = top.map((s) => s.subject)
  return found.length === 1
    ? { subject: found[0]!, maybe: [] }
    : { subject: null, maybe: found.length <= 3 ? found : [] }
}

export function parseCapture<T extends Subject>(
  raw: string,
  today: string,
  subjects: readonly T[],
): Capture<T> {
  // Same length as `text`: an index found in one is an index in the other.
  let shown = raw.normalize('NFC').replace(/\s+/g, ' ').trim()
  let text = normalizeText(shown)
  const cut = (match: string) => {
    const at = text.indexOf(match)
    text = `${text.slice(0, at)} ${text.slice(at + match.length)}`
    shown = `${shown.slice(0, at)} ${shown.slice(at + match.length)}`
  }
  // The hour first: "el 12/3 a las 18" would otherwise leave "a las 18" half read.
  const time = findTime(text)
  if (time) cut(time.match)
  const day = findDay(text, today)
  if (day) cut(day.match)

  const kind = KINDS.find(([, words]) => words.test(text.trim()))?.[0] ?? null
  const title = shown
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s,;:.-]+$/, '')
    .replace(/\s+(?:de|para|en|el|a|al|del|y)$/i, '')
  return {
    title: title ? title[0]!.toLocaleUpperCase('es') + title.slice(1) : '',
    kind,
    day: day?.dueOn ?? null,
    time: time?.time ?? null,
    ...findSubject(text, subjects),
  }
}

/** "Tengo un", "anotá el": what comes before the thing itself. */
const LEAD =
  /^(?:(?:tengo|hay|anota(?:r|me)?|agenda(?:r|me)?|agrega(?:r|me)?|acordate(?:\s+de)?|recordame)\s+)?(?:que\s+)?(?:(?:el|la|un|una|mi|otro|otra)\s+)*/
const DATED =
  /^(?:(?:primer|segundo|tercer|\d(?:er|do|ro|°|º))\s+)?(?:parcial(?:ito)?|recu(?:peratorio)?|globalizador|final|examen|tp|trabajo practico|entreg(?:a|o|ar)|informe|monografia|inscripcion|rindo|rendir|clase)\b/
/** Somebody talking about it, not writing it down. */
const TALK =
  /[?¿]|\b(?:que|como|cuando|cual(?:es)?|donde|cuant[oa]s?|quien|por|porque|si|no|es|explic\w+|ayud\w+|resum\w+|arma\w*|prepar\w+|estudi\w+|repas\w+|conviene|necesito|puedo|podes|quiero|tema[s]?)\b/

/**
 * Is this a date to write down ("Parcial de Sintaxis el viernes a las 9")? The sentence
 * without its "tengo un", or null. It has to open with the thing and say the day:
 * whatever only mentions a date is for the agent.
 */
export function dateSentence(raw: string, today: string): string | null {
  const shown = raw.normalize('NFC').replace(/\s+/g, ' ').trim()
  const text = normalizeText(shown)
  const lead = LEAD.exec(text)![0].length
  const said = text.slice(lead)
  if (!DATED.test(said) || TALK.test(said) || said.split(' ').length > 16) return null
  // "Final: 40 ejercicios para el 3/2" is a plan; the 4 of "TP 4 grafos" counts nothing.
  if (looksLikeGoal(said.replace(COUNTED, '$1'), today)) return null
  const { kind, day } = parseCapture(shown.slice(lead), today, [])
  return kind && day ? shown.slice(lead) : null
}
