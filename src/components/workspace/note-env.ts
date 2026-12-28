import type { FilesAccess } from '@/lib/files/context'
import { vaultErrorCode, vaultErrorMessage } from '@/lib/files/errors'
import { extensionOf } from '@/lib/files/kind'
import { ensureSessionIndex, sessionFor } from '@/lib/knowledge/session-index'
import type { VaultIndex } from '@/lib/knowledge/vault-index'
import { pageOf, revealSource } from '@/lib/sources/client'

import type { Found, NoteEnv } from './editor/env'
import { fileNameFor, folderOf, freshName, inFolder } from './note-name'

/** Where what is attached to the notes of a folder goes: a folder in it, in plain sight. */
export const ATTACHED = 'Adjuntos'

const nameOf = (path: string) => path.split('/').at(-1)!
/** Accents may be written in two ways, and a Mac's disk does not mind the case. */
const same = (a: string, b: string) =>
  a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()

/**
 * The file `target` names, seen from a note: beside it, among what was attached beside it,
 * from the top of the folder, and last the only one in the folder with that name.
 */
export function findFile(paths: Iterable<string>, from: string, target: string): Found {
  const wanted = target.replace(/^\.?\//, '')
  const all = [...paths]
  const here = folderOf(from)
  for (const place of [
    inFolder(here, wanted),
    inFolder(inFolder(here, ATTACHED), wanted),
    wanted,
  ]) {
    const path = all.find((each) => same(each, place))
    if (path) return { status: 'found', path }
  }
  const named = all.filter((path) => same(nameOf(path), nameOf(wanted)))
  if (named.length === 1) return { status: 'found', path: named[0]! }
  return named.length === 0 ? { status: 'missing' } : { status: 'ambiguous', candidates: named }
}

/** The shortest that leads to this note and no other: what it is called, its file, where it is. */
function linkTo(index: VaultIndex, { path, title }: { path: string; title: string }): string {
  const whole = path.replace(/\.md$/i, '')
  const leads = (words: string) => {
    const found = index.resolve(words)
    // These would end the link, or cut it.
    return !/[[\]|#]/.test(words) && found.status === 'resolved' && found.path === path
  }
  return [title, nameOf(whole)].find(leads) ?? whole
}

/** A photo from the clipboard is called `image.png`: every one of them. */
function nameFor(file: File, now: Date): string {
  const extension = extensionOf(file.name) ?? file.type.split('/')[1]?.replace(/\W.*/, '') ?? ''
  const own = extension ? file.name.replace(/\.[^.]*$/, '') : file.name
  const two = (n: number) => String(n).padStart(2, '0')
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  const nameless = /^(?:image|blob|unknown)?$/i.test(own)
  const name = nameless
    ? `Imagen ${day} ${two(now.getHours())}.${two(now.getMinutes())}`
    : fileNameFor(own) || 'Archivo'
  return extension ? `${name}.${extension}` : name
}

export interface NoteWorld {
  files: FilesAccess
  /** The folder's session on this computer; without it nothing opens outside. */
  vaultId?: string
  follow(target: string): void
  openOutside(path: string): void
  /** A file was kept in the folder. */
  onAdded(path: string, size: number): void
  onProblem(message: string): void
}

export function noteEnvFor(path: string, world: NoteWorld): NoteEnv {
  const { files, vaultId } = world
  const session = sessionFor(files)
  return {
    path,
    link(target) {
      const words = target.split('#')[0]!.trim()
      const note = session.index.resolve(words)
      if (note.status === 'resolved') return { status: 'found', path: note.path }
      if (note.status === 'ambiguous') return note
      return extensionOf(words) === null
        ? { status: 'missing' }
        : findFile(session.files.keys(), path, words)
    },
    async file(target) {
      await ensureSessionIndex(files)
      const found = findFile(session.files.keys(), path, target)
      if (found.status !== 'missing') return found
      // Put there by another program since the folder was last looked at.
      for (const place of [inFolder(folderOf(path), target), target]) {
        const there = await files.stat(place).catch(() => null)
        if (there?.kind === 'file') return { status: 'found', path: place }
      }
      return found
    },
    read: (file) => files.readFile(file),
    page: async (file, page, width) => {
      const drawn = vaultId ? await pageOf(vaultId, file, page, width) : null
      return drawn && { url: URL.createObjectURL(drawn.image), pages: drawn.pages }
    },
    follow: world.follow,
    openOutside: vaultId ? world.openOutside : null,
    reveal: vaultId ? (file) => void revealSource(vaultId, file) : null,
    async attach(added) {
      const kept: string[] = []
      const folder = inFolder(folderOf(path), ATTACHED)
      for (const file of added) {
        const name = nameFor(file, new Date())
        const extension = extensionOf(name)
        const base = extension ? name.slice(0, -extension.length - 1) : name
        const known = new Set(
          [...session.files.keys()].map((each) => each.normalize('NFC').toLowerCase()),
        )
        try {
          // Another program may have put one there meanwhile: then, the next number.
          for (let tries = 0; ; tries++) {
            const free = freshName(
              (each) =>
                known.has(inFolder(folder, withEnding(each)).normalize('NFC').toLowerCase()),
              base,
            )
            const to = inFolder(folder, withEnding(free))
            try {
              await files.addFile(to, file)
              world.onAdded(to, file.size)
              kept.push(`![[${nameOf(to)}]]`)
              break
            } catch (error) {
              if (vaultErrorCode(error) !== 'already_exists' || tries > 50) throw error
              known.add(to.normalize('NFC').toLowerCase())
            }
          }
        } catch (error) {
          world.onProblem(vaultErrorMessage(error))
        }
        function withEnding(each: string) {
          return extension ? `${each}.${extension}` : each
        }
      }
      return kept
    },
    targets: () => [
      ...session.index.notes().map((note) => ({
        label: note.title,
        detail: folderOf(note.path),
        kind: 'note' as const,
        name: nameOf(note.path).replace(/\.[^.]*$/, ''),
        link: () => linkTo(session.index, note),
      })),
      ...[...session.files.keys()].map((file) => ({
        label: nameOf(file),
        detail: folderOf(file),
        kind: 'file' as const,
        link() {
          const found = findFile(session.files.keys(), path, nameOf(file))
          return found.status === 'found' && found.path === file ? nameOf(file) : file
        },
      })),
    ],
  }
}
