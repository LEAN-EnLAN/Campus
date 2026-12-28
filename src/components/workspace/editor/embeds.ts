import { type EditorView, WidgetType } from '@codemirror/view'
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  File,
  FileQuestion,
  FileText,
  FolderSearch,
  Film,
  Globe,
  Image,
  NotebookText,
  Trash2,
  type LucideIcon,
} from 'lucide-react'

import {
  fileKind,
  mediaType,
  readEmbed,
  withPage,
  withWidth,
  type FileKind,
} from './embed-source'
import { noteEnv, reading, type NoteEnv } from './env'
import { button, iconOf } from './icons'
import { playerFor } from './player'

/**
 * A file of the folder shown in the note that has it: a photo, a page of a PDF, a
 * recording. In the note it is one line of text; here is what is seen in its place.
 */

const ICONS: Record<FileKind, LucideIcon> = {
  image: Image,
  pdf: FileText,
  audio: AudioLines,
  video: Film,
  note: NotebookText,
  web: Globe,
  file: File,
}
const nameOf = (path: string) => path.split('/').at(-1) ?? path

/** The pictures of the open note, so coming back up the page does not read them again. */
const MOST = 32
const kept = new WeakMap<NoteEnv, Map<string, Promise<string>>>()
function urlOf(env: NoteEnv, path: string): Promise<string> {
  let urls = kept.get(env)
  if (!urls) kept.set(env, (urls = new Map()))
  let url = urls.get(path)
  if (url) return url
  url = env.read(path).then((blob) => {
    // Its own type is not trusted: it is what its name says, or nothing.
    return URL.createObjectURL(blob.slice(0, blob.size, mediaType(path)))
  })
  urls.set(path, url)
  url.catch(() => urls.delete(path))
  for (const old of urls.keys()) {
    if (urls.size <= MOST) break
    void urls.get(old)?.then(URL.revokeObjectURL, () => {})
    urls.delete(old)
  }
  return url
}
/** The note closed: nobody will ask for its pictures again. */
export function forget(env: NoteEnv) {
  for (const url of kept.get(env)?.values() ?? []) void url.then(URL.revokeObjectURL, () => {})
  kept.delete(env)
}

/** How big each was, so that it already has its place when it comes back. */
const shapes = new Map<string, readonly [width: number, height: number]>()

/** One that stands up is not as wide as the page: it would not fit in the window. */
const isTall = ([width, height]: readonly [number, number]) => height > width * 1.1
function fit(el: HTMLElement, source: string, size: readonly [number, number]) {
  if (readEmbed(source)?.width || !isTall(size)) return
  el.toggleAttribute('data-tall', true)
  el.style.setProperty(
    '--width',
    `min(${size[0]}px, ${(size[0] / size[1]).toFixed(4)} * 38rem)`,
  )
}

function card(Icon: LucideIcon, name: string, onPress: (() => void) | null, note = '') {
  const el = document.createElement(onPress ? 'button' : 'div')
  el.className = 'md-file'
  if (el instanceof HTMLButtonElement) el.type = 'button'
  const words = document.createElement('span')
  words.textContent = name
  el.append(iconOf(Icon), words)
  if (note) {
    const small = document.createElement('small')
    small.textContent = note
    el.append(small)
  }
  if (onPress) el.addEventListener('click', onPress)
  return el
}

