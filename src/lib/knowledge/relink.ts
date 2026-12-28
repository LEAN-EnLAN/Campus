import { noteBasename, type NoteLink } from './markdown-meta'
import type { VaultIndex } from './vault-index'

/**
 * A note or a file changed its name or its place: the links that led to it go on leading
 * to it. Only the ones that would not by themselves are written again, and of each only
 * its target: the words, the heading and the size stay.
 */
export interface Relink {
  /** The note that has the links. */
  path: string
  /** What a target is written as from now on. */
  targets: Map<string, string>
}

export interface LinkTarget {
  source: string
  target: string
  leadsTo: string
}

const bare = (target: string) => target.split('#')[0]!.trim()

/** Before the move: which links lead to something that is about to move. */
export function linksInto(
  index: VaultIndex,
  moves: (path: string) => boolean,
  resolve: (source: string, target: string) => string | null,
): LinkTarget[] {
  const found: LinkTarget[] = []
  for (const note of index.notes())
    for (const target of new Set(note.links.map((link) => bare(link.target)))) {
      const leadsTo = resolve(note.path, target)
      if (leadsTo && moves(leadsTo)) found.push({ source: note.path, target, leadsTo })
    }
  return found
}

/** After it: what each note has to say instead. */
export function relinksFor(
  links: readonly LinkTarget[],
  moved: (path: string) => string,
  resolve: (source: string, target: string) => string | null,
): Relink[] {
  const notes = new Map<string, Map<string, string>>()
  for (const { source, target, leadsTo } of links) {
    const [from, to] = [moved(source), moved(leadsTo)]
    if (resolve(from, target) === to) continue
    const isNote = /\.md$/i.test(to)
    const name = isNote ? noteBasename(to) : to.slice(to.lastIndexOf('/') + 1)
    // By its name, as one would write it; by its place, when there is another so called.
    const next = resolve(from, name) === to ? name : isNote ? to.replace(/\.md$/i, '') : to
    notes.set(from, (notes.get(from) ?? new Map<string, string>()).set(target, next))
  }
  return [...notes].map(([path, targets]) => ({ path, targets }))
}

export function relinked(
  contents: string,
  links: readonly NoteLink[],
  targets: ReadonlyMap<string, string>,
): string {
  let text = contents
  // From the last one, so the places of the others are still theirs.
  for (const { offset } of [...links].sort((a, b) => b.offset - a.offset)) {
    const said = /^\[\[(\s*)([^[\]|#\n]+)/.exec(text.slice(offset))
    const next = said && targets.get(said[2]!.trim())
    if (!said || next === undefined || next === null) continue
    const from = offset + 2 + said[1]!.length
    text = text.slice(0, from) + next + text.slice(from + said[2]!.trimEnd().length)
  }
  return text
}
