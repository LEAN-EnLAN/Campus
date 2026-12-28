import { BY_MODEL } from './citations'

/**
 * A script for two: Ana, who explains, and Leo, who is studying it too. What a model
 * writes, what is said out loud, and the note it is kept as are three readings of it.
 */
export const PEOPLE = ['Ana', 'Leo'] as const

export interface ScriptLine {
  who: 0 | 1
  /** As it is read: it may lean on `[2]`. */
  text: string
}

export interface Outline {
  title: string
  parts: string[]
  searches: string[]
}

const field = (raw: string, name: string) =>
  new RegExp(String.raw`^\W*${name}\W*:\s*(.+)$`, 'im').exec(raw)?.[1]?.trim() ?? ''
const list = (text: string, most: number) =>
  text
    .split(';')
    .map((one) => one.replace(/^[\s"«“*]+|[\s"».”*]+$/g, ''))
    .filter(Boolean)
    .slice(0, most)

/** What it set out to talk about. A plan that came back wrong is the topic itself. */
export function readOutline(raw: string, topic: string): Outline {
  const searches = list(field(raw, 'BUSCAR'), 5)
  return {
    title: field(raw, 'T[IÍ]TULO').replace(/^[\s"«“*]+|[\s"».”*]+$/g, '') || topic,
    parts: list(field(raw, 'PARTES'), 6),
    searches: searches.length > 0 ? searches : [topic],
  }
}

const SPEAKER = /^\W*(ana|leo)\W*?:\**\s*/iu

/** The lines so far. What comes before the first one, or belongs to nobody, is not said. */
export function readScript(raw: string): ScriptLine[] {
  const lines: ScriptLine[] = []
  for (const row of raw.split('\n')) {
    // What is seen meanwhile is another reading (scenes.ts), and nobody says it.
    if (/^\W*escena\b/i.test(row)) continue
    const found = SPEAKER.exec(row)
    const text = (found ? row.slice(found[0].length) : row).replace(/\*\*|__|`/g, '').trim()
    if (found) lines.push({ who: found[1]!.toLowerCase() === 'ana' ? 0 : 1, text })
    // A line that went on below.
    else if (text && lines.length > 0) lines.at(-1)!.text += ` ${text}`
  }
  return lines.filter((line) => /[\p{L}\p{N}]/u.test(line.text))
}

const CITES = /\s*\[\d{1,2}(?:\s*[,;]\s*\d{1,2})*\]/g
export const uncited = (text: string) => text.replace(CITES, '')

const SIGNS: [RegExp, string][] = [
  [CITES, ''],
  [/[$*_`#~|<>{}\\]+/g, ' '],
  [/(\d)\s*%/g, '$1 por ciento'],
  [/\s*=\s*/g, ' es igual a '],
  [/\s\+\s/g, ' más '],
  [/²/g, ' al cuadrado'],
  [/³/g, ' al cubo'],
  [/√/g, ' raíz de '],
  [/π/g, 'pi'],
  [/[()[\]]/g, ', '],
  [/\s*[—–]\s*/g, ', '],
  [/\s+/g, ' '],
  [/\s+([,.;:?!])/g, '$1'],
  [/,(\s*,)+/g, ','],
  [/,\s*([.;:?!])/g, '$1'],
]

/** What a voice can say of it. */
export const spoken = (text: string) =>
  SIGNS.reduce((so, [sign, word]) => so.replace(sign, word), text)
    .replace(/^[\s,;.]+/, '')
    .trim()

/** A voice loses the thread in a long one: it is cut where a person would breathe. */
const BREATH = 240
function breaths(text: string): string[] {
  const out: string[] = []
  let left = text
  while (left.length > BREATH) {
    const room = left.slice(0, BREATH)
    const at =
      Math.max(...['. ', '? ', '! '].map((end) => room.lastIndexOf(end))) + 1 ||
      Math.max(...['; ', ': ', ', '].map((end) => room.lastIndexOf(end))) + 1 ||
      room.lastIndexOf(' ') ||
      BREATH
    out.push(left.slice(0, at).trim())
    left = left.slice(at).trim()
  }
  return left ? [...out, left] : out
}

/** What each one says, and where in it every line starts. */
export function toSay(lines: readonly ScriptLine[]): {
  said: ScriptLine[]
  starts: number[]
} {
  const said: ScriptLine[] = []
  const starts: number[] = []
  for (const { who, text } of lines) {
    starts.push(said.length)
    for (const part of breaths(spoken(text))) said.push({ who, text: part })
  }
  return { said, starts }
}

/** Which line is being said. */
export function lineAt(marks: readonly number[], seconds: number): number {
  let at = 0
  while (at + 1 < marks.length && marks[at + 1]! <= seconds + 0.05) at++
  return at
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

export interface Talk {
  title: string
  lines: ScriptLine[]
  /** When each line starts. */
  marks: number[]
}

/** Its words, kept beside the recording: a note anyone can read, and Campus can follow. */
export function talkNote({ title, lines, marks }: Talk, file: string, sources = ''): string {
  return [
    `${BY_MODEL}# ${title}`,
    '',
    `![[${file}]]`,
    '',
    ...lines.flatMap(({ who, text }, i) => [
      `**${PEOPLE[who]}** ${clock(marks[i] ?? 0)}  `,
      text,
      '',
    ]),
    sources,
  ].join('\n')
}

const ROW = /^\*\*(Ana|Leo)\*\* (?:(\d+):)?(\d{1,2}):(\d{2})\s*$/

export function readTalk(note: string): Talk {
  const talk: Talk = { title: /^# (.+)$/m.exec(note)?.[1]?.trim() ?? '', lines: [], marks: [] }
  let open = false
  for (const row of note.split('\n')) {
    const found = ROW.exec(row)
    if (found) {
      open = true
      talk.lines.push({ who: found[1] === 'Ana' ? 0 : 1, text: '' })
      talk.marks.push(Number(found[2] ?? 0) * 3600 + Number(found[3]) * 60 + Number(found[4]))
    } else if (!row.trim() || row.startsWith('#')) open = false
    else if (open) {
      const last = talk.lines.at(-1)!
      last.text = `${last.text} ${row.trim()}`.trim()
    }
  }
  return talk
}
