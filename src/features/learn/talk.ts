import { useSyncExternalStore } from 'react'

import { answerSources } from '@/domain/citations'
import { readScenes, type Scene } from '@/domain/scenes'
import {
  readOutline,
  readScript,
  readTalk,
  talkNote,
  toSay,
  uncited,
  type ScriptLine,
} from '@/domain/script'
import type { FilesAccess } from '@/lib/files/context'
import type { Passage } from '@/lib/sources/client'
import {
  makeRecording,
  readRecording,
  recordingProblem,
  stopRecording,
  voiceStatus,
  type Picture,
} from '@/lib/voice/client'

import type { LookUp } from './answer'
import { converse, NEW_THREAD, type Model } from './converse'
import { inFront } from './front'
import { outlineMessage, SCRIPTWRITER, scriptMessage } from './scriptwriter'
import { fileSafe } from './use-save-note'

/** Plan, look, write, record; and draw, if it is a film. */
export type TalkStage = 1 | 2 | 3 | 4 | 5

export interface TalkState {
  id: string
  topic: string
  title: string
  film: boolean
  stage: TalkStage | null
  parts: string[]
  looking: string
  lines: ScriptLine[]
  scenes: Scene[]
  /** How many of its lines were said already. */
  done: number
  /** How much of the film is drawn, from 0 to 1. */
  drawn: number
  passages: Passage[]
  /** What there is to listen to, once there is. */
  media: { url: string; path: string; seconds: number; marks: number[] } | null
  error: string | null
  /** See `inFront`. */
  front: number
}

interface Wanted {
  topic: string
  subject: string | null
  who: Model
  vault: string
  files: FilesAccess
  /** Null where there is nothing of theirs to look in. */
  lookUp: LookUp | null
  /** With something to look at, and whose pictures. */
  film?: 'commons' | 'codex'
  /** After it is in the folder. */
  onSaved?: (path: string, note: string) => void
}

const EACH = 4
const MOST = { all: 14, few: 6 }
const POLL = 500
/** Questions in a row nobody answers before giving it up: one is only a hiccup. */
const DEAF = 10

/** One at a time and outside React: it goes on while the student is somewhere else. */
let talk: TalkState | null = null
let wanted: Wanted | null = null
let running: AbortController | null = null
/** One that was made before, while it is brought. */
let opening: AbortController | null = null
/** The voice is busy with ours. Another window's is not ours to stop. */
let recording = false
const listeners = new Set<() => void>()

function set(next: TalkState | null) {
  if (talk?.media && talk.media.url !== next?.media?.url) URL.revokeObjectURL(talk.media.url)
  talk = next
  listeners.forEach((listener) => listener())
}
const patch = (change: Partial<TalkState>) => talk && set({ ...talk, ...change })

const fresh = (topic: string, film: boolean): TalkState => ({
  id: crypto.randomUUID(),
  topic,
  title: topic,
  film,
  stage: 1,
  parts: [],
  looking: '',
  lines: [],
  scenes: [],
  done: 0,
  drawn: 0,
  passages: [],
  media: null,
  error: null,
  front: inFront(),
})

export function leaveTalk(): void {
  stopOurs()
  running?.abort()
  running = null
  wanted = null
  set(null)
}

function stopOurs() {
  if (recording) void stopRecording()
  recording = false
}

export function startTalk(about: Wanted): void {
  leaveTalk()
  wanted = about
  set(fresh(about.topic, Boolean(about.film)))
  void go()
}

/** From where it was: a script that is written is not written again. */
export function retryTalk(): void {
  if (!talk?.error || !wanted) return
  const written = talk.stage !== null && talk.stage >= 4
  set(
    written
      ? { ...talk, error: null, done: 0, drawn: 0 }
      : fresh(wanted.topic, Boolean(wanted.film)),
  )
  void go(written)
}

async function go(written = false): Promise<void> {
  if (!wanted) return
  const { topic, subject, who, lookUp, film } = wanted
  const { signal } = (running = new AbortController())
  const few = who.kind === 'agent' && who.agent === 'local'
  let thread = NEW_THREAD
  const say = async (message: string, onText?: (raw: string) => void) => {
    let raw = ''
    const said = await converse(who, thread, {
      system: SCRIPTWRITER,
      message,
      signal,
      onText: (piece) => {
        raw += piece
        onText?.(raw)
      },
    })
    thread = said.thread
    return said.text
  }

  try {
    if (!written) {
      const plan = readOutline(await say(outlineMessage(topic, subject)), topic)
      if (signal.aborted) return
      patch({ title: plan.title, parts: plan.parts })

      if (lookUp) {
        patch({ stage: 2, looking: plan.searches.join(', ') })
        const found = await Promise.all(plan.searches.map((query) => lookUp(query, EACH)))
        if (signal.aborted) return
        // The best of each before the second of any, and none twice.
        const mixed = Array.from({ length: EACH }, (_, i) => found.map((list) => list[i]))
          .flat()
          .filter((p) => p !== undefined)
        const each = new Map(mixed.map((p) => [`${p.path}\n${p.page}\n${p.text}`, p]))
        patch({ passages: [...each.values()].slice(0, few ? MOST.few : MOST.all) })
      }

      patch({ stage: 3, looking: '' })
      const passages = talk?.passages ?? []
      const raw = await say(
        scriptMessage(passages, passages.length > 0, few, Boolean(film)),
        (so) => patch({ lines: readScript(so) }),
      )
      if (signal.aborted) return
      const lines = readScript(raw)
      if (lines.length < 4) throw new Error('El guion llegó mal escrito. Probá de nuevo.')
      const material = passages.map((passage) => passage.text).join('\n')
      patch({
        lines,
        scenes: film ? readScenes(raw, talk?.title ?? topic, subject, material) : [],
      })
    }
    patch({ stage: 4 })
    await record(signal)
  } catch (cause) {
    if (signal.aborted) return
    stopOurs()
    patch({ error: (cause as Error).message })
  }
}

