import { ChevronLeft, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { GlassFolder, type FolderFile } from '@/components/glass/glass-folder'
import { Button } from '@/components/ui/button'
import type { NoteMeta } from '@/lib/knowledge/markdown-meta'

import { shownName } from './note-name'

type Note = Pick<NoteMeta, 'path' | 'title' | 'headings'>

interface Shelf {
  folders: { path: string; name: string; notes: Note[] }[]
  loose: Note[]
}

const byName = new Intl.Collator('es', { numeric: true }).compare
const fileName = (path: string) => path.split('/').at(-1)!.replace(/\.md$/i, '')
const RECENT = 9

/** What sits directly in `at`: its folders (with everything inside them) and its own notes. */
export function shelfOf(notes: readonly Note[], at: string): Shelf {
  const prefix = at ? `${at}/` : ''
  const folders = new Map<string, Note[]>()
  const loose: Note[] = []
  for (const note of notes) {
    if (!note.path.startsWith(prefix)) continue
    const [head, ...rest] = note.path.slice(prefix.length).split('/')
    if (rest.length === 0) loose.push(note)
    else folders.set(head!, [...(folders.get(head!) ?? []), note])
  }
  return {
    folders: [...folders]
      .map(([name, inside]) => ({ path: prefix + name, name, notes: inside }))
      .sort((a, b) => byName(a.name, b.name)),
    loose: loose.sort((a, b) => byName(fileName(a.path), fileName(b.path))),
  }
}

/**
 * The notebook with nothing open: a blank sheet, the last ones that were written, with
 * their own words, and the folders as folders. Opening one fans its notes out. The tree on
 * the left stays the place to rename, move and delete.
 */
export function NoteShelf({
  notes,
  written,
  excerpt,
  onOpen,
  onNew,
}: {
  notes: readonly Note[]
  /** When each was last written. */
  written: (path: string) => number
  excerpt: (path: string) => string[]
  onOpen: (path: string) => void
  /** A new one, in the folder that is open. */
  onNew: (folder: string) => void
}) {
  const [at, setAt] = useState('')
  const back = useRef<HTMLButtonElement>(null)
  const cameFrom = useRef<string | null>(null)
  const root = useRef<HTMLElement>(null)

  // Going in lands on the way back; going back lands on the folder just left.
  useEffect(() => {
    if (cameFrom.current === null) return
    if (cameFrom.current.length < at.length) back.current?.focus()
    else
      root.current
        ?.querySelector<HTMLElement>(
          `[data-folder="${CSS.escape(cameFrom.current)}"] .folder-hit`,
        )
        ?.focus()
  }, [at])

  const { folders, loose } = shelfOf(notes, at)
  const go = (to: string) => {
    cameFrom.current = at
    setAt(to)
  }
  const recent = at
    ? loose
    : [...notes].sort((a, b) => written(b.path) - written(a.path)).slice(0, RECENT)
  // At the top the recent ones may be loose too: those are not shown twice.
  const others = at ? [] : loose.filter((note) => !recent.includes(note))

  return (
    <section ref={root} className="shelf" aria-label={at ? fileName(at) : 'Tu cuaderno'}>
      <header>
        {at ? (
          <Button
            ref={back}
            variant="ghost"
            size="icon-touch"
            aria-label="Volver"
            onClick={() => go(at.split('/').slice(0, -1).join('/'))}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
        ) : null}
        <h1>{at ? fileName(at) : 'Cuaderno'}</h1>
      </header>
      <ul key={at} className="shelf-sheets" data-row={at ? undefined : ''}>
        <li>
          <button
            type="button"
            className="sheet-of-paper"
            data-new
            style={{ '--i': 0 } as CSSProperties}
            onClick={() => onNew(at)}
          >
            <Plus aria-hidden="true" />
            <b>{notes.length === 0 ? 'Escribir mi primera nota' : 'Nota nueva'}</b>
          </button>
        </li>
        {recent.map((note, i) => (
          <Sheet
            key={note.path}
            note={note}
            i={i + 1}
            lines={excerpt(note.path)}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {folders.length > 0 && (
        <ul key={`${at}/`} className="shelf-folders">
          {folders.map((folder, i) => (
            <li key={folder.path} data-folder={folder.path}>
              <GlassFolder
                name={folder.name}
                files={folder.notes.map(fileOf)}
                delay={Math.min(i, 6)}
                onPress={() => go(folder.path)}
              />
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="shelf-sheets">
          {others.map((note, i) => (
            <Sheet
              key={note.path}
              note={note}
              i={i}
              lines={excerpt(note.path)}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/** A note as something to put in a folder: its title and the headings it really has. */
function fileOf(note: Note): FolderFile {
  const name = shownName(note.path, note.title)
  return { id: note.path, name, lines: note.headings.filter((h) => h.text !== name) }
}

/** A note seen from far away: its title and how it starts. */
function Sheet({
  note,
  i,
  lines,
  onOpen,
}: {
  note: Note
  i: number
  lines: readonly string[]
  onOpen: (path: string) => void
}) {
  const name = shownName(note.path, note.title)
  return (
    <li>
      <button
        type="button"
        className="sheet-of-paper"
        aria-label={name}
        style={{ '--i': i } as CSSProperties}
        onClick={() => onOpen(note.path)}
      >
        <b>{name}</b>
        <span>
          {lines
            .filter((line) => line !== name)
            .map((line, at) => (
              <i key={at}>{line}</i>
            ))}
        </span>
      </button>
    </li>
  )
}
