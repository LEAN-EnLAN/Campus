import { useSyncExternalStore } from 'react'

/** How the sheet looks on this device. Never in the note: it is the same text for everyone. */
export interface NoteLook {
  letter: 'sans' | 'serif' | 'mono'
  size: 's' | 'm' | 'l'
  width: 'narrow' | 'wide'
  paper: 'plain' | 'dots' | 'grid' | 'lines'
}

const KEY = 'campus.notes.look.v1'
const FIRST: NoteLook = { letter: 'sans', size: 'm', width: 'narrow', paper: 'plain' }
const CHOICES: { [K in keyof NoteLook]: readonly NoteLook[K][] } = {
  letter: ['sans', 'serif', 'mono'],
  size: ['s', 'm', 'l'],
  width: ['narrow', 'wide'],
  paper: ['plain', 'dots', 'grid', 'lines'],
}

export function readLook(raw: string | null): NoteLook {
  let kept: unknown = null
  try {
    kept = JSON.parse(raw ?? 'null')
  } catch {
    // What is there is not ours: the first look.
  }
  const said = (typeof kept === 'object' && kept !== null ? kept : {}) as Partial<NoteLook>
  const pick = <K extends keyof NoteLook>(key: K): NoteLook[K] =>
    CHOICES[key].includes(said[key] as NoteLook[K]) ? (said[key] as NoteLook[K]) : FIRST[key]
  return {
    letter: pick('letter'),
    size: pick('size'),
    width: pick('width'),
    paper: pick('paper'),
  }
}

let look: NoteLook | null = null
const listeners = new Set<() => void>()
const current = () => {
  if (look) return look
  try {
    look = readLook(localStorage.getItem(KEY))
  } catch {
    look = FIRST
  }
  return look
}

export function changeLook(change: Partial<NoteLook>) {
  look = { ...current(), ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(look))
  } catch {
    // It lasts as long as the window.
  }
  listeners.forEach((listener) => listener())
}

export const useNoteLook = (): NoteLook =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    current,
    () => FIRST,
  )
