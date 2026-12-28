import type { SupabaseClient } from '@supabase/supabase-js'

import { trashedAt } from '@/lib/files/trash'
import { supabase as defaultClient } from '@/lib/supabase'
import { isVaultErrorCode, VaultConflictError, VaultError } from '@/lib/vault/errors'
import { validateVaultPath } from '@/lib/vault/path-resolver'
import { decodeText, isTextName } from '@/lib/vault/text-file'
import type { VaultAccess, VaultEntry } from '@/lib/vault/vault-access'

/**
 * The notebook of an ACCOUNT: the same folder of Markdown, kept in Postgres.
 *
 * It answers what a folder answers, refusal by refusal, so the workspace over it is the
 * same one: a save names the version it read, nothing is written over something else,
 * and what is thrown away can come back. Each step is one function of the database
 * (`20261227000100_study_and_notes.sql`), so another device never sees half of one.
 *
 * One of these belongs to ONE student: whoever holds it (the index of the notes) keys
 * what it remembers by this object.
 */

const BUCKET = 'notes'
/** The bucket's own limit. */
export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024
/** PostgREST answers at most this many rows at once. */
const PAGE = 1000
const READ_AT_ONCE = 100
/** Reading the notebook asks for one folder after another; they are all in one answer. */
const LISTING_LIVES_MS = 2000

const SERVED_AS = /^(image|audio|video)\/[\w.+-]+$|^application\/pdf$/

interface Row {
  path: string
  kind: 'dir' | 'note' | 'file'
  size_bytes: number
  modified_ms: number
}

interface NoteRow {
  path: string
  kind: Row['kind']
  contents: string | null
  modified_ms: number
}

const CONFLICTS = new Set([
  'already_exists',
  'destination_exists',
  'conflict_changed',
  'conflict_missing',
])

/** What the database said, as the refusal a folder would have given. */
function refusal(error: { message: string; code?: string }, path: string): VaultError {
  const { message, code } = error
  if (isVaultErrorCode(message)) {
    return CONFLICTS.has(message)
      ? new VaultConflictError(
          path,
          'refused',
          message as ConstructorParameters<typeof VaultConflictError>[2],
        )
      : new VaultError(message)
  }
  // An expired session, or none.
  if (code === 'PGRST301' || code === 'PGRST303' || code === '42501')
    return new VaultError('unauthorized', 'not signed in')
  if (/failed to fetch|fetch failed|load failed|networkerror/i.test(message))
    return new VaultError('unavailable', 'no answer')
  return new VaultError('io_error', 'the operation failed')
}

