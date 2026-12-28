import {
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Paperclip,
  Pencil,
  Trash2,
} from 'lucide-react'
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
} from 'react'

import { MoreMenu, type MenuAction } from '@/components/ui/more-menu'
import { useVaultDir, useVaultMutations } from '@/features/vault/queries'
import type { VaultEntry } from '@/lib/files/context'
import { vaultErrorMessage } from '@/lib/files/errors'
import { extensionOf, isTextName } from '@/lib/files/kind'

import { fileIcon } from './file-icon'
import { ATTACHED } from './note-env'
import { dayName, folderOf, inFolder } from './note-name'

/**
 * The student's real folder, shown as it is. Every change goes through the files
 * capability: the tree composes no paths beyond joining a folder it listed with a name the
 * student typed, and each one is judged again on the other side. Deleting is moving to the
 * folder's own trash, and it can be undone.
 */
export interface ExplorerEvents {
  onOpen: (path: string) => void
  onNewNote: (folder: string) => void
  /** Change its name or its folder. Resolves with why not, or null when it is done. */
  onMove: (from: string, to: string) => Promise<string | null>
  onTrash: (path: string, kind: VaultEntry['kind']) => void
  onReveal?: ((path: string) => void) | undefined
}

/** Asked from outside the tree (its toolbar). Each request is a new object. */
export interface FolderRequest {
  parent: string
}

/**
 * A new name for a file, with the ending that says what it is. Leaving it out, or
 * turning a document into a "note" by typing `.md`, is a slip: nothing was converted.
 */
export function renamedFile(from: string, to: string): string {
  const extension = from.slice(from.lastIndexOf('.'))
  if (extensionOf(from) === null) return to
  return extensionOf(to) === null || isTextName(from) !== isTextName(to) ? to + extension : to
}

interface Tree extends ExplorerEvents {
  activePath: string | null
  open: ReadonlySet<string>
  toggle: (path: string, open?: boolean) => void
  renaming: string | null
  rename: (path: string | null) => void
  creating: string | null
  create: (parent: string | null) => void
}
const TreeContext = createContext<Tree | null>(null)
const useTree = () => use(TreeContext)!

const parentsOf = (path: string | null) => {
  const parts = path?.split('/').slice(0, -1) ?? []
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

export function FileExplorer({
  activePath,
  folderRequest = null,
  ...events
}: {
  activePath: string | null
  folderRequest?: FolderRequest | null
} & ExplorerEvents) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(parentsOf(activePath)))
  const [renaming, setRenaming] = useState<string | null>(null)
  const [creating, setCreating] = useState<string | null>(null)

  const toggle = (path: string, to?: boolean) =>
    setOpen((was) => {
      const next = new Set(was)
      if (to ?? !was.has(path)) next.add(path)
      else next.delete(path)
      return next
    })
  // What is open can be seen in the tree, wherever it was opened from.
  const [shown, setShown] = useState(activePath)
  if (shown !== activePath) {
    setShown(activePath)
    setOpen((was) => new Set([...was, ...parentsOf(activePath)]))
  }
  const [asked, setAsked] = useState(folderRequest)
  if (asked !== folderRequest) {
    setAsked(folderRequest)
    if (folderRequest) {
      setCreating(folderRequest.parent)
      if (folderRequest.parent) toggle(folderRequest.parent, true)
    }
  }

  const tree: Tree = {
    ...events,
    activePath,
    open,
    toggle,
    renaming,
    rename: setRenaming,
    creating,
    create: setCreating,
  }
  return (
    <TreeContext value={tree}>
      <nav
        aria-label="Archivos de tu cuaderno"
        className="notes-tree"
        onKeyDown={onArrows}
        {...dropInto('', events.onMove)}
      >
        <Directory path="" depth={0} />
      </nav>
    </TreeContext>
  )
}

