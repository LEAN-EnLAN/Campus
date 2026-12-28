import type { FilesAccess } from '@/lib/files/context'
import { mapLimit } from '@/lib/map-limit'

const TRASH = '.campus/trash'
const SIDECAR = '.meta.json'

/** Something thrown away, and where it goes back to. */
export interface TrashedThing {
  /** Where it is now. */
  place: string
  /** Where it was. */
  from: string
  kind: 'file' | 'dir'
  /** When, in milliseconds. */
  at: number
}

/** The stamp every trashed name starts with: `mj3k2a1f-x7q2-Clase 1.md`. */
export const trashedAt = (place: string) =>
  parseInt(/^[0-9a-z]+(?=-)/.exec(place.slice(TRASH.length + 1))?.[0] ?? '', 36) || 0

/** What is in the notebook's trash, the last thing thrown away first. */
export async function readTrash(files: FilesAccess): Promise<TrashedThing[]> {
  const things = files.trashed ? await files.trashed() : await fromSidecars(files)
  return things.sort((a, b) => b.at - a.at)
}

/** In a folder each thing has a small file beside it that says where it was. */
async function fromSidecars(files: FilesAccess): Promise<TrashedThing[]> {
  // The folder is made the first time something goes to it.
  if ((await files.stat(TRASH)) === null) return []
  const entries = await files.listDir(TRASH)
  const names = new Set(entries.map((entry) => entry.name))
  const things = await mapLimit(
    entries.filter((entry) => names.has(entry.name + SIDECAR)),
    8,
    async ({ name, kind }): Promise<TrashedThing | null> => {
      const place = `${TRASH}/${name}`
      try {
        const said = await (await files.readFile(place + SIDECAR)).text()
        const { originalPath, trashedAt: when } = JSON.parse(said) as Record<string, unknown>
        if (typeof originalPath !== 'string' || originalPath === '') return null
        const at = typeof when === 'string' ? Date.parse(when) : NaN
        return { place, from: originalPath, kind, at: at || trashedAt(place) }
      } catch {
        // Whoever edited it by hand still has the thing itself, in the folder.
        return null
      }
    },
  )
  return things.filter((thing) => thing !== null)
}