const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function createCloudFiles(
  userId: string,
  supabase: SupabaseClient = defaultClient,
): VaultAccess {
  /** A path the student typed, judged by the rules of a folder. */
  const clean = (relative: string): string => {
    const verdict = validateVaultPath(relative)
    if (!verdict.ok) throw new VaultError(verdict.code, verdict.reason)
    return verdict.segments.join('/')
  }

  const followers = new Set<() => void>()
  let listing: { at: number; byFolder: Promise<Map<string, VaultEntry[]>> } | null = null

  async function readListing(): Promise<Map<string, VaultEntry[]>> {
    const folders = new Map<string, VaultEntry[]>([['', []]])
    const rows: Row[] = []
    for (;;) {
      const { data, error } = await supabase
        .from('user_files')
        .select('path, kind, size_bytes, modified_ms')
        // Campus's own folder is not one of the student's.
        .neq('path', '.campus')
        .not('path', 'like', '.campus/%')
        .order('path')
        .range(rows.length, rows.length + PAGE - 1)
      if (error) throw refusal(error, '')
      rows.push(...(data as Row[]))
      if (data.length < PAGE) break
    }
    for (const row of rows) if (row.kind === 'dir') folders.set(row.path, [])
    for (const row of rows) {
      folders.get(parentOf(row.path))?.push({
        name: nameOf(row.path),
        kind: row.kind === 'dir' ? 'dir' : 'file',
        mtimeMs: row.modified_ms,
        size: row.size_bytes,
      })
    }
    for (const entries of folders.values())
      entries.sort((a, b) =>
        a.kind === b.kind ? a.name.localeCompare(b.name, 'es') : a.kind === 'dir' ? -1 : 1,
      )
    return folders
  }

  function folders() {
    const now = Date.now()
    if (!listing || now - listing.at > LISTING_LIVES_MS) {
      const byFolder = readListing()
      const mine = { at: now, byFolder }
      listing = mine
      // A failure is not an answer to keep.
      byFolder.catch(() => {
        if (listing === mine) listing = null
      })
    }
    return listing.byFolder
  }

  /** Every step that changes the notebook goes through here: the listing is old after it. */
  async function step<T>(name: string, args: Record<string, unknown>, path: string) {
    listing = null
    const { data, error } = await supabase.rpc(name, args)
    listing = null
    if (error) throw refusal(error, path)
    for (const tell of followers) tell()
    return data as T
  }

  /** Notes asked for at the same time are one request. */
  let asked: Map<string, ((row: NoteRow | null, error?: VaultError) => void)[]> | null = null
  function noteRow(path: string): Promise<NoteRow> {
    return new Promise((resolve, reject) => {
      if (!asked) {
        asked = new Map()
        setTimeout(() => void answer(), 0)
      }
      const waiting = asked.get(path) ?? []
      waiting.push((row, error) =>
        row ? resolve(row) : reject(error ?? new VaultError('not_found', 'not found')),
      )
      asked.set(path, waiting)
    })
  }
  async function answer() {
    const batch = asked!
    asked = null
    const paths = [...batch.keys()]
    for (let from = 0; from < paths.length; from += READ_AT_ONCE) {
      const some = paths.slice(from, from + READ_AT_ONCE)
      const { data, error } = await supabase.rpc('files_read_notes', { p_paths: some })
      const rows = new Map(((data ?? []) as NoteRow[]).map((row) => [row.path, row]))
      for (const path of some)
        for (const tell of batch.get(path)!)
          tell(rows.get(path) ?? null, error ? refusal(error, path) : undefined)
    }
  }

  const writeNote = async (path: string, contents: string, expected: number | null) => ({
    mtimeMs: await step<number>(
      'files_write_note',
      { p_path: path, p_contents: contents, p_expected: expected },
      path,
    ),
  })

  return {
    onChange: (tell) => {
      followers.add(tell)
      return () => followers.delete(tell)
    },

    readNote: async (relative) => {
      const path = clean(relative)
      if (!isTextName(path)) throw new VaultError('not_text', 'not a text file')
      const row = await noteRow(path)
      if (row.kind === 'dir') throw new VaultError('not_found', 'not found')
      if (row.contents === null) throw new VaultError('not_text', 'not a text file')
      return { contents: row.contents, mtimeMs: row.modified_ms }
    },

    writeNote: async (relative, contents, expected) => {
      const path = clean(relative)
      // Postgres cannot hold a NUL, and a note never has one.
      if (!isTextName(path) || contents.includes('\0'))
        throw new VaultError('not_text', 'not a text file')
      return writeNote(path, contents, expected)
    },

    listDir: async (relative) => {
      const entries = (await folders()).get(relative === '' ? '' : clean(relative))
      if (!entries) throw new VaultError('not_found', 'not found')
      return entries
    },

    mkdir: async (relative) => {
      const path = clean(relative)
      return step('files_mkdir', { p_path: path }, path)
    },

    rename: async (from, to) => {
      const target = clean(to)
      return step('files_rename', { p_from: clean(from), p_to: target }, target)
    },

    trash: async (relative) => {
      const path = clean(relative)
      const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
      return {
        trashedTo: await step<string>(
          'files_trash',
          { p_path: path, p_name: `${unique}-${nameOf(path)}` },
          path,
        ),
      }
    },

    trashed: async () => {
      const things: { path: string; kind: Row['kind']; trashed_from: string }[] = []
      for (;;) {
        const { data, error } = await supabase
          .from('user_files')
          .select('path, kind, trashed_from')
          .not('trashed_from', 'is', null)
          .order('path')
          .range(things.length, things.length + PAGE - 1)
        if (error) throw refusal(error, '')
        things.push(...(data as typeof things))
        if (data.length < PAGE) break
      }
      return things.map(({ path, kind, trashed_from }) => ({
        place: path,
        from: trashed_from,
        kind: kind === 'dir' ? 'dir' : 'file',
        at: trashedAt(path),
      }))
    },

    readFile: async (relative) => {
      const path = clean(relative)
      const { data, error } = await supabase
        .from('user_files')
        .select('kind, contents, storage_path, mime_type')
        .eq('path', path)
        .maybeSingle()
      if (error) throw refusal(error, path)
      const row = data as {
        kind: Row['kind']
        contents: string | null
        storage_path: string | null
        mime_type: string | null
      } | null
      if (!row || row.kind === 'dir') throw new VaultError('not_found', 'not found')
      if (row.storage_path === null) return new Blob([row.contents ?? ''])
      const kept = await supabase.storage.from(BUCKET).download(row.storage_path)
      if (kept.error) throw refusal(kept.error, path)
      return new Blob([kept.data], { type: row.mime_type ?? '' })
    },

    addFile: async (relative, bytes) => {
      const path = clean(relative)
      if (bytes.size > ATTACHMENT_MAX_BYTES) throw new VaultError('too_large', 'over 20 MB')
      // What reads as a note is one, as in a folder.
      const text = isTextName(path)
        ? decodeText(new Uint8Array(await bytes.arrayBuffer()))
        : null
      if (text !== null) {
        await writeNote(path, text, null)
        return
      }
      const type = SERVED_AS.test(bytes.type) ? bytes.type : 'application/octet-stream'
      const place = `${userId}/${crypto.randomUUID()}`
      const { error } = await supabase.storage
        .from(BUCKET)
        // The bucket judges the type the bytes themselves say.
        .upload(place, new Blob([bytes], { type }), { contentType: type, upsert: false })
      if (error) throw refusal(error, path)
      try {
        await step(
          'files_add',
          { p_path: path, p_storage_path: place, p_mime: type, p_size: bytes.size },
          path,
        )
      } catch (cause) {
        // Refused: nothing points at it, so it does not stay.
        await supabase.storage.from(BUCKET).remove([place])
        throw cause
      }
    },

    stat: async (relative) => {
      const path = clean(relative)
      const { data, error } = await supabase
        .from('user_files')
        .select('path, kind, size_bytes, modified_ms')
        .eq('path', path)
        .maybeSingle()
      if (error) throw refusal(error, path)
      const row = data as Row | null
      return (
        row && {
          kind: row.kind === 'dir' ? 'dir' : 'file',
          mtimeMs: row.modified_ms,
          size: row.size_bytes,
        }
      )
    },
  }
}

/**
 * Takes away what the student uploaded: attachments of notes and material. The rows go
 * with the account; the objects do not, so this comes first and can be asked again.
 */
export async function removeUploads(supabase: SupabaseClient): Promise<string | null> {
  for (const [bucket, table] of [
    [BUCKET, 'user_files'],
    ['materials', 'resources'],
  ] as const) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from(table)
        .select('storage_path')
        .not('storage_path', 'is', null)
        .order('storage_path')
        .range(from, from + PAGE - 1)
      if (error) return error.message
      const places = (data as { storage_path: string }[]).map((row) => row.storage_path)
      if (places.length > 0) {
        const gone = await supabase.storage.from(bucket).remove(places)
        if (gone.error) return gone.error.message
      }
      if (places.length < PAGE) break
    }
  }
  return null
}
