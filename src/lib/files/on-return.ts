/** Window focus and tab visibility arrive together, or one after the other. */
const ONCE_IN_MS = 1000

/**
 * The student is back in this window: whatever they did in another one is done. Asks
 * to look again, once per return. Returns the way to stop.
 */
export function onReturn(look: () => void): () => void {
  let last = -Infinity
  const back = () => {
    if (document.visibilityState === 'hidden') return
    const now = performance.now()
    if (now - last < ONCE_IN_MS) return
    last = now
    look()
  }
  window.addEventListener('focus', back)
  document.addEventListener('visibilitychange', back)
  return () => {
    window.removeEventListener('focus', back)
    document.removeEventListener('visibilitychange', back)
  }
}
