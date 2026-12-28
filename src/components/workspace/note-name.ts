import { noteBasename } from '@/lib/knowledge/markdown-meta'

/** The name of a note and the name of its file: the same words, except for what a file cannot say. */

const NEW = 'Sin título'
export const isUnnamed = (name: string) => new RegExp(`^${NEW}(?: \\d+)?$`).test(name)

/** `Sin título`, or the next number that is free. */
export function freshName(taken: (name: string) => boolean, base = NEW): string {
  if (!taken(base)) return base
  for (let n = 2; ; n++) if (!taken(`${base} ${n}`)) return `${base} ${n}`
}

/**
 * What a title is called in the folder. Windows, a link and a synced drive each refuse
 * some signs; the title keeps them, in the note's own properties.
 */
export function fileNameFor(title: string): string {
  return (
    title
      // eslint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 120)
      .trim()
  )
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const long = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** `2026-12-27` → "Domingo 27 de diciembre", with its year when it is another one. */
export function dayName(name: string, now = new Date()): string | null {
  const [, year, month, day] = DAY.exec(name) ?? []
  if (!year) return null
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  if (date.getMonth() !== Number(month) - 1) return null
  const text = long.format(date).replace(',', '')
  const said = text.charAt(0).toUpperCase() + text.slice(1)
  return date.getFullYear() === now.getFullYear() ? said : `${said} de ${year}`
}

/** What a note is called wherever it is shown. */
export function shownName(path: string, title?: string): string {
  const name = noteBasename(path)
  return dayName(name) ?? (title && title !== name && !dayName(title) ? title : name)
}

export const folderOf = (path: string) => path.split('/').slice(0, -1).join('/')
export const inFolder = (folder: string, name: string) => (folder ? `${folder}/${name}` : name)
