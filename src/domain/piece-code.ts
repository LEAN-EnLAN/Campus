/** A line that opens or closes a fence: its marks, and what follows them. */
const FENCE = /^\s*(`{3,}|~{3,})\s*(.*?)\s*$/
/** The name a model gives its pieces, and the one OpenUI teaches. */
const PIECES = /^(piezas|openui-lang|openui)$/i

export interface Part {
  kind: 'text' | 'code' | 'pieces'
  text: string
  /** As it was written, with its fence. */
  raw: string
  /** Its fence never closed: it is still arriving, or was forgotten. */
  open?: boolean
}

/** Text cut at its fences. */
export function splitFences(text: string): Part[] {
  const parts: Part[] = []
  let kind: Part['kind'] = 'text'
  let lines: string[] = []
  let raw: string[] = []
  let mark = ''
  const close = (open?: boolean) => {
    if (raw.length > 0) parts.push({ kind, text: lines.join('\n'), raw: raw.join('\n'), open })
    kind = 'text'
    lines = []
    raw = []
  }
  const start = (line: string, [, marks, name]: RegExpExecArray) => {
    close()
    kind = PIECES.test(name!) ? 'pieces' : 'code'
    mark = marks!
    raw.push(line)
  }
  for (const line of text.split('\n')) {
    const fence = FENCE.exec(line)
    if (kind === 'text' && fence) start(line, fence)
    else if (kind !== 'text' && fence?.[1]!.startsWith(mark)) {
      if (fence[2] === '') {
        raw.push(line)
        close()
      } else if (kind === 'pieces') {
        // Pieces have no fences inside: what comes after one is not theirs.
        raw.push(mark)
        if (/^[\w-]+$/.test(fence[2]!)) start(line, fence)
        else {
          close()
          lines.push(fence[2]!)
          raw.push(fence[2]!)
        }
      } else {
        lines.push(line)
        raw.push(line)
      }
    } else {
      lines.push(line)
      raw.push(line)
    }
  }
  close(kind === 'text' ? undefined : true)
  return parts
}

/** Text cut at its pieces: `[text, code, text, …]`. */
export function splitPieces(text: string): { text: string; code: boolean }[] {
  const parts: { text: string; code: boolean }[] = []
  for (const part of splitFences(text)) {
    const last = parts.at(-1)
    if (part.kind === 'pieces') {
      const [code, after] = part.open ? cutProse(part.text) : [part.text, '']
      parts.push({ text: code, code: true })
      if (after) parts.push({ text: after, code: false })
    } else if (last && !last.code) last.text += `\n${part.raw}`
    else parts.push({ text: part.raw, code: false })
  }
  return parts
}

const STATEMENT = /^\s*\$?[a-z_]\w*\s*=(?!=)/i
const STRING = /"(?:[^"\\]|\\[\s\S])*"/g

/** A fence nobody closed took the words after it: `[the pieces, the words]`. */
export function cutProse(code: string): [string, string] {
  const lines = code.split('\n')
  const last = lines.map((line) => STATEMENT.test(line)).lastIndexOf(true)
  if (last < 0) return [code, '']
  for (let end = last + 1; end < lines.length; end++) {
    const before = lines.slice(last, end).join('\n').replace(STRING, '')
    const depth = (before.match(/[([]/g)?.length ?? 0) - (before.match(/[)\]]/g)?.length ?? 0)
    if (depth <= 0 && !before.includes('"'))
      return [lines.slice(0, end).join('\n'), lines.slice(end).join('\n').trim()]
  }
  return [code, '']
}

/** Without a `root`, everything that nothing else uses, in the order it was written. */
function withRoot(code: string): string {
  if (/^\s*root\s*=/m.test(code) || /\bHoja\s*\(/.test(code)) return code
  const bare = code.replace(STRING, '""')
  const names = [...bare.matchAll(/^\s*([a-z_]\w*)\s*=(?!=)/gim)].map((match) => match[1]!)
  const loose = names.filter(
    (name) => (bare.match(RegExp(`\\b${name}\\b`, 'g')) ?? []).length === 1,
  )
  return loose.length > 0 ? `root = Hoja([${loose.join(', ')}])\n${code}` : code
}

/** What a model wrote, ready to be read. While it arrives, without its unfinished end. */
export function piecesCode(code: string, arriving = false): string {
  // A word where a number goes would be left out, and the ones after it would move up.
  const clean = (text: string) =>
    text
      .replace(/(?<=[[,]\s*)(?:NaN|nan|None|undefined|N\/A)(?=\s*[,\]])/g, 'null')
      .replace(/[−–](?=\d)/g, '-')
  let out = ''
  let from = 0
  const whole = arriving ? code : withRoot(code)
  for (const match of whole.matchAll(STRING)) {
    out += clean(keepFormulas(whole.slice(from, match.index))) + oneString(match[0])
    from = match.index + match[0].length
  }
  const rest = whole.slice(from)
  const open = rest.indexOf('"')
  if (open >= 0) {
    // A bar at the very end has not said yet what it is.
    const said = rest.slice(open + 1).replace(/(?<!\\)((?:\\\\)*)\\$/, '$1')
    return `${out}${clean(rest.slice(0, open))}${oneString(`"${arriving ? settled(said) : said}`)}`
  }
  // `1` may be the start of `120`.
  return out + clean(arriving ? rest.replace(/(?<![\w.])-?[\d.]+(?:e[+-]?\d*)?$/i, '') : rest)
}

/** A string that does not read as one is shown with its bars doubled: this always reads. */
const oneString = (text: string) =>
  keepFormulas(text)
    .replace(/(?<!\\)((?:\\\\)*)\\'/g, "$1'")
    .replace(/\r?\n/g, '\\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, ' ')

/** Without a fence that is half written: "```pie" would be taken for some code. */
export const withoutHalfFence = (text: string) =>
  text.replace(/(^|\n)[ \t]*(?:`{1,3}|~{1,3})[\w-]*$/, '$1')

/**
 * Text that is still arriving, without the formula that is half written: it would be seen
 * as code and then change into something else.
 */
export function settled(all: string): string {
  const text = withoutHalfTable(all)
  const cut = halfFormula(text)
  let out = cut >= 0 && text.length - cut < 2000 ? text.slice(0, cut) : text
  const line = out.slice(out.lastIndexOf('\n') + 1)
  if ((line.match(/`/g)?.length ?? 0) % 2 === 1) return closed(out, '`')
  if ((line.match(/\*\*/g)?.length ?? 0) % 2 === 1) out = closed(out, '**')
  // The address of a link that is not whole: its words are.
  return out.replace(/!?\[([^[\]\n]+)\]\([^()\s]*$/, (_, label: string) =>
    /^\d+$/.test(label) ? `[${label}]` : label,
  )
}
/** The head of a table is a line full of bars until the one under it has come whole. */
function withoutHalfTable(text: string): string {
  const lines = text.split('\n')
  const ended = lines.at(-1) === ''
  if (ended) lines.pop()
  let head = lines.length
  while (/^\s*\|/.test(lines[head - 1] ?? '')) head--
  const [, under, more] = lines.slice(head)
  const half =
    head < lines.length &&
    more === undefined &&
    (under === undefined || (!ended && /^[\s|:-]*$/.test(under)))
  return half ? lines.slice(0, head).join('\n') : text
}
const closed = (text: string, mark: string) =>
  text.endsWith(mark) ? text.slice(0, -mark.length) : `${text.trimEnd()}${mark}`

