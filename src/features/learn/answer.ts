import { useSyncExternalStore } from 'react'

import { mayBeSearch, searchesAsked } from '@/domain/citations'
import { howToDraw } from '@/features/pieces/teach'
import type { Passage } from '@/lib/sources/client'

import { ANSWERER, moreMessage, questionMessage } from './answerer'
import { converse, NEW_THREAD, type Model } from './converse'
import { inFront } from './front'
import { investigate } from './research'
import { NOTHING, RESEARCHER } from './researcher'

/** Looks a question up in the student's material, best passages first. */
export type LookUp = (query: string, most: number) => Promise<Passage[]>

export interface Entry {
  id: number
  question: string
  text: string
  /** What it is doing before the first word. In an investigation, what it is looking at. */
  looking: string | null
  state: 'arriving' | 'done' | 'error'
  error: string | null
  /** Only when it investigates: which step it is on, and what it set out to find. */
  stage: Stage | null
  plan: string[]
}
/** Plan, look, write, check. */
export type Stage = 1 | 2 | 3 | 4

export interface Answers {
  id: string
  subject: string | null
  /** It looks outside, and never in the folder. */
  research?: boolean
  who: Model
  lookUp: LookUp
  entries: Entry[]
  /** Every passage it was given, in order: `[1]` is the first. */
  passages: Passage[]
  /** The folder or the account it is of. */
  where?: string | null
  /** See `inFront`. */
  front: number
}

const FIRST = 8
/** For each search it asks for, and in all. */
const MORE = 5
const MOST_MORE = 14

/** One conversation per window and outside React, like the lesson. */
let answers: Answers | null = null
let thread = NEW_THREAD
/** How many of the passages whoever answers has read. A turn that failed taught it nothing. */
let read = 0
/** The answers that were stopped half way, which it does not know it gave. */
let cut = ''
/** How everything was before the last question, to ask it again from there. */
let before = { thread, read, cut, passages: 0 }
let running: AbortController | null = null
let nextId = 1
const listeners = new Set<() => void>()

function set(next: Answers | null) {
  answers = next
  listeners.forEach((listener) => listener())
}
function patch(id: number, change: Partial<Entry>) {
  if (!answers) return
  const entries = answers.entries.map((one) => (one.id === id ? { ...one, ...change } : one))
  set({ ...answers, entries })
}

export function startAnswers(
  question: string,
  about: Pick<Answers, 'subject' | 'who' | 'lookUp' | 'research' | 'where'>,
): void {
  leaveAnswers()
  read = 0
  cut = ''
  set({ ...about, id: crypto.randomUUID(), entries: [], passages: [], front: inFront() })
  void go(question)
}

/** Returns the way back to what was there: an answer is only kept when it is saved. */
export function leaveAnswers(): () => void {
  stopAnswer()
  const left = { answers, thread, read, cut, before }
  thread = NEW_THREAD
  set(null)
  return () => {
    running?.abort()
    ;({ thread, read, cut, before } = left)
    set(left.answers && { ...left.answers, front: inFront() })
  }
}

/** One that failed gives its place to the next. */
export function askMore(question: string): void {
  const last = answers?.entries.at(-1)
  if (last?.state === 'error') takeBack()
  if (last && last.state !== 'arriving') void go(question)
}

/** Keep what had arrived. */
export function stopAnswer(): void {
  const last = answers?.entries.at(-1)
  if (last?.state !== 'arriving') return
  running?.abort()
  running = null
  // One being checked was already handed in.
  if (last.text && last.stage !== 4)
    cut += `Antes te pregunté: ${last.question}\nTe frené cuando ibas por acá: ${last.text}\n\n`
  patch(last.id, {
    looking: null,
    stage: null,
    ...(last.text ? { state: 'done' } : { state: 'error', error: 'La frenaste.' }),
  })
}

export function retryAnswer(): void {
  const last = answers?.entries.at(-1)
  if (last?.state !== 'error') return
  takeBack()
  void go(last.question)
}

