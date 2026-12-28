import type { Resource } from '@/domain/types'
import type { FilesAccess } from '@/lib/files/context'
import { walkFiles } from '@/lib/files/walk'
import { mapLimit } from '@/lib/map-limit'
import type { ZipEntry } from '@/lib/zip'

const READ_AT_ONCE = 6

/**
 * "Todo", for whoever has an account: what is in it as files, the same ones they would
 * have in a folder. The notes go under `Notas/`, the uploads of a materia under
 * `Material/`, and the rest in the JSON.
 */
export async function archiveEntries({
  json,
  now,
  files,
  resources,
  openUrl,
}: {
  json: string
  now: Date
  files: FilesAccess
  resources: readonly Resource[]
  openUrl: ((resource: Resource) => Promise<string>) | undefined
}): Promise<ZipEntry[]> {
  const notes = (await walkFiles(files)).files.map((file) => async () => ({
    path: `Notas/${file.path}`,
    contents: await files.readFile(file.path),
    modified: new Date(file.mtimeMs),
  }))

  const taken = new Set<string>()
  const uploads = openUrl
    ? resources
        .filter((resource) => resource.kind === 'file' && resource.storagePath)
        .map((resource) => {
          const path = `Material/${freeName(resource.storagePath!.split('/').at(-1)!, taken)}`
          return async () => {
            const answer = await fetch(await openUrl(resource))
            if (!answer.ok) throw new Error(`material: ${answer.status}`)
            return {
              path,
              contents: await answer.blob(),
              modified: new Date(resource.createdAt),
            }
          }
        })
    : []

  const read = await mapLimit([...notes, ...uploads], READ_AT_ONCE, (one) => one())
  return [{ path: 'campus-datos.json', contents: json, modified: now }, ...read]
}

/** Two uploads may have the same name; two files of one folder may not. */
function freeName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.')
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  let free = name
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${stem} ${n}${extension}`
  taken.add(free.toLowerCase())
  return free
}
