import { walkFiles } from '@/lib/files/walk'
import { mapLimit } from '@/lib/map-limit'
import { VaultConflictError } from '@/lib/vault/errors'
import { isTextName } from '@/lib/vault/text-file'
import type { VaultAccess } from '@/lib/vault/vault-access'

/**
 * The account's notebook inside the local copy: same folders, same files, under
 * `Notas/`. One way, like the rest of the copy, and with one more promise because these
 * are things people write: what somebody changed in the folder is moved to the folder's
 * own trash before it is replaced, never written over.
 */

export const NOTES_FOLDER = 'Notas'
/** What was copied last time, so an unchanged notebook costs two listings. */
const RECORD = '.campus/copia-de-notas.json'
const AT_ONCE = 8

interface CopyRecord {
  /** The version in the account, and the version that writing it left in the folder. */
  files: Record<string, { from: number; at: number }>
  dirs: string[]
}

async function readRecord(to: VaultAccess): Promise<{ record: CopyRecord; at: number | null }> {
  const none: CopyRecord = { files: {}, dirs: [] }
  if (!(await to.stat(RECORD))) return { record: none, at: null }
  const { contents, mtimeMs } = await to.readNote(RECORD)
  try {
    const read = JSON.parse(contents) as Partial<CopyRecord>
    return { record: { files: read.files ?? {}, dirs: read.dirs ?? [] }, at: mtimeMs }
  } catch {
    // Unreadable is the same as never copied: every file is compared again.
    return { record: none, at: mtimeMs }
  }
}

/** Copies what is different and answers how many files it wrote. */
export async function mirrorNotes(from: VaultAccess, to: VaultAccess): Promise<number> {
  const [source, target, { record, at }] = await Promise.all([
    walkFiles(from),
    walkFiles(to, NOTES_FOLDER),
    readRecord(to),
  ])
  const inside = (path: string) => `${NOTES_FOLDER}/${path}`
  const there = new Map(
    target.files.map((file) => [file.path.slice(NOTES_FOLDER.length + 1), file.mtimeMs]),
  )
  const next: CopyRecord = { files: {}, dirs: source.dirs }
  let written = 0
  let failure: unknown = null

  async function put(path: string, version: number) {
    const bytes = await from.readFile(path)
    const was = record.files[path]
    let present = there.get(path) ?? null
    if (present !== null) {
      const same = await sameBytes(bytes, await to.readFile(inside(path)))
      if (same) return { from: version, at: present }
      // A note nobody touched here is saved over; anything else makes room first.
      if (was?.at !== present || !isTextName(path)) {
        await to.trash(inside(path))
        present = null
      }
    }
    written += 1
    if (present !== null) {
      const saved = await to.writeNote(inside(path), await bytes.text(), present)
      if (saved) return { from: version, at: saved.mtimeMs }
    } else await to.addFile(inside(path), bytes)
    return { from: version, at: (await to.stat(inside(path)))!.mtimeMs }
  }

  for (const dir of source.dirs)
    if (!target.dirs.includes(inside(dir))) await to.mkdir(inside(dir))

  const copied = await mapLimit(source.files, AT_ONCE, async ({ path, mtimeMs }) => {
    const was = record.files[path]
    if (was?.from === mtimeMs && was.at === there.get(path)) return was
    try {
      return await put(path, mtimeMs)
    } catch (cause) {
      // Somebody is writing it right now: the next copy will find it.
      if (!(cause instanceof VaultConflictError)) failure ??= cause
      return was
    }
  })
  source.files.forEach(({ path }, i) => {
    const version = copied[i]
    if (version) next.files[path] = version
  })

  // Renamed or thrown away in the account. What was never copied from there is not ours.
  const kept = new Set(source.files.map((file) => file.path))
  for (const path of Object.keys(record.files))
    if (!kept.has(path) && there.has(path)) await to.trash(inside(path))
  const dirs = new Set(source.dirs)
  for (const dir of [...record.dirs].reverse()) {
    if (dirs.has(dir) || !target.dirs.includes(inside(dir))) continue
    if ((await to.listDir(inside(dir))).length === 0) await to.trash(inside(dir))
  }

  if (JSON.stringify(next) !== JSON.stringify(record))
    await to.writeNote(RECORD, JSON.stringify(next, null, 2) + '\n', at)
  if (failure) throw failure
  return written
}

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false
  const [one, other] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()])
  const [x, y] = [new Uint8Array(one), new Uint8Array(other)]
  return x.every((byte, i) => byte === y[i])
}