/** Up and down through what is seen; right and left open, close and go up a folder. */
function onArrows(event: KeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement
  if (!target.matches('[data-row]')) return
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')]
  const at = rows.indexOf(target)
  const expanded = target.getAttribute('aria-expanded')
  const go = (row: HTMLElement | undefined) => {
    event.preventDefault()
    row?.focus()
  }
  if (event.key === 'ArrowDown') go(rows[at + 1])
  else if (event.key === 'ArrowUp') go(rows[at - 1])
  else if (event.key === 'Home') go(rows[0])
  else if (event.key === 'End') go(rows.at(-1))
  else if (event.key === 'ArrowRight' && expanded === 'false') target.click()
  else if (event.key === 'ArrowRight' && expanded === 'true') go(rows[at + 1])
  else if (event.key === 'ArrowLeft' && expanded === 'true') target.click()
  else if (event.key === 'ArrowLeft') {
    const parent = folderOf(target.dataset.row!)
    go(rows.find((row) => row.dataset.row === parent))
  }
}

const DRAGGED = 'application/x-campus-path'

/** What makes a folder take what is dropped on it. */
function dropInto(folder: string, onMove: ExplorerEvents['onMove']) {
  const takes = (event: DragEvent) => event.dataTransfer.types.includes(DRAGGED)
  const light = (event: DragEvent, on: boolean) => {
    const el = event.currentTarget as HTMLElement
    if (on) el.dataset.over = ''
    else delete el.dataset.over
  }
  return {
    onDragOver: (event: DragEvent) => {
      if (!takes(event)) return
      event.preventDefault()
      event.stopPropagation()
      light(event, true)
    },
    onDragLeave: (event: DragEvent) => light(event, false),
    onDrop: (event: DragEvent) => {
      if (!takes(event)) return
      event.preventDefault()
      event.stopPropagation()
      light(event, false)
      const from = event.dataTransfer.getData(DRAGGED)
      const to = inFolder(folder, from.split('/').at(-1)!)
      // Into itself, or where it already is.
      if (!from || to === from || `${folder}/`.startsWith(`${from}/`)) return
      void onMove(from, to)
    },
  }
}

function Directory({ path, depth }: { path: string; depth: number }) {
  const dir = useVaultDir(path)
  const { creating } = useTree()

  if (dir.isLoading) return null
  // What was read before is still worth more than a sentence about not reading it.
  if (dir.isError && !dir.data) {
    return (
      <p role="alert" className="notes-problem">
        No pudimos leer esta carpeta.
      </p>
    )
  }
  return (
    <div className="notes-branch">
      {creating === path && <NewFolder parent={path} depth={depth} />}
      {(dir.data ?? [])
        .filter((entry) => !entry.name.startsWith('.'))
        .map((entry) => (
          <Entry key={entry.name} entry={entry} parent={path} depth={depth} />
        ))}
    </div>
  )
}

/** A name being written, in the place of the row it will be. */
function NameField({
  label,
  first,
  depth,
  onDone,
  onLeave,
}: {
  label: string
  first: string
  depth: number
  /** Resolves with what is wrong with it, or null. */
  onDone: (name: string) => Promise<string | null>
  onLeave: () => void
}) {
  const [text, setText] = useState(first)
  const [problem, setProblem] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  useEffect(() => {
    const input = field.current
    input?.focus()
    // The name, and not the ending that says what it is.
    const dot = first.lastIndexOf('.')
    input?.setSelectionRange(0, extensionOf(first) && dot > 0 ? dot : first.length)
  }, [first])

  const settle = async () => {
    const name = text.trim()
    if (busy.current) return
    if (!name || name === first) return onLeave()
    busy.current = true
    const wrong = await onDone(name)
    busy.current = false
    if (wrong) setProblem(wrong)
    else onLeave()
  }
  return (
    <form
      style={{ '--depth': depth } as CSSProperties}
      className="notes-form"
      onSubmit={(event) => {
        event.preventDefault()
        void settle()
      }}
    >
      <input
        ref={field}
        value={text}
        aria-label={label}
        spellCheck={false}
        onChange={(event) => {
          setText(event.target.value)
          // The refusal was about the old text.
          setProblem(null)
        }}
        onBlur={() => (problem ? onLeave() : void settle())}
        onKeyDown={(event) => event.key === 'Escape' && onLeave()}
      />
      {problem && (
        <p role="alert" className="notes-problem">
          {problem}
        </p>
      )}
    </form>
  )
}

