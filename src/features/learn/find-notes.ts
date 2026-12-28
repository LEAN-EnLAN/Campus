import { isByModel } from '@/domain/citations'
import { readTalk } from '@/domain/script'
import { tokens } from '@/domain/study-intake'
import type { FilesAccess } from '@/lib/files/context'
import { ensureSessionIndex, sessionFor } from '@/lib/knowledge/session-index'
import type { Passage } from '@/lib/sources/client'

import type { Note } from './teacher'

const MOST = 3
const PASSAGE = 900

/**
 * A model's words are not a source: leaning on them is quoting itself. The script of a
 * recording from before they were marked is one too: nobody else writes rows like its own.
 */
const isTheirs = ({ contents }: Note) =>
  !isByModel(contents) && !(contents.includes('![[') && readTalk(contents).lines.length > 0)

/** The student's notes about a topic: the ones that say more of its words, best first. */
export async function findNotes(
  files: FilesAccess,
  topic: string,
  most = MOST,
): Promise<Note[]> {
  await ensureSessionIndex(files)
  const { index } = sessionFor(files)
  const found = new Map<string, number>()
  for (const word of new Set(tokens(topic)))
    for (const { path, score } of index.search(word))
      found.set(path, (found.get(path) ?? 0) + score)
  const notes: Note[] = []
  for (const [path] of [...found].sort((a, b) => b[1] - a[1])) {
    if (notes.length === most) break
    const note = await files.readNote(path).then(
      ({ contents }) => ({ path, contents }),
      () => null,
    )
    if (note && isTheirs(note)) notes.push(note)
  }
  return notes
}

/** A note in pieces of a paragraph or two, each with the heading it is under. */
export function passagesOf({ path, contents }: Note): Passage[] {
  const out: Passage[] = []
  let heading: string | null = null
  let text = ''
  const close = () => {
    if (text.trim()) out.push({ path, page: null, heading, text: text.trim() })
    text = ''
  }
  for (const block of contents.replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n\s*\n|\n(?=#)/)) {
    const [, title, rest = ''] = /^#{1,6}\s+(.+)\n?([\s\S]*)$/.exec(block.trim()) ?? []
    if (title) {
      close()
      heading = title.trim()
    }
    const says = title ? rest : block
    if (text && text.length + says.length > PASSAGE) close()
    text += `${says.trim()}\n\n`
  }
  close()
  return out
}

/** Where the desktop's index is not: by words, and only the notes. */
export async function findPassages(files: FilesAccess, query: string, most: number) {
  const words = [...new Set(tokens(query))]
  const notes = await findNotes(files, query, 6)
  return notes
    .flatMap(passagesOf)
    .map((passage) => {
      const said = new Set(tokens(`${passage.heading ?? ''} ${passage.text}`))
      return { passage, score: words.filter((word) => said.has(word)).length }
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ passage }) => passage)
}
