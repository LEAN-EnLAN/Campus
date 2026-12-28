import type { EditorState, Line, Text } from '@codemirror/state'

/** What a line of Markdown is made of before its words. Each part may be empty. */
export interface LineParts {
  indent: string
  quote: string
  /** `- `, `3. `, `- [ ] `. */
  list: string
  /** `## `. */
  heading: string
}

const PARTS =
  /^(?<indent>[ \t]*)(?<quote>(?:>[ \t]?)*)(?<list>(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?)(?<heading>(?:#{1,6}[ \t]+)?)/

export const partsOf = (text: string) => PARTS.exec(text)!.groups as unknown as LineParts

/** Where its words start. */
export function wordsFrom(line: Line): number {
  return line.from + PARTS.exec(line.text)![0].length
}

export type ListKind = 'bullet' | 'number' | 'task'
export function listKind(list: string): ListKind | null {
  if (list === '') return null
  if (/\[[ xX]\]/.test(list)) return 'task'
  return /^\d/.test(list) ? 'number' : 'bullet'
}

/** The lines a selection touches, each once. One it only reaches the start of is not. */
export function selectedLines(state: EditorState): Line[] {
  const lines = new Map<number, Line>()
  for (const { from, to } of state.selection.ranges)
    for (let at = from; at <= to;) {
      const line = state.doc.lineAt(at)
      if (line.from < to || from === to || line.from === from) lines.set(line.from, line)
      at = line.to + 1
    }
  return [...lines.values()]
}

/**
 * Where the text of a note starts: after its properties, and after the title when the
 * first line only repeats the name of the file. All of that is drawn above, by the head.
 * 0 when there is nothing to leave out, or no line after it to write in.
 */
export function bodyStart(doc: Text, title: string): number {
  let line = 1
  if (doc.line(1).text.replace(/^\ufeff/, '') === '---') {
    // Properties are few: past this it is a text that starts with a rule.
    const most = Math.min(doc.lines, 200)
    for (let n = 2; n <= most; n++)
      if (doc.line(n).text === '---') {
        line = n + 1
        break
      }
  }
  const blank = (n: number) => n <= doc.lines && doc.line(n).text.trim() === ''
  const properties = line > 1
  if (properties && line < doc.lines && blank(line)) line++
  const said = line <= doc.lines ? /^#[ \t]+(.+?)[ \t#]*$/.exec(doc.line(line).text) : null
  if (said && said[1] === title && line < doc.lines) {
    line++
    if (line < doc.lines && blank(line)) line++
  }
  return line === 1 || line > doc.lines ? 0 : doc.line(line).from
}
