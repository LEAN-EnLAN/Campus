import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'

import { Button } from '@/components/ui/button'
import type { NoteMeta } from '@/lib/knowledge/markdown-meta'
import { plural } from '@/lib/text/plural'

type Note = Pick<NoteMeta, 'path' | 'title' | 'headings'>

interface Shelf {
  folders: { path: string; name: string; notes: Note[] }[]
  loose: Note[]
}

const byName = new Intl.Collator('es', { numeric: true }).compare
const fileName = (path: string) => path.split('/').at(-1)!.replace(/\.md$/i, '')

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

/** Tilts a folder towards the pointer. The styles ignore it under reduced motion. */
function lean(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse') return
  const box = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - box.left) / box.width - 0.5
  const y = (event.clientY - box.top) / box.height - 0.5
  event.currentTarget.style.setProperty('--lean-x', x.toFixed(3))
  event.currentTarget.style.setProperty('--lean-y', y.toFixed(3))
}

/**
 * The student's folders as folders: frosted glass with the real notes showing over
 * the edge. Opening one fans its notes out. It is what the workspace shows when no
 * note is open; the tree on the left stays the place to create, rename and delete.
 *
 * The idea is Glassmorphism Folder Cards by Kedhareswer Naidu (21st.dev); the code
 * is ours.
 */
export function NoteShelf({
  notes,
  onOpen,
}: {
  notes: readonly Note[]
  onOpen: (path: string) => void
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
        ?.querySelector<HTMLElement>(`[data-folder="${CSS.escape(cameFrom.current)}"]`)
        ?.focus()
  }, [at])

  const { folders, loose } = shelfOf(notes, at)
  const go = (to: string) => {
    cameFrom.current = at
    setAt(to)
  }

  return (
    <section ref={root} className="shelf" aria-label={at ? fileName(at) : 'Tus carpetas'}>
      {at ? (
        <header>
          <Button
            ref={back}
            variant="ghost"
            size="icon-touch"
            aria-label="Volver"
            onClick={() => go(at.split('/').slice(0, -1).join('/'))}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <h2>{fileName(at)}</h2>
        </header>
      ) : null}
      <ul key={at}>
        {folders.map((folder) => (
          <li key={folder.path}>
            <button
              type="button"
              className="folder"
              data-folder={folder.path}
              onPointerMove={lean}
              onPointerLeave={(event) => event.currentTarget.removeAttribute('style')}
              onClick={() => go(folder.path)}
            >
              <span className="folder-back" aria-hidden="true" />
              {folder.notes.slice(0, 3).map((note, i) => (
                <span key={note.path} className="sheet-of-paper" data-at={i} aria-hidden="true">
                  <Paper note={note} />
                </span>
              ))}
              <span className="folder-front">
                <strong>{folder.name}</strong>
                <small>
                  {folder.notes.length} {plural(folder.notes.length, 'nota', 'notas')}
                </small>
              </span>
            </button>
          </li>
        ))}
        {loose.map((note, i) => (
          <li key={note.path}>
            <button
              type="button"
              className="sheet-of-paper"
              data-fanned={at !== '' || undefined}
              style={{ '--i': i } as CSSProperties}
              onClick={() => onOpen(note.path)}
            >
              <Paper note={note} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A note seen from far away: its title and the headings it really has. */
function Paper({ note }: { note: Note }) {
  const title = note.title || fileName(note.path)
  return (
    <>
      <b>{title}</b>
      {note.headings
        .filter((h) => h.text !== title)
        .slice(0, 5)
        .map((h, i) => (
          <span key={i} data-level={Math.min(h.level, 3)}>
            {h.text}
          </span>
        ))}
    </>
  )
}
