import { extensionOf } from '@/lib/files/kind'

/** What is written in the note to show a file in it: `![[clase.pdf#page=3|420]]`. */
export interface EmbedSource {
  target: string
  /** 1 when it is not said. */
  page: number
  /** In px, or null for as wide as the page. */
  width: number | null
  alt: string
}

const WIKI = /^!\[\[([^[\]|#\n]+)(#[^[\]|\n]*)?(?:\|([^[\]\n]*))?\]\]$/
const STANDARD = /^!\[([^\]\n]*)\]\(\s*<?([^)>\n]+?)>?(?:\s+"[^"]*")?\s*\)$/

const widthOf = (text: string) => (/^\d{2,4}$/.test(text.trim()) ? Number(text) : null)
const pageOf = (fragment: string) =>
  Math.max(1, Number(/page=(\d{1,5})/.exec(fragment)?.[1] ?? 1))

export function readEmbed(source: string): EmbedSource | null {
  const wiki = WIKI.exec(source)
  if (wiki) {
    const size = wiki[3] ?? ''
    const width = widthOf(size)
    return {
      target: wiki[1]!.trim(),
      page: pageOf(wiki[2] ?? ''),
      width,
      alt: width === null ? size : '',
    }
  }
  const standard = STANDARD.exec(source)
  if (!standard) return null
  const [alt = '', size = ''] = standard[1]!.split('|')
  const [address = '', fragment = ''] = standard[2]!.split('#')
  let target = address
  try {
    target = decodeURIComponent(address)
  } catch {
    // A name with a lone %: as it is written.
  }
  return { target, page: pageOf(fragment), width: widthOf(size), alt }
}

export function withWidth(source: string, width: number | null): string {
  const size = width === null ? '' : `|${width}`
  return source.startsWith('![[')
    ? source.replace(/(?:\|[^\]]*)?\]\]$/, `${size}]]`)
    : source.replace(/^!\[([^\]|]*)(?:\|[^\]]*)?\]/, `![$1${size}]`)
}

export function withPage(source: string, page: number): string {
  if (!source.startsWith('![[')) return source.replace(/(?:#[^)]*)?\)$/, `#page=${page})`)
  return source.replace(/(?:#[^\]|]*)?(\|[^\]]*)?\]\]$/, `#page=${page}$1]]`)
}

export type FileKind = 'image' | 'pdf' | 'audio' | 'video' | 'note' | 'web' | 'file'

const KINDS: Partial<Record<FileKind, string>> = {
  image: 'png jpg jpeg gif webp avif svg bmp heic heif',
  pdf: 'pdf',
  audio: 'mp3 m4a wav ogg oga opus flac aac',
  video: 'mp4 mov m4v webm',
  note: 'md markdown',
}

export function fileKind(target: string): FileKind {
  if (/^https?:/i.test(target)) return 'web'
  const extension = extensionOf(target)
  for (const [kind, all] of Object.entries(KINDS))
    if (extension && all.split(' ').includes(extension)) return kind as FileKind
  return 'file'
}

const TYPES: Record<string, string> = {
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
}
/** A browser wants to be told what an SVG or a recording is; the folder does not say. */
export function mediaType(path: string): string {
  const extension = extensionOf(path) ?? ''
  const kind = fileKind(path)
  return TYPES[extension] ?? (kind === 'file' ? '' : `${kind}/${extension}`)
}
