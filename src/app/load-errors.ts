/**
 * Code that did not arrive: the server was off, or a newer version replaced the
 * files this page was made of. Not a mistake inside a screen, and not cured by
 * drawing the same screen again: a browser may remember a failed import, so the
 * page has to load once more, and only when there is somebody to answer.
 */

const notArrived = new WeakSet<Error>()
const RELOADED = 'campus.reloaded-for:'

/**
 * Vite announces every import that fails before it throws. The router reloads the page
 * by itself the first time it sees one: with the server off, that trades Campus for the
 * browser's own error page. Its mark is left as if it had already done it, and
 * `ErrorScreen` reloads instead, once it knows that somebody answers.
 */
export function watchLoadErrors(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const { payload } = event as Event & { payload?: unknown }
    if (!(payload instanceof Error)) return
    notArrived.add(payload)
    mark(`tanstack_router_reload:${payload.message}`)
  })
}

function mark(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, '1')
    return true
  } catch {
    // Without storage nobody could tell the second time from the first.
    return false
  }
}

/** What each browser says when a module does not load. */
const SAID =
  /dynamically imported module|importing a module script|module script failed|valid JavaScript MIME|preload CSS/i

export function isLoadError(error: unknown): boolean {
  return error instanceof Error && (notArrived.has(error) || SAID.test(error.message))
}

/** True only the first time this tab asks for this error: a reload must not repeat itself. */
export function firstReloadFor(error: unknown): boolean {
  return mark(RELOADED + (error instanceof Error ? error.message : ''))
}

/** Is there anybody serving Campus right now? */
export async function campusAnswers(): Promise<boolean> {
  try {
    return (await fetch('/', { cache: 'no-store' })).ok
  } catch {
    return false
  }
}

/**
 * The page once more. Safari remembers a file that failed even through a reload, and never
 * asks for it again: every file this page wanted is asked for first, past that memory.
 */
export async function loadAgain(): Promise<void> {
  const wanted = document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')
  await Promise.allSettled(
    Array.from(wanted, (link) => fetch(link.href, { cache: 'reload' }).then((r) => r.blob())),
  )
  window.location.reload()
}
