/**
 * What the page and its Mac window say to each other (`desktop/src-tauri/src/mac`).
 *
 * The page says what the side bar holds, through the app's own protocol; the window says
 * which thing was chosen, on the bar or in the menu. Neither can ask for more than that,
 * and in a browser there is nobody on the other side.
 */
declare global {
  interface Window {
    /** The window draws the side bar, with the system's glass. */
    __CAMPUS_NATIVE_RAIL__?: boolean
  }
}

export const NATIVE_RAIL =
  typeof window !== 'undefined' && window.__CAMPUS_NATIVE_RAIL__ === true

export interface RailItem {
  /** A path of the app, or the name of an action. */
  id: string
  label: string
  icon: string
  keys?: string
  menu?: { id: string; label: string }[]
}
export interface RailState {
  shown: boolean
  /** A dialog is open over the page. */
  covered: boolean
  dark: boolean
  accent: string
  /** The ink of what is not chosen. */
  muted: string
  /** Do not move: jump. */
  still: boolean
  current: string
  holds: {
    groups: { label: string | null; items: RailItem[] }[]
    dock: RailItem[]
    account: RailItem | null
  }
}

let last = ''
/** Says it only when it changed. */
export function sayRail(state: RailState | { shown: false }): void {
  const body = JSON.stringify(state)
  if (!NATIVE_RAIL || body === last) return
  last = body
  void fetch('/__window/rail', { method: 'POST', body }).catch(() => {})
}

/** Something chosen outside the page. */
export function onNative(listener: (id: string) => void): () => void {
  const hear = (event: Event) => {
    const { detail } = event as CustomEvent<unknown>
    if (typeof detail === 'string') listener(detail)
  }
  window.addEventListener('campus:native', hear)
  return () => window.removeEventListener('campus:native', hear)
}