/** Where a formula opened and did not close, or -1. */
function halfFormula(text: string): number {
  const blocks = [...text.matchAll(/\$\$/g)]
  if (blocks.length % 2 === 1) return blocks.at(-1)!.index
  const square = text.lastIndexOf('\\[')
  if (square > text.lastIndexOf('\\]')) return square
  const start = text.lastIndexOf('\n') + 1
  const line = text.slice(start)
  const round = line.lastIndexOf('\\(')
  if (round > line.lastIndexOf('\\)')) return start + round
  // `$500` is money until something that is not an amount follows.
  const open = /\$(?![\s$])(?!\d[\d.,]*(?:[\s)\]»”";:%*]|$))[^$]*$/.exec(
    line.replace(/`[^`]*`|\$\$|\$(?!\s)[^$]+(?<!\s)\$(?!\d)/g, (all) => ' '.repeat(all.length)),
  )
  if (open) return start + open.index
  return text.endsWith('\\') ? text.length - 1 : -1
}

/** LaTeX that starts like a line break: `\nabla` is not one. */
const NOT_A_BREAK =
  /^n(abla|eq?|eg|u|ot|otin|i|mid|exists|earrow|warrow|searrow|leq|geq|subseteq|parallel|cong|rightarrow|olimits)(?![a-z])/

/**
 * Inside a string `\frac` would be read as a form feed and "rac". Nobody who writes a
 * formula doubles its bars every time, so the ones that were not are doubled here.
 */
export const keepFormulas = (code: string) => {
  // In a matrix or a system two bars are a new row, unless they were doubled too.
  const rows = code.includes('\\begin{')
    ? code.replace(/(?<!\\)\\\\(?=\\?[\s\d&+-]|\[-?\d|\\[a-z])/gi, '\\\\\\\\')
    : code
  const bars = /\\(u[\da-fA-F]{4}|[\s\S])([a-z]*)/g
  return rows.replace(bars, (whole, first: string, rest: string) => {
    if (first.length > 1 || '\\"/\''.includes(first)) return whole
    if (first === 'n' && !NOT_A_BREAK.test(first + rest)) return whole
    return `\\${whole}`
  })
}

/** Only what a person reads of an answer: in the code of a piece, `[1, 3]` is a list. */
export const readable = (text: string) =>
  splitPieces(text)
    .map((part) => (part.code ? (part.text.match(STRING) ?? []).join('\n') : part.text))
    .join('\n')
