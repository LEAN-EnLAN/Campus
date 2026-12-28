import { createContext, Fragment, lazy, Suspense, use, type ReactNode } from 'react'

import { Formula } from '@/components/math'
import { isLong } from '@/lib/formula'
import { cutProse, settled, splitFences, withoutHalfFence } from '@/domain/piece-code'
import { Wide } from '@/features/pieces/wide'

// Only who receives a drawing loads what draws it.
const Pieces = lazy(() =>
  import('@/features/pieces/pieces').catch(() => ({
    default: () => <p className="pieces-failed">Esta parte no cargó.</p>,
  })),
)

/** `$$ … $$` and `\[ … \]`, on one line or several; not inside code. */
const DISPLAY = /`[^`\n]+`|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g
/**
 * Code first: nothing inside it is anything else. A `$` against a space is money, and a
 * sign with a bar before it is only the sign.
 */
const INLINE =
  /(`[^`\n]+`)|!?\[([^[\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"\n]*")?\)|\\([$*_#`])|\\\((.+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)|\*{3}(?!\s)([^*]+?)\*{3}|\*\*(?!\s)([^*]+?)\*\*|(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])/g

/** In `f[i](x)` nothing is linked. */
const ADDRESS = /^[a-z][a-z\d+.-]*:|[/#]|\.[a-z]{2,}/i
/** The page a link goes to, if it is one. Who writes it may have read a stranger's words. */
function pageOf(address: string): string | null {
  try {
    const { protocol, username, password, href } = new URL(address)
    return /^https?:$/.test(protocol) && !username && !password ? href : null
  } catch {
    return null
  }
}

/** What goes under the head of a table. */
const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/
/** A bar inside code, a formula or with another before it is not the end of a cell. */
const CELL = /(?:`[^`]*`|\\.|\$(?!\s)[^$]+(?<!\s)\$(?!\d)|[^|])+|\|/g
function cellsOf(line: string): string[] {
  const cells = ['']
  for (const [one] of line.trim().matchAll(CELL))
    if (one === '|') cells.push('')
    else cells[cells.length - 1] = one.trim().replaceAll('\\|', '|')
  if (cells[0] === '') cells.shift()
  if (cells.at(-1) === '') cells.pop()
  return cells
}

/**
 * The Markdown a model writes: paragraphs, lists, tables, quotes, links, bold, code,
 * formulas and the pieces Campus draws for it. No HTML:
 * whatever else comes is shown as text.
 */
export function RichText({ text, arriving = false }: { text: string; arriving?: boolean }) {
  return splitFences(arriving ? withoutHalfFence(text) : text).map((part, i, { length }) => {
    const last = arriving && i === length - 1
    if (part.kind === 'text')
      return <Prose key={i} text={last ? settled(part.text) : part.text} />
    if (part.kind === 'code')
      return (
        <pre key={i} className="rich-code">
          <code>{part.text}</code>
        </pre>
      )
    // One that was never closed has the words that came after it.
    const [code, words] = part.open && !last ? cutProse(part.text) : [part.text, '']
    return (
      <Fragment key={i}>
        <Suspense fallback={null}>
          <Pieces code={code} arriving={last && part.open === true} />
        </Suspense>
        {words ? <Prose text={words} /> : null}
      </Fragment>
    )
  })
}

function Prose({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let from = 0
  for (const match of text.matchAll(DISPLAY)) {
    const tex = match[1] ?? match[2]
    if (tex === undefined) continue
    parts.push(<Lines key={`l-${from}`} text={text.slice(from, match.index)} />)
    parts.push(<Formula key={`f-${from}`} block tex={tex.trim()} />)
    from = match.index + match[0].length
  }
  parts.push(<Lines key={`l-${from}`} text={text.slice(from)} />)
  return <>{parts}</>
}

interface Item {
  text: string
  /** What goes on under it. */
  under: string[]
}
interface List {
  /** The number it starts at, or null without numbers. */
  from: number | null
  indent: number
  items: Item[]
}

/** One inside another is one: nobody can make it as deep as they like. */
const QUOTED = /^\s*(?:>\s?)+/

function Lines({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let list: List | null = null
  const flush = () => {
    if (list) blocks.push(<Points key={blocks.length} list={list} />)
    list = null
  }
  const lines = text.split('\n').map((line) => line.trimEnd())
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    // An empty line does not end a list: the next item may come after it.
    if (line === '') continue
    if (/^\s*([-*_])(?:\s*\1){2,}$/.test(line)) {
      flush()
      blocks.push(<hr key={blocks.length} className="rich-rule" />)
      continue
    }
    const indent = line.search(/\S/)
    const item = /^\s*(?:[-*•]|(\d{1,3})[.)])\s+(.*)$/.exec(line)
    const open: List | null = list
    if (open && indent > open.indent + 1) {
      open.items.at(-1)!.under.push(line.slice(open.indent + 2))
      continue
    }
    if (line.includes('|') && lines[i + 1]?.includes('|') && RULE.test(lines[i + 1]!)) {
      flush()
      const rows: string[][] = []
      for (i += 2; lines[i]?.includes('|'); i++) rows.push(cellsOf(lines[i]!))
      i--
      blocks.push(<Table key={blocks.length} head={cellsOf(line)} rows={rows} />)
      continue
    }
    if (QUOTED.test(line)) {
      flush()
      const said: string[] = []
      for (; QUOTED.test(lines[i] ?? ''); i++) said.push(lines[i]!.replace(QUOTED, ''))
      i--
      if (said.some(Boolean))
        blocks.push(
          <blockquote key={blocks.length} className="rich-quote">
            <Lines text={said.join('\n')} />
          </blockquote>,
        )
      continue
    }
    if (!item) {
      flush()
      const heading = /^#{1,6}\s+(.*)$/.exec(line)
      blocks.push(
        <p key={blocks.length} className={heading ? 'rich-heading my-1' : 'my-1'}>
          <Inline links text={heading?.[1] ?? line} />
        </p>,
      )
      continue
    }
    const number = item[1] === undefined ? null : Number(item[1])
    const point = { text: item[2] ?? '', under: [] }
    if (open && (open.from === null) === (number === null)) open.items.push(point)
    else {
      flush()
      list = { from: number, indent, items: [point] }
    }
  }
  flush()
  return <>{blocks}</>
}

function Points({ list: { from, items } }: { list: List }) {
  const points = items.map((item, i) => (
    <li key={i}>
      <Inline links text={item.text} />
      {item.under.length > 0 ? <Lines text={item.under.join('\n')} /> : null}
    </li>
  ))
  return from === null ? (
    <ul className="my-1 list-disc space-y-0.5 pl-5">{points}</ul>
  ) : (
    // It goes on from where it was: a formula or a line in between does not start it again.
    <ol start={from} className="my-1 list-decimal space-y-0.5 pl-5">
      {points}
    </ol>
  )
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <Wide className="piece my-3 first:mt-0 last:mb-0" label="Tabla">
      <table>
        <thead>
          <tr>
            {head.map((name, i) =>
              name ? (
                <th key={i} scope="col">
                  <Inline links text={name} />
                </th>
              ) : (
                <td key={i} />
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {head.map((_, j) => (
                <td key={j}>
                  <Inline links text={row[j] ?? ''} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Wide>
  )
}

/** What to make of the plain words between the rest: an answer finds its sources there. */
export const WordsContext = createContext<((text: string) => ReactNode) | null>(null)

function Words({ text }: { text: string }) {
  const show = use(WordsContext)
  return show ? show(text) : text
}

/**
 * One line of it: bold, italics, code and formulas, wherever a line is shown. `links`: they
 * can be followed. Inside a button they are only their words.
 */
export function Inline({ text, links = false }: { text: string; links?: boolean }) {
  const cites = use(WordsContext) !== null
  const parts: ReactNode[] = []
  let from = 0
  for (const match of text.matchAll(INLINE)) {
    if (match.index > from) parts.push(<Words text={text.slice(from, match.index)} />)
    const [whole, code, label, address, sign, round, dollar, both, bold, italic] = match
    if (code) parts.push(<code className="rich-word">{code.slice(1, -1)}</code>)
    else if (label && address) {
      const page = links ? pageOf(address) : null
      if (!ADDRESS.test(address)) parts.push(whole)
      // The number of a source stays one, whatever is put after it.
      else if (cites && /^\d+$/.test(label)) parts.push(<Words text={`[${label}]`} />)
      else if (!page || whole.startsWith('!')) parts.push(<Inline text={label} />)
      else
        parts.push(
          <a
            href={page}
            target="_blank"
            rel="noopener noreferrer"
            // `relative`: what is only heard stays in the room of a wide table.
            className="text-accent-ink relative underline underline-offset-2"
          >
            <Inline text={label} />
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>,
        )
    } else if (sign) parts.push(sign)
    else if (both)
      parts.push(
        <strong>
          <em>{both}</em>
        </strong>,
      )
    else if (bold)
      parts.push(
        <strong>
          <Inline links={links} text={bold} />
        </strong>,
      )
    else if (italic)
      parts.push(
        <em>
          <Inline links={links} text={italic} />
        </em>,
      )
    from = match.index + whole.length
    const tex = round ?? dollar
    if (tex === undefined) continue
    // The comma after a formula does not start a line.
    const after = isLong(tex) ? '' : (/^[.,;:!?)»”]+/.exec(text.slice(from))?.[0] ?? '')
    parts.push(
      after ? (
        <span className="whitespace-nowrap">
          <Formula tex={tex} />
          {after}
        </span>
      ) : (
        <Formula tex={tex} />
      ),
    )
    from += after.length
  }
  if (from < text.length) parts.push(<Words text={text.slice(from)} />)
  return parts.map((part, i) => <Fragment key={i}>{part}</Fragment>)
}
