import { acronym, tokens } from './study-intake'
import { normalizeText } from './study-text'
import type { SubjectStatus } from './types'

/**
 * "Curso Análisis 2, Física 2 y Sintaxis" → the subjects of the plan it names.
 *
 * Only what the plan has: a name that is in none of its subjects is given back as it
 * was typed, and one that is in several is asked, never guessed.
 */
export interface Taking<T> {
  found: T[]
  ask: { said: string; options: T[] }[]
  unknown: string[]
}

interface Subject {
  id: string
  name: string
  status: SubjectStatus
}

const TERM = String.raw`(?:en\s+)?este\s+(?:cuatri(?:mestre)?|semestre|ano)`
const LEAD = new RegExp(
  String.raw`^(?:(?:ahora|yo|${TERM})[\s,]+)*(?:estoy\s+)?(?:curso|cursando|voy\s+a\s+cursar|me\s+anote\s+(?:en|a))\s*:?\s+`,
)
/** Past these it is a sentence about something, not a name. */
const NAME_WORDS = 4
const MOST_OPTIONS = 6

const isNumber = (word: string) => /^\d+$/.test(word)
const isDone = (subject: Subject) =>
  subject.status === 'passed' || subject.status === 'equivalent'

function named<T extends Subject>(said: string, subjects: readonly T[]): T[] {
  const words = tokens(said)
  const joined = words.join('')
  // "2" names nothing.
  if (words.every(isNumber)) return []
  const fits = subjects.flatMap((subject) => {
    const name = tokens(subject.name)
    const short = acronym(name)
    const whole = name.join(' ') === words.join(' ')
    const all = words.every((word) =>
      name.some(
        (n) => n === word || (word.length >= 4 && !isNumber(word) && n.startsWith(word)),
      ),
    )
    const initials =
      joined.length > 1 && (joined === short || joined === short.replace(/\d+$/, ''))
    return all || initials ? [{ subject, whole }] : []
  })
  const exact = fits.filter((fit) => fit.whole)
  const list = (exact.length > 0 ? exact : fits).map((fit) => fit.subject)
  // Nobody takes again what they passed: of two, it is the other one.
  const open = list.filter((subject) => !isDone(subject))
  return open.length > 0 ? open : list
}

export function parseTaking<T extends Subject>(
  raw: string,
  subjects: readonly T[],
): Taking<T> | null {
  // Same length as `text`: an index found in one is an index in the other.
  const shown = raw
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '')
  const text = normalizeText(shown)
  if (/[?¿]/.test(text)) return null
  const lead = LEAD.exec(text)
  if (!lead) return null
  const tail = new RegExp(String.raw`[\s,]+${TERM}$`).exec(text)
  const list = shown.slice(lead[0].length, tail?.index)

  const taking: Taking<T> = { found: [], ask: [], unknown: [] }
  for (const chunk of list.split(/\s*[,;+]\s*/)) {
    const parts = chunk
      .replace(/^y\s+/i, '')
      .split(/\s+[ye]\s+/i)
      .filter(Boolean)
    for (let i = 0; i < parts.length;) {
      // The longest first: "Sintaxis y Semántica" is one subject.
      let to = parts.length
      let hits: T[] = []
      for (; to > i; to--) {
        hits = named(parts.slice(i, to).join(' y '), subjects)
        if (hits.length > 0) break
      }
      const said = parts.slice(i, Math.max(to, i + 1)).join(' y ')
      if (hits.length === 1) {
        if (!taking.found.includes(hits[0]!)) taking.found.push(hits[0]!)
      } else if (hits.length > 1 && hits.length <= MOST_OPTIONS)
        taking.ask.push({ said, options: hits })
      else if (said.split(' ').length > NAME_WORDS) return null
      else taking.unknown.push(said)
      i = Math.max(to, i + 1)
    }
  }
  return taking.found.length + taking.ask.length > 0 ? taking : null
}
