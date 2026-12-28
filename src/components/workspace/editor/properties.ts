import type { Text } from '@codemirror/state'

/**
 * The properties at the top of a note (YAML), read and changed a line at a time. What is
 * not understood is never rewritten: a change touches the lines of its own key, and the
 * rest of the file stays as the student or another program left it.
 */
export interface Property {
  key: string
  value: string | string[]
  /** `raw`: something this does not know how to change (a map, a long text). */
  kind: 'text' | 'date' | 'list' | 'raw'
}
interface Found extends Property {
  /** Its lines: the first, and the one after the last. */
  from: number
  to: number
  comment: string
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const FENCE = '---'

/** The line that closes them, or 0. */
function closing(doc: Text): number {
  if (doc.line(1).text.replace(/^\ufeff/, '') !== FENCE) return 0
  for (let n = 2; n <= Math.min(doc.lines, 200); n++) if (doc.line(n).text === FENCE) return n
  return 0
}

const unquote = (text: string) => {
  if (/^".*"$/.test(text)) {
    try {
      return JSON.parse(text) as string
    } catch {
      return text.slice(1, -1)
    }
  }
  return /^'.*'$/.test(text) ? text.slice(1, -1).replaceAll("''", "'") : text
}

function split(value: string): [value: string, comment: string] {
  if (/^["'[{]/.test(value)) {
    const closed = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|\[[^\]]*\])(\s+#.*)?$/.exec(value)
    return closed ? [closed[1]!, closed[2] ?? ''] : [value, '']
  }
  const at = value.search(/\s+#/)
  return at === -1 ? [value, ''] : [value.slice(0, at).trimEnd(), value.slice(at)]
}

function find(doc: Text): Found[] {
  const end = closing(doc)
  const found: Found[] = []
  for (let n = 2; n < end; n++) {
    const said = /^([^\s:#][^:]*):(?:\s+(.*)|\s*)$/.exec(doc.line(n).text)
    if (!said) continue
    const from = n
    while (n + 1 < end && /^(?:\s+\S|- )/.test(doc.line(n + 1).text)) n++
    const [value, comment] = split((said[2] ?? '').trim())
    const inner: string[] = []
    for (let i = from + 1; i <= n; i++) inner.push(doc.line(i).text)
    const items = inner.map((line) => /^\s*- +(.+)$/.exec(line)?.[1])
    const base = { key: said[1]!.trim(), from, to: n + 1, comment }
    if (inner.length > 0)
      found.push(
        value === '' && items.every((item) => item && !/^[\w-]+:\s/.test(item))
          ? { ...base, kind: 'list', value: items.map((item) => unquote(item!.trim())) }
          : { ...base, kind: 'raw', value: '' },
      )
    else if (/^\[.*\]$/.test(value))
      found.push({
        ...base,
        kind: 'list',
        value: (value.slice(1, -1).match(/\s*"(?:[^"\\]|\\.)*"|\s*'(?:[^']|'')*'|[^,]+/g) ?? [])
          .map((item) => unquote(item.trim()))
          .filter(Boolean),
      })
    else if (/^[{|>&*!]/.test(value)) found.push({ ...base, kind: 'raw', value })
    else {
      const text = unquote(value)
      found.push({ ...base, kind: DATE.test(text) ? 'date' : 'text', value: text })
    }
  }
  return found
}

export const readProperties = (doc: Text): Property[] =>
  find(doc).map(({ key, kind, value }) => ({ key, kind, value }))

/** As YAML would read it back: the same words, not a number, a date or nothing. */
function scalar(text: string, inList = false): string {
  const plain =
    /^[\p{L}\p{N}_¿¡(/]/u.test(text) &&
    !/:\s|:$|\s#|\s$|^(?:true|false|null|yes|no|on|off|~)$/i.test(text) &&
    !(inList && /[,[\]{}]/.test(text))
  return plain ? text : JSON.stringify(text)
}

export interface PropertyChange {
  from: number
  to: number
  insert: string
}

/** What to change in the note so that `key` says `value`; null takes it away. */
export function setProperty(
  doc: Text,
  key: string,
  value: string | string[] | null,
): PropertyChange | null {
  const end = closing(doc)
  const now = find(doc).find((each) => each.key.toLowerCase() === key.toLowerCase())
  const gone = value === null || value.length === 0
  if (now?.kind === 'raw') return null
  if (now) {
    const from = doc.line(now.from).from
    const to = doc.line(now.to).from
    if (gone) {
      // The last one takes its two lines with it, and the blank one under them.
      if (end === 3 && now.from === 2) {
        const after = end < doc.lines && doc.line(end + 1).text === '' ? end + 2 : end + 1
        return {
          from: 0,
          to: after > doc.lines ? doc.length : doc.line(after).from,
          insert: '',
        }
      }
      return { from, to, insert: '' }
    }
    const asLines = Array.isArray(value) && now.to - now.from > 1
    const mark = asLines ? (/^\s*- +/.exec(doc.line(now.from + 1).text)?.[0] ?? '  - ') : ''
    const text = Array.isArray(value)
      ? asLines
        ? `${now.key}:${now.comment}\n${value.map((item) => mark + scalar(item)).join('\n')}\n`
        : `${now.key}: [${value.map((item) => scalar(item, true)).join(', ')}]${now.comment}\n`
      : `${now.key}: ${scalar(value)}${now.comment}\n`
    return { from, to, insert: text }
  }
  if (gone) return null
  const line = Array.isArray(value)
    ? `${key}: [${value.map((item) => scalar(item, true)).join(', ')}]\n`
    : `${key}: ${scalar(value)}\n`
  if (end) return { from: doc.line(end).from, to: doc.line(end).from, insert: line }
  return { from: 0, to: 0, insert: `${FENCE}\n${line}${FENCE}\n\n` }
}
