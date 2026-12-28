import type { FilesAccess } from '@/lib/files/context'
import { VaultError } from '@/lib/vault/errors'
import { vaultErrorMessage } from '@/lib/vault/error-messages'

import type { NoteDrafts } from './drafts'
import { NoteText } from './note-text'

/**
 * Autosave for one open note: a small state machine with ONE rule above all
 * others — the footer says `Guardado` only when the text in the editor is the
 * text on disk.
 *
 *   edit → debounce → writeNote(text, knownMtime) → stat → new mtime
 *
 * What the previous loop got wrong, and what this does instead:
 *
 * - It cleared its "dirty" flag when a write FINISHED, not by comparing what
 *   had been written with what is in the editor now. Anything typed while the
 *   write was in the air was marked saved and never written. Here, "saved"
 *   means `editor text === baseline`, where the baseline is the exact text of
 *   the last successful write (or load). Dirtiness is derived, never tracked.
 * - Saves could overlap, so the second presented a stale mtime and the server
 *   correctly reported a conflict nobody had caused. Here there is ONE save
 *   loop at a time; edits that arrive during it are written by the same loop.
 * - Loading an external change counted as an edit and rewrote the file. Here
 *   the baseline is set to the loaded text first, so the reload is not dirty.
 * - It compared the editor's text with the file's. They are not the same string
 *   (line endings, a byte-order mark), so opening was enough to rewrite the file.
 *   The comparison is in the editor's terms and the file keeps its shape
 *   (`note-text.ts`).
 * - A save that failed waited for the next keystroke, and a reload lost it. It is
 *   tried again by itself, and until it works the text is a draft (`drafts.ts`).
 *
 * The write itself is VAULT-003's conflict check (mtime compared on the
 * privileged side, atomic rename). This class only decides WHEN to write and
 * WHAT to tell the student; it never weakens that check.
 *
 * Framework-free on purpose: the editor (CodeMirror) is a `host`, so every rule
 * is testable without a DOM.
 */

export type SaveState =
  | { kind: 'saved' }
  | { kind: 'dirty' }
  | { kind: 'saving' }
  | { kind: 'error'; message: string }
  /** The file changed on disk AND we hold unsaved edits. The student decides. */
  | { kind: 'conflict' }
  /** The file is gone or was moved while we hold the only copy of the text. */
  | { kind: 'missing' }

export interface AutosaveHost {
  /** The text in the editor right now. */
  readText(): string
  /** Swap the editor's whole text. The host may report it as a document change. */
  replaceText(text: string): void
}

export interface AutosaveOptions {
  files: FilesAccess
  path: string
  host: AutosaveHost
  onState(state: SaveState): void
  /** After a successful write, so the knowledge index stays incremental. */
  onSaved?(path: string, contents: string): void
  /** Where text that could not be saved waits. */
  drafts?: NoteDrafts
  debounceMs?: number
}

export const AUTOSAVE_MS = 800

export class NoteAutosave {
  state: SaveState = { kind: 'saved' }

  private readonly files: FilesAccess
  private path: string
  private host: AutosaveHost
  private readonly emit: (state: SaveState) => void
  private readonly onSaved?: (path: string, contents: string) => void
  private readonly debounceMs: number

  private readonly drafts?: NoteDrafts

  /** The file as last loaded or written: what it says and how it is written. */
  private disk = new NoteText('')
  /** The text of `disk` as the editor holds it; null when the file is known to be gone. */
  private baseline: string | null = ''
  /** The mtime our next write must present. */
  private mtime = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight: Promise<void> | null = null
  private disposed = false
  /** Its file is being given another name: nothing is written or asked until it is told. */
  private held = false

  constructor(options: AutosaveOptions) {
    this.files = options.files
    this.path = options.path
    this.host = options.host
    this.emit = options.onState
    this.onSaved = options.onSaved
    this.drafts = options.drafts
    this.debounceMs = options.debounceMs ?? AUTOSAVE_MS
  }

  /** Does the editor hold text the disk does not? The question every leave-gate asks. */
  unsaved(): boolean {
    return this.host.readText() !== this.baseline
  }

  /** Read the note into the editor. Rejects if it cannot be read. */
  async load(): Promise<void> {
    const note = await this.files.readNote(this.path)
    if (this.disposed) return
    this.adopt(note.contents, note.mtimeMs)
  }

  /** The editor's document changed (typing, paste, undo — not our own reload). */
  edited(): void {
    if (this.disposed) return
    if (this.blocked()) {
      // Nothing is written until the student decides, but nothing is lost either.
      this.schedule(() => this.keep())
      return
    }
    if (!this.unsaved()) {
      // Undone back to what is on disk: nothing to write.
      this.clearTimer()
      this.drafts?.drop()
      if (!this.inFlight) this.set({ kind: 'saved' })
      return
    }
    // A problem stays said until a save works, or it would blink at every key.
    if (!this.inFlight && this.state.kind !== 'error') this.set({ kind: 'dirty' })
    this.schedule()
  }

