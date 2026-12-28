import { isolateHistory } from '@codemirror/commands'
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import {
  Compartment,
  EditorSelection,
  EditorState,
  Transaction,
  type Extension,
} from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'

import { Button } from '@/components/ui/button'
import { useFiles } from '@/lib/files/context'
import { vaultErrorCode, vaultErrorMessage } from '@/lib/files/errors'
import { extensionOf } from '@/lib/files/kind'
import { noteBasename } from '@/lib/knowledge/markdown-meta'
import { NoteAutosave, type SaveState } from '@/lib/workspace/autosave'
import { NoteDrafts, type Draft } from '@/lib/workspace/drafts'

import { attachTo } from './editor/attach'
import { bodyFrom, HEAD_EDIT, topChanged } from './editor/body'
import { forget } from './editor/embeds'
import { formatsAt, type Formats } from './editor/format'
import {
  always,
  commonKeys,
  markdownKeys,
  noteMode,
  type NoteMode,
} from './editor/note-extensions'
import { readProperties, setProperty, type Property } from './editor/properties'
import { codeColours } from './editor/theme'
import { FormatBar } from './format-bar'
import { noteEnvFor } from './note-env'
import { NoteHead } from './note-head'
import { useNoteLook } from './note-look'
import { dayName, fileNameFor, isUnnamed } from './note-name'
import { placeOf, rememberPlace } from './note-places'
import { NoteSide, type SideTab } from './note-side'

/**
 * A note: its title, its text and what is in it. CodeMirror 6 over one file of the folder,
 * with autosave that never lies and never loses.
 *
 * The save loop lives in `lib/workspace/autosave.ts`; what the text does, in `editor/`, an
 * extension for each thing. This is the wiring: it feeds document changes in, shows the
 * state out, and lends the workspace a handle so a tab is never closed on top of edits that
 * have not reached the disk.
 */

export type { SaveState }

/**
 * What the workspace may ask of an open editor. `flush` resolves when
 * everything typed so far is on disk or has definitively failed; `unsaved`
 * then says which.
 */
export interface EditorHandle {
  path: string
  flush(): Promise<void>
  unsaved(): boolean
  /** Keep what is unsaved in this browser, now. */
  keep(): void
  /** Did it fit? */
  kept(): boolean
  /** Its file is getting another name: write nothing until `release` says which. */
  hold(): Promise<void>
  release(path: string): void
  /** Its file was just written by Campus itself: look at it now, not in a while. */
  check(): void
}

const STATUS_LABEL: Record<SaveState['kind'], string> = {
  saved: 'Guardado',
  dirty: 'Sin guardar',
  saving: 'Guardando…',
  error: 'Error al guardar',
  conflict: 'Cambió afuera',
  missing: 'Sin archivo',
}

/** How often the open document re-checks the disk underneath it. */
const EXTERNAL_POLL_MS = 5_000

export type { NoteMode }

/** What is a note, and not a program or a table someone keeps in the folder. */
const isMarkdown = (path: string) =>
  ['md', 'markdown', 'mdown', 'mkd', null].includes(extensionOf(path))

/** What the page shows of the text beside the text itself. */
interface Seen {
  formats: Formats
  properties: Property[]
}
const seenIn = (state: EditorState): Seen => ({
  formats: formatsAt(state),
  properties: readProperties(state.doc),
})

