import { normalizeText } from './study-text'

/**
 * Research the way Feynman does it (Companion, MIT; see THIRD_PARTY_NOTICES.md): a plan
 * before anything, evidence before writing, and a second look at every citation before
 * the student sees the end of it. This is what is read from each of those steps.
 */
export interface Found {
  title: string
  url: string
  /** What it says, in its own words: an abstract, a paragraph. */
  text: string
  /** "García, López · 2021 · Revista de Física", when it is known. */
  about: string | null
  /** The journal took it back: it holds nothing up. */
  retracted?: boolean
}

export interface ResearchPlan {
  questions: string[]
  searches: string[]
}

const QUESTIONS = /^\W*preguntas\W*:\s*/
const SEARCHES = /^\W*buscar\W*:\s*/
const list = (text: string) =>
  text
    .split(';')
    .map((part) => part.trim().replace(/^["«“*\-\d.)\s]+|["».”*\s]+$/g, ''))
    .filter(Boolean)

/** The two lines of a plan. What is not there is made out of the question itself. */
export function readPlan(text: string, question: string): ResearchPlan {
  const plan: ResearchPlan = { questions: [], searches: [] }
  for (const line of text.split('\n')) {
    const plain = normalizeText(line)
    const ask = QUESTIONS.exec(plain)
    const look = SEARCHES.exec(plain)
    if (ask) plan.questions = questionsOf(line.slice(ask[0].length))
    else if (look) plan.searches = list(line.slice(look[0].length)).slice(0, 6)
  }
  if (plan.questions.length === 0) plan.questions = [question]
  if (plan.searches.length === 0) plan.searches = [question]
  return plan
}
const questionsOf = (text: string) =>
  text
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 5)

/** An address anybody can open. */
export function webAddress(text: string): string | null {
  try {
    const url = new URL(text.trim().replace(/^<|>$/g, ''))
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

/** The same page, whatever they hang on it. */
const same = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.|dx\.)?/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/$/, '')
    .toLowerCase()

/**
 * What a program that went out to the web brought back: `FUENTE: title | address | what
 * it says`. Only what it really opened counts, and that is not taken from its word: it is
 * checked against the pages it was seen opening.
 */
export function readSources(text: string, opened: readonly string[]): Found[] {
  const pages = new Set(opened.flatMap((one) => webAddress(one) ?? []).map(same))
  return text.split('\n').flatMap((line) => {
    const match = /^\W*fuente\W*?:\s*(.+)$/i.exec(line)
    if (!match) return []
    const [title = '', address = '', ...says] = match[1]!.split(' | ')
    const url = webAddress(address)
    const words = says.join(' | ').trim()
    if (!title.trim() || !url || !words || !pages.has(same(url))) return []
    return [{ title: title.trim(), url, text: words, about: siteOf(url) }]
  })
}

export const siteOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** One of each, the ones that were taken back left out. */
export function worthKeeping(found: readonly Found[]): Found[] {
  const seen = new Set<string>()
  return found.filter((one) => {
    const key = same(one.url)
    const title = normalizeText(one.title)
    if (one.retracted || seen.has(key) || seen.has(title)) return false
    seen.add(key).add(title)
    return true
  })
}

const MEANS_NOTHING =
  /^(sobre|para|como|entre|desde|with|from|what|does|that|this|cual|cuales|donde)$/

/**
 * Does it talk about what was looked for? An index always answers something, and the sixth
 * result of a search is often about anything else. Half of the words, cut short so that
 * "repaso" finds "repasar", have to be there.
 */
export function isAbout(query: string, { title, text }: Pick<Found, 'title' | 'text'>) {
  const words = normalizeText(query)
    .split(/[^a-z0-9ñ]+/)
    .filter((word) => word.length > 3 && !MEANS_NOTHING.test(word))
    .map((word) => word.slice(0, 5))
  const says = normalizeText(`${title} ${text}`)
  const there = words.filter((word) => says.includes(word)).length
  return words.length === 0 || there / words.length > 0.5
}

/** The last look says either that all is well, or the whole text again. */
export const isAllWell = (text: string) => /^\W*(esta )?bien\W*$/.test(normalizeText(text))