async function record(signal: AbortSignal): Promise<void> {
  if (!talk || !wanted) return
  const { vault, files, onSaved, film } = wanted
  const { lines, passages, title, scenes } = talk
  const { said, starts } = toSay(lines)
  const before = await makeRecording(
    vault,
    fileSafe(title),
    said,
    film && {
      // A long line is said in several: the scene comes in with the first.
      scenes: scenes.map((scene) => ({ ...scene, line: starts[scene.line]! })),
      pictures: film,
    },
  )
  if (!before?.job) throw new Error('Ya se está grabando otro. Esperá a que termine.')
  // They left while it was being asked for.
  if (signal.aborted) return void stopRecording()
  recording = true
  const { id } = before.job
  let now = before
  let missed = 0
  while (now.recording) {
    await new Promise((resolve) => setTimeout(resolve, POLL))
    if (signal.aborted) return
    const next = await voiceStatus()
    if (signal.aborted) return
    if (!next && ++missed < DEAF) continue
    if (next?.job?.id !== id) {
      // What sounds now, if anything does, is another window's.
      if (next) recording = false
      throw new Error(recordingProblem(null))
    }
    missed = 0
    now = next
    const { done, drawing } = next.job
    patch({
      done: starts.filter((_, i) => (starts[i + 1] ?? said.length) <= done).length,
      ...(typeof drawing === 'number' ? { stage: 5, drawn: drawing } : {}),
    })
  }
  recording = false
  const { path, seconds, marks, problem, pictures } = now.job!
  if (!path) throw new Error(recordingProblem(problem))

  const starting = starts.map((start) => marks[start] ?? 0)
  const note = talkNote(
    { title, lines, marks: starting },
    path.split('/').at(-1)!,
    [answerSources(lines.map((line) => line.text).join('\n'), passages), pictureList(pictures)]
      .filter(Boolean)
      .join('\n'),
  )
  const beside = besideIt(path)
  // The recording is what was asked for: without its words it can still be heard.
  await files.writeNote(beside, note, null).then(
    () => onSaved?.(beside, note),
    () => undefined,
  )
  const blob = await readRecording(vault, path, signal)
  if (signal.aborted) return
  if (!blob) throw new Error(`No pudimos abrirlo. Está en tu carpeta ${path.split('/')[0]}.`)
  const url = URL.createObjectURL(blob)
  patch({ stage: null, media: { url, path, seconds, marks: starting } })
}

const besideIt = (path: string) => path.replace(/\.(m4a|mp4)$/i, '.md')

/** Whose they are: a licence asks for it, and so does anyone who wants another one. */
function pictureList(pictures: readonly Picture[] | undefined): string {
  if (!pictures?.length) return ''
  const rows = pictures.map(({ title, credit, page }) =>
    page ? `- ${title}: [${credit.replace(/[[\]]/g, '')}](${page})` : `- ${title}: ${credit}`,
  )
  return ['## Imágenes', '', ...rows, ''].join('\n')
}

/** They are not looking at the list any more: an hour of film is not brought for nobody. */
export function stopOpening(): void {
  opening?.abort()
  opening = null
}

/** One that was made before, with its words if they are still beside it. False if it is not there. */
export async function openTalk(files: FilesAccess, vault: string, path: string) {
  leaveTalk()
  const name = path
    .split('/')
    .at(-1)!
    .replace(/\.(m4a|mp4)$/i, '')
  const { signal } = (running = opening = new AbortController())
  const [blob, note] = await Promise.all([
    readRecording(vault, path, signal),
    files.readNote(besideIt(path)).catch(() => null),
  ])
  // Something else was opened meanwhile: there is nothing to say about this one.
  if (signal.aborted) return true
  opening = null
  if (!blob) return false
  const kept = readTalk(note?.contents ?? '')
  const url = URL.createObjectURL(blob)
  set({
    ...fresh(name, /\.mp4$/i.test(path)),
    title: kept.title || name,
    stage: null,
    // What each number was is in the note, not here.
    lines: kept.lines.map((line) => ({ ...line, text: uncited(line.text) })),
    media: { url, path, seconds: 0, marks: kept.marks },
  })
  return true
}

export function useTalk(): TalkState | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => talk,
    () => null,
  )
}
