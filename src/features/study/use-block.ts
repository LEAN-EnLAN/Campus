import { useSyncExternalStore } from 'react'

/**
 * The running block. It lives on this device, not in React: reloading, sleeping
 * the laptop or looking at another screen never loses the minutes. Time is always
 * worked out from clock readings, so a throttled timer cannot drift.
 */
export type Block =
  | {
      phase: 'running' | 'paused' | 'asking'
      goalId: string
      startedAt: string
      plannedMs: number
      /** Time studied before the last pause. */
      doneMs: number
      /** Since when the clock is running; null while paused or finished. */
      since: number | null
    }
  | { phase: 'break'; goalId: string; until: number; totalMs: number }

const KEY = 'campus.block.v1'
/** A block left open overnight is not a six-hour block. */
const STALE_MS = 6 * 3_600_000
/** The bell is for an end that just happened, not for one found on coming back. */
const JUST_NOW_MS = 90_000

function read(): Block | null {
  try {
    const block = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Block | null
    // What was already measured waits for its answer, however long that takes.
    if (!block || block.phase === 'asking') return block
    const from = block.phase === 'break' ? block.until : Date.parse(block.startedAt)
    if (Date.now() - from <= STALE_MS) return block
    return block.phase === 'paused' ? { ...block, phase: 'asking' } : null
  } catch {
    return null
  }
}

/** False: without storage the block still runs; it just does not survive a reload. */
function write(block: Block | null): boolean {
  try {
    if (block) localStorage.setItem(KEY, JSON.stringify(block))
    else localStorage.removeItem(KEY)
    return true
  } catch {
    return false
  }
}

export function studiedMs(block: Exclude<Block, { phase: 'break' }>, now: number): number {
  const ms = block.doneMs + (block.since === null ? 0 : now - block.since)
  return Math.min(block.plannedMs, Math.max(0, ms))
}

/**
 * WebKit only gives sound to what began with a click or a key, and the bell rings long
 * after: the one of this block is got ready with the first of them, and sleeps until then.
 */
let bell: AudioContext | null = null
function readyBell() {
  forgetHands()
  if (bell || timer === undefined) return
  try {
    const audio = new AudioContext()
    audio.resume().then(
      () => (bell === audio ? audio.suspend() : undefined),
      () => {},
    )
    bell = audio
  } catch {
    /* no audio */
  }
}
function waitForHands() {
  window.addEventListener('click', readyBell)
  window.addEventListener('keydown', readyBell)
}
function forgetHands() {
  window.removeEventListener('click', readyBell)
  window.removeEventListener('keydown', readyBell)
}
function putBellAway() {
  forgetHands()
  void bell?.close()
  bell = null
}

/** Two soft notes, made here: no file, nothing to load, silent if audio is blocked. */
function chime() {
  try {
    const audio = bell ?? new AudioContext()
    bell = null
    audio.resume().catch(() => {})
    ;[523.25, 783.99].forEach((frequency, i) => {
      const at = audio.currentTime + i * 0.18
      const tone = audio.createOscillator()
      const gain = audio.createGain()
      tone.frequency.value = frequency
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.12, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.4)
      tone.connect(gain).connect(audio.destination)
      tone.start(at)
      tone.stop(at + 1.5)
    })
    window.setTimeout(() => void audio.close(), 2200)
  } catch {
    /* no audio */
  }
}

/*
 * One clock for the whole window, whatever screen it is on. It runs while anybody looks
 * at it, and the app's frame always does (`BlockWatch`): the bell rings anywhere.
 */
let block: Block | null = null
let now = 0
/** What is in memory is also in storage, where the other windows see it. */
let kept = true
let timer: number | undefined
const watchers = new Set<() => void>()
const changed = () => watchers.forEach((watcher) => watcher())

function set(next: Block | null) {
  block = next
  now = Date.now()
  kept = write(next)
  wind()
  changed()
}

/** What another window of Campus, or an earlier visit, left written down. */
function follow() {
  block = read()
  now = Date.now()
  wind()
  changed()
}

/** The timer only exists while there is something to count. */
function wind() {
  window.clearInterval(timer)
  timer = undefined
  if (watchers.size > 0 && (block?.phase === 'running' || block?.phase === 'break')) {
    timer = window.setInterval(tick, 500)
    if (!bell) waitForHands()
  } else putBellAway()
}

/** Did another window already close this one? Then it rang there. */
function endedElsewhere(): boolean {
  if (!kept || localStorage.getItem(KEY) === JSON.stringify(block)) return false
  follow()
  return true
}

