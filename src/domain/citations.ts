/**
 * An answer that says where each thing comes from: `[2]` is the second passage it was
 * given. A number nobody gave it is not a source, and is not shown as one.
 */
const MARK = /\[(\d{1,2}(?:\s*[,;]\s*\d{1,2})*)\]/g
/** What a model writes instead of an answer when what it was given is not enough. */
const SEARCH = /^\W*buscar\W*:\s*(.+)$/im

export type Cited = string | { sources: number[] }

const numbers = (inside: string, given: number) => [
  ...new Set(
    inside
      .split(/[,;]/)
      .map(Number)
      .filter((n) => n >= 1 && n <= given),
  ),
]

/** A line cut at its citations. */
export function splitCitations(text: string, given: number): Cited[] {
  const parts: Cited[] = []
  let from = 0
  for (const match of text.matchAll(MARK)) {
    const sources = numbers(match[1]!, given)
    // `[0, 1]` in a maths answer is an interval, and an index is not a source either.
    // Right after another citation, `[1][2]`, it is one more.
    const glued = match.index > 0 && match.index === from
    if (sources.length === 0 || (!glued && /[\w)\]]$/.test(text.slice(0, match.index))))
      continue
    if (match.index > from) parts.push(text.slice(from, match.index).replace(/ $/, ''))
    parts.push({ sources })
    from = match.index + match[0].length
  }
  if (from < text.length) parts.push(text.slice(from))
  return parts
}

/** Which of the passages an answer leans on, in the order it names them. */
export function citedIn(text: string, given: number): number[] {
  const found = splitCitations(text, given).flatMap((part) =>
    typeof part === 'string' ? [] : part.sources,
  )
  return [...new Set(found)]
}

/** The searches it asked for, or null when it answered. */
export function searchesAsked(text: string): string[] | null {
  const found = SEARCH.exec(text)
  if (!found || text.trim().split('\n').length > 3) return null
  const terms = found[1]!
    .split(';')
    .map((term) => term.trim().replace(/^["«“]|["».”]+$/g, ''))
    .filter(Boolean)
  return terms.length > 0 ? terms.slice(0, 5) : null
}

/** While it arrives: is this the start of a search and not of an answer? */
export const mayBeSearch = (text: string) =>
  'buscar:'.startsWith(text.trimStart().slice(0, 7).toLowerCase())

export const isWeb = (path: string) => /^https?:\/\//i.test(path)

/** `Análisis 1/Unidad 3.pdf` → `Unidad 3`. */
export const sourceName = (path: string) =>
  path
    .split('/')
    .at(-1)!
    .replace(/\.[a-z0-9]{2,8}$/i, '')

type Source = {
  path: string
  page: number | null
  title?: string
  heading?: string | null
}

/** What a text leans on, listed and linked under it. Nothing when it leans on nothing. */
export function answerSources(text: string, passages: readonly Source[]): string {
  const cited = citedIn(text, passages.length)
  const source = (n: number) => {
    const { path, page, title, heading } = passages[n - 1]!
    if (isWeb(path))
      // A bracket in either would end the link.
      return `- [${n}] [${(title ?? path).replace(/[[\]]/g, '')}](${path.replace(/\(/g, '%28').replace(/\)/g, '%29')})${heading ? `, ${heading}` : ''}`
    const name = /\.(md|markdown)$/i.test(path) ? `[[${sourceName(path)}]]` : path
    return `- [${n}] ${name}${page ? `, p. ${page}` : ''}`
  }
  return cited.length > 0
    ? ['## Fuentes', '', ...[...cited].sort((a, b) => a - b).map(source), ''].join('\n')
    : ''
}

/**
 * What a note that a model wrote says at its top. It reads as what it is anywhere, and it
 * is what keeps it from being given back as a source: an answer would end up citing itself.
 * The empty line is for the editors that take `words` + `---` for a heading.
 */
export const BY_MODEL = '---\nautor: IA\n\n---\n\n'

/** Whether a note says so. Who rewrites it takes the property out, or adds their name. */
export function isByModel(contents: string): boolean {
  const top = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(contents)?.[1]
  const lines = top?.split(/\r?\n/) ?? []
  const at = lines.findIndex((line) => AUTHOR.test(line))
  if (at < 0) return false
  const named = [lines[at]!.replace(AUTHOR, '')]
  // Some editors write it as a list, one under the other.
  for (const line of lines.slice(at + 1)) {
    if (!/^\s*-\s/.test(line)) break
    named.push(line.replace(/^\s*-\s+/, ''))
  }
  const names = named
    .flatMap((one) => one.replace(/\s#.*$/, '').split(','))
    .map((one) => one.replace(/^[\s"'[]+|[\s"'\]]+$/g, ''))
    .filter(Boolean)
  return names.length > 0 && names.every((name) => name.toUpperCase() === 'IA')
}
const AUTHOR = /^autor\s*:/i

/** The answers as a note of the student's own. */
export function answerNote(
  entries: readonly { question: string; text: string }[],
  passages: readonly Source[],
): string {
  return [
    `${BY_MODEL}# ${entries[0]?.question ?? ''}`,
    '',
    ...entries.flatMap((entry, i) => [
      ...(i > 0 ? [`## ${entry.question}`, ''] : []),
      entry.text,
      '',
    ]),
    answerSources(entries.map((entry) => entry.text).join('\n'), passages),
  ].join('\n')
}