export class EmbedWidget extends WidgetType {
  readonly source: string
  readonly selected: boolean
  readonly depth: number
  constructor(source: string, selected: boolean, depth = 0) {
    super()
    this.source = source
    this.depth = depth
    this.selected = selected
  }
  override eq(other: EmbedWidget) {
    return (
      other.source === this.source &&
      other.selected === this.selected &&
      other.depth === this.depth
    )
  }
  override get estimatedHeight() {
    return 240
  }

  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'md-embed'
    const body = document.createElement('div')
    body.className = 'md-embed-body'
    el.append(body)
    el.addEventListener('mousedown', (event) => {
      const own = (event.target as Element).closest('button, input, video')
      if (own || event.button !== 0 || view.state.facet(reading)) return
      event.preventDefault()
      select(view, el)
    })
    this.look(el)
    void this.show(el, body, view)
    return el
  }

  override updateDOM(dom: HTMLElement, view: EditorView) {
    const was = readEmbed(dom.dataset.source ?? '')
    const now = readEmbed(this.source)
    if (!dom.classList.contains('md-embed') || was?.target !== now?.target) return false
    this.look(dom)
    if (was?.page !== now?.page) {
      const body = dom.querySelector<HTMLElement>('.md-embed-body')
      if (body) void this.show(dom, body, view)
    }
    return true
  }

  override ignoreEvent() {
    return true
  }

  private look(el: HTMLElement) {
    const embed = readEmbed(this.source)
    el.dataset.source = this.source
    el.toggleAttribute('data-selected', this.selected)
    el.style.setProperty('--depth', String(this.depth))
    if (embed?.width) el.style.setProperty('--width', `${embed.width}px`)
    else {
      el.style.removeProperty('--width')
      const drawn = el.querySelector<HTMLImageElement>('.md-embed-body > img')
      if (drawn?.naturalWidth) fit(el, this.source, [drawn.naturalWidth, drawn.naturalHeight])
    }
  }

  private async show(el: HTMLElement, body: HTMLElement, view: EditorView, page?: number) {
    const embed = readEmbed(this.source)
    if (!embed) return
    if (page) embed.page = page
    const env = view.state.facet(noteEnv)
    const kind = fileKind(embed.target)
    const { source } = this
    // Of two pages asked one after the other, the last one is shown.
    const turn = String(Number(el.dataset.turn ?? 0) + 1)
    el.dataset.turn = turn
    const current = () => el.dataset.turn === turn
    const put = (...parts: Node[]) => {
      body.replaceChildren(...parts)
      view.requestMeasure()
    }
    el.dataset.kind = kind
    const tools = (path: string | null) => {
      el.querySelector('.md-embed-controls')?.remove()
      if (!view.state.facet(reading)) el.append(toolsFor(view, el, env, path))
    }

    if (kind === 'web' || kind === 'note') {
      put(card(ICONS[kind], embed.alt || nameOf(embed.target), () => env.follow(embed.target)))
      return tools(null)
    }
    // Where it will be drawn, already as tall as last time.
    const shape = shapes.get(`${env.path} ${source}`)
    if (shape && !body.hasChildNodes()) {
      const place = document.createElement('div')
      place.className = 'md-embed-place'
      place.style.aspectRatio = String(shape[0] / shape[1])
      fit(el, source, shape)
      body.append(place)
    }
    const found = await env.file(embed.target)
    if (!current()) return
    if (found.status !== 'found') {
      el.dataset.kind = 'missing'
      const why =
        found.status === 'missing' ? 'No está en tu cuaderno' : 'Hay más de uno con ese nombre'
      put(card(FileQuestion, embed.target, null, why))
      return tools(null)
    }
    const { path } = found
    const open = env.openOutside && (() => env.openOutside!(path))
    const asFile = () => {
      el.dataset.kind = 'file'
      put(card(ICONS[kind], nameOf(path), open))
    }
    const remember = (width: number, height: number) => {
      if (!width || !height) return
      shapes.set(`${env.path} ${source}`, [width, height])
      fit(el, el.dataset.source ?? source, [width, height])
      view.requestMeasure()
    }
    const picture = (url: string) => {
      const image = document.createElement('img')
      image.alt = embed.alt || nameOf(path)
      image.draggable = false
      image.src = url
      return image
    }
    tools(path)
    try {
      if (kind === 'image') {
        const image = picture(await urlOf(env, path))
        await image.decode()
        remember(image.naturalWidth, image.naturalHeight)
        put(image)
      } else if (kind === 'pdf') {
        const page = await env.page(path, embed.page, 1400)
        if (!page) return asFile()
        const image = picture(page.url)
        await image.decode().finally(() => {
          // Once it is drawn its address is not needed again.
          setTimeout(() => URL.revokeObjectURL(page.url), 30_000)
        })
        if (!current()) return
        remember(image.naturalWidth, image.naturalHeight)
        // Where one is in a document is kept in the note, except when it is only read.
        const go = (to: number) =>
          view.state.facet(reading)
            ? void this.show(el, body, view, to)
            : rewrite(view, el, (written) => withPage(written, to))
        put(image, ...(page.pages > 1 ? [pager(embed.page, page.pages, go)] : []))
      } else if (kind === 'audio' || kind === 'video') {
        const media = document.createElement(kind)
        media.preload = 'metadata'
        media.src = await urlOf(env, path)
        const name = document.createElement('span')
        name.className = 'md-player-name'
        name.textContent = nameOf(path)
        media.addEventListener('loadedmetadata', () => view.requestMeasure())
        media.addEventListener('error', asFile)
        if (kind === 'video') {
          media.addEventListener(
            'click',
            () => void (media.paused ? media.play() : media.pause()),
          )
          put(media, playerFor(media))
        } else put(name, playerFor(media), media)
      } else asFile()
    } catch {
      asFile()
    }
  }
}

