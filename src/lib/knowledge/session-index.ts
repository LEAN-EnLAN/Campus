import type { FilesAccess } from '@/lib/files/context'
import { mapLimit } from '@/lib/map-limit'

import { VaultIndex } from './vault-index'

/**
 * ONE note index per session, per vault — shared by the workspace and by global
 * search, and never scanned twice.
 *
 * The index is derived and rebuildable (canonical truth stays in the files), but
 * rebuilding it means a request per note. The workspace used to do that, serially,
 * on every visit to /vault, and global search had no index at all. Now:
 *
 * - The index is keyed by the files capability, so every consumer in a session
 *   gets the same object, and a different vault never sees it.
 * - A sync lists the folders (one request each) and reads only the notes that
 *   are new or whose mtime moved. Re-entering /vault with nothing changed
 *   issues no per-note request at all.
 * - Reads run with bounded concurrency, not one at a time.
 */

const sessions = new WeakMap<FilesAccess, SessionIndex>()

const LIST_CONCURRENCY = 8
const READ_CONCURRENCY = 8

export interface FolderFile {
  readonly size: number
  readonly mtimeMs: number
}

export class SessionIndex {
  readonly index = new VaultIndex()
  /** The mtime each indexed note had when we last read it. */
  readonly mtimes = new Map<string, number>()
  /** What is in the folder and is not a note: what can be shown in one. */
  files: ReadonlyMap<string, FolderFile> = new Map()
  built = false
  running: Promise<boolean> | null = null

  /** The vault moved `from` to `to` (a note or a folder): carry the mtimes along. */
  renamed(from: string, to: string): void {
    for (const times of [this.mtimes, this.touched])
      for (const [path, time] of [...times]) {
        if (path === from || path.startsWith(from + '/')) {
          times.delete(path)
          times.set(to + path.slice(from.length), time)
        }
      }
    this.files = new Map(
      [...this.files].map(([path, file]) => [
        path === from || path.startsWith(from + '/') ? to + path.slice(from.length) : path,
        file,
      ]),
    )
  }

  /**
   * When notes were last written, for the order of the recent ones. Apart from `mtimes`:
   * those say which version was read, and must be the disk's own.
   */
  readonly touched = new Map<string, number>()
  wrote(path: string): void {
    this.touched.set(path, Date.now())
  }
  written(path: string): number {
    return Math.max(this.touched.get(path) ?? 0, this.mtimes.get(path) ?? 0)
  }

  /** One that was just put in the folder, before the next look at it. */
  added(path: string, file: FolderFile): void {
    this.files = new Map(this.files).set(path, file)
  }

  /** The vault trashed `path` (a note or a folder). */
  removed(path: string): void {
    for (const known of [...this.mtimes.keys()]) {
      if (known === path || known.startsWith(path + '/')) this.mtimes.delete(known)
    }
    this.files = new Map(
      [...this.files].filter(([known]) => known !== path && !known.startsWith(path + '/')),
    )
  }
}

export function sessionFor(files: FilesAccess): SessionIndex {
  let session = sessions.get(files)
  if (!session) {
    session = new SessionIndex()
    sessions.set(files, session)
  }
  return session
}

/** Build the index the first time it is needed; free afterwards. */
export function ensureSessionIndex(files: FilesAccess): Promise<void> {
  const session = sessionFor(files)
  if (session.built) return Promise.resolve()
  return syncSessionIndex(files, session).then(() => undefined)
}

/**
 * Bring the index up to date with the disk, and say if anything was different.
 * Concurrent callers share one run.
 * `session` is only for tests that hand in a capability wrapper.
 */
export function syncSessionIndex(
  files: FilesAccess,
  session: SessionIndex = sessionFor(files),
): Promise<boolean> {
  session.running ??= run(files, session).finally(() => {
    session.running = null
  })
  return session.running
}

async function run(files: FilesAccess, session: SessionIndex): Promise<boolean> {
  let changed = false
  const seen = new Set<string>()
  const unlistable: string[] = []
  const stale: string[] = []
  const others = new Map<string, FolderFile>()

  // Breadth-first over folders, a level at a time. Only .md files are read; of the
  // others, that they are there.
  let level = ['']
  while (level.length > 0) {
    const nextLevel: string[] = []
    await mapLimit(level, LIST_CONCURRENCY, async (dir) => {
      let entries
      try {
        entries = await files.listDir(dir)
      } catch {
        // Keep what we knew about a folder we could not read this time.
        unlistable.push(dir)
        return
      }
      for (const entry of entries) {
        const path = dir === '' ? entry.name : `${dir}/${entry.name}`
        if (entry.kind === 'dir') nextLevel.push(path)
        else if (entry.name.endsWith('.md')) {
          seen.add(path)
          if (session.mtimes.get(path) !== entry.mtimeMs) stale.push(path)
        } else if (!entry.name.startsWith('.'))
          others.set(path, { size: entry.size, mtimeMs: entry.mtimeMs })
      }
    })
    level = nextLevel
  }

  const unread = (path: string) =>
    unlistable.some((dir) => dir === '' || path.startsWith(dir + '/'))
  for (const [path, file] of session.files) if (unread(path)) others.set(path, file)
  if (
    others.size !== session.files.size ||
    [...others].some(([path, file]) => session.files.get(path)?.mtimeMs !== file.mtimeMs)
  )
    changed = true
  session.files = others

  // Notes that were indexed and are no longer listed have gone (unless their
  // folder simply could not be read).
  for (const note of session.index.notes()) {
    if (seen.has(note.path)) continue
    if (unread(note.path)) continue
    session.index.remove(note.path)
    session.mtimes.delete(note.path)
    changed = true
  }

  await mapLimit(stale, READ_CONCURRENCY, async (path) => {
    try {
      const note = await files.readNote(path)
      session.index.upsert(path, note.contents)
      session.mtimes.set(path, note.mtimeMs)
      changed = true
    } catch {
      // A file that vanished mid-scan is the next sync's problem, not this one's.
    }
  })

  session.built = true
  return changed
}
