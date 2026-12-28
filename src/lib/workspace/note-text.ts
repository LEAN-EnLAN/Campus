/**
 * A note as the file has it, and as the editor shows it.
 *
 * The editor knows one line ending, `\n`, and no byte-order mark. The file may have
 * been written on Windows, or by two programs that disagreed. Comparing the two as
 * strings made opening a note look like an edit, and saved it changed. So the file's
 * own shape is remembered here and given back when it is written.
 *
 * With mixed endings, the lines that were not touched keep theirs; the stretch that
 * was takes the ending most of the file uses.
 */

const BOM = '\ufeff'
/** What CodeMirror takes for the end of a line. */
const LINE_END = /\r\n?|\n/g

export class NoteText {
  /** What the editor shows. */
  readonly text: string
  /** Exactly what the file has. */
  readonly file: string
  private readonly lines: string[] = []
  /** The ending after each line; the last line has none. */
  private readonly ends: string[] = []

  constructor(file: string) {
    this.file = file
    const body = file.startsWith(BOM) ? file.slice(1) : file
    let from = 0
    for (const end of body.matchAll(LINE_END)) {
      this.lines.push(body.slice(from, end.index))
      this.ends.push(end[0])
      from = end.index + end[0].length
    }
    this.lines.push(body.slice(from))
    this.text = this.lines.join('\n')
  }

  /** The file that says `text`, in the shape this one has. */
  rewritten(text: string): string {
    if (text === this.text) return this.file
    // A NUL can only come in a paste, shows nothing, and would stop it being a note.
    const next = text.replaceAll('\0', '').split('\n')
    const mark = this.file.startsWith(BOM) ? BOM : ''
    const usual = this.usualEnd()
    if (this.ends.every((end) => end === usual)) return mark + next.join(usual)

    const { lines, ends } = this
    const most = Math.min(lines.length, next.length)
    let head = 0
    while (head < most && lines[head] === next[head]) head += 1
    let tail = 0
    while (
      tail < most - head &&
      lines[lines.length - 1 - tail] === next[next.length - 1 - tail]
    ) {
      tail += 1
    }
    const shift = lines.length - next.length
    return (
      mark +
      next
        .map((line, i) => {
          if (i === next.length - 1) return line
          const was = i < head ? ends[i] : i >= next.length - tail ? ends[i + shift] : undefined
          return line + (was ?? usual)
        })
        .join('')
    )
  }

  private usualEnd(): string {
    const count = new Map<string, number>()
    for (const end of this.ends) count.set(end, (count.get(end) ?? 0) + 1)
    let usual = '\n'
    let most = 0
    for (const [end, times] of count) if (times > most) [usual, most] = [end, times]
    return usual
  }
}
