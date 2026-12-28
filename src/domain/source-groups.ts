import { normalizeText } from './study-text'

export interface SourceGroup {
  name: string
  /** What a search stays inside of: a folder, or the loose files. */
  paths: string[]
  files: number
}

/**
 * The student's folders as things to ask. A folder that only holds folders says nothing
 * by itself ("Materias"), so the ones inside it take its place.
 */
export function sourceGroups(
  files: readonly { path: string; passages: number }[],
): SourceGroup[] {
  const readable = files.filter((file) => file.passages > 0).map((file) => file.path)
  const groups: SourceGroup[] = []
  const visit = (folder: string) => {
    const inside = folder === '' ? readable : readable.filter((p) => p.startsWith(folder))
    const loose = inside.filter((p) => !p.slice(folder.length).includes('/'))
    if (folder !== '' && loose.length > 0) {
      const path = folder.slice(0, -1)
      groups.push({ name: path.split('/').at(-1)!, paths: [path], files: inside.length })
      return
    }
    if (loose.length > 0) groups.push({ name: 'Sueltos', paths: loose, files: loose.length })
    const folders = new Set(
      inside
        .map((p) => p.slice(folder.length).split('/'))
        .filter((parts) => parts.length > 1)
        .map((parts) => parts[0]!),
    )
    for (const name of folders) visit(`${folder}${name}/`)
  }
  visit('')
  // "Unidad 2" before "Unidad 10".
  return groups.sort((a, b) =>
    normalizeText(a.name).localeCompare(normalizeText(b.name), 'es', { numeric: true }),
  )
}