  /** Write now. Safe to call at any time: calls during a save join the same loop. */
  save(): Promise<void> {
    this.clearTimer()
    if (this.inFlight) return this.inFlight
    if (this.held) return Promise.resolve()
    this.inFlight = this.run().finally(() => {
      this.inFlight = null
    })
    return this.inFlight
  }

  /**
   * Resolve once everything typed so far is on disk — or has definitively
   * failed. Callers that are about to destroy the editor (closing a tab,
   * switching notes) await this and then ask `unsaved()`.
   */
  async flush(): Promise<void> {
    this.clearTimer()
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await this.save()
      if (!this.unsaved()) return
      // A failed save is not retried here: asking a broken server five times
      // in a row only delays telling the student.
      if (this.state.kind === 'error' || this.blocked()) return
    }
  }

  /**
   * For unmount: the editor is about to disappear, so capture its text NOW and
   * save that. Fire-and-forget by necessity; callers that must know the outcome
   * use `flush()` first.
   */
  disposeAndFlush(): void {
    const text = this.host.readText()
    this.clearTimer()
    if (text !== this.baseline) {
      this.host = { readText: () => text, replaceText: () => {} }
      this.keep()
      if (!this.blocked()) void this.save()
    }
    this.disposed = true
  }

  /** Stop writing: the file is about to move. Resolves when nothing is in the air. */
  async hold(): Promise<void> {
    this.held = true
    this.clearTimer()
    await this.inFlight
  }

  /** The file is at `path` now. What was typed meanwhile goes there. */
  release(path: string): void {
    this.path = path
    this.drafts?.moveTo(path)
    this.held = false
    if (!this.disposed && this.unsaved()) this.edited()
  }

  dispose(): void {
    this.disposed = true
    this.clearTimer()
  }

  /** Put what is not on disk where a reload does not take it away. */
  keep(): void {
    if (this.unsaved()) this.drafts?.keep(this.host.readText(), this.mtime)
  }

  /**
   * Bring back text that was left unsaved. Over the version it was written on, it is an
   * edit like any other; if the file moved on since, the student decides.
   */
  recover(text: string, mtimeMs: number): void {
    this.host.replaceText(text)
    if (!this.unsaved()) return
    if (mtimeMs === this.mtime) {
      this.edited()
      return
    }
    this.clearTimer()
    this.keep()
    this.set({ kind: 'conflict' })
  }

  /** The same, when the note it belonged to is not there any more. */
  recoverMissing(text: string): void {
    this.host.replaceText(text)
    this.fail(new VaultError('not_found'))
  }

  /**
   * The disk may have changed underneath an open note (git, Syncthing, the
   * student's other editor). Called on a poll and on window focus.
   */
  async checkExternal(): Promise<void> {
    if (this.disposed || this.inFlight || this.held || this.blocked()) return
    // The server may be back: what is waiting goes first, and saves for itself.
    if (this.state.kind === 'error' && this.unsaved()) return this.save()
    try {
      const fresh = await this.files.stat(this.path)
      if (this.disposed || this.inFlight || this.held) return
      if (!fresh) {
        this.fail(new VaultError('not_found'))
        return
      }
      if (fresh.mtimeMs === this.mtime) {
        // A problem that was not about unsaved text, and is over.
        if (this.state.kind === 'error') this.set({ kind: 'saved' })
        return
      }

      const before = this.host.readText()
      const dirty = this.unsaved()
      const note = await this.files.readNote(this.path)
      if (this.disposed || this.inFlight || this.held) return
      // Touched, not changed (a sync, a backup): there is nothing to decide.
      if (note.contents === this.disk.file) {
        this.mtime = note.mtimeMs
        return
      }
      if (dirty) {
        this.conflict()
        return
      }
      // Typed while we were reading: replacing the text now would eat it.
      if (this.host.readText() !== before) {
        this.conflict()
        return
      }
      this.adopt(note.contents, note.mtimeMs)
    } catch (error) {
      // Deletion can race the reload after a successful stat. Preserve the
      // buffer and require explicit recovery, just as for a missing stat.
      if (
        !this.inFlight &&
        !this.held &&
        error instanceof VaultError &&
        error.code === 'not_found'
      ) {
        this.fail(error)
      }
      // Other transient failures are retried by the next poll.
    }
  }

  /** "Traer la otra": drop my text, show the disk's. */
  async reload(): Promise<void> {
    try {
      const note = await this.files.readNote(this.path)
      if (this.disposed) return
      this.adopt(note.contents, note.mtimeMs)
      this.drafts?.drop()
    } catch (error) {
      this.fail(error)
    }
  }

  /** "Conservar la mía": adopt the disk's mtime as the base so MY text wins. */
  async keepMine(): Promise<void> {
    try {
      const fresh = await this.files.stat(this.path)
      if (!fresh) {
        this.set({ kind: 'missing' })
        return
      }
      this.mtime = fresh.mtimeMs
      // What is on disk is somebody else's now, even if mine is back to what I first read.
      this.baseline = null
      this.set({ kind: 'dirty' })
      await this.save()
    } catch (error) {
      this.fail(error)
    }
  }

  /** "Guardar como nueva": the file is gone, so write the editor text as a new file. */
  async saveAsNew(): Promise<void> {
    try {
      const text = this.host.readText()
      this.set({ kind: 'saving' })
      await this.write(text, null)
      this.afterWrite()
    } catch (error) {
      this.fail(error)
    }
  }

  // ---------------------------------------------------------------- internals

  private blocked(): boolean {
    return this.state.kind === 'conflict' || this.state.kind === 'missing'
  }

  private async run(): Promise<void> {
    // A retry that fails again says nothing new.
    const quiet = this.state.kind === 'error'
    // One loop. Whatever is typed while a write is in the air is picked up by
    // the next lap, so there is never a second, overlapping save.
    for (;;) {
      if (this.disposed && this.host.readText() === this.baseline) return
      if (this.blocked()) return
      const text = this.host.readText()
      if (text === this.baseline) {
        this.set({ kind: 'saved' })
        return
      }
      if (!quiet) this.set({ kind: 'saving' })
      try {
        await this.write(text, this.mtime)
      } catch (error) {
        const same = await this.sameFile(error, text)
        if (same === 'untouched') continue
        if (same === null) {
          this.fail(error)
          return
        }
      }
      if (this.host.readText() === this.baseline) {
        this.set({ kind: 'saved' })
        return
      }
    }
  }

  /** One write, in the file's own shape. */
  private async write(text: string, expected: number | null): Promise<void> {
    const file = this.disk.rewritten(text)
    const written = await this.files.writeNote(this.path, file, expected)
    // The mtime of the write itself. Asking for it afterwards could bring somebody
    // else's change, and the next save would go over it without a word.
    const mtimeMs = written?.mtimeMs ?? (await this.files.stat(this.path))?.mtimeMs
    this.wrote(text, file, mtimeMs ?? this.mtime)
  }

  private wrote(text: string, file: string, mtimeMs: number): void {
    this.mtime = mtimeMs
    this.disk = new NoteText(file)
    this.baseline = text
    this.drafts?.drop()
    this.onSaved?.(this.path, file)
  }

  /**
   * "It changed on disk" by its date, but perhaps not in what it says: our own write
   * whose answer was lost, or a program that only touched it. Null is a real conflict.
   */
  private async sameFile(error: unknown, text: string): Promise<'ours' | 'untouched' | null> {
    if (!(error instanceof VaultError) || error.code !== 'conflict_changed') return null
    try {
      const note = await this.files.readNote(this.path)
      // Moving on is what lets the loop try again: the same date would only turn in circles.
      if (note.mtimeMs === this.mtime) return null
      if (note.contents === this.disk.rewritten(text)) {
        this.wrote(text, note.contents, note.mtimeMs)
        return 'ours'
      }
      if (note.contents !== this.disk.file) return null
      this.mtime = note.mtimeMs
      return 'untouched'
    } catch {
      return null
    }
  }

  private afterWrite(): void {
    if (this.unsaved()) {
      this.set({ kind: 'dirty' })
      this.schedule()
    } else {
      this.set({ kind: 'saved' })
    }
  }

  /** Make `contents` the truth: the baseline FIRST, so showing it is not an edit. */
  private adopt(contents: string, mtimeMs: number): void {
    this.clearTimer()
    this.disk = new NoteText(contents)
    this.baseline = this.disk.text
    this.mtime = mtimeMs
    if (this.host.readText() !== this.baseline) this.host.replaceText(this.baseline)
    // Whatever the editor made of it is what it was given: from here on, only a person
    // can make them differ.
    this.baseline = this.host.readText()
    this.clearTimer()
    this.set({ kind: 'saved' })
  }

  private conflict(): void {
    this.clearTimer()
    this.keep()
    this.set({ kind: 'conflict' })
  }

  private fail(error: unknown): void {
    this.keep()
    if (this.disposed) return
    const code = error instanceof VaultError ? error.code : null
    if (code === 'conflict_missing' || code === 'not_found') {
      this.clearTimer()
      this.baseline = null
      this.keep()
      this.set({ kind: 'missing' })
    } else if (code === 'conflict_changed' || code === 'already_exists') {
      // Not an error to retry: the student has two versions of their own work,
      // and retrying would just be refused again.
      this.conflict()
    } else {
      this.set({ kind: 'error', message: vaultErrorMessage(error) })
    }
  }

  private set(state: SaveState): void {
    this.state = state
    if (!this.disposed) this.emit(state)
  }

  private schedule(what: () => unknown = () => this.save()): void {
    this.clearTimer()
    this.timer = setTimeout(() => void what(), this.debounceMs)
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