function NewFolder({ parent, depth }: { parent: string; depth: number }) {
  const { create, toggle } = useTree()
  const { createFolder } = useVaultMutations()
  return (
    <NameField
      label="Nombre de la carpeta nueva"
      first=""
      depth={depth}
      onLeave={() => create(null)}
      onDone={async (name) => {
        try {
          await createFolder.mutateAsync(inFolder(parent, name))
          toggle(inFolder(parent, name), true)
          return null
        } catch (cause) {
          return vaultErrorMessage(cause)
        }
      }}
    />
  )
}

function Entry({ entry, parent, depth }: { entry: VaultEntry; parent: string; depth: number }) {
  const tree = useTree()
  const { name, kind } = entry
  const path = inFolder(parent, name)
  const isFolder = kind === 'dir'
  const open = isFolder && tree.open.has(path)
  const row = useRef<HTMLDivElement>(null)

  if (tree.renaming === path)
    return (
      <NameField
        label={`Renombrar ${name}`}
        first={name.replace(/\.md$/i, '')}
        depth={depth}
        onLeave={() => tree.rename(null)}
        onDone={(typed) => {
          const next = isFolder ? typed : renamedFile(name, typed)
          return next === name
            ? Promise.resolve(null)
            : tree.onMove(path, inFolder(parent, next))
        }}
      />
    )

  const Icon = isFolder
    ? name === ATTACHED
      ? Paperclip
      : open
        ? FolderOpen
        : Folder
    : fileIcon(name)
  const shown = name.replace(/\.md$/i, '')
  const actions: MenuAction[] = [
    ...(isFolder
      ? [
          {
            label: 'Nota nueva',
            name: `Nota nueva en ${name}`,
            icon: <FilePlus aria-hidden="true" />,
            onSelect: () => tree.onNewNote(path),
          },
          {
            label: 'Carpeta nueva',
            name: `Carpeta nueva en ${name}`,
            icon: <FolderPlus aria-hidden="true" />,
            onSelect: () => {
              tree.toggle(path, true)
              tree.create(path)
            },
          },
        ]
      : []),
    {
      label: 'Renombrar',
      name: `Renombrar ${name}`,
      icon: <Pencil aria-hidden="true" />,
      onSelect: () => tree.rename(path),
    },
    ...(tree.onReveal
      ? [
          {
            label: 'Mostrar en Finder',
            name: `Mostrar ${name} en Finder`,
            icon: <FolderSearch aria-hidden="true" />,
            onSelect: () => tree.onReveal?.(path),
          },
        ]
      : []),
    {
      label: 'Eliminar',
      name: `Eliminar ${name}`,
      icon: <Trash2 aria-hidden="true" />,
      onSelect: () => tree.onTrash(path, kind),
      danger: true,
    },
  ]

  return (
    <div>
      <div
        ref={row}
        style={{ '--depth': depth } as CSSProperties}
        className="notes-entry"
        data-active={tree.activePath === path || undefined}
        onContextMenu={(event) => {
          event.preventDefault()
          row.current?.querySelector<HTMLButtonElement>('.more-menu > button')?.click()
        }}
        {...(isFolder ? dropInto(path, tree.onMove) : {})}
      >
        <button
          type="button"
          data-row={path}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(DRAGGED, path)
            event.dataTransfer.effectAllowed = 'move'
          }}
          onClick={() => (isFolder ? tree.toggle(path) : tree.onOpen(path))}
          onKeyDown={(event) => {
            if (event.key !== 'F2') return
            event.preventDefault()
            tree.rename(path)
          }}
          aria-current={tree.activePath === path ? 'true' : undefined}
          aria-expanded={isFolder ? open : undefined}
          title={shown.length > 26 ? shown : undefined}
        >
          <Icon aria-hidden="true" />
          <span className="truncate">{dayName(shown) ?? shown}</span>
        </button>
        <MoreMenu
          className="notes-entry-actions"
          label={`Más acciones de ${name}`}
          actions={actions}
        />
      </div>
      {open && <Directory path={path} depth={depth + 1} />}
    </div>
  )
}