function tick() {
  const at = Date.now()
  now = at
  const b = block
  if (b?.phase === 'running' && studiedMs(b, at) >= b.plannedMs) {
    if (endedElsewhere()) return
    if (at - (b.since! + b.plannedMs - b.doneMs) < JUST_NOW_MS) chime()
    set({ ...b, phase: 'asking', doneMs: b.plannedMs, since: null })
  } else if (b?.phase === 'break' && at >= b.until) {
    if (endedElsewhere()) return
    if (at - b.until < JUST_NOW_MS) chime()
    set(null)
  } else changed()
}

function onStorage(event: StorageEvent) {
  if (event.key === KEY || event.key === null) follow()
}

function watch(watcher: () => void) {
  watchers.add(watcher)
  if (watchers.size === 1) {
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', tick)
    follow()
    tick()
  }
  return () => {
    watchers.delete(watcher)
    if (watchers.size > 0) return
    window.removeEventListener('storage', onStorage)
    document.removeEventListener('visibilitychange', tick)
    wind()
  }
}

/** With nobody watching, what is in memory may be from another day. */
function current(): Block | null {
  if (watchers.size === 0) {
    const stored = read()
    if (JSON.stringify(stored) !== JSON.stringify(block)) block = stored
    now = Date.now()
  }
  return block
}

/** Blocks measured in another folder that nobody has answered for yet. */
const ASIDE = 'campus.block.aside.v1'
const MOST_ASIDE = 5
type Asked = Exclude<Block, { phase: 'break' }>

function aside(): Asked[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(ASIDE) ?? '[]')
    return Array.isArray(list) ? (list as Asked[]) : []
  } catch {
    return []
  }
}
function setAside(list: Asked[]) {
  try {
    if (list.length > 0) localStorage.setItem(ASIDE, JSON.stringify(list.slice(-MOST_ASIDE)))
    else localStorage.removeItem(ASIDE)
  } catch {
    /* Without storage only this block is known. */
  }
}

const actions = {
  start(goalId: string, minutes: number) {
    const at = Date.now()
    // One of another folder is still there: its minutes wait for their answer.
    if (block && block.phase !== 'break' && block.goalId !== goalId)
      setAside([
        ...aside(),
        { ...block, phase: 'asking', doneMs: studiedMs(block, at), since: null },
      ])
    set({
      phase: 'running',
      goalId,
      startedAt: new Date(at).toISOString(),
      plannedMs: minutes * 60_000,
      doneMs: 0,
      since: at,
    })
  },
  toggle() {
    const b = block
    if (b?.phase === 'running')
      set({ ...b, phase: 'paused', doneMs: studiedMs(b, Date.now()), since: null })
    else if (b?.phase === 'paused') set({ ...b, phase: 'running', since: Date.now() })
  },
  /** Stop here, before the clock does. */
  finish() {
    const b = block
    if (b?.phase === 'running' || b?.phase === 'paused')
      set({ ...b, phase: 'asking', doneMs: studiedMs(b, Date.now()), since: null })
  },
  rest(goalId: string, minutes: number) {
    const totalMs = minutes * 60_000
    set({ phase: 'break', goalId, until: Date.now() + totalMs, totalMs })
  },
  /** It could not be written down: ask again, unless another one is already running. */
  restore(asked: Block) {
    if (block?.phase !== 'running' && block?.phase !== 'paused') set(asked)
  },
  /** Back in the folder of one that was left waiting: it is asked now. */
  bringBack(goalIds: readonly string[]) {
    if (block) return
    const list = aside()
    const mine = list.find((b) => goalIds.includes(b.goalId))
    if (!mine) return
    setAside(list.filter((b) => b !== mine))
    set(mine)
  },
  clear: () => set(null),
}

/** The block and its clock, to the second: for the screen that shows it. */
export function useBlock() {
  const shown = useSyncExternalStore(watch, current)
  useSyncExternalStore(watch, () => Math.floor(now / 500))
  return { block: shown, now, ...actions }
}

/** The same one to the minute, for what only mentions it. */
export function useBlockSign(): { block: Block | null; minutes: number } {
  const shown = useSyncExternalStore(watch, current)
  const minutes = useSyncExternalStore(watch, () => {
    const b = current()
    if (!b || b.phase === 'asking') return 0
    const left = b.phase === 'break' ? b.until - now : b.plannedMs - studiedMs(b, now)
    return Math.max(1, Math.ceil(left / 60_000))
  })
  return { block: shown, minutes }
}

/** "24:07" */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
