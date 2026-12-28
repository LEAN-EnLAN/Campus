/**
 * The page's side of `/__campus/sources`: what the student's folder says, looked up on
 * their own computer. Contract: docs/desktop/FUENTES.md.
 *
 * Only the desktop app and `campus-serve` have it. Anywhere else every function answers
 * `null`: not an error, just not there.
 */

import { currentVaultId } from '@/lib/files/session'

export interface SourceFile {
  path: string
  /** 0 where there are no pages, as in a note. */
  pages: number
  /** At least one page was a photograph of a page. */
  scanned: boolean
  passages: number
  /** Why nothing in it can be looked up. */
  problem: 'unreadable' | 'too_big' | 'empty' | 'unsupported' | null
}

export interface SourcesState {
  reading: boolean
  done: number
  total: number
  current: string | null
  files: SourceFile[]
}

export interface Passage {
  /** In the folder; from the web, its address. */
  path: string
  /** Only from the web: what it is called. In the folder, that is the file. */
  title?: string
  page: number | null
  heading: string | null
  text: string
}

async function ask(what: string, payload: Record<string, unknown>): Promise<Response | null> {
  const token = typeof window === 'undefined' ? undefined : window.__CAMPUS_VAULT_TOKEN__
  if (!token) return null
  try {
    const response = await fetch(`/__campus/sources/${what}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-campus-capability': token },
      body: JSON.stringify({
        ...payload,
        // The folder's session as the server knows it today: a restart gives it another.
        ...('vault' in payload ? { vault: currentVaultId(String(payload.vault)) } : {}),
      }),
    })
    return response.status === 200 ? response : null
  } catch {
    return null
  }
}

async function call<T>(what: string, payload: Record<string, unknown>): Promise<T | null> {
  try {
    // A static host or the dev server answers with a page.
    return ((await (await ask(what, payload))?.json()) as T | undefined) ?? null
  } catch {
    return null
  }
}

const isState = (value: SourcesState | null) =>
  value && Array.isArray(value.files) ? value : null

/** Read what is new in the folder, in the background. Asking twice costs nothing. */
export const syncSources = async (vault: string) =>
  isState(await call<SourcesState>('sync', { vault }))
export const sourcesState = async (vault: string) =>
  isState(await call<SourcesState>('state', { vault }))

/** The passages closest to a question, best first. `within`: files or folders. */
export async function searchSources(
  vault: string,
  query: string,
  { within = [], most = 8 }: { within?: readonly string[]; most?: number } = {},
): Promise<Passage[] | null> {
  // The bridge takes 2.000 bytes; what a question is about is at its start.
  const found = await call<{ passages: Passage[] }>('search', {
    vault,
    query: query.slice(0, 900),
    within,
    most,
  })
  return found?.passages ?? null
}

/** Open one of the folder's documents with the program the student uses for them. */
export const openSource = async (vault: string, path: string) =>
  (await call<{ ok: boolean }>('open', { vault, path }))?.ok === true

/** Show it in the Finder, selected. */
export const revealSource = async (vault: string, path: string) =>
  (await call<{ ok: boolean }>('reveal', { vault, path }))?.ok === true

/** One page of a PDF as a picture, and how many there are. */
export async function pageOf(
  vault: string,
  path: string,
  page: number,
  width: number,
): Promise<{ image: Blob; pages: number } | null> {
  const response = await ask('page', { vault, path, page, width })
  const pages = Number(response?.headers.get('x-campus-pages'))
  if (!response || !pages) return null
  const image = await response.blob().catch(() => null)
  return image && { image, pages }
}
