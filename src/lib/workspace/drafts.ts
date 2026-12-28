/**
 * Text that could not reach the folder, kept in this browser until it does.
 *
 * Not a second copy of the notes: a draft exists only while a save has failed, or
 * while the page is closing on top of one, and goes away with the save that works.
 * It is offered back when the note is opened; it never replaces anything by itself.
 *
 * Each editor writes under its own id, so two windows with the same note do not
 * erase each other's.
 */

const PREFIX = 'campus.draft.v1:'
const SEPARATOR = '\n'

export interface Draft {
  id: string
  /** In the editor's terms (`note-text.ts`). */
  text: string
  /** The version of the file it was written over. */
  mtimeMs: number
  at: number
}

const prefixOf = (vaultKey: string, path: string) =>
  PREFIX + vaultKey + SEPARATOR + path + SEPARATOR

/** Every stored key under `prefix`. Storage can be missing or refused: then, none. */
function keysUnder(prefix: string): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
      (key): key is string => key?.startsWith(prefix) === true,
    )
  } catch {
    return []
  }
}

function read(key: string): Omit<Draft, 'id'> | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Draft> | null
    return typeof kept?.text === 'string' &&
      typeof kept.mtimeMs === 'number' &&
      typeof kept.at === 'number'
      ? { text: kept.text, mtimeMs: kept.mtimeMs, at: kept.at }
      : null
  } catch {
    return null
  }
}

function move(from: string, to: string) {
  try {
    const kept = localStorage.getItem(from)
    if (kept === null) return
    localStorage.setItem(to, kept)
    localStorage.removeItem(from)
  } catch {
    // It stays where it was.
  }
}

/** The drafts of one note, as one editor sees them. Without a vault nothing is kept. */
export class NoteDrafts {
  private id = Math.random().toString(36).slice(2, 10)
  private prefix: string | null
  private readonly vaultKey: string | null
  /** This editor's text is safe in this browser. */
  kept = false

  constructor(vaultKey: string | null, path: string) {
    this.vaultKey = vaultKey
    this.prefix = vaultKey === null ? null : prefixOf(vaultKey, path)
  }

  /** The note has another name (`moveDrafts` takes along what was already kept). */
  moveTo(path: string): void {
    if (this.vaultKey !== null) this.prefix = prefixOf(this.vaultKey, path)
  }

  /** The last one that was left, by this window or another. */
  latest(): Draft | null {
    if (this.prefix === null) return null
    let latest: Draft | null = null
    for (const key of keysUnder(this.prefix)) {
      const kept = read(key)
      if (kept && kept.at > (latest?.at ?? -1)) {
        latest = { id: key.slice(this.prefix.length), ...kept }
      }
    }
    return latest
  }

  keep(text: string, mtimeMs: number): void {
    if (this.prefix === null) return
    try {
      const draft = JSON.stringify({ text, mtimeMs, at: Date.now() })
      localStorage.setItem(this.prefix + this.id, draft)
      this.kept = true
    } catch {
      // No room, or no storage. What was kept before is older than what there is now.
      this.kept = false
    }
  }

  /**
   * From now on this one is this editor's: the save that works takes it away. What this
   * editor had already kept stays, to be offered later: it may be newer.
   */
  take(draft: Draft): void {
    this.id = draft.id
    this.kept = true
  }

  drop(id: string = this.id): void {
    if (id === this.id) this.kept = false
    if (this.prefix === null) return
    try {
      localStorage.removeItem(this.prefix + id)
    } catch {
      // Nothing was kept either.
    }
  }
}

/** A note or a folder changed name: what was left unsaved goes with it. */
export function moveDrafts(vaultKey: string | null, from: string, to: string): void {
  if (vaultKey === null) return
  const vault = PREFIX + vaultKey + SEPARATOR
  for (const end of [SEPARATOR, '/']) {
    for (const key of keysUnder(vault + from + end)) {
      move(key, vault + to + key.slice(vault.length + from.length))
    }
  }
}

/** The whole folder is somewhere else now. */
export function moveVaultDrafts(from: string, to: string): void {
  const old = PREFIX + from + SEPARATOR
  for (const key of keysUnder(old)) move(key, PREFIX + to + SEPARATOR + key.slice(old.length))
}

/** What was here is gone for good, with everything in it. */
export function forgetVaultDrafts(vaultKey: string): void {
  for (const key of keysUnder(PREFIX + vaultKey + SEPARATOR)) {
    try {
      localStorage.removeItem(key)
    } catch {
      // Nothing was kept either.
    }
  }
}
