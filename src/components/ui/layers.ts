import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react'

import { tabbables } from './tabbable'

/** Whatever covers the page right now, whoever drew it. One on its way out is gone. */
const COVER = '[aria-modal="true"]:not([data-state="closing"] *), dialog[open]'

/** Is there a dialog over the page? */
export const isCovered = () => document.querySelector(COVER) !== null

/** Things that close by themselves with Escape, before the dialog they are in. */
const OWN_ESCAPE = ['select:open', '[popover="auto"]:popover-open']

function isOpen(selector: string): boolean {
  try {
    return document.querySelector(selector) !== null
  } catch {
    // An engine that does not know the word has nothing of the kind open.
    return false
  }
}

/** The dialogs that are open, the last one on top. */
const layers: { close: () => void }[] = []
let pageOverflow = ''
const watchers = new Set<() => void>()
const changed = () => watchers.forEach((watcher) => watcher())

/** Is any of them open? */
export function useAnyLayer(): boolean {
  return useSyncExternalStore(
    (watcher) => {
      watchers.add(watcher)
      return () => watchers.delete(watcher)
    },
    () => layers.length > 0,
    () => false,
  )
}

/** The browser's Back, with a dialog open, is about the dialog. False when there is none. */
export function closeTopLayer(): boolean {
  const top = layers.at(-1)
  top?.close()
  return top !== undefined
}

/** How long what the dialog did may take to show: the row it was opened from leaves late. */
const SETTLES_MS = 4000

/**
 * The focus, back to where it was. What had it may leave with what the dialog did (the
 * deleted date, the final already written down): then the place it was in takes it,
 * from the inside out, and never the page's body.
 */
function giveBack(
  to: HTMLElement | null,
  places: readonly HTMLElement[],
  /** The dialog, that may still be on its way out with the focus in it. */
  leaving: HTMLElement | null,
) {
  if (!to || to === document.body) return
  to.focus()
  const page = location.pathname
  const settle = () => {
    // Another screen starts on its own terms.
    if (location.pathname !== page) return stop()
    if (to.isConnected && document.activeElement === to) return
    stop()
    // Somebody already went somewhere else.
    const now = document.activeElement
    if (now && now !== document.body && !leaving?.contains(now)) return
    for (const place of places) {
      const stops = place.isConnected ? tabbables(place) : []
      if (stops.length > 0) return stops[0]!.focus({ preventScroll: true })
    }
  }
  const rows = new MutationObserver(settle)
  const timer = window.setTimeout(() => stop(), SETTLES_MS)
  const stop = () => {
    rows.disconnect()
    window.clearTimeout(timer)
    document.removeEventListener('pointerdown', stop)
  }
  rows.observe(document.body, { childList: true, subtree: true })
  // A click on nothing leaves the focus nowhere, and that is not ours to fix.
  document.addEventListener('pointerdown', stop, { once: true })
  settle()
}

/** What something is in, from the nearest out to the page's content. */
function placesOf(element: HTMLElement | null): HTMLElement[] {
  const places: HTMLElement[] = []
  for (let at = element?.parentElement; at && at !== document.body; at = at.parentElement)
    places.push(at)
  return places
}

/**
 * What every dialog drawn by hand owes the person using it: the page under it does
 * not scroll, Tab stays inside, Escape closes the one on top and only that one, and
 * the focus goes back to where it was.
 */
export function useLayer(
  open: boolean,
  panel: RefObject<HTMLElement | null>,
  {
    onClose,
    initialFocus,
  }: { onClose: () => void; initialFocus?: RefObject<HTMLElement | null> | undefined },
): void {
  // The latest of both, without re-running the effect that owns the focus.
  const latest = useRef({ onClose, initialFocus })
  latest.current = { onClose, initialFocus }
  // Read while it opens: a field with autofocus takes the focus before any effect runs.
  const opener = useRef<Element | null>(null)
  if (!open) opener.current = null
  else opener.current ??= document.activeElement

  useEffect(() => {
    if (!open) return
    const layer = { close: () => latest.current.onClose() }
    if (layers.length === 0) {
      pageOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    layers.push(layer)
    changed()
    const isTop = () => layers.at(-1) === layer

    // At once: whoever types right after ⌘K does not lose the first letters. Someone
    // already in a field keeps it.
    const root = panel.current
    const now = document.activeElement
    // A dialog that closed as this one opened has just given the focus back: the opener
    // read above was inside it, and is gone.
    const cameFrom = (root?.contains(now) ? opener.current : now) as HTMLElement | null
    const places = placesOf(cameFrom)
    if (root && (now === root || !root.contains(now)))
      (latest.current.initialFocus?.current ?? tabbables(root)[0])?.focus()

    function onKeyDown(event: KeyboardEvent) {
      // The browser's own dialog, asking something over this one, has its own keys.
      if (!isTop() || event.isComposing || isOpen('dialog:modal')) return
      if (event.key === 'Escape') {
        if (OWN_ESCAPE.some(isOpen)) return
        event.preventDefault()
        event.stopPropagation()
        latest.current.onClose()
      } else if (event.key === 'Tab' && panel.current) {
        const stops = tabbables(panel.current)
        const [first, last] = [stops[0], stops.at(-1)]
        const now = document.activeElement
        // A click on plain text leaves the focus nowhere: Tab comes back in.
        const outside = !panel.current.contains(now)
        const edge = event.shiftKey ? first : last
        if (!first || !last || !(outside || now === edge)) return
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    // On the body: after what is inside the dialog (a field puts back what it had), and
    // before what is under it, which listens on the document and never hears this Escape.
    document.body.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.removeEventListener('keydown', onKeyDown)
      const wasTop = isTop()
      layers.splice(layers.indexOf(layer), 1)
      changed()
      if (layers.length === 0) document.body.style.overflow = pageOverflow
      if (wasTop) giveBack(cameFrom, places, root)
    }
  }, [open, panel])
}
