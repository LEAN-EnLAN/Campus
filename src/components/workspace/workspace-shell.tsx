import { useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  CopyPlus,
  FileCode,
  FilePlus,
  FolderPlus,
  FolderSearch,
  PanelLeft,
  PanelRight,
  PencilLine,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'

import { useToast } from '@/components/toast'
import { askToConfirm } from '@/components/ui/confirm'
import { isCovered } from '@/components/ui/layers'
import { MoreMenu } from '@/components/ui/more-menu'
import { useVaultMutations, vaultKeys } from '@/features/vault/queries'
import { downloadFile } from '@/lib/download'
import { useFiles } from '@/lib/files/context'
import { vaultErrorCode, vaultErrorMessage } from '@/lib/files/errors'
import { extensionOf, isTextName } from '@/lib/files/kind'
import { onReturn } from '@/lib/files/on-return'
import { currentVaultId } from '@/lib/files/session'
import { noteBasename } from '@/lib/knowledge/markdown-meta'
import { KnowledgeProvider, useKnowledge } from '@/lib/knowledge/provider'
import { linksInto, relinked, relinksFor } from '@/lib/knowledge/relink'
import { openSource, revealSource } from '@/lib/sources/client'
import { moveDrafts } from '@/lib/workspace/drafts'
import {
  activatePane,
  activateTab,
  closePath,
  closeTab,
  deserialize,
  isWithin,
  movedPath,
  openNote,
  renamePath,
  serialize,
  splitPane,
  workspaceStorageKey,
  type WorkspaceState,
} from '@/lib/workspace/model'

import { useEditorGuard } from './editor-guard'
import { FileExplorer, type FolderRequest } from './file-explorer'
import { NoteEditor, type NoteMode } from './note-editor'
import { findFile } from './note-env'
import { NoteLookMenu } from './note-look-menu'
import { folderOf, freshName, inFolder, isUnnamed, shownName } from './note-name'
import { movePlaces } from './note-places'
import { NoteShelf } from './note-shelf'
import type { SideTab } from './note-side'
import { QuickSwitcher } from './quick-switcher'
import { NotesTrash } from './notes-trash'
import { SearchDialog } from './search-dialog'

/**
 * The workspace shell: explorer beside a pane group, tabs above each pane.
 *
 *     ┌ sidebar ┬ pane (tabs / editor) ┬ pane ┐
 *
 * Layout state is DEVICE-local and PER-VAULT (`workspaceStorageKey`): two
 * vaults must not share tab state, and none of this ever goes inside the vault
 * — a synced folder must not carry one machine's window arrangement to another.
 *
 * Responsive shape: at <768px the sidebar becomes an overlay sheet and only the
 * active pane renders — a second pane is not "hidden", it simply does not exist
 * as a concept the student has to manage on a phone.
 */

export interface WorkspaceShellProps {
  /** The folder on this device; null for one that is not kept (the demo), which remembers nothing. */
  vaultKey: string | null
  /** The folder's session on this computer, which can open documents with their own program. */
  vaultId?: string
  /** A note the app asked to open (global search). Reported back via `onOpenRequestHandled`. */
  openRequest?: string | null
  onOpenRequestHandled?: () => void
  /**
   * Receives the "may I leave?" check: flushes every open editor and, only if
   * some text could not be saved, asks. The route calls it before navigating
   * away from the workspace.
   */
  onGuard?: (settle: () => Promise<boolean>) => void
  /** Start studying from these files of the folder. */
  onStudy?: (paths: string[]) => void
}

/** Not text by its name: what a student links or clicks to read, not to write in. */
const DOCUMENT =
  /\.(pdf|docx?|pptx?|xlsx?|od[tsp]|rtf|pages|key|numbers|png|jpe?g|heic|gif|webp|svg|tiff?|m4a|mp3|wav|mp4|mov|zip)$/i

const fileName = (path: string) => path.split('/').pop() ?? path

/** What is open beside a note, on this device. */
const SIDE_KEY = 'campus.notes.side.v1'
function keptSide(): SideTab | null {
  try {
    const kept = localStorage.getItem(SIDE_KEY)
    return kept === 'outline' || kept === 'files' || kept === 'links' ? kept : null
  } catch {
    return null
  }
}
let nextId = 0
const isWide = () => window.innerWidth >= 1200

export function WorkspaceShell(props: WorkspaceShellProps) {
  return (
    <KnowledgeProvider>
      <WorkspaceShellInner {...props} />
    </KnowledgeProvider>
  )
}

function WorkspaceShellInner({
  vaultKey,
  vaultId,
  openRequest,
  onOpenRequestHandled,
  onGuard,
  onStudy,
}: WorkspaceShellProps) {
  const storageKey = vaultKey === null ? null : workspaceStorageKey(vaultKey)
  const [state, setState] = useState<WorkspaceState>(() =>
    deserialize(storageKey && localStorage.getItem(storageKey)),
  )
  // On a phone the explorer lies over the page: the shelf is what one arrives at.
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const files = useFiles()
  const knowledge = useKnowledge()
  const guard = useEditorGuard()
  // A gesture that failed, said in Spanish. Cleared by the next one that works.
  const [notice, setNotice] = useState<string | null>(null)
  const [folderRequest, setFolderRequest] = useState<FolderRequest | null>(null)
  /** How each pane shows its note; a pane that is not here, to be written. */
  const [modes, setModes] = useState<Record<string, NoteMode>>({})
  // Over the page there is only room for it when it is asked for.
  const [side, setSideTab] = useState<SideTab | null>(() => (isWide() ? keptSide() : null))
  const setSide = useCallback((tab: SideTab | null) => {
    setSideTab(tab)
    try {
      if (tab) localStorage.setItem(SIDE_KEY, tab)
      else localStorage.removeItem(SIDE_KEY)
    } catch {
      // It lasts as long as the window.
    }
  }, [])
  const [focusOn, setFocusOn] = useState<{ path: string; on: 'title' | 'text' } | null>(null)
  /** Where one has been, for back and forward. */
  const [trail, setTrail] = useState<{ paths: string[]; at: number }>({ paths: [], at: -1 })
  /** Which note each path is, whatever it comes to be called. */
  const ids = useRef(new Map<string, number>())
  const idOf = (path: string) => {
    const known = ids.current.get(path) ?? nextId++
    ids.current.set(path, known)
    return known
  }
  const lookId = useId()
  const toast = useToast()
  const client = useQueryClient()
  const mutations = useVaultMutations()

  // Persist on every change, debounced by the event loop — layout writes are
  // tiny and losing one to a crash costs nothing.
  useEffect(() => {
    if (storageKey) localStorage.setItem(storageKey, serialize(state))
  }, [state, storageKey])

  const active = state.panes.find((p) => p.id === state.activePaneId) ?? state.panes[0]!
  const activePath = active.activeTab

  const stateRef = useRef(state)
  stateRef.current = state
  const activePathRef = useRef(activePath)
  activePathRef.current = activePath

  /**
   * A PDF, a slide, a recording: the program the student uses for it. It never gets an
   * editor here. Where nobody can open it, that is said.
   */
  const openOutside = useCallback(
    async (path: string) => {
      try {
        // Says if it is still there, and wakes the session up if the server restarted.
        if (!(await files?.stat(path))) throw new Error('gone')
        if (!vaultId) {
          // There is no folder to open it from: the browser takes it, as any download.
          const bytes = await files!.readFile(path)
          downloadFile(fileName(path), bytes, bytes.type || 'application/octet-stream')
          return setNotice(null)
        }
        const opened = await openSource(currentVaultId(vaultId), path)
        setNotice(
          opened ? null : `Campus no puede abrir «${fileName(path)}». Abrilo desde la carpeta.`,
        )
      } catch (error) {
        setNotice(
          error instanceof Error && error.message === 'gone'
            ? `«${fileName(path)}» ya no está en tu cuaderno.`
            : vaultErrorMessage(error),
        )
      }
    },
    [files, vaultId],
  )

  /**
   * Opening a note replaces the editor of the active tab, so whatever is typed
   * there is settled first. If it cannot be saved and the student declines to
   * lose it, nothing changes.
   */
  const open = useCallback(
    (path: string) => {
      if (!isTextName(path)) {
        void openOutside(path)
        return
      }
      void (async () => {
        const current = stateRef.current
        const pane = current.panes.find((p) => p.id === current.activePaneId)
        const leaving = pane?.activeTab
        if (leaving && leaving !== path && !(await guard.settle((p) => p === leaving))) return
        setState((s) => openNote(s, path))
        setTrail(({ paths, at }) =>
          paths[at] === path
            ? { paths, at }
            : { paths: [...paths.slice(0, at + 1), path].slice(-50), at: Math.min(at + 1, 49) },
        )
        knowledge.noteOpened(path)
      })()
    },
    [knowledge, guard, openOutside],
  )

  const openRef = useRef(open)
  openRef.current = open

  /** Close a tab, saving what it holds first. */
  const requestClose = useCallback(
    async (paneId: string, path: string) => {
      if (!(await guard.settle((p) => p === path))) return
      setState((s) => closeTab(s, paneId, path))
    },
    [guard],
  )

  /** Switch tabs inside a pane: the editor being left is settled first. */
  const requestActivate = useCallback(
    async (paneId: string, path: string) => {
      const pane = stateRef.current.panes.find((p) => p.id === paneId)
      const leaving = pane?.activeTab
      if (leaving && leaving !== path && !(await guard.settle((p) => p === leaving))) return
      setState((s) => activateTab(activatePane(s, paneId), paneId, path))
    },
    [guard],
  )

  useEffect(() => {
    onGuard?.(() => guard.settle())
  }, [guard, onGuard])

  // A note the app asked for (global search): open it, then say it was handled
  // so the request is not replayed on the next render.
  const handledRequest = useRef<string | null>(null)
  const handledCallback = useRef(onOpenRequestHandled)
  handledCallback.current = onOpenRequestHandled
  useEffect(() => {
    // Keyed on the request alone: `open` changes whenever the index does, and
    // replaying a request on every such change would loop.
    if (!openRequest || handledRequest.current === openRequest) return
    handledRequest.current = openRequest
    openRef.current(openRequest)
    handledCallback.current?.()
  }, [openRequest])

  const knowledgeRef = useRef(knowledge)
  knowledgeRef.current = knowledge
  const filesRef = useRef(files)
  filesRef.current = files

  // Another program may have been busy in the folder. The tree is a query and looks by
  // itself (WorkspaceQueryProvider); the index is not.
  useEffect(() => onReturn(() => void knowledgeRef.current.refresh()), [])

  const listAgain = useCallback(
    () => void client.invalidateQueries({ queryKey: vaultKeys.allDirs }),
    [client],
  )

  /** A blank sheet, already in the folder, with the cursor in its title. */
  const newNote = useCallback(
    async (folder: string, contents = '', name?: string) => {
      const files = filesRef.current
      if (!files) return
      const taken = new Set(
        knowledgeRef.current.index.notes().map((note) => note.path.toLowerCase()),
      )
      const pathOf = (each: string) => inFolder(folder, `${each}.md`)
      for (let tries = 0; ; tries++) {
        const path = pathOf(freshName((each) => taken.has(pathOf(each).toLowerCase()), name))
        try {
          await files.writeNote(path, contents, null)
          knowledgeRef.current.noteCreated(path, contents)
          listAgain()
          setNotice(null)
          setFocusOn({ path, on: 'title' })
          openRef.current(path)
          return
        } catch (error) {
          // There was one the index did not know of: the next number.
          if (vaultErrorCode(error) !== 'already_exists' || tries > 50)
            return setNotice(vaultErrorMessage(error))
          taken.add(path.toLowerCase())
        }
      }
    },
    [listAgain],
  )

  // "Nota de hoy": Daily/YYYY-MM-DD.md, created from a tiny template on first
  // use, just opened afterwards. The date is built from LOCAL components —
  // Argentina is UTC-3 and toISOString() would file tonight's note under
  // tomorrow.
  //
  // Every step either works or says why it did not. A failed create used to
  // open a phantom note and index the template; a failed existence check used
  // to be read as "absent", so the template was written over the real note.
  const openDailyNote = useCallback(async () => {
    const files = filesRef.current
    if (!files) return
    const now = new Date()
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const path = `Daily/${stamp}.md`
    try {
      const existing = await files.stat(path)
      if (!existing) {
        const body = `---\ndate: ${stamp}\ntype: daily\n---\n\n`
        try {
          await files.writeNote(path, body, null)
          knowledgeRef.current.noteCreated(path, body)
          listAgain()
          setFocusOn({ path, on: 'text' })
        } catch (error) {
          // Created in the meantime (another tab, a sync): it exists, so open it.
          if (vaultErrorCode(error) !== 'already_exists') throw error
        }
      }
      setNotice(null)
      openRef.current(path)
    } catch (error) {
      setNotice(vaultErrorMessage(error))
    }
  }, [listAgain])

  // [[Target]] resolution goes through the index: exact path, then unique
  // title, then unique basename. A MISSING target creates the note — that is
  // the wiki gesture, linking into existence. Ambiguity opens nothing and is
  // surfaced, because guessing between two "Parcial.md"s is how a student
  // writes into the wrong course.
  const onWikilink = useCallback(
    (target: string) => {
      const verdict = knowledgeRef.current.index.resolve(target)
      if (verdict.status === 'resolved') {
        openRef.current(verdict.path)
      } else if (verdict.status === 'ambiguous') {
        setNotice(`«${target}» puede ser más de una nota: ${verdict.candidates.join(', ')}.`)
      } else {
        const path = /\.md$/i.test(target) ? target : `${target}.md`
        void (async () => {
          try {
            // The index only knows notes: `[[Unidad 3.pdf]]` is a file, here or beside this note.
            const from = activePathRef.current?.split('/').slice(0, -1).join('/')
            if (path !== target && extensionOf(target) !== null) {
              const known = findFile(
                knowledgeRef.current.files.keys(),
                activePathRef.current ?? '',
                target,
              )
              if (known.status === 'ambiguous') {
                setNotice(
                  `«${target}» puede ser más de un archivo: ${known.candidates.join(', ')}.`,
                )
                return
              }
              const places = [
                ...(known.status === 'found' ? [known.path] : []),
                ...(from ? [`${from}/${target}`] : []),
                target,
              ]
              for (const place of places) {
                if ((await filesRef.current?.stat(place))?.kind !== 'file') continue
                openRef.current(place)
                return
              }
              if (DOCUMENT.test(target)) {
                setNotice(`No encontramos «${target}» en tu cuaderno.`)
                return
              }
            }
            await filesRef.current?.writeNote(path, '', null)
            knowledgeRef.current.noteCreated(path, '')
            listAgain()
            setNotice(null)
            setFocusOn({ path, on: 'text' })
            openRef.current(path)
          } catch (error) {
            // The vault refused the name (invalid, or created meanwhile): say so,
            // and open nothing rather than a note that does not exist.
            setNotice(vaultErrorMessage(error))
          }
        })()
      }
    },
    [listAgain],
  )

  const setMode = useCallback(
    (paneId: string, mode: NoteMode) => setModes((was) => ({ ...was, [paneId]: mode })),
    [],
  )

  const shortcuts = useMemo(
    () => ({
      split: () => setState((s) => splitPane(s)),
      read: () => {
        const { activePaneId } = stateRef.current
        setModes((was) => ({
          ...was,
          [activePaneId]: was[activePaneId] === 'read' ? 'write' : 'read',
        }))
      },
      closeActive: () => {
        const s = stateRef.current
        const pane = s.panes.find((p) => p.id === s.activePaneId)
        if (pane?.activeTab) void requestClose(pane.id, pane.activeTab)
      },
      // The rail answers to the same keys and may be put away already: they go together.
      // Asked after it has answered, which may be before or after this.
      toggleSidebar: () => {
        window.setTimeout(() => {
          const rail = document.querySelector<HTMLElement>('[data-rail]')?.dataset.rail
          const wide = window.innerWidth >= 768
          setSidebarOpen((v) => (rail && wide ? rail === 'shown' : !v))
        })
      },
    }),
    [requestClose],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && window.innerWidth < 768 && !isCovered()) {
        // Over the page, it closes like anything else that is; a name being typed goes first.
        if (!(event.target instanceof HTMLInputElement)) setSidebarOpen(false)
        return
      }
      const mod = event.metaKey || event.ctrlKey
      if (!mod) return
      const key = event.key.toLowerCase()
      // Under a dialog the workspace waits. ⌘W is still taken, or it closes the window.
      if (isCovered() && key !== 'w') return
      // The text had a use for it: ⌘B there is bold.
      const writing = (event.target as Element | null)?.closest?.('.cm-content')
      if (event.defaultPrevented && (key !== 'b' || writing)) return
      if (key === 'e' && !event.shiftKey) {
        event.preventDefault()
        shortcuts.read()
      } else if (key === 'n' && event.altKey) {
        event.preventDefault()
        void newNote(folderOf(activePathRef.current ?? ''))
      } else if (event.key === '\\') {
        event.preventDefault()
        shortcuts.split()
      } else if (key === 'w') {
        // Browser-critical shortcut: only claim it when a tab is open to close,
        // so Ctrl+W on an empty workspace still closes the browser tab the
        // student actually meant.
        const pane = state.panes.find((p) => p.id === state.activePaneId)
        if (pane?.activeTab) {
          event.preventDefault()
          if (!isCovered()) shortcuts.closeActive()
        }
      } else if (key === 'b') {
        event.preventDefault()
        shortcuts.toggleSidebar()
      } else if (key === 'p' && !event.shiftKey) {
        event.preventDefault()
        setSwitcherOpen(true)
      } else if (key === 'f' && event.shiftKey) {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shortcuts, state, newNote])

  // What changes in the folder must not orphan a tab, a draft or a link: everything that
  // gets another name or another place goes through here.
  const move = useCallback(
    async (from: string, to: string): Promise<string | null> => {
      const files = filesRef.current
      if (!files) return null
      const { index } = knowledgeRef.current
      const moved = (path: string) => movedPath(path, from, to)
      const resolve = (source: string, target: string) => {
        const note = index.resolve(target)
        if (note.status !== 'missing') return note.status === 'resolved' ? note.path : null
        if (extensionOf(target) === null) return null
        const file = findFile(knowledgeRef.current.files.keys(), source, target)
        return file.status === 'found' ? file.path : null
      }
      try {
        // An open note in what moves is saved first, so its text does not chase a path that
        // is about to stop existing; and so are the ones whose links will be written again.
        if (!(await guard.settle())) return null
        const links = linksInto(index, (path) => isWithin(path, from), resolve)
        const release = await guard.hold((path) => isWithin(path, from))
        let done = false
        try {
          await mutations.rename.mutateAsync({ from, to })
          done = true
        } finally {
          release((path) => (done ? moved(path) : path))
        }
        for (const [path, id] of [...ids.current]) {
          if (!isWithin(path, from)) continue
          ids.current.delete(path)
          ids.current.set(moved(path), id)
        }
        moveDrafts(vaultKey, from, to)
        movePlaces(`${vaultKey ?? ''}\n`, from, to)
        setState((s) => {
          const next = renamePath(s, from, to)
          // It is saved already. With a name that is not a note's, it is not one any more.
          const gone = !isTextName(to) && next.panes.some((pane) => pane.tabs.includes(to))
          return gone ? closePath(next, to) : next
        })
        setTrail((was) => ({ ...was, paths: was.paths.map(moved) }))
        knowledgeRef.current.noteRenamed(from, to)

        const written = new Set<string>()
        for (const { path, targets } of relinksFor(links, moved, resolve)) {
          try {
            const { contents, mtimeMs } = await files.readNote(path)
            const next = relinked(contents, index.get(path)?.links ?? [], targets)
            // The index may be a step behind the file: then its places are not these.
            if (next === contents || contents !== index.contents(path)) continue
            await files.writeNote(path, next, mtimeMs)
            knowledgeRef.current.noteSaved(path, next)
            written.add(path)
          } catch {
            // Someone else has it: its link says it is broken, and nothing was lost.
          }
        }
        guard.reread(written)
        return null
      } catch (cause) {
        return vaultErrorMessage(cause)
      }
    },
    [guard, mutations.rename, vaultKey],
  )

  /** From the title of the note itself. */
  const rename = useCallback(
    async (path: string, name: string): Promise<boolean> => {
      const extension = extensionOf(path)
      const to = inFolder(folderOf(path), extension ? `${name}.${extension}` : name)
      const wrong = await move(path, to)
      setNotice(wrong)
      return wrong === null
    },
    [move],
  )

  /** Back to where it was, or beside whatever took its name since. Answers where. */
  const restore = useCallback(
    async (place: string, from: string, kind: 'file' | 'dir'): Promise<string> => {
      const extension = kind === 'file' ? extensionOf(from) : null
      const stem = extension ? from.slice(0, -extension.length - 1) : from
      for (let n = 1; ; n++) {
        const to = n === 1 ? from : `${stem} ${n}${extension ? `.${extension}` : ''}`
        try {
          await filesRef.current!.rename(place, to)
          listAgain()
          await knowledgeRef.current.refresh()
          return to
        } catch (cause) {
          if (vaultErrorCode(cause) !== 'destination_exists' || n > 50) throw cause
        }
      }
    },
    [listAgain],
  )

  const trash = useCallback(
    async (path: string, kind: 'file' | 'dir') => {
      const name = shownName(path)
      if (kind === 'dir') {
        const sure = await askToConfirm({
          title: `¿Eliminar «${name}»?`,
          body: 'Va a la papelera, con todo lo que tiene adentro.',
          confirm: 'Eliminar',
        })
        if (!sure) return
      }
      try {
        if (!(await guard.settle((p) => isWithin(p, path)))) return
        const { trashedTo } = await mutations.trash.mutateAsync(path)
        ids.current.delete(path)
        setState((s) => closePath(s, path))
        knowledgeRef.current.noteTrashed(path)
        toast.show({
          message: `Eliminaste «${name}».`,
          action: {
            label: 'Deshacer',
            onAction: () =>
              void (async () => {
                try {
                  const back = await restore(trashedTo, path, kind)
                  if (kind === 'file') openRef.current(back)
                } catch (cause) {
                  setNotice(vaultErrorMessage(cause))
                }
              })(),
          },
        })
      } catch (cause) {
        setNotice(vaultErrorMessage(cause))
      }
    },
    [guard, mutations.trash, restore, toast],
  )

  const duplicate = useCallback(
    async (path: string) => {
      try {
        if (!(await guard.settle((p) => p === path))) return
        const note = await filesRef.current?.readNote(path)
        if (note) await newNote(folderOf(path), note.contents, `${noteBasename(path)} copia`)
      } catch (cause) {
        setNotice(vaultErrorMessage(cause))
      }
    },
    [guard, newNote],
  )

  const reveal = vaultId
    ? (path: string) => void revealSource(currentVaultId(vaultId), path)
    : undefined

  /** To where one was. A note that is not there any more is not gone back to. */
  const travel = (way: 1 | -1) => {
    for (let at = trail.at + way; at >= 0 && at < trail.paths.length; at += way) {
      const path = trail.paths[at]!
      if (!knowledge.index.get(path) || path === activePath) continue
      setTrail({ ...trail, at })
      // Already where the trail says: opening it adds nothing to it.
      openRef.current(path)
      return
    }
  }

  const onFileAdded = useCallback(
    (path: string, size: number) => {
      knowledgeRef.current.fileAdded(path, size)
      listAgain()
    },
    [listAgain],
  )
  const handleSaved = useCallback((path: string, contents: string) => {
    knowledgeRef.current.noteSaved(path, contents)
  }, [])

  return (
    <div className="notes">
      <QuickSwitcher open={switcherOpen} onClose={() => setSwitcherOpen(false)} onOpen={open} />
      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} onOpen={open} />
      <NotesTrash
        open={trashOpen}
        onClose={() => setTrashOpen(false)}
        onRestore={({ place, from, kind }) => restore(place, from, kind)}
        onOpen={(path) => {
          setTrashOpen(false)
          setSidebarOpen(window.innerWidth >= 768)
          open(path)
        }}
      />
      {/* Sidebar: fixed panel ≥768, overlay sheet below. */}
      {sidebarOpen && (
        <>
          <div className="notes-scrim" aria-hidden onClick={() => setSidebarOpen(false)} />
          <aside aria-label="Explorador de notas" className="notes-files">
            <div className="notes-files-bar">
              <button
                type="button"
                onClick={() => void openDailyNote()}
                className="notes-today"
              >
                <Sun aria-hidden="true" />
                Nota de hoy
              </button>
              <button
                type="button"
                className="notes-tool"
                aria-label="Nota nueva"
                title="Nota nueva"
                onClick={() => void newNote(folderOf(activePath ?? ''))}
              >
                <FilePlus aria-hidden="true" />
              </button>
              <button
                type="button"
                className="notes-tool"
                aria-label="Carpeta nueva"
                title="Carpeta nueva"
                onClick={() => setFolderRequest({ parent: folderOf(activePath ?? '') })}
              >
                <FolderPlus aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Cerrar explorador"
                className="notes-tool notes-close"
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <FileExplorer
              activePath={activePath}
              folderRequest={folderRequest}
              onOpen={(p) => (open(p), setSidebarOpen(window.innerWidth >= 768))}
              onNewNote={(folder) => void newNote(folder)}
              onMove={async (from, to) => {
                const wrong = await move(from, to)
                // Its field says it; dragging has none.
                if (wrong && folderOf(from) !== folderOf(to)) setNotice(wrong)
                return wrong
              }}
              onTrash={(path, kind) => void trash(path, kind)}
              onReveal={reveal}
            />
            <button
              type="button"
              className="notes-trash"
              aria-haspopup="dialog"
              onClick={() => {
                // On a phone the explorer is a sheet over everything else.
                setSidebarOpen(window.innerWidth >= 768)
                toast.dismiss()
                setTrashOpen(true)
              }}
            >
              <Trash2 aria-hidden="true" />
              Papelera
            </button>
          </aside>
        </>
      )}

      <div className="notes-panes">
        {notice && (
          <p role="alert" className="note-notice">
            <span>{notice}</span>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setNotice(null)}
              className="notes-tool"
            >
              <X aria-hidden="true" />
            </button>
          </p>
        )}
        {state.panes.map((pane, index) => {
          const isActivePane = pane.id === state.activePaneId
          // Mobile: only the active pane exists. Desktop: both, split evenly.
          const hiddenOnMobile = !isActivePane ? 'hidden md:flex' : 'flex'
          return (
            <section
              key={pane.id}
              aria-label={`Panel ${index + 1}`}
              onFocusCapture={() => setState((s) => activatePane(s, pane.id))}
              className={`notes-pane ${hiddenOnMobile}`}
            >
              <div className="notes-top">
                {!sidebarOpen && index === 0 && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-label="Abrir explorador"
                    title="Archivos"
                    className="notes-tool"
                  >
                    <PanelLeft aria-hidden="true" />
                  </button>
                )}
                {index === 0 && (
                  <span className="notes-travel">
                    <button
                      type="button"
                      className="notes-tool"
                      aria-label="Atrás"
                      title="Atrás"
                      disabled={trail.at <= 0}
                      onClick={() => travel(-1)}
                    >
                      <ChevronLeft aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="notes-tool"
                      aria-label="Adelante"
                      title="Adelante"
                      disabled={trail.at >= trail.paths.length - 1}
                      onClick={() => travel(1)}
                    >
                      <ChevronRight aria-hidden="true" />
                    </button>
                  </span>
                )}
                <div aria-label={`Pestañas del panel ${index + 1}`} className="notes-tabs">
                  {pane.tabs.map((tab) => (
                    <div
                      key={tab}
                      className="notes-tab"
                      data-active={pane.activeTab === tab || undefined}
                    >
                      <button
                        type="button"
                        aria-current={pane.activeTab === tab ? 'true' : undefined}
                        onClick={() => void requestActivate(pane.id, tab)}
                        title={tab}
                      >
                        {isTextName(tab) && extensionOf(tab) !== 'md' && extensionOf(tab)
                          ? fileName(tab)
                          : shownName(tab, isUnnamed(noteBasename(tab)) ? '' : undefined)}
                      </button>
                      <button
                        type="button"
                        aria-label={`Cerrar ${tab}`}
                        onClick={() => void requestClose(pane.id, tab)}
                        className="notes-tool"
                      >
                        <X aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
                {pane.activeTab && (
                  <NoteTools
                    path={pane.activeTab}
                    mode={modes[pane.id] ?? 'write'}
                    lookId={`${lookId}${pane.id}`}
                    side={side !== null}
                    onMode={(mode) => setMode(pane.id, mode)}
                    onSide={() => setSide(side ? null : 'outline')}
                    onSplit={
                      state.panes.length < 2 && window.innerWidth >= 768
                        ? shortcuts.split
                        : undefined
                    }
                    onDuplicate={() => void duplicate(pane.activeTab!)}
                    onReveal={reveal}
                    onTrash={() => void trash(pane.activeTab!, 'file')}
                  />
                )}
              </div>

              <div className="min-h-0 flex-1">
                {pane.activeTab ? (
                  <NoteEditor
                    // Two panes showing the same note are two editors, each with its own
                    // conflict state; and a note that changes name is still the same one.
                    key={`${pane.id}:${idOf(pane.activeTab)}`}
                    path={pane.activeTab}
                    vaultKey={vaultKey}
                    vaultId={vaultId && currentVaultId(vaultId)}
                    mode={modes[pane.id] ?? 'write'}
                    side={isActivePane ? side : null}
                    focusOn={focusOn?.path === pane.activeTab ? focusOn.on : null}
                    onSide={setSide}
                    onRename={(name) => rename(pane.activeTab!, name)}
                    onOpen={open}
                    onStudy={onStudy}
                    onProblem={setNotice}
                    onFileAdded={onFileAdded}
                    onOpenOutside={(path) => void openOutside(path)}
                    onWikilink={onWikilink}
                    onSaved={handleSaved}
                    registerEditor={guard.register}
                    onClose={() => void requestClose(pane.id, pane.activeTab!)}
                  />
                ) : knowledge.building ? null : (
                  <NoteShelf
                    notes={knowledge.index.notes()}
                    written={knowledge.written}
                    excerpt={(path) => knowledge.index.excerpt(path)}
                    onOpen={open}
                    onNew={(folder) => void newNote(folder)}
                  />
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** What can be done with the note that is open. */
function NoteTools({
  path,
  mode,
  lookId,
  side,
  onMode,
  onSide,
  onSplit,
  onDuplicate,
  onReveal,
  onTrash,
}: {
  path: string
  mode: NoteMode
  lookId: string
  side: boolean
  onMode: (mode: NoteMode) => void
  onSide: () => void
  onSplit: (() => void) | undefined
  onDuplicate: () => void
  onReveal: ((path: string) => void) | undefined
  onTrash: () => void
}) {
  const reads = mode === 'read'
  const name = shownName(path)
  return (
    <div className="notes-tools">
      <button
        type="button"
        className="notes-tool"
        aria-label="Leer"
        aria-pressed={reads}
        title={reads ? 'Escribir ⌘E' : 'Leer ⌘E'}
        onClick={() => onMode(reads ? 'write' : 'read')}
      >
        {reads ? <PencilLine aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
      </button>
      <NoteLookMenu id={lookId} />
      <button
        type="button"
        className="notes-tool"
        aria-label="Sobre esta nota"
        aria-pressed={side}
        title="Esquema, material y enlaces"
        onClick={onSide}
      >
        <PanelRight aria-hidden="true" />
      </button>
      <MoreMenu
        label={`Más acciones de ${name}`}
        actions={[
          ...(onSplit
            ? [
                {
                  label: 'Dividir en dos',
                  name: 'Dividir en dos',
                  icon: <Columns2 aria-hidden="true" />,
                  onSelect: onSplit,
                },
              ]
            : []),
          {
            label: mode === 'source' ? 'Ocultar el Markdown' : 'Ver el Markdown',
            name: mode === 'source' ? 'Ocultar el Markdown' : 'Ver el Markdown',
            icon: <FileCode aria-hidden="true" />,
            onSelect: () => onMode(mode === 'source' ? 'write' : 'source'),
          },
          {
            label: 'Duplicar',
            name: `Duplicar ${name}`,
            icon: <CopyPlus aria-hidden="true" />,
            onSelect: onDuplicate,
          },
          ...(onReveal
            ? [
                {
                  label: 'Mostrar en Finder',
                  name: `Mostrar ${name} en Finder`,
                  icon: <FolderSearch aria-hidden="true" />,
                  onSelect: () => onReveal(path),
                },
              ]
            : []),
          {
            label: 'Eliminar',
            name: `Eliminar ${name}`,
            icon: <Trash2 aria-hidden="true" />,
            onSelect: onTrash,
            danger: true,
          },
        ]}
      />
    </div>
  )
}