export function NoteEditor({
  path,
  vaultKey = null,
  vaultId,
  mode = 'write',
  side = null,
  focusOn = null,
  onSide,
  onRename,
  onOpen,
  onStudy,
  onProblem,
  onFileAdded,
  onWikilink,
  onSaved,
  registerEditor,
  onClose,
  onOpenOutside,
}: {
  path: string
  /** Whose note it is, to keep apart what could not be saved. Null keeps nothing. */
  vaultKey?: string | null
  /** The folder's session on this computer: what draws PDFs and opens files. */
  vaultId?: string
  mode?: NoteMode
  /** What is open beside the note. */
  side?: SideTab | null
  /** Where to start: a new note, at its title. */
  focusOn?: 'title' | 'text' | null
  onSide?: (tab: SideTab) => void
  /**
   * Call the file this. The same editor goes on with it: `path` changing is always the
   * note having another name, never another note (that one is another component).
   */
  onRename?: (name: string) => Promise<boolean>
  onOpen?: (path: string) => void
  /** Start studying from these files. */
  onStudy?: (paths: string[]) => void
  onProblem?: (message: string) => void
  onFileAdded?: (path: string, size: number) => void
  /** Navigate to a [[target]]. The workspace decides what opening means. */
  onWikilink?: (target: string) => void
  /** Fired after a successful save, so the knowledge index stays incremental. */
  onSaved?: (path: string, contents: string) => void
  /** Lend the workspace a handle for flush-before-close. Returns the unregister. */
  registerEditor?: (handle: EditorHandle) => () => void
  /** The student chose to close this note from the editor itself. */
  onClose?: () => void
  /** Open a file that is not text with the program this computer uses for it. */
  onOpenOutside?: (path: string) => void
}) {
  const files = useFiles()
  const look = useNoteLook()
  const hostRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pickRef = useRef<HTMLInputElement | null>(null)
  const autosaveRef = useRef<NoteAutosave | null>(null)
  const draftsRef = useRef<NoteDrafts | null>(null)

  const [status, setStatus] = useState<SaveState>({ kind: 'saved' })
  const [loadError, setLoadError] = useState<unknown>(null)
  /** Another try at a note that would not open. */
  const [attempt, setAttempt] = useState(0)
  /** Text of this note that never reached the folder. */
  const [left, setLeft] = useState<Draft | null>(null)
  /** The editor once the note is in it. */
  const [view, setView] = useState<EditorView | null>(null)
  const [seen, setSeen] = useState<Seen | null>(null)
  const [version, setVersion] = useState(0)
  const [dropping, setDropping] = useState(false)

  const name = noteBasename(path)
  const written = isMarkdown(path)
  const [modes] = useState(() => new Compartment())

  // The callbacks are read through a ref so the editor's lifecycle depends on
  // the note it edits and nothing else: a parent that re-renders with a new
  // function must not tear down a document with unsaved text in it.
  const now = {
    mode,
    onWikilink,
    onSaved,
    registerEditor,
    onOpenOutside,
    onFileAdded,
    onProblem,
  }
  const props = useRef(now)
  props.current = now

  const env = useMemo(
    () =>
      files &&
      noteEnvFor(path, {
        files,
        vaultId,
        follow: (target) => {
          if (/^(?:https?|mailto):/i.test(target)) window.open(target, '_blank', 'noopener')
          else props.current.onWikilink?.(target)
        },
        openOutside: (file) => props.current.onOpenOutside?.(file),
        onAdded: (file, size) => props.current.onFileAdded?.(file, size),
        onProblem: (message) => props.current.onProblem?.(message),
      }),
    [files, path, vaultId],
  )
  const lookOf = useMemo(
    () =>
      (next: NoteMode): Extension =>
        env && written
          ? noteMode(next, { env, title: name, pick: () => pickRef.current?.click() })
          : [],
    [env, written, name],
  )

  useEffect(() => () => void (env && forget(env)), [env])

  const nowAt = useRef({ path, lookOf })
  nowAt.current = { path, lookOf }
  const ready = env !== null
  useEffect(() => {
    if (!files || !ready || !hostRef.current) return
    const { path } = nowAt.current
    let disposed = false
    let loaded = false
    let autosave: NoteAutosave | null = null
    let scrolled = 0
    let telling: ReturnType<typeof setTimeout> | undefined
    const placeKey = () => `${vaultKey ?? ''}\n${nowAt.current.path}`

    // Closed until the note is in: what is typed before that would be written over by it.
    const lock = new Compartment()
    const language = new Compartment()
    const extensions = (open: boolean): Extension => [
      lock.of(open ? [] : EditorState.readOnly.of(true)),
      keymap.of([
        {
          key: 'Mod-s',
          run: () => {
            void autosave?.save()
            return true
          },
        },
      ]),
      modes.of(nowAt.current.lookOf(props.current.mode)),
      written ? markdownKeys : language.of([]),
      codeColours,
      commonKeys,
      always,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) autosave?.edited()
        if (!loaded || !written) return
        const next = seenIn(update.state)
        setSeen((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
        if (!update.docChanged) return
        clearTimeout(telling)
        telling = setTimeout(() => setVersion((n) => n + 1), 200)
      }),
    ]
    const editor = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({ doc: '', extensions: extensions(false) }),
    })
    if (!written)
      void LanguageDescription.matchFilename(languages, path)
        ?.load()
        .then((support) => {
          if (!disposed) editor.dispatch({ effects: language.reconfigure(support) })
        })

    const drafts = new NoteDrafts(vaultKey, path)
    draftsRef.current = drafts
    autosave = new NoteAutosave({
      files,
      path,
      drafts,
      host: {
        readText: () => editor.state.doc.toString(),
        // Undoing the first load would empty the note, and the autosave would write that
        // down. A later one can be undone: "Traer la otra" pressed by mistake is not
        // the end of what was typed.
        replaceText: (text) =>
          editor.dispatch({
            changes: { from: 0, to: editor.state.doc.length, insert: text },
            effects: topChanged.of(null),
            annotations: [Transaction.addToHistory.of(loaded), isolateHistory.of('full')],
          }),
      },
      onState: (next) => {
        if (!disposed) setStatus(next)
      },
      onSaved: (savedPath, contents) => props.current.onSaved?.(savedPath, contents),
    })
    autosaveRef.current = autosave
    const handle: EditorHandle = {
      path,
      flush: () => autosave.flush(),
      unsaved: () => autosave.unsaved(),
      keep: () => autosave.keep(),
      kept: () => drafts.kept,
      hold: () => autosave.hold(),
      release: (to) => {
        handle.path = to
        autosave.release(to)
      },
      check: () => void autosave.checkExternal(),
    }
    const unregister = props.current.registerEditor?.(handle)

    const scroller = scrollRef.current
    const onScroll = () => {
      scrolled = scroller?.scrollTop ?? 0
    }
    scroller?.addEventListener('scroll', onScroll, { passive: true })

    const start = () => {
      loaded = true
      if (written) setSeen(seenIn(editor.state))
      setView(editor)
    }
    void autosave.load().then(
      () => {
        if (disposed) return
        const text = editor.state.doc.toString()
        const place = placeOf(placeKey(), text, { extensions: extensions(true) })
        if (place) {
          editor.setState(place.state)
          // Its look may be another by now.
          editor.dispatch({
            effects: modes.reconfigure(nowAt.current.lookOf(props.current.mode)),
          })
        } else
          editor.dispatch({
            effects: lock.reconfigure([]),
            selection: EditorSelection.cursor(bodyFrom(editor.state)),
          })
        start()
        if (place && scroller) requestAnimationFrame(() => (scroller.scrollTop = place.scroll))
        const draft = drafts.latest()
        // It arrived after all: the page just did not stay to hear it.
        if (draft?.text === text) drafts.drop(draft.id)
        else setLeft(draft)
      },
      (error: unknown) => {
        if (disposed) return
        const draft = vaultErrorCode(error) === 'not_found' ? drafts.latest() : null
        if (!draft) return setLoadError(error ?? 'unknown')
        // The note is gone and this is what was being written in it.
        editor.dispatch({ effects: lock.reconfigure([]) })
        start()
        drafts.take(draft)
        autosave.recoverMissing(draft.text)
      },
    )

    // The disk under an open document is not ours alone. Poll its mtime (and
    // re-check on window focus, the moment a student returns from their other
    // editor). Clean reload when we hold no edits; a decision when we do.
    const interval = setInterval(() => void autosave.checkExternal(), EXTERNAL_POLL_MS)
    const onFocus = () => void autosave.checkExternal()
    window.addEventListener('focus', onFocus)

    return () => {
      disposed = true
      unregister?.()
      // Whatever is still unsaved is written before the view disappears. The
      // workspace awaits `flush()` first where it can warn; this is the net
      // under every path that unmounts without asking (route change, pane close).
      autosave.disposeAndFlush()
      clearInterval(interval)
      clearTimeout(telling)
      window.removeEventListener('focus', onFocus)
      scroller?.removeEventListener('scroll', onScroll)
      if (loaded) rememberPlace(placeKey(), editor, scrolled)
      editor.destroy()
      autosaveRef.current = null
      setLeft(null)
      setView(null)
      setSeen(null)
    }
    // The editor's whole lifecycle is keyed to the note it edits, whatever it is called.
  }, [files, ready, vaultKey, attempt, written, modes])

  useEffect(() => {
    if (view) view.dispatch({ effects: modes.reconfigure(lookOf(mode)) })
  }, [view, mode, modes, lookOf])

  const started = useRef(false)
  useEffect(() => {
    if (!view || !focusOn || started.current) return
    started.current = true
    if (focusOn === 'text') view.focus()
    else {
      const field = scrollRef.current?.querySelector<HTMLTextAreaElement>('textarea.note-title')
      field?.focus()
      field?.select()
    }
  }, [view, focusOn])

  if (!files || !env) {
    return (
      <p className="text-ink-muted p-6 text-sm">
        El editor necesita una carpeta en tu computadora. Elegila desde el inicio.
      </p>
    )
  }

  if (loadError) {
    const notText = vaultErrorCode(loadError) === 'not_text'
    return (
      <div className="p-6" role="alert">
        <p className="text-danger text-sm font-medium">No pudimos abrir esta nota.</p>
        <p className="text-ink-muted mt-1 mb-3 text-sm">{vaultErrorMessage(loadError)}</p>
        {notText && onOpenOutside ? (
          <BannerButton onClick={() => onOpenOutside(path)}>
            Abrir con otro programa
          </BannerButton>
        ) : (
          <BannerButton
            onClick={() => {
              setLoadError(null)
              setAttempt((n) => n + 1)
            }}
          >
            Reintentar
          </BannerButton>
        )}
      </div>
    )
  }

  const autosave = autosaveRef.current
  const said = seen?.properties.find((each) => each.key.toLowerCase() === 'title')?.value
  const title = typeof said === 'string' && said ? said : isUnnamed(name) ? '' : name
  const problem = !['saved', 'dirty', 'saving'].includes(status.kind)
  const attach = (list: FileList | null) => {
    if (view && list?.length) void attachTo(view, [...list])
  }

  /** The title is the file's name; what a file cannot be called stays in the note. */
  const rename = async (wanted: string): Promise<boolean> => {
    const next = fileNameFor(wanted)
    if (!view || !next || !onRename) return false
    const { doc } = view.state
    const property = setProperty(doc, 'title', next === wanted ? null : wanted)
    // A first line that says the title goes on saying it.
    const top = doc.sliceString(0, bodyFrom(view.state))
    const line = /(?:^|\n)#[ \t]+([^\n]+?)[ \t]*\n*$/.exec(top)
    const from = line ? line.index + line[0].indexOf(line[1]!) : 0
    const heading = line ? { from, to: from + line[1]!.length, insert: next } : null
    const changes = [property, heading].filter((each) => each !== null)
    if (changes.length > 0)
      view.dispatch({ changes, effects: topChanged.of(null), userEvent: HEAD_EDIT })
    return next === name || (await onRename(next))
  }

  const onDrag = (event: DragEvent, over: boolean) => {
    if (!event.dataTransfer.types.includes('Files') || mode === 'read' || !written) return
    event.preventDefault()
    const to = event.relatedTarget
    if (over || !(to instanceof Node && event.currentTarget.contains(to))) setDropping(over)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {status.kind === 'conflict' && (
        <div role="alert" className="note-notice">
          <span>Esta nota cambió en otro lado.</span>
          <BannerButton onClick={() => void autosave?.reload()}>Traer la otra</BannerButton>
          <BannerButton onClick={() => void autosave?.keepMine()}>
            Conservar la mía
          </BannerButton>
        </div>
      )}
      {status.kind === 'missing' && (
        <div role="alert" className="note-notice">
          <span>Esta nota se movió o se eliminó.</span>
          <BannerButton onClick={() => void autosave?.saveAsNew()}>
            Guardar como nueva
          </BannerButton>
          <BannerButton onClick={() => onClose?.()}>Cerrar</BannerButton>
        </div>
      )}
      {status.kind === 'error' && (
        <div role="alert" className="note-notice" data-tone="danger">
          <span>{status.message}</span>
          <BannerButton onClick={() => void autosave?.save()}>Reintentar</BannerButton>
        </div>
      )}
      {left && (
        <div role="alert" className="note-notice">
          <span>Quedó texto sin guardar en esta nota.</span>
          <BannerButton
            onClick={() => {
              setLeft(null)
              draftsRef.current?.take(left)
              autosave?.recover(left.text, left.mtimeMs)
            }}
          >
            Recuperarlo
          </BannerButton>
          <BannerButton
            onClick={() => {
              setLeft(null)
              draftsRef.current?.drop(left.id)
            }}
          >
            Descartarlo
          </BannerButton>
        </div>
      )}
      <div
        className="note"
        data-mode={written ? mode : 'source'}
        data-letter={written ? look.letter : 'mono'}
        data-size={look.size}
        data-width={written ? look.width : 'wide'}
        data-paper={look.paper}
        data-dropping={dropping || undefined}
        onDragEnter={(event) => onDrag(event, true)}
        onDragOver={(event) => onDrag(event, true)}
        onDragLeave={(event) => onDrag(event, false)}
        onDrop={(event) => {
          setDropping(false)
          // On the text itself the editor has already taken them, to the place they fell on.
          if (event.nativeEvent.defaultPrevented || mode === 'read' || !written) return
          event.preventDefault()
          attach(event.dataTransfer.files)
        }}
      >
        <div className="note-page">
          <div
            ref={scrollRef}
            className="note-scroll"
            onMouseDown={(event) => {
              // On the paper under the last line, one goes on writing.
              const below = event.target === event.currentTarget
              const sheet = (event.target as Element).classList.contains('note-sheet')
              if (!view || mode === 'read' || event.button !== 0 || !(below || sheet)) return
              if (event.clientY < view.contentDOM.getBoundingClientRect().bottom) return
              event.preventDefault()
              view.dispatch({ selection: { anchor: view.state.doc.length } })
              view.focus()
            }}
          >
            <div className="note-sheet">
              <NoteHead
                view={view}
                title={title}
                fixedTitle={written ? dayName(name) : path.split('/').at(-1)!}
                properties={seen?.properties ?? NONE}
                readOnly={mode === 'read' || !written}
                onTitle={onRename && rename}
              />
              <div ref={hostRef} className="note-text" data-testid="note-editor" />
            </div>
          </div>
          {written && view && seen && mode === 'write' ? (
            <FormatBar
              view={view}
              formats={seen.formats}
              onAttach={() => pickRef.current?.click()}
            />
          ) : null}
          <p
            className="note-state"
            aria-live="polite"
            data-state={problem ? 'problem' : status.kind}
            title={problem ? undefined : STATUS_LABEL[status.kind]}
          >
            <span>{STATUS_LABEL[status.kind]}</span>
          </p>
        </div>
        {written && view && side && onSide ? (
          <NoteSide
            tab={side}
            onTab={onSide}
            view={view}
            version={version}
            env={env}
            path={path}
            readOnly={mode === 'read'}
            onOpen={(to) => onOpen?.(to)}
            onAttach={() => pickRef.current?.click()}
            onStudy={onStudy}
          />
        ) : null}
        <input
          ref={pickRef}
          type="file"
          multiple
          hidden
          aria-label="Archivos para adjuntar"
          onChange={(event) => {
            attach(event.target.files)
            // The same one can be chosen again.
            event.target.value = ''
          }}
        />
      </div>
    </div>
  )
}

const NONE: readonly Property[] = []

function BannerButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <Button variant="secondary" size="sm" onClick={onClick}>
      {children}
    </Button>
  )
}
