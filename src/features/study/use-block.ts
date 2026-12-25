import { useCallback, useEffect, useRef, useState } from 'react'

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

function read(): Block | null {
  try {
    const block = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Block | null
    if (!block) return null
    const from = block.phase === 'break' ? block.until : Date.parse(block.startedAt)
    return Date.now() - from > STALE_MS ? null : block
  } catch {
    return null
  }
}

function write(block: Block | null) {
  try {
    if (block) localStorage.setItem(KEY, JSON.stringify(block))
    else localStorage.removeItem(KEY)
  } catch {
    /* Without storage the block still runs; it just does not survive a reload. */
  }
}

export function studiedMs(block: Exclude<Block, { phase: 'break' }>, now: number): number {
  const ms = block.doneMs + (block.since === null ? 0 : now - block.since)
  return Math.min(block.plannedMs, Math.max(0, ms))
}

/** Two soft notes, made here: no file, nothing to load, silent if audio is blocked. */
function chime() {
  try {
    const audio = new AudioContext()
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

export function useBlock() {
  const [block, setBlock] = useState<Block | null>(read)
  const [now, setNow] = useState(() => Date.now())
  const current = useRef(block)

  const set = useCallback((next: Block | null) => {
    current.current = next
    write(next)
    setBlock(next)
    setNow(Date.now())
  }, [])

  const ticking = block?.phase === 'running' || block?.phase === 'break'
  useEffect(() => {
    if (!ticking) return
    function tick() {
      const at = Date.now()
      const b = current.current
      setNow(at)
      if (b?.phase === 'running' && studiedMs(b, at) >= b.plannedMs) {
        chime()
        set({ ...b, phase: 'asking', doneMs: b.plannedMs, since: null })
      } else if (b?.phase === 'break' && at >= b.until) {
        chime()
        set(null)
      }
    }
    tick()
    const timer = window.setInterval(tick, 500)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [ticking, set])

  return {
    block,
    now,
    start(goalId: string, minutes: number) {
      const at = Date.now()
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
      const b = current.current
      if (b?.phase === 'running')
        set({ ...b, phase: 'paused', doneMs: studiedMs(b, Date.now()), since: null })
      else if (b?.phase === 'paused') set({ ...b, phase: 'running', since: Date.now() })
    },
    /** Stop here, before the clock does. */
    finish() {
      const b = current.current
      if (b?.phase === 'running' || b?.phase === 'paused')
        set({ ...b, phase: 'asking', doneMs: studiedMs(b, Date.now()), since: null })
    },
    rest(goalId: string, minutes: number) {
      const totalMs = minutes * 60_000
      set({ phase: 'break', goalId, until: Date.now() + totalMs, totalMs })
    },
    clear: () => set(null),
  }
}

/** "24:07" */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
