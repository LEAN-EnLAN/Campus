import { APP_KEYS } from '@/components/nav-model'

const TITLE_BAR = 52
const SLOP = 3
const CONTROLS =
  'a, button, input, select, textarea, summary, label, dialog, [role], [contenteditable], [tabindex]'

/**
 * Campus's own window on a Mac has no title bar: the page reaches the top edge and
 * the lights float over the rail. So the page also does what a title bar did: the
 * empty part of its first 52px drags the window, and a double click zooms it.
 *
 * Tauri's way of asking for that needs a capability, and the page has none on
 * purpose. It asks through the app's own protocol instead (`/__window/…` in
 * `desktop/src-tauri/src/main.rs`), which can do these two things, say whether the window
 * is full screen, and nothing else.
 */
export function installWindowChrome(): void {
  if (!APP_KEYS || !/Macintosh/.test(navigator.userAgent)) return
  document.documentElement.dataset.chrome = 'mac'
  const ask = (what: 'drag' | 'zoom') =>
    void fetch(`/__window/${what}`, { method: 'POST' }).catch(() => {})
  const onBar = (event: MouseEvent) =>
    event.button === 0 &&
    event.clientY < TITLE_BAR &&
    event.target instanceof Element &&
    !event.target.closest(CONTROLS)

  let from: { x: number; y: number } | null = null
  document.addEventListener('mousedown', (event) => {
    if (!onBar(event)) return
    from = { x: event.clientX, y: event.clientY }
    // No text selection starts from a title bar.
    event.preventDefault()
  })
  document.addEventListener('mousemove', (event) => {
    if (!from) return
    if (event.buttons !== 1) from = null
    else if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > SLOP) {
      from = null
      ask('drag')
    }
  })
  // Full screen has no lights to leave room for.
  let settling = 0
  const look = () => {
    window.clearTimeout(settling)
    settling = window.setTimeout(async () => {
      const reply = await fetch('/__window/state', { method: 'POST' }).catch(() => null)
      const full = (await reply?.text()) === 'fullscreen'
      document.documentElement.toggleAttribute('data-fullscreen', full)
    }, 150)
  }
  look()
  window.addEventListener('resize', look)

  document.addEventListener('mouseup', () => (from = null))
  document.addEventListener('dblclick', (event) => {
    if (onBar(event)) ask('zoom')
  })
}
