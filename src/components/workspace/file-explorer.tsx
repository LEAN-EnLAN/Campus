import { FileText, Folder, FolderOpen, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'

import { Button } from '@/components/ui/button'

import { useVaultDir, useVaultMutations } from '@/features/vault/queries'
import type { VaultEntry } from '@/lib/files/context'
import { vaultErrorMessage } from '@/lib/files/errors'

/**
 * The vault explorer: the student's real folder, shown as it is.
 *
 * Two rules shape it. Every mutation goes through the files capability — the
 * explorer composes NO paths beyond joining a parent it listed with a name the
 * student typed, and every one of those is judged again server-side by the
 * single authority. And destructive actions are never one click: delete asks,
 * and "delete" is trash-not-unlink underneath, so even a confirmed mistake is
 * recoverable by hand.
 */

const join = (parent: string, name: string) => (parent === '' ? name : `${parent}/${name}`)

/** Asked from outside the tree (its toolbar, the empty state). Each request is a new object. */
export interface CreateRequest {
  kind: 'note' | 'folder'
}

export interface ExplorerEvents {
  onOpen: (path: string) => void
  /** Open tabs must follow a renamed file — the shell routes this to the model. */
  onRenamed?: (from: string, to: string) => void
  /** A trashed note closes everywhere. */
  onTrashed?: (path: string) => void
  /**
   * Called before a rename, so an open note inside it is saved first. Resolves
   * false when the student chose not to go ahead.
   */
  onBeforeChange?: (path: string) => Promise<boolean>
}

/** A name for a new note: `.md` is added unless the student already wrote it (any case). */
const noteFileName = (name: string) => (/\.md$/i.test(name) ? name : `${name}.md`)

export function FileExplorer({
  activePath,
  createRequest = null,
  ...events
}: {
  activePath: string | null
  /** A new one opens the name field for a note or a folder. */
  createRequest?: CreateRequest | null
} & ExplorerEvents) {
  return (
    <nav aria-label="Archivos de tu carpeta" className="notes-tree">
      <Directory
        path=""
        depth={0}
        activePath={activePath}
        events={events}
        createRequest={createRequest}
        alwaysOpen
      />
    </nav>
  )
}

function Directory({
  path,
  depth,
  activePath,
  events,
  createRequest = null,
  alwaysOpen = false,
}: {
  path: string
  depth: number
  activePath: string | null
  events: ExplorerEvents
  createRequest?: CreateRequest | null
  alwaysOpen?: boolean
}) {
  const { onOpen } = events
  const dir = useVaultDir(path)
  const mutations = useVaultMutations()
  const [creating, setCreating] = useState<'note' | 'folder' | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (path === '' && createRequest) setCreating(createRequest.kind)
  }, [path, createRequest])

  const submitCreate = async () => {
    const name = draft.trim()
    if (!name || !creating) return
    setError(null)
    try {
      if (creating === 'note') {
        const file = noteFileName(name)
        const target = join(path, file)
        await mutations.createNote.mutateAsync({ path: target })
        onOpen(target)
      } else {
        await mutations.createFolder.mutateAsync(join(path, name))
      }
      setCreating(null)
      setDraft('')
    } catch (cause) {
      // One Spanish sentence for the reason (invalid name, already exists...).
      // It never repeats the name or shows the raw server text.
      setError(vaultErrorMessage(cause))
    }
  }

  if (dir.isLoading) {
    return <p className="text-ink-muted px-2 py-1 text-xs">Leyendo…</p>
  }
  if (dir.isError) {
    return (
      <p role="alert" className="notes-problem">
        No pudimos leer esta carpeta.
      </p>
    )
  }

  const entries = dir.data ?? []

  return (
    <div className="grid gap-px">
      {creating && (
        <form
          className="notes-form"
          onSubmit={(e) => {
            e.preventDefault()
            void submitCreate()
          }}
        >
          <input
            autoFocus
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              // The refusal was about the old text; keeping it under new text
              // reads as if the new text were refused too.
              setError(null)
            }}
            onKeyDown={(e) => e.key === 'Escape' && (setCreating(null), setDraft(''))}
            placeholder={creating === 'note' ? 'Nombre de la nota' : 'Nombre de la carpeta'}
            aria-label={
              creating === 'note' ? 'Nombre de la nota nueva' : 'Nombre de la carpeta nueva'
            }
          />
          {error && (
            <p role="alert" className="notes-problem">
              {error}
            </p>
          )}
        </form>
      )}

      {/* An empty folder says so in the main pane, once and with its one action:
          saying it here as well put two "empty" messages on one screen. */}
      {entries.map((entry) => (
        <Entry
          key={entry.name}
          entry={entry}
          parent={path}
          depth={depth}
          activePath={activePath}
          events={events}
        />
      ))}
      {void alwaysOpen}
    </div>
  )
}