/** As if the last question had not been asked. */
function takeBack() {
  if (!answers) return
  thread = before.thread
  read = before.read
  cut = before.cut
  const passages = answers.passages.slice(0, before.passages)
  set({ ...answers, entries: answers.entries.slice(0, -1), passages })
}

const key = (p: Passage) => `${p.path}\n${p.page ?? ''}\n${p.text}`

/** The ones it has not read yet, numbered after the ones it did. */
function add(found: readonly Passage[]): { fresh: Passage[]; from: number } {
  const given = answers?.passages ?? []
  const seen = new Set(given.map(key))
  const all = [...given, ...found.filter((p) => !seen.has(key(p)) && seen.add(key(p)))]
  if (answers) set({ ...answers, passages: all })
  return { fresh: all.slice(read), from: read + 1 }
}

async function go(question: string): Promise<void> {
  const now = answers
  if (!now) return
  const id = nextId++
  before = { thread, read, cut, passages: now.passages.length }
  const { signal } = (running = new AbortController())
  const entry: Entry = {
    id,
    question,
    text: '',
    looking: now.research ? 'Buscando' : 'Buscando en tu carpeta',
    state: 'arriving',
    error: null,
    stage: null,
    plan: [],
  }
  set({ ...now, entries: [...now.entries, entry] })

  const isLocal = now.who.kind === 'agent' && now.who.agent === 'local'
  const say = async (
    message: string,
    /** Null when what it says is not for the student. */
    show: ((raw: string) => void) | null = (raw) => {
      // The line that asks for a search is between the two of them.
      if (!mayBeSearch(raw)) patch(id, { text: raw.trimStart(), looking: null })
    },
    opens?: (what: string) => void,
  ) => {
    let raw = ''
    const given = answers?.passages.length ?? 0
    const said = await converse(now.who, thread, {
      system:
        (now.research ? RESEARCHER : ANSWERER) + (await howToDraw(isLocal ? 'few' : 'all')),
      message,
      signal,
      onText: (piece) => {
        raw += piece
        show?.(raw)
      },
      onLooking: (looking) => {
        opens?.(looking)
        patch(id, { looking: opens ? looking : `Mirando ${looking}` })
      },
    })
    if (!signal.aborted) {
      thread = said.thread
      read = given
      cut = ''
    }
    return said.text.trim()
  }

  try {
    if (now.research && now.entries.length === 0) {
      await investigate(question, {
        subject: now.subject,
        signal,
        say,
        add,
        few: isLocal,
        web: now.who.kind === 'agent' && now.who.web === true,
        patch: (change) => patch(id, change),
      })
      return
    }
    const first = add(await now.lookUp(question, FIRST))
    if (signal.aborted) return
    patch(id, { looking: '' })
    let text = await say(cut + questionMessage(question, now.subject, first.fresh, first.from))
    if (signal.aborted) return
    const searches = searchesAsked(text)
    if (searches) {
      patch(id, { text: '', looking: `Buscando ${searches.join(', ')}` })
      const found = await Promise.all(searches.map((query) => now.lookUp(query, MORE)))
      if (signal.aborted) return
      // The best of each before the second of any.
      const mixed = Array.from({ length: MORE }, (_, i) => found.map((list) => list[i]))
        .flat()
        .filter((p) => p !== undefined)
      const more = add(mixed.slice(0, MOST_MORE))
      patch(id, { looking: '' })
      text = await say(moreMessage(more.fresh, more.from))
      if (signal.aborted) return
      if (searchesAsked(text))
        text = now.research ? NOTHING : 'No encontré esto en tu material.'
    }
    patch(
      id,
      text
        ? { text, looking: null, state: 'done' }
        : { state: 'error', looking: null, error: 'No llegó nada. Probá de nuevo.' },
    )
  } catch (cause) {
    if (!signal.aborted)
      patch(id, { state: 'error', looking: null, error: (cause as Error).message })
  }
}

export function useAnswers(): Answers | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => answers,
    () => null,
  )
}