/** The line of the note this is drawn for. */
export function lineOf(view: EditorView, el: HTMLElement) {
  return view.state.doc.lineAt(view.posAtDOM(el))
}
function select(view: EditorView, el: HTMLElement) {
  const { from, to } = lineOf(view, el)
  view.dispatch({ selection: { anchor: from, head: to }, userEvent: 'select' })
  view.focus()
}
function rewrite(view: EditorView, el: HTMLElement, change: (source: string) => string) {
  const { from, to, text } = lineOf(view, el)
  const indent = /^\s*/.exec(text)![0]
  const next = indent + change(text.trim())
  if (next !== text)
    view.dispatch({ changes: { from, to, insert: next }, userEvent: 'input.embed' })
}

function toolsFor(view: EditorView, el: HTMLElement, env: NoteEnv, path: string | null) {
  const wrap = document.createElement('div')
  wrap.className = 'md-embed-controls'
  const tools = document.createElement('div')
  tools.className = 'md-embed-tools'
  if (path && env.openOutside)
    tools.append(button(ExternalLink, 'Abrir', () => env.openOutside!(path)))
  if (path && env.reveal)
    tools.append(button(FolderSearch, 'Mostrar en su carpeta', () => env.reveal!(path)))
  tools.append(
    button(Trash2, 'Sacar de la nota', () => {
      const { from, to } = lineOf(view, el)
      const end = Math.min(to + 1, view.state.doc.length)
      view.dispatch({
        changes: { from, to: end },
        selection: { anchor: from },
        userEvent: 'delete',
      })
      view.focus()
    }),
  )
  const grip = document.createElement('div')
  grip.className = 'md-embed-grip'
  grip.title = 'Cambiar el tamaño'
  grip.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    event.stopPropagation()
    grip.setPointerCapture(event.pointerId)
    const body = el.querySelector<HTMLElement>('.md-embed-body')!
    const start = { x: event.clientX, width: body.offsetWidth }
    const most = el.clientWidth
    let width = start.width
    el.dataset.sizing = ''
    const move = (to: PointerEvent) => {
      // It grows from the middle: both edges move.
      width = Math.round(
        Math.max(120, Math.min(most, start.width + (to.clientX - start.x) * 2)),
      )
      el.style.setProperty('--width', `${width}px`)
    }
    const done = () => {
      grip.removeEventListener('pointermove', move)
      delete el.dataset.sizing
      rewrite(view, el, (source) =>
        withWidth(source, width >= most - 8 && !el.hasAttribute('data-tall') ? null : width),
      )
      view.requestMeasure()
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', done, { once: true })
    grip.addEventListener('pointercancel', done, { once: true })
  })
  grip.addEventListener('dblclick', () =>
    rewrite(view, el, (source) => withWidth(source, null)),
  )
  wrap.append(tools, grip)
  return wrap
}

function pager(page: number, pages: number, go: (page: number) => void) {
  const bar = document.createElement('div')
  bar.className = 'md-pager'
  const back = button(ChevronLeft, 'Página anterior', () => go(page - 1))
  const on = button(ChevronRight, 'Página siguiente', () => go(page + 1))
  back.disabled = page <= 1
  on.disabled = page >= pages
  const at = document.createElement('span')
  at.textContent = `${page} de ${pages}`
  bar.append(back, at, on)
  return bar
}

/** One among the words of a line: a small picture, or its name. */
export class InlineEmbed extends WidgetType {
  readonly source: string
  constructor(source: string) {
    super()
    this.source = source
  }
  override eq(other: InlineEmbed) {
    return other.source === this.source
  }
  toDOM(view: EditorView) {
    const env = view.state.facet(noteEnv)
    const embed = readEmbed(this.source)
    const el = document.createElement('span')
    el.className = 'md-chip'
    if (!embed) {
      el.textContent = this.source
      return el
    }
    const kind = fileKind(embed.target)
    el.append(iconOf(ICONS[kind]), embed.alt || nameOf(embed.target))
    el.addEventListener('click', () => {
      if (kind === 'web' || kind === 'note') return env.follow(embed.target)
      void env.file(embed.target).then((found) => {
        if (found.status === 'found') env.openOutside?.(found.path)
      })
    })
    if (kind === 'image')
      void env
        .file(embed.target)
        .then(async (found) => {
          if (found.status !== 'found') return
          const image = document.createElement('img')
          image.alt = embed.alt || nameOf(found.path)
          image.src = await urlOf(env, found.path)
          await image.decode()
          el.replaceChildren(image)
          el.dataset.kind = 'image'
          view.requestMeasure()
        })
        .catch(() => {})
    return el
  }
  override ignoreEvent() {
    return true
  }
}