function Entry({
  entry,
  parent,
  depth,
  activePath,
  events,
}: {
  entry: VaultEntry
  parent: string
  depth: number
  activePath: string | null
  events: ExplorerEvents
}) {
  const { onOpen } = events
  const path = join(parent, entry.name)
  const mutations = useVaultMutations()
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(entry.name)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isActive = activePath === path
  const indent = { '--depth': depth } as CSSProperties

  const submitRename = async () => {
    const name = draft.trim()
    if (!name || name === entry.name) {
      setRenaming(false)
      return
    }
    try {
      const to = join(parent, name)
      // An open note inside what is being renamed is saved first, so its text
      // does not chase a path that is about to stop existing.
      if (!((await events.onBeforeChange?.(path)) ?? true)) return
      await mutations.rename.mutateAsync({ from: path, to })
      events.onRenamed?.(path, to)
      setRenaming(false)
      setError(null)
    } catch (cause) {
      setError(vaultErrorMessage(cause))
    }
  }

  const submitTrash = async () => {
    try {
      await mutations.trash.mutateAsync(path)
      events.onTrashed?.(path)
      setConfirming(false)
    } catch (cause) {
      setError(vaultErrorMessage(cause))
    }
  }

  if (renaming) {
    return (
      <form
        style={indent}
        className="notes-form"
        onSubmit={(e) => {
          e.preventDefault()
          void submitRename()
        }}
      >
        <input
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)}
          aria-label={`Renombrar ${entry.name}`}
        />
        {error && (
          <p role="alert" className="notes-problem">
            {error}
          </p>
        )}
      </form>
    )
  }

  return (
    <div>
      <div style={indent} className="notes-entry" data-active={isActive || undefined}>
        <button
          type="button"
          onClick={() => (entry.kind === 'dir' ? setOpen(!open) : onOpen(path))}
          onDoubleClick={() => setRenaming(true)}
          aria-current={isActive ? 'true' : undefined}
          aria-expanded={entry.kind === 'dir' ? open : undefined}
        >
          {entry.kind !== 'dir' ? (
            <FileText aria-hidden="true" />
          ) : open ? (
            <FolderOpen aria-hidden="true" />
          ) : (
            <Folder aria-hidden="true" />
          )}
          <span className="truncate">{entry.name.replace(/\.md$/i, '')}</span>
        </button>
        <span className="notes-entry-actions">
          <button
            type="button"
            onClick={() => {
              setDraft(entry.name)
              setRenaming(true)
            }}
            aria-label={`Renombrar ${entry.name}`}
            className="notes-tool"
          >
            <Pencil aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label={`Eliminar ${entry.name}`}
            className="notes-tool"
            data-danger
          >
            <Trash2 aria-hidden="true" />
          </button>
        </span>
      </div>

      {confirming && (
        <div
          style={indent}
          role="alertdialog"
          aria-label={`Confirmar eliminación de ${entry.name}`}
          className="notes-ask"
        >
          <p>
            ¿Eliminar <strong>{entry.name}</strong>? Va a la papelera de tu carpeta (
            <code className="text-2xs">.campus/trash/</code>), recuperable a mano.
          </p>
          <div>
            <Button variant="danger" size="sm" onClick={() => void submitTrash()}>
              Eliminar
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
      {error && !renaming && (
        <p role="alert" style={indent} className="notes-problem">
          {error}
        </p>
      )}

      {entry.kind === 'dir' && open && (
        <Directory path={path} depth={depth + 1} activePath={activePath} events={events} />
      )}
    </div>
  )
}
